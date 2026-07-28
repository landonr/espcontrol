# Web Configurator

The web configurator is the browser setup page loaded from a device's web
server. It is written as plain JavaScript modules and bundled into a single
`www.js` file per supported device.

## Source Layout

| Path | Purpose |
|---|---|
| `src/webserver/entry.js` | Bundle entry point. |
| `src/webserver/modules/` | Shared state, rendering, API, backup, settings, preview, and codec logic. |
| `src/webserver/types/` | Card-specific settings panels and previews. |
| `src/webserver/model/*.ts` | Typed model sources. |
| `src/webserver/modules/model_generated.js` | Generated web model output. |
| `scripts/web_modules.json` | Explicit order for shared modules. |
| `docs/public/webserver/<slug>/www.js` | Generated per-device bundles served in production. |

Files in `src/webserver/types/` are discovered by the build. Shared files in
`src/webserver/modules/` must be listed in `scripts/web_modules.json`.

## Build

```bash
python3 scripts/build.py www
```

That command writes `docs/public/webserver/<slug>/www.js` for each supported
device. Commit those generated bundles when web behavior changes.

The configurator page itself is served by the device, but in production the
JavaScript bundle is fetched from GitHub Pages:

```text
https://jtenniswood.github.io/espcontrol/webserver/<slug>/www.js
```

The default bundle URL is set as `js_url` in `common/device/core_infra.yaml`.

## Device API Shape

The setup page reads and writes ESPHome web server entities exposed by the
device. Button configuration is saved in text entities such as:

```text
Button 1 Config
Button 2 Config
...
```

The setup page serializes card settings to a compact string. Firmware parses the
same string on-device. Keep `src/webserver/modules/config_codec.js` and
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

The Backup card's two buttons do not use the per-entity REST API. Both go through
the device's [config API](../docs/reference/config-api.md):

- **Export** issues one `GET /api/config` and downloads the panel's bytes
  unchanged. The device's envelope carries the `raw` string it actually stores for
  each card, so a restore is byte-exact instead of re-encoded, and the file cannot
  disagree with what is saved. If the request fails - older firmware, or the docs
  preview with no device behind it - the page falls back to
  `backupEnvelopeFromState()` and warns that the file came from the browser.
- **Import** plans the file in the browser, applies the planned values to page
  state, then sends one atomic `POST /api/config/import`. Cards are given their
  `raw` string on the way out, because a browser-built envelope has none and the
  firmware imports cards from `raw`.

Three things here are load-bearing:

**One request, not sixty.** Import used to write each entity individually, so a
value the panel rejected part way through left it half-configured with no way to
tell. `/api/config/import` validates everything first and applies nothing if any
value fails. Anything that reintroduces a per-entity write during import takes that
guarantee away.

**Version 1 handling stays in the browser.** The firmware refuses v1 envelopes
outright, so `planBackupImport` and the v1 migration must keep running here and the
request must always be v2. Fitting an old layout onto the current grid is the
browser's job; duplicating it in C++ would be a good way to get it subtly wrong.

**A rejected import reloads the page.** The page is left showing values the panel
refused, so `backupApplyToPanel` names the rejected keys and reloads, rebuilding
state from the device.

`check_web_browser_smoke.js` stubs the config API and asserts all of it: that
export reads the endpoint and downloads its bytes verbatim, that the fallback
warns, that an import sends exactly one request whose envelope is v2 with a `raw`
string per card, that a v1 file is still migrated, and that a rejected import names
the keys and reloads.

## Adding a Card Settings UI

For a card type named `example`, create or update:

```text
src/webserver/types/example.js
```

The usual registration shape is:

```js
registerButtonType("example", {
  label: function () { return cardContractCardLabel("example"); },
  defaultConfig: function () { return cardContractDefaultConfig("example"); },
  renderPreview: function (b, helpers) { /* return preview pieces */ },
  renderSettings: function (panel, b, helpers) { /* add form fields */ },
  onSelect: function (b) { /* initialize fields */ },
});
```

Prefer contract helpers for labels, defaults, picker behavior, and visibility so
the setup page stays aligned with firmware metadata.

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
