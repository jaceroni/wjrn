#!/bin/bash
# Installs the Library feed on the VPS and schedules it every 10 minutes. Run from your laptop; safe to re-run.
set -e
cd "$(dirname "$0")"
KEY="/Users/jacebrown/Dropbox/Jacewon/Radio/newradiokey.pem"
HOST="ubuntu@208.113.165.231"
SSH="ssh -i $KEY -o StrictHostKeyChecking=accept-new $HOST"

$SSH "sudo mkdir -p /opt/wjrn-library /var/lib/wjrn-library /var/www/wjrn-library-data \
  && sudo chown -R ubuntu:ubuntu /opt/wjrn-library /var/lib/wjrn-library /var/www/wjrn-library-data"
rsync -az -e "ssh -i $KEY" feed.py "$HOST:/opt/wjrn-library/feed.py"
LINE="*/10 * * * * /usr/bin/python3 /opt/wjrn-library/feed.py >> /var/lib/wjrn-library/feed.log 2>&1"
$SSH "(crontab -l 2>/dev/null | grep -v 'wjrn-library/feed.py'; echo '$LINE') | crontab -"
$SSH "python3 /opt/wjrn-library/feed.py; ls -l /var/www/wjrn-library-data; crontab -l | grep wjrn-library"
