# Web Configurator

The web configurator is the browser setup page loaded from a device's web
server. It is written in TypeScript and bundled into a single
`www.js` file per supported device.

## Source Layout

| Path | Purpose |
|---|---|
| `src/webserver/entry.ts` | Composition root. It installs application modules and card registrations in one deliberate order. |
| `src/webserver/application/` | Shared state, rendering, API, backup, settings, preview, and codec modules. Each file exports an explicit installer. |
| `src/webserver/cards/` | Card-specific settings panels and previews. Each file exports an explicit registration function. |
| `src/webserver/model/*.ts` | Typed model sources. |
| `src/webserver/state/*.ts` | Typed device configuration, application state factory, event aliases, and event parsing. |
| `src/webserver/api/*.ts` | Injectable HTTP transport, ordered POST queue, typed request results, and failure classification. |
| `src/webserver/generated/*.ts` | Typed card metadata, entity catalogue, and icon data generated from their shared sources. |
| `src/webserver/testing/*.ts` | Browser test hooks, included only in test bundles. |
| `docs/public/webserver/<slug>/www.js` | Generated per-device bundles used for bundled firmware and hosted compatibility. |

`entry.ts` imports every application installer and card registration directly.
The visible call order is the runtime order; the build does not discover files,
sort filenames, concatenate source, or depend on import side effects.
All TypeScript and generated data are imported directly by the bundle build.
The application exposes one mutable state instance created by
`createInitialState(deviceConfig)`; tests create isolated instances from the
same factory.
Controllers keep responsibility for banners, reconnect scheduling, and UI
locking; the typed device API owns transport, fallback attempts, throttling,
keepalive requests, and JSON decoding.

## Build

```bash
python3 scripts/build.py www
```

That command writes `docs/public/webserver/<slug>/www.js` for each supported
device. Commit those generated bundles when web behavior changes.

The configurator page itself is served by the device. New build entry points in
`builds/*.yaml` bundle the matching JavaScript with `web_server.js_include`, so
a flashed branch uses that branch's setup UI. The generated files are still
published for older firmware that loads the hosted GitHub Pages copy:

```text
https://jtenniswood.github.io/espcontrol/webserver/<slug>/www.js
```

The fallback hosted bundle URL is set as `js_url` in
`common/device/core_infra.yaml`. Keep that path stable for older installed
firmware and imported configs.

## Device API Shape

The setup page reads and writes ESPHome web server entities exposed by the
device. Button configuration is saved in text entities such as:

```text
Button 1 Config
Button 2 Config
...
```

The setup page serializes card settings to a compact string. Firmware parses the
same string on-device. Keep `src/webserver/application/config_codec.ts` and
`components/espcontrol/button_grid_config.h` in sync.

To inspect what the device actually stored, read the matching ESPHome web server
entity:

```bash
curl -s "http://<device-ip>/text/Button%201%20Config?detail=all"
curl -s "http://<device-ip>/text/Button%20On%20Color?detail=all"
```

The setup page writes to these same text/select/number/switch entities, so the
REST response shows the exact compact string firmware will parse.

## Backup Export and Import

The Backup card's two buttons do not go through per-entity writes. Both use the
panel's config API (`docs/reference/config-api.md`), through
`src/webserver/api/config_api.ts`:

| Button | Request |
|---|---|
| Export | `GET /api/config` |
| Import | `POST /api/config/import` |

Three invariants here are load-bearing. Changing any of them silently breaks
restores rather than failing loudly, so each has a test that bites.

**One request, not sixty.** Import applies the planned values to page state and
then sends a single envelope. `/api/config/import` validates every key before
writing any, so a value the panel refuses cannot leave it half configured — which
is exactly what the old per-entity path did, with no way to tell. Nothing else may
write to the panel during an import.

**Cards need `raw`.** The firmware imports cards from the encoded string and
reports, rather than guesses at, a card that has none: rebuilding one in C++ would
mean porting `serializeButtonConfig`. `withSerializedCards()` attaches it, using
the same encoder the rest of the page saves cards with.

**Version 1 handling stays in the browser.** Fitting an old layout onto the
current grid is eighty lines of `planBackupButtonLayout`, and the firmware refuses
version 1 envelopes rather than duplicate it. A version 1 file must therefore
reach the panel already migrated to version 2.

**A rejected import reloads the page.** After a refusal the page is showing values
the panel does not have. State is only rebuilt from the device on load, so the
reload is what stops the page lying about what is saved.

Export reads the panel's own copy rather than rebuilding the envelope from page
state, so the downloaded file carries the `raw` string actually stored for every
card and cannot disagree with what is saved. It falls back to the page's snapshot
with a warning banner when there is no config API to read — older firmware, or the
documentation preview, which has no device behind it.

Coverage lives in two places. `tests/web/config_api.test.ts` covers the transport
against a stubbed `FetchLike` with no browser: one request per operation, the
`Content-Type` the firmware requires, verbatim export bytes, `slot`/`raw` on every
card, and each failure shape the panel can return. `scripts/check_web_browser_smoke.js`
drives the real buttons against a stubbed `/api/config`, and asserts the download
is the panel's bytes, that an import posts once and nothing else, that a version 1
file arrives as version 2, and that a rejection names the refused key and reloads.

## Adding a Card Settings UI

For a card type named `example`, create or update:

```text
src/webserver/cards/example.ts
```

The usual registration shape is:

```js
export function registerExampleCardTypes(): void {
  registerButtonType("example", {
    label: function () { return cardContractCardLabel("example"); },
    defaultConfig: function () { return cardContractDefaultConfig("example"); },
    renderPreview: function (b, helpers) { /* return preview pieces */ },
    renderSettings: function (panel, b, helpers) { /* add form fields */ },
    onSelect: function (b) { /* initialize fields */ },
  });
}
```

Prefer contract helpers for labels, defaults, picker behavior, and visibility so
the setup page stays aligned with firmware metadata. Import and call the new
registration function in the deliberate card order in `entry.ts`.

## Preview and Persistence Rules

- Update the draft object first.
- Use the existing helper save functions where available.
- Schedule a preview refresh after changing fields that affect the tile.
- Keep option-backed fields in the `options` string, not as new top-level fields,
  unless the saved config format intentionally changes.
- Confirm reload behavior. If the setting saves but vanishes after reload, check
  option preservation in `config_codec.js`.

## Local Testing

Run the lightweight web checks:

```bash
npm run check:web-smoke
npm run check:web-browser-smoke
```

For full product-facing changes:

```bash
npm run check:product
```

To test on a physical display, rebuild `www.js`, serve it locally, and override
the device `web_server.js_url` in a local `dev.yaml`.

Typical physical-device loop:

1. Rebuild the bundle:

```bash
python3 scripts/build.py www
```

2. Serve the generated device bundle from the development machine:

```bash
python3 -m http.server 8080 --directory docs/public/webserver/<slug>
```

3. Override `js_url` in the device's local `dev.yaml`:

```yaml
web_server:
  js_url: "http://<your-computer-ip>:8080/www.js"
```

4. Open `http://<device-ip>/` in a browser and hard reload after each rebuild.

Browsers cache `www.js` aggressively. Use Cmd/Ctrl+Shift+R after rebuilding or
the page may keep running the previous bundle.
