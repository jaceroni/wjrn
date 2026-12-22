#!/usr/bin/env python3
"""WJRN Library feed: CrateView's public JSON -> one compact library.json for /library.

Runs only when someone presses "Sync library" (sync_server.py); there is no schedule. Each source file is requested with If-None-Match / If-Modified-Since, so an unchanged
file costs one empty "304 Not Modified" reply and nothing is rebuilt. Read-only towards mycrateview.com.
CrateView's track-index.json lags behind the collection, so for any release it doesn't cover, the release's own file
(releases/<id>.json) is read once and its titles kept. At most MAX_RELEASES per run; a missing file is asked for
again only after one of the three source files has changed.
On any error, or a suspiciously shrunken collection, the last published library.json is left untouched.

Usage: feed.py            sync (rebuild only if a source changed)
       feed.py --force    download everything and rebuild
"""
import argparse, fcntl, gzip, json, os, re, sys, tempfile, time, urllib.error, urllib.request

BASE = os.environ.get("WJRN_LIBRARY_SOURCE", "https://www.mycrateview.com/wp-content/uploads/crateview")
SOURCES = ("collection", "folders", "track-index")
STATE_DIR = os.environ.get("WJRN_LIBRARY_STATE", "/var/lib/wjrn-library")
OUT_DIR = os.environ.get("WJRN_LIBRARY_OUT", "/var/www/wjrn-library-data")
SHRINK_GUARD = 0.5
MAX_RELEASES = 100          # per run, so a big backlog is spread over several runs


def log(msg):
    print(f"{time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())} {msg}", flush=True)


def atomic_write(path, data):
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".tmp-")
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    os.chmod(tmp, 0o644)
    os.replace(tmp, path)


def fetch(name, known):
    """Returns (bytes, validators), or (None, known) when the server says nothing changed."""
    headers = {"User-Agent": "wjrn-library-feed/1"}
    if known.get("etag"):
        headers["If-None-Match"] = known["etag"]
    if known.get("modified"):
        headers["If-Modified-Since"] = known["modified"]
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{BASE}/{name}.json", headers=headers), timeout=60) as r:
            return r.read(), {"etag": r.headers.get("ETag"), "modified": r.headers.get("Last-Modified")}
    except urllib.error.HTTPError as e:
        if e.code == 304:
            return None, known
        raise


def read_state(name, default):
    try:
        with open(os.path.join(STATE_DIR, name)) as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def fill_tracks(collection, index, retry_missed):
    """Fetches titles for releases the track index misses. Returns ({release_id: [titles]}, found_new)."""
    covered = {e["release_id"] for entries in index.values() for e in entries}
    extra = read_state("release-tracks.json", {})
    missed = read_state("release-missed.json", {})
    now = time.time()
    due = [i for i in collection["items"] if i["release_id"] not in covered and str(i["release_id"]) not in extra
           and (retry_missed or str(i["release_id"]) not in missed)]
    due.sort(key=lambda i: i.get("date_added") or "", reverse=True)      # newest records first
    due.sort(key=lambda i: missed.get(str(i["release_id"]), 0))          # never-tried before previously missing
    found, errors, tried = 0, 0, set()
    for item in due:
        rid = str(item["release_id"])
        if len(tried) >= MAX_RELEASES or errors >= 5:
            break
        if rid in tried:
            continue
        tried.add(rid)
        try:
            with urllib.request.urlopen(urllib.request.Request(
                    f"{BASE}/releases/{int(rid)}.json", headers={"User-Agent": "wjrn-library-feed/1"}), timeout=20) as r:
                release = json.load(r)
            extra[rid] = [t["title"].strip().lower() for t in release.get("tracklist") or []
                          if t.get("type_", "track") == "track" and (t.get("title") or "").strip()]
            found += 1
            errors = 0
        except urllib.error.HTTPError as e:
            if e.code == 404:
                missed[rid] = now
            else:
                errors += 1
        except (OSError, ValueError):
            errors += 1
        time.sleep(0.1)
    if tried:
        atomic_write(os.path.join(STATE_DIR, "release-tracks.json"), json.dumps(extra).encode())
        atomic_write(os.path.join(STATE_DIR, "release-missed.json"), json.dumps(missed).encode())
    return {int(k): v for k, v in extra.items()}, found


def build(collection, folders, tracks, extra):
    names = {f["id"]: f["name"] for f in folders["folders"] if f["id"] != 0}
    by_release = {}
    for title, entries in tracks.items():
        for entry in entries:
            by_release.setdefault(entry["release_id"], []).append(title)

    shelves = sorted(set(names.values()) | {"Uncategorized"})
    albums, seen = [], set()
    for item in collection["items"]:
        rid = item["release_id"]
        if rid in seen:          # duplicate copies of one release
            continue
        seen.add(rid)
        artist = re.sub(r"\s\(\d+\)$", "", item.get("artist") or "Unknown Artist")   # Discogs "America (2)"
        albums.append([
            rid, artist, item.get("title") or "Untitled", item.get("year") or 0,
            shelves.index(names.get(item.get("folder_id"), "Uncategorized")),
            item.get("thumb") or "", "\n".join(by_release.get(rid) or extra.get(rid, [])),
        ])
    albums.sort(key=lambda a: (re.sub(r"^the ", "", a[1].lower()), a[3], a[2].lower()))
    return {"shelves": shelves, "albums": albums}


def published_count():
    try:
        with open(os.path.join(OUT_DIR, "library.json"), "rb") as f:
            return len(json.load(f)["albums"])
    except (OSError, ValueError, KeyError):
        return 0


def sync(force=False):
    state_path = os.path.join(STATE_DIR, "state.json")
    state = {}
    if not force:
        try:
            with open(state_path) as f:
                state = json.load(f)
        except (OSError, ValueError):
            pass

    have_all = os.path.exists(os.path.join(OUT_DIR, "library.json")) and all(
        os.path.exists(os.path.join(STATE_DIR, f"{n}.json")) for n in SOURCES)
    fetched, new_state = {}, {}
    for name in SOURCES:
        body, new_state[name] = fetch(name, state.get(name, {}) if have_all else {})
        if body is not None:
            fetched[name] = body
    data = {}
    for name in SOURCES:
        if name in fetched:
            data[name] = json.loads(fetched[name])
        else:
            with open(os.path.join(STATE_DIR, f"{name}.json"), "rb") as f:
                data[name] = json.load(f)

    extra, found = fill_tracks(data["collection"], data["track-index"], retry_missed=bool(fetched))
    if not fetched and not found:
        return False            # nothing changed: stay quiet, this is the usual case

    library = build(data["collection"], data["folders"], data["track-index"], extra)
    count, previous = len(library["albums"]), published_count()
    if count == 0 or count < previous * SHRINK_GUARD:
        raise ValueError(f"refusing to publish {count} albums over {previous} (use --force after deleting library.json if intended)")

    blob = json.dumps(library, ensure_ascii=False, separators=(",", ":")).encode()
    atomic_write(os.path.join(OUT_DIR, "library.json.gz"), gzip.compress(blob, 9))
    atomic_write(os.path.join(OUT_DIR, "library.json"), blob)
    # Remember the sources only after a successful publish, so a failed run is retried in full.
    for name, body in fetched.items():
        atomic_write(os.path.join(STATE_DIR, f"{name}.json"), body)
    atomic_write(state_path, json.dumps(new_state).encode())
    log(f"published {count} albums (was {previous}); changed: {', '.join(fetched) or 'none'}; album track lists added: {found}")
    return True


def locked_sync(force=False):
    """sync() with a file lock, so a manual run and the button never rebuild at the same time."""
    with open(os.path.join(STATE_DIR, "lock"), "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        return sync(force)


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--force", action="store_true")
    opts = args.parse_args()
    os.makedirs(STATE_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    try:
        locked_sync(opts.force)
    except Exception as e:
        log(f"ERROR, keeping last good library: {e}")
        sys.exit(1)
