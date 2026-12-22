"""Runs feed.py against a local mock of CrateView. Usage: python3 library/test_feed.py"""
import http.server, json, os, shutil, subprocess, sys, tempfile, threading

src, state, out = (tempfile.mkdtemp() for _ in range(3))
HERE = os.path.dirname(os.path.abspath(__file__))


def put(name, obj, mtime):
    path = os.path.join(src, name + ".json")
    with open(path, "w") as f:
        f.write(obj if isinstance(obj, str) else json.dumps(obj))
    os.utime(path, (mtime, mtime))


def album(rid, artist="America (2)", folder=5):
    return {"release_id": rid, "artist": artist, "title": f"T{rid}", "year": 1975, "thumb": "", "folder_id": folder}


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), lambda *a: Quiet(*a, directory=src))
threading.Thread(target=server.serve_forever, daemon=True).start()
env = dict(os.environ, WJRN_LIBRARY_SOURCE=f"http://127.0.0.1:{server.server_port}",
           WJRN_LIBRARY_STATE=state, WJRN_LIBRARY_OUT=out)


def run():
    return subprocess.run([sys.executable, os.path.join(HERE, "feed.py")], env=env, capture_output=True, text=True)


def albums():
    with open(os.path.join(out, "library.json")) as f:
        return json.load(f)["albums"]


put("folders", {"folders": [{"id": 0, "name": "All"}, {"id": 5, "name": "Rock"}]}, 1000)
put("track-index", {"a song": [{"release_id": 1}]}, 1000)
put("collection", {"items": [album(1), album(1), album(2)]}, 1000)
assert run().returncode == 0 and len(albums()) == 2, "first build, duplicates removed"
assert albums()[0][1] == "America" and albums()[0][6] == "a song", "suffix stripped, tracks joined"
assert run().stdout == "", "unchanged sources rebuild nothing"
put("collection", {"items": [album(1), album(2), album(3)]}, 2000)
assert "changed: collection" in run().stdout and len(albums()) == 3, "a new record is picked up"
put("collection", "<html>oops", 3000)
assert run().returncode == 1 and len(albums()) == 3, "bad JSON keeps the last good library"
put("collection", {"items": [album(1)]}, 4000)
assert run().returncode == 1 and len(albums()) == 3, "shrink guard"
put("collection", {"items": [album(1), album(2), album(3), album(4)]}, 5000)
assert run().returncode == 0 and len(albums()) == 4, "recovers"
# (release 2 was missing on earlier runs, so an unchanged source must not ask for it again)
# a record the track index doesn't know gets its titles from its own release file
os.mkdir(os.path.join(src, "releases"))
put("releases/2", {"tracklist": [{"type_": "heading", "title": "Side A"}, {"type_": "track", "title": "Brownstone"}]}, 1000)
assert run().stdout == "", "a missing file is not re-asked while nothing has changed"
put("folders", {"folders": [{"id": 0, "name": "All"}, {"id": 5, "name": "Rock"}]}, 8000)
assert "album track lists added: 1" in run().stdout, "asked again once a source changes"
assert [a[6] for a in albums() if a[0] == 2] == ["brownstone"], "song becomes searchable"
assert run().stdout == "", "read once, not again"

# the button: same check, rate limited
os.environ.update(env, WJRN_LIBRARY_COOLDOWN="3600")
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True
import sync_server
put("collection", {"items": [album(n) for n in range(1, 6)]}, 6000)
assert sync_server.check() == {"ok": True} and len(albums()) == 5, "button picks up a change"
put("collection", {"items": [album(n) for n in range(1, 7)]}, 7000)
sync_server.check()
assert len(albums()) == 5, "a second press inside the cooldown does not hit the source"
server.shutdown()
for d in (src, state, out):
    shutil.rmtree(d)
print("all library feed tests passed")
