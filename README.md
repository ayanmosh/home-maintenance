# Home Maintenance — Home Assistant Ledger

A custom Home Maintenance tracker designed as a frontend UI backed by a Home Assistant To-do list entity (`todo.home_maintenance`), with `localStorage` offline caching and automatic recurring `due_date` advancement so Home Assistant automations keep firing.

## Easiest Install on Home Assistant

### Option A — One-line command (Terminal & SSH add-on)

Open the **Terminal & SSH** add-on in Home Assistant and paste:

```bash
rm -rf /tmp/home-maintenance && git clone --depth 1 https://github.com/ayanmosh/home-maintenance.git /tmp/home-maintenance && mkdir -p /config/www/home-maintenance && cp -r /tmp/home-maintenance/dist/* /config/www/home-maintenance/ && rm -rf /tmp/home-maintenance
```

### Option B — Download ZIP (File Editor / Samba)

1. Click **Code → Download ZIP** on GitHub and unzip it.
2. Copy the files inside `dist/` (`index.html`, `favicon.svg`, and the `assets/` folder) into `/config/www/home-maintenance/` on Home Assistant.

### Add to Your Dashboard

1. Make sure you have a Local To-do list named **Home Maintenance** (`todo.home_maintenance`) under **Settings → Devices & Services → Local To-do**.
2. Open any Home Assistant dashboard → **Edit Dashboard (pencil icon)** → **+ Add Card** → search **Webpage**.
3. Set **URL** to `/local/home-maintenance/index.html` and click **Save** (if you just created `/config/www/` for the first time, restart Home Assistant once so `/local/` is mounted).
4. Inside the card, click **Settings** → **Use Origin** → paste a **Long-Lived Access Token** (from your HA Profile → Security) → **Test Connection** → **Save & Sync**.

## Environment Variables (Optional)

You can also pre-configure connection defaults at build time using `.env` (see `.env.example`):

- `VITE_HA_URL` (e.g. `http://homeassistant.local:8123`)
- `VITE_HA_TOKEN` (Home Assistant Long-Lived Access Token)
- `VITE_HA_ENTITY` (defaults to `todo.home_maintenance`)

Settings saved in the in-app **Settings** modal (`localStorage`) override `.env` defaults.

## Local Development

```bash
npm install
npm run dev
npm test
npm run build
```
