# Chore Tracker

A self-hosted chore tracker for two (or more) people, with a mobile-friendly,
installable web app. Tracks who did which chore each day, with a calendar
history, a fairness split, points, and streaks.

## Run it with Docker (recommended)

This keeps the app running across reboots/crashes and isolates dependencies.

```bash
cd ~/Desktop/chore_tracker
docker compose up -d --build
```

Open on this machine: <http://localhost:4000>

- **Data** lives in `./data/chores.db` on the host (a bind-mounted volume). It
  is **not** part of the image, so it survives `docker compose down`, rebuilds,
  and `docker rm`. Back it up by copying `./data/chores.db`.
- **Auto-start:** `restart: unless-stopped` in `docker-compose.yml` starts it on
  boot and restarts it on crash. No systemd needed.
- Useful commands:
  ```bash
  docker compose logs -f        # follow logs
  docker compose restart        # restart
  docker compose down           # stop & remove container (data is kept)
  docker compose up -d --build  # rebuild after code changes
  ```
- The `./data` folder is created/owned by root (the container runs as root), so
  copying it for a backup may need `sudo`.

## Run it without Docker (plain Node)

```bash
cd ~/Desktop/chore_tracker
npm install      # first time only
npm start        # starts on port 4000
```

Open on this machine: <http://localhost:4000>

Here the database is `chores.db` in the project root (not the `./data` folder
Docker uses). Set `DB_PATH=/some/path/chores.db` to override the location.

## Use it from your phones

Both phones must be on the **same Wi-Fi** as this machine. Find this machine's
LAN IP with `hostname -I`, then open (replacing with your own IP):

```
http://<your-machine-ip>:4000     # e.g. http://192.168.1.50:4000
```

(To stop the IP changing, set a static IP / DHCP reservation for this machine
in your router.)

**Install it like an app:**
- iPhone (Safari): Share → *Add to Home Screen*
- Android (Chrome): ⋮ menu → *Install app* / *Add to Home Screen*

### If your phone can't reach it
The machine's firewall may block the port. Allow it:

```bash
sudo ufw allow 4000/tcp     # if you use ufw
```

## Keep it running in the background

Run it as a service so it starts on boot and restarts if it crashes:

```bash
# Create a user service
mkdir -p ~/.config/systemd/user
cat > ~/.config/systemd/user/chore-tracker.service <<EOF
[Unit]
Description=Chore Tracker
After=network.target

[Service]
WorkingDirectory=%h/Desktop/chore_tracker
ExecStart=$(which node) server.js
Restart=always

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now chore-tracker
loginctl enable-linger $USER   # keep it running even when logged out
```

Check it: `systemctl --user status chore-tracker`

## Customising

Open the **Manage** tab in the app to:
- Rename people and change their colours (start with "User 1" and "User 2")
- Add / edit / delete chores and their point values

Higher points = bigger/harder chores; the Stats tab uses points for the fairness split.

## Data

Everything is stored locally in `chores.db` (SQLite) in this folder.
**Back it up** by copying that file. Delete it to start completely fresh.

## Tech

- `server.js` — Express API
- `db.js` — SQLite schema + seed data
- `public/` — the web app (vanilla JS PWA)
- Port via `PORT` env var (default 4000)
