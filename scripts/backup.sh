#!/bin/sh
# Backs up the database and photos while the app is running.
# Usage: scripts/backup.sh [folder]      (default: ./backups)
set -eu
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."
target="${1:-backups}"
mkdir -p "$target"
archive=$(docker compose exec -T road242 node ops/backup.ts | tr -d '\r')
name=$(basename "$archive")
docker compose cp "road242:$archive" "$target/$name.partial"
docker compose exec -T road242 rm -- "$archive"
gzip -t < "$target/$name.partial"
mv "$target/$name.partial" "$target/$name"
echo "Saved $target/$name"
