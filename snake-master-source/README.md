# Snake Master

Snake Master is a source project for:

- An Android app with a playable Snake game and six-digit pairing code.
- A Chrome page that views a phone screen after pairing.
- An admin portal for device names, registration dates, per-device block controls, active codes, and country restrictions.

Screen capture is not hidden: the phone user must tap **Start screen sharing**, accept Android's system prompt, and can stop sharing in the app or its ongoing notification. A pairing code alone never starts capture.

## What you need

- Node.js 18 or newer.
- Android Studio (or a compatible Android SDK and JDK 17) to build the Android app.
- A public server with a domain and HTTPS/WSS for use over the internet. This project does not include hosting.

The Android project compiles with API 35, targets API 34, and requires Android Gradle Plugin 8.7.3. On a 4 GB RAM laptop, close other memory-heavy apps while Android Studio builds.

## Run the web service locally

### Without opening PowerShell on Windows

1. Double-click `Configure Snake Master.cmd` once and choose an admin password with at least 16 characters. This writes it to `.env`, which is excluded from the downloadable source archive and Git.
2. Double-click `Start Snake Master.vbs`. It starts the Node service in the background and opens the admin page in Chrome.
3. Keep using `http://127.0.0.1:8787/admin` and `http://127.0.0.1:8787/` in Chrome. You can close the launcher window; the service keeps running in the background until Windows shuts down or the Node process is stopped.
4. On another day or after restarting Windows, double-click `Start Snake Master.vbs` again. It checks whether the server is already running and avoids starting a duplicate.

The `.env` file contains the admin password in plain text. Keep this folder private and do not share the `.env` file. The background service listens on this laptop only (`127.0.0.1`).

### From a terminal

```powershell
npm install
$env:ADMIN_PASSWORD = "replace-with-a-long-unique-password"
$env:HOST = "127.0.0.1"
$env:PORT = "8787"
npm start
```

Open `http://127.0.0.1:8787` for the viewer and `http://127.0.0.1:8787/admin` for the admin portal. Local HTTP is only for development; the Android app requires an HTTPS/WSS server address. The admin password must be at least 16 characters. Persistent device records and country settings are stored under `data\state.json`; device secrets are stored as hashes.

## Internet deployment

1. Deploy Node.js 18+ on a server with a stable domain.
2. Put a TLS reverse proxy (for example, Caddy or Nginx) in front of the service and enable WebSocket upgrade support. Forward `/ws` to the Node process and keep HTTPS enabled for the pages and WSS for the stream.
3. Keep the Node port private so clients cannot bypass the proxy. Set `HOST=0.0.0.0` when the proxy is on a different machine/container, `NODE_ENV=production`, `ADMIN_PASSWORD` to a unique secret of at least 16 characters, and a persistent `DATA_DIR`.
4. Configure the reverse proxy to **overwrite** a country header with its own country lookup. Set `COUNTRY_HEADER` to that header and `TRUSTED_PROXY_IPS` to the exact IP address(es) from which Node receives proxy connections. With any blocked country configured, connections with missing or untrusted country metadata are rejected. Do not trust a client-supplied country header.
5. Visit `/admin`, sign in, and use the per-device Block control or add blocked ISO 3166-1 alpha-2 country codes (for example, `US, GB`). Country blocking applies to phone and viewer WebSocket connections; it does not determine a device's exact physical location.
6. On the phone, install the Android build, enter the HTTPS base URL of this service, and wait for the six-digit code. Enter that code in the laptop viewer. The phone owner must still approve Android screen capture and tap Start.

The service has no default admin password, external GeoIP dependency, or built-in public hosting. Protect server access and backups; the admin portal exposes active pairing codes to signed-in administrators.

## Build the Android app

1. Open the `android` folder in Android Studio and allow Gradle sync to install the configured Android build dependencies.
2. Connect an Android phone with developer mode enabled, or create an Android emulator. A phone is needed for practical screen-capture testing.
3. Build and install the `app` run configuration. On first launch, enter the HTTPS URL. The device name comes from the Android manufacturer and model.
4. The app creates its six-digit code after it connects to the server. In the laptop viewer, enter the code. On the phone, tap Start and accept the system screen-capture prompt.
5. Stop sharing using the app button or the persistent notification action. Codes expire after five minutes, are single-use, and are refreshed after a viewer disconnects.

The Android project files are source only; no APK is included.

## Checks

Run the Node.js service tests with:

```powershell
npm test
```

The tests cover protected admin access, device registration and pairing, live frame relay, and country metadata enforcement. Android compilation requires the Android SDK/JDK noted above.
