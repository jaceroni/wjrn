#!/usr/bin/env python3
"""The Library page's "Sync library" button: POST /library/sync runs feed.py's change check (the only time it runs).

Public, so it takes no input at all and checks CrateView at most once per COOLDOWN however often it is pressed.
Listens on 127.0.0.1 only; nginx proxies to it. Runs as the wjrn-library-sync systemd service.
"""
import http.server, json, os, threading, time

import feed

PORT = int(os.environ.get("WJRN_LIBRARY_PORT", "18002"))
COOLDOWN = float(os.environ.get("WJRN_LIBRARY_COOLDOWN", "30"))
_guard = threading.Lock()
_last = {"at": float("-inf"), "ok": True}


def check():
    with _guard:            # simultaneous presses wait for the one check and share its answer
        if time.monotonic() - _last["at"] >= COOLDOWN:
            try:
                feed.locked_sync()
                _last["ok"] = True
            except Exception as e:
                feed.log(f"ERROR (button), keeping last good library: {e}")
                _last["ok"] = False
            _last["at"] = time.monotonic()
        return {"ok": _last["ok"]}


class Handler(http.server.BaseHTTPRequestHandler):
    timeout = 10

    def do_POST(self):
        if self.path != "/library/sync":
            return self.send_error(404)
        body = json.dumps(check()).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    os.makedirs(feed.STATE_DIR, exist_ok=True)
    os.makedirs(feed.OUT_DIR, exist_ok=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
