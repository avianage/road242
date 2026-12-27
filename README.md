# Road242

My food and training tracker for the road to 42 km. What it should do is in `docs/SPEC.md`; why it works the way it does is in `docs/DECISIONS.md`.

## Start it

You need Docker with Compose.

```sh
cp .env.example .env
docker compose build
docker run --rm -it road242 node ops/hash-password.ts   # asks for a password, prints a line for .env
```

Put your username and the printed `AUTH_PASSWORD_HASH=...` line in `.env`, and fill in the three `OWNER_` lines. For real photo checks, also add a free `GEMINI_API_KEY` from https://aistudio.google.com/apikey. Without one the app runs in practice mode, with made-up results. Then:

```sh
docker compose up -d --wait
```

Open http://localhost:3242. The database and photos live in the Docker volume `road242_data`. They survive restarts, rebuilds and `docker compose down`. Only `docker compose down -v` deletes them.

To change the password, make a new hash, replace the line in `.env` and run `docker compose up -d`. That signs out every device.

## Update it

```sh
sh scripts/backup.sh
docker compose up -d --build --wait
```

Database migrations run on start. If something is wrong, `docker compose logs road242` says why.

## Back up and restore

```sh
sh scripts/backup.sh                 # saves backups/road242-<time>.tar.gz
sh scripts/backup.sh /mnt/nas/road242   # or somewhere else
```

It is safe while the app is running: it uses SQLite's online backup, checks the copy, then adds the photos. A backup on the same disk doesn't help if the disk fails, so copy it elsewhere. To run it every night at 3:00, add this to `crontab -e`:

```
0 3 * * * cd /path/to/road242 && sh scripts/backup.sh /mnt/nas/road242
```

To restore:

```sh
sh scripts/restore.sh backups/road242-<time>.tar.gz
```

This stops the app, checks the backup, swaps it in and starts the app again. The data it replaced stays in the volume, in a folder named `before-restore-<time>`. If the backup is damaged, nothing changes. On a new machine, follow "Start it" first, then restore.

## Use it on a phone

Installing the app needs HTTPS. `docs/DEPLOY.md` covers the reverse proxy, installing, nightly backups and a checklist to confirm it all works.

## Work on it

Needs Node 24. `npm ci --ignore-scripts`, then `npm run dev`. The other commands are in `CLAUDE.md`.
