#!/usr/bin/env python3
"""Relays the audio of the Twitch broadcast into a local Icecast mount (92.3 FM LIVE).

Loop: ask streamlink whether the channel is live; if so, pipe its audio_only
stream through ffmpeg into Icecast until it ends. status.json says live=true only
while Icecast actually has audio, so players never tune to dead air.
"""
import json, os, signal, subprocess, sys, time, urllib.request
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

CHANNEL = "twitch.tv/jacewonmusic"
STREAMLINK = "/opt/wjrn-live/venv/bin/streamlink"
STATUS = "/var/www/wjrn-live-data/status.json"
ICECAST = "127.0.0.1:18000"
OFFLINE_POLL = 20

# Show schedule (2026-12-18, Jace): the radio only takes over for the guaranteed shows,
# Tue/Wed/Thu at 7 PM Pacific. We start checking Twitch at 6 PM Pacific on those days (in case
# the show goes up early) and stop at the 4 AM show-day rollover (same rollover as
# src/utils/showSchedule.ts). Once a stream is on air it is relayed until it ends, even past the
# window; after it ends we keep checking for GRACE_SECONDS to catch a reconnect. Any other day or
# hour, Twitch is never contacted and a broadcast is ignored. Weekday numbers: Monday=0.
PACIFIC = ZoneInfo("America/Los_Angeles")
SHOW_WEEKDAYS = {1, 2, 3}      # Tue, Wed, Thu
WINDOW_START_HOUR = 18         # 6 PM Pacific
ROLLOVER_HOUR = 4              # show "day" rolls over at 4 AM Pacific
GRACE_SECONDS = 15 * 60
CLOSED_POLL = 60               # how often to re-check the clock while the window is closed
procs = []
since = None


def in_check_window(now=None):
    """True from 6 PM Pacific on a show day until 4 AM the next morning."""
    now = (now or datetime.now(PACIFIC)).astimezone(PACIFIC)
    show_day = now - timedelta(hours=ROLLOVER_HOUR)   # before 4 AM still counts as the day before
    return show_day.weekday() in SHOW_WEEKDAYS and show_day.hour >= WINDOW_START_HOUR - ROLLOVER_HOUR


def write_status(live):
    global since
    since = (since or int(time.time())) if live else None
    tmp = STATUS + ".tmp"
    with open(tmp, "w") as f:
        json.dump({"live": live, "since": since, "updated": int(time.time())}, f)
    os.chmod(tmp, 0o644)
    os.replace(tmp, STATUS)


def on_air():
    try:
        with urllib.request.urlopen(f"http://{ICECAST}/status-json.xsl", timeout=5) as r:
            return "/live.mp3" in r.read().decode("utf-8", "replace")
    except OSError:
        return False


def channel_live():
    try:
        r = subprocess.run([STREAMLINK, "--stream-url", CHANNEL, "audio_only"],
                           capture_output=True, timeout=40)
        return r.returncode == 0
    except subprocess.TimeoutExpired:
        return False


def stop():
    for p in procs:
        if p.poll() is None:
            p.terminate()
    for p in procs:
        try:
            p.wait(10)
        except subprocess.TimeoutExpired:
            p.kill()
    procs.clear()


def relay():
    password = os.environ["SOURCE_PASSWORD"]
    src = subprocess.Popen([STREAMLINK, "--twitch-low-latency", "--stream-timeout", "40",
                            "--stdout", CHANNEL, "audio_only"], stdout=subprocess.PIPE)
    enc = subprocess.Popen(["ffmpeg", "-hide_banner", "-loglevel", "warning", "-i", "pipe:0",
                            "-vn", "-c:a", "libmp3lame", "-b:a", "128k", "-ar", "44100", "-ac", "2",
                            "-content_type", "audio/mpeg", "-ice_name", "WJRN LIVE 92.3", "-f", "mp3",
                            f"icecast://source:{password}@{ICECAST}/live.mp3"], stdin=src.stdout)
    src.stdout.close()
    procs.extend([src, enc])
    while src.poll() is None and enc.poll() is None:
        time.sleep(3)
        write_status(on_air())
    write_status(False)
    stop()


def shutdown(*_):
    stop()
    write_status(False)
    sys.exit(0)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGINT, shutdown)
    write_status(False)
    armed_until = 0    # keep checking until this time after a relay ends (reconnect grace)
    while True:
        if not (in_check_window() or time.time() < armed_until):
            write_status(False)          # outside show hours: never contact Twitch
            time.sleep(CLOSED_POLL)
        elif channel_live():
            print("channel is live, starting relay", flush=True)
            relay()
            print("relay ended", flush=True)
            armed_until = time.time() + GRACE_SECONDS
            time.sleep(5)
        else:
            write_status(False)
            time.sleep(OFFLINE_POLL)
