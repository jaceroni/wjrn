#!/bin/bash
# Installs the Library feed and its "Sync library" service on the VPS. Nothing is scheduled. Run from your laptop; safe to re-run.
set -e
cd "$(dirname "$0")"
KEY="/Users/jacebrown/Dropbox/Jacewon/Radio/newradiokey.pem"
HOST="ubuntu@208.113.165.231"
SSH="ssh -i $KEY -o StrictHostKeyChecking=accept-new $HOST"

$SSH "sudo mkdir -p /opt/wjrn-library /var/lib/wjrn-library /var/www/wjrn-library-data \
  && sudo chown -R ubuntu:ubuntu /opt/wjrn-library /var/lib/wjrn-library /var/www/wjrn-library-data"
rsync -az -e "ssh -i $KEY" feed.py sync_server.py wjrn-library-sync.service "$HOST:/opt/wjrn-library/"
# There used to be a 10-minute cron job; remove it if present.
$SSH "(crontab -l 2>/dev/null | grep -v 'wjrn-library/feed.py') | crontab -"
$SSH "python3 /opt/wjrn-library/feed.py; ls -l /var/www/wjrn-library-data"
$SSH "sudo cp /opt/wjrn-library/wjrn-library-sync.service /etc/systemd/system/ && sudo systemctl daemon-reload \
  && sudo systemctl enable -q wjrn-library-sync && sudo systemctl restart wjrn-library-sync && sleep 1 && systemctl is-active wjrn-library-sync"
