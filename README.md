# DHM.fm

Days, hours, minutes. A self-hosted Spotify listening tracker: run your own copy on your own server, import your Spotify history once, and keep accurate listening time from then on.

It checks what you're playing every few seconds and adds up the time you actually listened, per song, artist and album. Each copy is for one person. Nothing personal is stored in this repo: your keys go in `.env`, and your listening data stays in a database file on your server.

**Status:** tracking, importing and all the pages work. Installing it as an app on your phone isn't built yet; until then, open it in your phone's browser. The design is in [PLAN.md](PLAN.md).

## What you'll need

- Spotify Premium. Spotify requires it for the developer app you'll create.
- A Linux machine that's always on, with Git, [Docker](https://docs.docker.com/engine/install/) and its Compose plugin
- [Tailscale](https://tailscale.com/download) on that machine and on every device you want to open DHM.fm from

> **Keep it private.** DHM.fm has no password. Anyone who can open the page can see your listening and change your data. Don't forward a port to it, and don't use Tailscale Funnel, which puts it on the public internet.

## Setup

### 1. Give it an address

On the server:

```sh
sudo tailscale serve --bg --https=8443 http://127.0.0.1:8787
```

This prints your address, like `https://your-server.your-tailnet.ts.net:8443/`. The page won't load until step 4.

If HTTPS isn't turned on for your Tailscale network, the command gives you a link to turn it on. Doing that lists your machine's name in a public certificate log, so rename the machine first if its name is private.

### 2. Create your Spotify app

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and choose **Create app**.
2. Enter any name and description.
3. For **Redirect URI**, enter your address with `/callback` on the end: `https://your-server.your-tailnet.ts.net:8443/callback`
4. If it asks which APIs you'll use, choose **Web API**.
5. Accept the terms and choose **Save**.
6. Keep the **Client ID** and the **Client Secret** (behind **View client secret**) open for the next step.

### 3. Download DHM.fm and fill in your settings

```sh
git clone https://github.com/Edward358-AI/DHM.fm.git
cd DHM.fm
cp .env.example .env
chmod 600 .env
nano .env
```

| Setting | What to enter |
|---|---|
| `SPOTIFY_CLIENT_ID` | The Client ID from step 2 |
| `SPOTIFY_CLIENT_SECRET` | The Client Secret from step 2. Never share it or commit it. |
| `SPOTIFY_REDIRECT_URI` | Exactly what you entered in step 2, including `/callback` |
| `TZ` | Your [time zone name](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones), like `America/New_York`. It decides when a new day starts. |
| `HOST_PORT` | Leave it at `8787`, unless something else on the server uses that port. If you change it, use the new port in step 1 too. |

### 4. Start it

```sh
docker compose up -d --build
```

It starts again by itself after a reboot.

### 5. Connect Spotify

Open your address on a device with Tailscale on, choose **Connect Spotify** and log in. Play a song, and it should show up within a few seconds. DHM.fm is counting from here on.

The first account to connect owns this copy. Other accounts can't log in to it.

### 6. Import your history

1. On Spotify's [Account privacy](https://www.spotify.com/account/privacy/) page, find **Download your data** and request **Extended streaming history**. The other packages, like Account data, won't work.
2. Confirm the request if Spotify emails you about it. Spotify says it can take up to 30 days, but it's often a few days.
3. When the download arrives, open **Data** in DHM.fm and drop the `.zip` in. It shows what it will add before you confirm.

One import is enough. You can import a newer export any time: plays you already have aren't added twice, and where the export covers days DHM.fm tracked live, Spotify's version replaces the live one. The **Accuracy** page then shows how close the live tracking was.

## Updating

```sh
cd DHM.fm
git pull
docker compose up -d --build
```

## Backing up

Everything is in the `data` folder, including your Spotify login, so keep copies private. Stop DHM.fm while you copy it:

```sh
docker compose stop
sudo cp -a data ~/dhm-backup-$(date +%F)
docker compose start
```

To restore, stop it, replace `data` with the copy, and start it again.

## If something goes wrong

| Problem | What to do |
|---|---|
| Spotify says the redirect URI is invalid | `SPOTIFY_REDIRECT_URI` and the one in your Spotify app must match exactly, including `https`, the port and `/callback`. The Connect page shows the one in use. |
| "Spotify refused the login" | Check the Client ID and Client Secret in `.env`. |
| You changed `.env` and nothing happened | Run `docker compose up -d`. |
| The page doesn't open | Check that Tailscale is on for the device you're using, then that `docker compose ps` shows `dhm` as running. |
| It keeps restarting, or anything else | `docker compose logs dhm` shows what happened. |

## Trying it without Spotify

`npm run demo` runs the real app on made-up data. It needs Node 24 or newer:

```sh
npm install
npm run demo
```

Then open http://127.0.0.1:8787.

## License

[MIT](LICENSE). The Barlow fonts in `public/fonts` have their own license, the [SIL Open Font License](public/fonts/OFL.txt).
