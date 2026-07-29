import { createDeviceApi, type FetchLike, type FetchRequestInit, type FetchResponseLike } from "../../src/webserver/api/device_api";
import {
  CONFIG_API_IMPORT_PATH,
  CONFIG_API_PATH,
  IMPORT_UNREACHABLE_MESSAGE,
  importFailureMessage,
  importPanelConfig,
  readPanelConfigJson,
  withSerializedCards,
} from "../../src/webserver/api/config_api";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function equal<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${String(expected)}, received ${String(actual)}`);
}

interface RecordedCall {
  readonly url: string;
  readonly init?: FetchRequestInit;
}

function jsonResponse(status: number, body: unknown): FetchResponseLike {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(text),
    text: async () => text,
  };
}

function harness(handler: (url: string, init?: FetchRequestInit) => FetchResponseLike | Error) {
  const calls: RecordedCall[] = [];
  const fetchLike: FetchLike = async (url, init) => {
    calls.push({ url, ...(init ? { init } : {}) });
    const next = handler(url, init);
    if (next instanceof Error) throw next;
    return next;
  };
  return { calls, api: createDeviceApi(fetchLike, async () => {}) };
}

// The exact bytes the panel would serve. Kept as text rather than an object so the
// export assertions can prove the download is the panel's own serialisation and not
// a re-encoding of a parsed copy.
const PANEL_ENVELOPE_JSON = '{\n  "version": 2,\n  "format": "espcontrol.backup",\n  "buttons": [\n    {"slot": 1, "raw": "~light.lamp,Lamp"}\n  ]\n}';

async function runExportTests(): Promise<void> {
  const served = harness(() => jsonResponse(200, PANEL_ENVELOPE_JSON));
  const exported = await readPanelConfigJson(served.api);
  equal(exported.kind, "panel", "export reads the panel's envelope when the config API answers");
  assert(exported.kind === "panel", "export outcome carries the envelope");
  equal(exported.json, PANEL_ENVELOPE_JSON, "export returns the panel's bytes verbatim, not a re-serialisation");
  equal(served.calls.length, 1, "export makes exactly one request");
  equal(served.calls[0]?.url, CONFIG_API_PATH, "export reads GET /api/config");
  equal(served.calls[0]?.init?.method, undefined, "export uses GET, not POST");
  equal(served.calls[0]?.init?.cache, "no-store", "export bypasses the browser cache so it cannot serve a stale envelope");

  // Older firmware has no config API and the documentation preview has no device at
  // all, so every one of these has to read as "fall back", never as an error.
  equal((await readPanelConfigJson(harness(() => jsonResponse(404, {})).api)).kind, "unavailable",
    "export falls back when the panel has no config API");
  equal((await readPanelConfigJson(harness(() => new Error("offline")).api)).kind, "unavailable",
    "export falls back when the panel cannot be reached");
  equal((await readPanelConfigJson(harness(() => jsonResponse(200, "")).api)).kind, "unavailable",
    "export falls back rather than downloading an empty file");
  const unreadable: FetchResponseLike = {
    ok: true,
    status: 200,
    json: async () => ({}),
    text: async () => { throw new Error("stream closed"); },
  };
  equal((await readPanelConfigJson(harness(() => unreadable).api)).kind, "unavailable",
    "export falls back when the response body cannot be read");
}

async function runImportTests(): Promise<void> {
  const envelope = { version: 2, format: "espcontrol.backup", settings: { timezone: "UTC" } };
  const accepted = harness(() => jsonResponse(200, { ok: true, applied: 64, failed: 0 }));
  const applied = await importPanelConfig(accepted.api, envelope);
  equal(applied.kind, "applied", "an accepted envelope reports success");
  equal(accepted.calls.length, 1, "import sends exactly one request - the whole point of the endpoint");
  equal(accepted.calls[0]?.url, CONFIG_API_IMPORT_PATH, "import posts to /api/config/import");
  equal(accepted.calls[0]?.init?.method, "POST", "import uses POST");
  equal(accepted.calls[0]?.init?.headers?.["Content-Type"], "application/json",
    "import declares JSON, without which the firmware answers 415");
  equal(accepted.calls[0]?.init?.body, JSON.stringify(envelope), "import sends the envelope as its body");

  const warned = harness(() => jsonResponse(200, { ok: true, warning: "2 card(s) outside this device's 6 slots were skipped" }));
  const withWarning = await importPanelConfig(warned.api, envelope);
  assert(withWarning.kind === "applied", "a warned import still succeeds");
  equal(withWarning.warning, "2 card(s) outside this device's 6 slots were skipped",
    "the panel's warning reaches the user unchanged");
  const quiet = await importPanelConfig(harness(() => jsonResponse(200, { ok: true })).api, envelope);
  assert(quiet.kind === "applied", "an import with nothing to warn about still succeeds");
  equal(quiet.warning, "", "no warning means no banner");

  // Atomic abort: the panel wrote nothing, and the message has to name what it
  // refused or the user has no way to fix the file.
  const rejected = await importPanelConfig(harness(() => jsonResponse(400, {
    ok: false,
    error: "validation_failed",
    results: [
      { key: "settings.language", result: "ok" },
      { key: "settings.timezone", result: "rejected", detail: "not an option" },
      { key: "screen.brightness_day", result: "unchanged" },
      { key: "settings.screen_rotation", result: "not_present" },
      { key: "buttons[3]", result: "too_long" },
    ],
  })).api, envelope);
  assert(rejected.kind === "rejected", "a refused envelope reports rejection");
  equal(rejected.message, "Import failed, nothing was applied - settings.timezone (rejected), buttons[3] (too_long)",
    "the rejection names the refused keys and nothing else");

  // not_present is not a failure. A full envelope always names entities some panels
  // do not have, so counting them would make every import on a smaller panel look
  // broken.
  const partialPanel = await importPanelConfig(harness(() => jsonResponse(200, {
    ok: true,
    results: [
      { key: "settings.screen_rotation", result: "not_present" },
      { key: "settings.voice_services", result: "not_present" },
    ],
  })).api, envelope);
  equal(partialPanel.kind, "applied", "entities this panel does not have do not fail the import");

  const envelopeRefused = await importPanelConfig(harness(() => jsonResponse(400, {
    ok: false,
    error: "invalid_envelope",
    message: "Backup was created by a newer version of EspControl",
  })).api, envelope);
  assert(envelopeRefused.kind === "rejected", "an invalid envelope reports rejection");
  equal(envelopeRefused.message, "Import rejected - Backup was created by a newer version of EspControl",
    "an envelope-level refusal surfaces the panel's message verbatim");

  const tooLarge = await importPanelConfig(harness(() => jsonResponse(413, { ok: false, error: "body_too_large" })).api, envelope);
  assert(tooLarge.kind === "rejected", "an oversized body reports rejection");
  equal(tooLarge.message, "Import failed - the panel reported body_too_large",
    "a failure with no per-key detail still names its cause");

  const unparseable = await importPanelConfig(harness(() => ({
    ok: false,
    status: 500,
    json: async () => { throw new Error("not json"); },
  })).api, envelope);
  assert(unparseable.kind === "rejected", "an unreadable failure response still reports rejection");
  equal(unparseable.message, "Import failed - the panel applied nothing",
    "a response with no readable report does not claim success");

  const offline = await importPanelConfig(harness(() => new Error("offline")).api, envelope);
  assert(offline.kind === "unreachable", "an unreachable panel is distinguishable from a rejection");
  equal(offline.message, IMPORT_UNREACHABLE_MESSAGE, "the unreachable message states that nothing changed");

  equal(importFailureMessage(null), "Import failed - the panel applied nothing",
    "a missing report still produces a message");
  const manyFailures = importFailureMessage({
    ok: false,
    results: [1, 2, 3, 4, 5].map((slot) => ({ key: `buttons[${slot}]`, result: "too_long" })),
  });
  equal(manyFailures, "Import failed, nothing was applied - buttons[1] (too_long), buttons[2] (too_long), buttons[3] (too_long)",
    "a broadly broken file names the first few keys rather than all of them");
}

function runCardSerializationTests(): void {
  const withRaw = withSerializedCards(
    { buttons: [{ entity: "light.lamp", label: "Lamp" }, { entity: "scene.movie", label: "Movie" }] },
    (card) => `~${String(card.entity)},${String(card.label)}`,
  );
  equal(withRaw.buttons?.length, 2, "every card is carried through");
  // The firmware imports cards from `raw` and refuses to guess at a card that has
  // none, so a browser-built envelope without these two fields imports nothing.
  equal(withRaw.buttons?.[0]?.slot, 1, "cards declare their slot");
  equal(withRaw.buttons?.[1]?.slot, 2, "slots follow array position");
  equal(withRaw.buttons?.[0]?.raw, "~light.lamp,Lamp", "cards carry the string the firmware imports from");
  equal(withRaw.buttons?.[1]?.entity, "scene.movie", "the parsed fields are kept alongside raw");
  equal(Object.keys(withRaw.buttons?.[0] || {}).join(","), "slot,raw,entity,label",
    "slot and raw lead, so a hand-inspected envelope reads sensibly");
  equal(withSerializedCards({}, () => "").buttons?.length, 0, "an envelope with no cards is handled");
}

export async function runConfigApiTests(): Promise<void> {
  await runExportTests();
  await runImportTests();
  runCardSerializationTests();
}
