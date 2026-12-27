# Deploying Road242 on the homelab

You need Docker with Compose, a reverse proxy, and a domain name for the app. The examples use `road242.example.com`. The phone's camera button works over plain HTTP too, but installing the app and a login cookie that is safe outside your network need HTTPS.

## 1. Start the app

```sh
cp .env.example .env
docker compose build
docker run --rm -it road242 node ops/hash-password.ts
```

Fill in `.env`:

| Setting | Value |
|---|---|
| `AUTH_USERNAME` | The name you log in with |
| `AUTH_PASSWORD_HASH` | The line printed by the command above |
| `GEMINI_API_KEY` | A free key from https://aistudio.google.com/apikey |
| `GEMINI_MODEL` | Leave empty for `gemini-3.8-flash` |
| `ROAD242_BIND` | `127.0.0.1` if the proxy runs on this machine, otherwise `0.0.0.0` |
| `ROAD242_PORT` | `3242`, unless it's taken |

```sh
docker compose up -d --wait
curl http://localhost:3242/api/health     # {"ok":true}
```

After changing `.env`, run `docker compose up -d` again. A black bar saying "Practice mode" means the app has no Gemini key and makes its results up.

**What Google sees:** the meal photo without its location, and your note or typed meal. When a suggestion adds food for protein, it also gets that meal's name, the added foods and the missing grams, to word the sentence. On the free tier, Google may use all of it to improve its products, and people may review them, so keep faces, papers and screens out of the picture. The paid tier doesn't do this. Your weight, height, training and pain logs are never sent, and neither is anything from an imported run file.

## 2. HTTPS through the reverse proxy

Use a certificate your phone trusts. Let's Encrypt works, and with a DNS challenge the app doesn't have to be reachable from the internet. If you only need it at home and on the go for yourself, a VPN such as Tailscale or WireGuard is safer than opening a port.

**Caddy** gets the certificate and sends the right headers by itself:

```
road242.example.com {
	request_body {
		max_size 25MB
	}
	reverse_proxy 127.0.0.1:3242
}
```

**nginx:**

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name road242.example.com;

    ssl_certificate     /etc/letsencrypt/live/road242.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/road242.example.com/privkey.pem;

    client_max_body_size 25m;

    location / {
        proxy_pass http://127.0.0.1:3242;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_read_timeout 60s;
    }
}

server {
    listen 80;
    server_name road242.example.com;
    return 301 https://$host$request_uri;
}
```

**If the proxy runs in its own container,** `127.0.0.1` points at that container, not at the app. Set `ROAD242_BIND=0.0.0.0` and use this machine's LAN address. That also opens the port to your network over plain HTTP, so allow only the proxy through the firewall. Docker's published ports bypass `ufw`, so check from another device that it is really closed.

### Upload size

The phone shrinks photos to about 0.5 MB. If that step fails it sends the original, so allow 25 MB, which is also the app's own limit. nginx allows only 1 MB unless you set `client_max_body_size`.

### Timeouts

The usual 60 seconds is enough. A photo check runs in the background on the server for up to 90 seconds, and the phone asks for the result every second or two, so no single request is slow.

### Secure cookies

The login cookie is marked `Secure` when the proxy sends `X-Forwarded-Proto: https`. Caddy does this by itself. To check, log in over HTTPS and look in the browser's developer tools, under Application, Cookies: `road242_session` should have `HttpOnly` and `Secure` ticked.

| What goes wrong | Usual cause |
|---|---|
| Saving or logging in fails, and the log mentions `x-forwarded-host` or `origin` | The `Host` and `X-Forwarded-Host` lines are missing |
| The cookie isn't `Secure` | The `X-Forwarded-Proto` line is missing |
| One wrong password on any device counts for all of them | The `X-Forwarded-For` line is missing |
| "Refused the photo as too large" | The upload size is not set |

## 3. Install it on the phone

Open `https://road242.example.com` and log in.

- **Android, Chrome:** menu, then "Add to Home screen", then "Install".
- **iPhone, Safari:** Share, then "Add to Home Screen". You log in once more inside the installed app.

The first time you take a photo, allow the camera.

## 4. Back up every night

```sh
sh scripts/backup.sh /mnt/nas/road242
```

This is safe while the app runs. Use a folder on another disk or machine. To run it at 3:30 every night, add this to `crontab -e` for a user who can run Docker, with your own paths:

```
30 3 * * * cd /path/to/road242 && sh scripts/backup.sh /mnt/nas/road242 >> "$HOME/road242-backup.log" 2>&1
```

To also delete backups older than 60 days, but only after a successful backup, end the command with this before the `>>`:

```
&& find /mnt/nas/road242 -name 'road242-*.tar.gz' -mtime +60 -delete
```

Backups contain your meal photos and health data and aren't encrypted, so keep the folder private. `.env` isn't in them. Keep a copy of it in your password manager.

Try a restore once, so you know it works:

```sh
sh scripts/restore.sh /mnt/nas/road242/road242-<time>.tar.gz
```

## 5. Update

```sh
sh scripts/backup.sh /mnt/nas/road242
docker compose up -d --build --wait
```

## Checklist: is phase 1 done?

Do this on your phone, in the installed app.

- [ ] There is no black "Practice mode" bar.
- [ ] Today shows the right date and session. On 28 December 2026 that is an easy 4 km.
- [ ] Take a photo of a thali. After the check, the foods look roughly right.
- [ ] Fix one wrong portion. The totals at the bottom change at once.
- [ ] Save it. Not counting the wait for the AI, this took under 30 seconds, and Today shows the new totals.
- [ ] Take another photo with the note "ate half". Each portion is half of what was on the plate.
- [ ] Take a photo, tap "Check this meal", and close the app at once. When you open it again, the meal is under "Not saved yet".
- [ ] Stop the server's internet connection, or set a wrong `GEMINI_API_KEY`, and check a photo. You see why it failed, and can add the food yourself. Then undo it and tap "Try again".
- [ ] Type "3 rotis, 1 katori dal and 200 g curd". The foods appear without a wait.
- [ ] Correct the protein of one food and save. Open Meals, then "Your foods": it now says "Yours".
- [ ] In Meals, repeat a meal, edit one and delete one.
- [ ] Run `docker compose restart` on the server. Your meals and photos are still there, and you are still logged in.
