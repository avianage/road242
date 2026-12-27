#!/bin/sh
# Replaces the database and photos with a backup. The current data is kept in the volume,
# in a folder named before-restore-*.
# Usage: scripts/restore.sh backups/road242-....tar.gz
set -eu
export MSYS_NO_PATHCONV=1
[ $# -eq 1 ] && [ -f "$1" ] || { echo "Usage: scripts/restore.sh <backup.tar.gz>" >&2; exit 1; }
archive=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
cd "$(dirname "$0")/.."
gzip -t < "$archive"
docker compose stop road242
status=0
docker compose run --rm --no-deps -T road242 node ops/restore.ts < "$archive" || status=$?
docker compose up -d --wait road242
exit $status
