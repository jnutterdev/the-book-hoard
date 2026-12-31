# The Book Hoard

A personal library app that runs on your own computer and stays in sync with [Hardcover](https://hardcover.app).

- Browse, search, and sort your library, with bulk edits for owned books and lists
- Change status, rating, owned, and lists here, and send the changes to Hardcover
- Write reviews and private notes here, and approve them before they're sent
- Make your own lists, and drag ranked ones into order
- Add a book by ISBN or title, or type it in yourself
- Import a StoryGraph export
- Keep books Hardcover doesn't have, or hide ones you don't want to see

Reading dates and progress come from Hardcover. Log them there and they show up here after a sync.

It has no login of its own, so anyone who can open it can change your library. Keep it on your own computer or a network you trust, or [put a login in front of it](#using-it-from-anywhere).

## Setup

You need:

- [Node.js](https://nodejs.org) 24 LTS (22.12 or later also works)
- [pnpm](https://pnpm.io/installation)
- The [Doppler CLI](https://docs.doppler.com/docs/install-cli), signed in with `doppler login`
- A Hardcover API key, from your Hardcover account settings

Install the packages:

```bash
pnpm install
```

Connect the folder to Doppler. `doppler.yaml` already picks the project (`library-tracker`) and config (`dev_personal`):

```bash
doppler setup
```

If the key isn't in Doppler yet, add it. This asks for the value, so it stays out of your shell history:

```bash
doppler secrets set HARDCOVER_API_KEY
```

Create the database:

```bash
pnpm db:migrate
```

Start the app, then open <http://localhost:3000>:

```bash
pnpm dev
```

The first sync starts by itself. It only brings books in. Nothing goes to Hardcover until you press **Start sending to Hardcover** on the Sync page.

### Everyday use

The production build is faster than `pnpm dev`:

```bash
pnpm build
```

```bash
pnpm start
```

Build again after every update.

### On your phone

With the app running, open `http://<your computer's IP address>:3000` on the same network.

## Updating

Stop the app and [back up your data](#backing-up), then:

```bash
git pull --ff-only
```

```bash
pnpm install
```

```bash
pnpm db:migrate
```

Running `pnpm db:migrate` when there's nothing new is harmless.

## Using it from anywhere

The app can run on an always-on Linux computer at home, with [Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/) giving it a web address and [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) asking for a login first. The domain's DNS has to be on Cloudflare. Hosts that don't keep files, like Vercel, won't work, because the library is a file on disk.

Replace `YOU`, `SERVER`, `TUNNEL`, and `books.example.com` with your own.

### Set up the server

Clone the repo to `~/the-book-hoard`, then run `pnpm install` and `doppler setup` in it.

**If you already have a library, copy it over before you build.** Building creates an empty one if there isn't one yet. Stop the app on the old computer, then run this there:

```bash
scp -r ~/.local/share/the-book-hoard YOU@SERVER:.local/share/
```

Back on the server:

```bash
pnpm db:migrate
```

```bash
pnpm build
```

From then on, only use the server's copy. Two copies don't share changes.

### Start it on boot

Create `/etc/systemd/system/book-hoard.service`. `command -v node` and `command -v doppler` print the paths to use:

```ini
[Unit]
Description=The Book Hoard
Wants=network-online.target
After=network-online.target

[Service]
User=YOU
WorkingDirectory=/home/YOU/the-book-hoard
Environment=NODE_ENV=production
ExecStart=/usr/bin/doppler run -- /PATH/TO/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000
Restart=always
RestartSec=10
SuccessExitStatus=143

[Install]
WantedBy=multi-user.target
```

`-H 127.0.0.1` means only the server itself can reach the app, so nobody on your network can skip the login. If Node came from nvm, its path includes the version, so update this file when you change versions.

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now book-hoard
```

To check it before it has a web address, run this on another computer and open <http://localhost:3001>:

```bash
ssh -L 3001:127.0.0.1:3000 YOU@SERVER
```

If it doesn't load, look at its log on the server:

```bash
sudo journalctl -u book-hoard -n 40 --no-pager
```

### Add the login and the address

**Set up the login first.** Without it, the address is open to everyone.

1. In Cloudflare's Zero Trust dashboard, add a self-hosted Access application for exactly `books.example.com`, with no path. Give it one **Allow** policy that includes only your email. A wildcard would put the login in front of your other subdomains too.
2. In the tunnel's config file, usually `/etc/cloudflared/config.yml`, add the app above the last rule. One tunnel can serve several addresses:

    ```yaml
    ingress:
      - hostname: books.example.com
        service: http://127.0.0.1:3000
      - service: http_status:404
    ```

3. Restart the tunnel:

    ```bash
    sudo systemctl restart cloudflared
    ```

4. Create the DNS record. This is what makes the address live:

    ```bash
    cloudflared tunnel route dns TUNNEL books.example.com
    ```

5. Check that the login is in front:

    ```bash
    curl -sI https://books.example.com/library | grep -iE '^(HTTP|location)'
    ```

    It should show a `302` to `cloudflareaccess.com`. If it shows `200`, your library is public. Stop the app with `sudo systemctl stop book-hoard` and fix the Access application.

### Updating the server

From another computer with this repo and SSH access to the server:

```bash
scripts/update-server.sh SERVER
```

Or on the server, from `~/the-book-hoard`, run `scripts/update-server.sh`. Either way, it asks for your `sudo` password, then pulls `main`, installs packages, builds, stops the app, copies the library, migrates, and starts the app again. It finishes once the app answers. If the server has [more than one hoard](#add-a-hoard-for-someone-else), it updates them all together.

- **Nothing new?** It stops there. Add `--force` to rebuild and restart anyway.
- **Build or migration fails?** It puts the previous build and every library back how they were, and keeps the app running.
- **App doesn't start?** It shows the log and where the copy of your library is. The last 5 copies are kept in `before-updates/`, next to each library.

Backups are saved on the server, so copy them to another computer now and then:

```bash
scp -r YOU@SERVER:.local/share/the-book-hoard/backups ~/book-hoard-backups
```

### Add a hoard for someone else

Someone else in your home can have their own hoard on the same server, with their own library, Hardcover account, and address. Nothing is shared between them. Anyone who can sign in to the server itself can still open both libraries' files.

These steps use `sam` as the name and 3002 as the port. Check that nothing else uses the port. This should print nothing:

```bash
ss -ltnH 'sport = :3002'
```

**First, open your own hoard and sync it once.** That ties your library to your Hardcover account, so a mixed-up key can't touch it.

1. Make a place for their Hardcover key, then add it. **Don't skip the key**, because a new config can pick up one that's already in `dev`:

    ```bash
    doppler configs create dev_sam --environment dev
    ```

    ```bash
    doppler secrets set HARDCOVER_API_KEY --config dev_sam
    ```

2. In `~/the-book-hoard`, create their empty library:

    ```bash
    BOOK_HOARD_DATA_DIR=~/.local/share/the-book-hoard-sam pnpm db:migrate
    ```

3. Copy your service file:

    ```bash
    sudo cp /etc/systemd/system/book-hoard.service /etc/systemd/system/book-hoard-sam.service
    ```

    The name has to start with `book-hoard-`, so updates can find it. In the copy, change the description, the Doppler config, and the port, and add the data folder:

    ```ini
    Description=The Book Hoard (Sam)
    Environment=BOOK_HOARD_DATA_DIR=/home/YOU/.local/share/the-book-hoard-sam
    ExecStart=/usr/bin/doppler run --config dev_sam -- /PATH/TO/node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3002
    ```

4. Start it:

    ```bash
    sudo systemctl daemon-reload && sudo systemctl enable --now book-hoard-sam
    ```

5. Follow [Add the login and the address](#add-the-login-and-the-address) again with their address, port 3002, and an Access application that allows only their email.

Their first sync starts when they open it. Nothing goes to Hardcover until they press **Start sending to Hardcover**.

## Your data

Everything lives outside the repo, in `~/.local/share/the-book-hoard`:

| Path | What it is |
|---|---|
| `book-hoard.db` | Your library. While the app runs, `-wal` and `-shm` files next to it can hold recent changes |
| `backups/` | A copy of your library from each day you used the app |
| `before-updates/` | On a server, a copy from just before each of the last 5 updates |
| `logs/` | Warnings and errors, kept for 14 days |

To keep it somewhere else, set one of these in your shell profile, not in Doppler. `pnpm db:migrate` doesn't run through Doppler, so it would use a different database than the app.

| Variable | Effect |
|---|---|
| `BOOK_HOARD_DATA_DIR` | Moves the whole folder |
| `DATABASE_PATH` | Moves only the database file |
| `BOOK_HOARD_BACKUP_DIR` | Moves only the daily backups |
| `XDG_DATA_HOME` | Replaces `~/.local/share` |

### Backups

The app saves a copy of your library once a day while you're using it, and keeps the 14 most recent in `backups/`. The Sync page shows when the last one was made.

The first copy of the day is made when the app starts, so what you add later that day is in the next one. For a copy right now, stop the app and copy the whole folder:

```bash
cp -R ~/.local/share/the-book-hoard ~/book-hoard-backup-$(date +%Y-%m-%d)
```

These copies are on the same computer as your library. To keep them somewhere safer, set `BOOK_HOARD_BACKUP_DIR` in your shell profile to a folder on another drive, or one that syncs to the cloud. On a Mac, this uses iCloud Drive:

```bash
export BOOK_HOARD_BACKUP_DIR="$HOME/Library/Mobile Documents/com~apple~CloudDocs/book-hoard-backups"
```

Only backups belong in a synced folder. The library itself can be damaged there while the app is running.

Hardcover isn't a full backup. Hidden books and lists, lists you made here, books kept here only, and imported read dates exist only in this folder.

### Restoring

Stop the app (on a server, `sudo systemctl stop book-hoard`). Move the current library aside, including the `-wal` and `-shm` files, which would damage the restored one:

```bash
mkdir ~/book-hoard-old && mv ~/.local/share/the-book-hoard/book-hoard.db* ~/book-hoard-old/
```

Copy a backup into its place, using the date you want:

```bash
cp ~/.local/share/the-book-hoard/backups/2026-01-31.db ~/.local/share/the-book-hoard/book-hoard.db
```

Run `pnpm db:migrate` before starting the app, in case the backup is older than the code.

## How sync works

A sync runs when you press **Sync now**, or when you open the app and the last good sync was over an hour ago. Each one brings Hardcover's changes in first, then sends yours.

- **Your unsent edits are safe.** A sync never replaces them with Hardcover's version.
- **Conflicts wait for you.** If you and Hardcover both changed the same thing, the Sync page shows both and you pick one.
- **Reviews and notes need approval.** They wait on the Sync page until you approve them.
- **Published reviews are deleted on Hardcover.** It doesn't let apps delete them. Delete one there and it goes away here after a sync.
- **Failed changes are kept.** After five tries, a change moves to "Couldn't send", where you can retry or discard it.
- **Large removals need a yes.** If at least five books, lists, or entries on one list, and more than a fifth of them, are missing from Hardcover, the sync stops and asks first.
- **One library, one account.** The first sync ties the library to your Hardcover account. With a key for a different account, syncing stops before anything changes.
- **Some things never leave.** Hiding a book or list only affects this app. Lists you made here and books marked "Here only" aren't sent either.

The Sync page also has a history of recent runs with error details.

## Development

Next.js, React, Tailwind CSS, SQLite, and Drizzle.

| Command | What it does |
|---|---|
| `pnpm test` | Runs the tests, with a temporary database and a fake Hardcover |
| `pnpm lint` | Runs ESLint |
| `pnpm typecheck` | Checks types. On a fresh clone, run `pnpm build` first to generate the route types |
| `pnpm db:generate` | Writes a migration after you change `src/db/schema.ts` |
| `pnpm db:studio` | Opens the database in a browser |

Where things are:

- `src/app`: pages and server actions
- `src/lib/sync`: pulling, sending, and conflicts
- `src/lib/hardcover`: the Hardcover API client
- `src/lib/import`: StoryGraph import
- `src/components/ui`: shared pieces like buttons, bands, and covers
- `tools/halftone`: the script that makes the art
- `docs/v1-spec.md`: the plan for v1

`main` only takes changes through pull requests.

### Design

Parchment, forest green, moss, and sand, with a little manuscript red. Colors and fonts are set in `src/app/globals.css`. Open `/pattern-lib` in the app to see every color, text style, and component. Add new ones there too.

Books with no cover get a medieval print instead. Each book always gets the same one.

### Art

The prints are engravings by Albrecht Dürer and Martin Schongauer. They're in the public domain, from [The Metropolitan Museum of Art](https://www.metmuseum.org/art/collection). A script turns them into dots and saves them in `public/art`. It needs [uv](https://docs.astral.sh/uv/):

```bash
uv run tools/halftone/halftone.py
```

It downloads the originals the first time. To change a crop or a size, edit the script, then update `src/lib/prints.ts` or `src/lib/cover-art.ts` to match.
