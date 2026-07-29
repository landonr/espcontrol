import type { DeviceApi } from "./device_api";

// The panel's own configuration API (components/espcontrol/config_api.h). It serves
// and accepts the same `espcontrol.backup` v2 envelope this page already reads and
// writes, so the browser needs no new format - only a different transport.
export const CONFIG_API_PATH = "/api/config";
export const CONFIG_API_IMPORT_PATH = "/api/config/import";

export interface ConfigImportResultEntry {
  readonly key?: string;
  readonly result?: string;
  readonly detail?: string;
}

// Shape of every /api/config/import response, success or failure. `message` carries
// an envelope-level refusal (wrong format, unsupported version) and is the browser's
// own wording verbatim; `results` carries per-key outcomes; `error` names the class
// of failure when neither applies.
export interface ConfigImportReport {
  readonly ok?: boolean;
  readonly error?: string;
  readonly message?: string;
  readonly warning?: string;
  readonly results?: readonly ConfigImportResultEntry[];
}

export type ConfigExportOutcome =
  | { readonly kind: "panel"; readonly json: string }
  | { readonly kind: "unavailable" };

export type ConfigImportOutcome =
  | { readonly kind: "applied"; readonly warning: string }
  | { readonly kind: "rejected"; readonly message: string }
  | { readonly kind: "unreachable"; readonly message: string };

export const IMPORT_UNREACHABLE_MESSAGE =
  "Import failed - could not reach the panel. Nothing was changed.";

// Per-key outcomes that are not failures. `not_present` is the load-bearing one: a
// full envelope always names entities that some panels do not have (screen rotation,
// alarm delay, voice services), and the firmware reports those rather than failing
// the import - so treating it as an error would make every import look broken.
const IMPORT_RESULTS_WITHOUT_FAILURE = ["ok", "unchanged", "not_present"];

// How many rejected keys to name before giving up. A banner has to stay readable,
// and an import that fails on 60 keys is not diagnosed by listing all 60.
const MAX_REPORTED_FAILURES = 3;

export function importFailureMessage(report: ConfigImportReport | null): string {
  const failures: string[] = [];
  for (const entry of report?.results || []) {
    if (failures.length >= MAX_REPORTED_FAILURES) break;
    if (!entry) continue;
    if (IMPORT_RESULTS_WITHOUT_FAILURE.indexOf(String(entry.result)) !== -1) continue;
    failures.push(`${entry.key} (${entry.result})`);
  }
  if (report?.message) return `Import rejected - ${report.message}`;
  if (failures.length) return `Import failed, nothing was applied - ${failures.join(", ")}`;
  if (report?.error) return `Import failed - the panel reported ${report.error}`;
  return "Import failed - the panel applied nothing";
}

// Reads the envelope the panel itself holds.
//
// Deliberately returns the response text rather than a parsed object: the file the
// user downloads should be the panel's own bytes, not a browser re-serialisation of
// them, so nothing in the round trip can quietly reorder or reformat it.
//
// "unavailable" is an expected outcome, not an error - older firmware has no config
// API, and the documentation preview has no device behind it at all. Callers fall
// back to the browser's snapshot.
export async function readPanelConfigJson(api: DeviceApi): Promise<ConfigExportOutcome> {
  const result = await api.request(CONFIG_API_PATH, { cache: "no-store" });
  if (!result.ok) return { kind: "unavailable" };
  try {
    const json = result.value.text ? await result.value.text() : "";
    return json ? { kind: "panel", json } : { kind: "unavailable" };
  } catch (_) {
    return { kind: "unavailable" };
  }
}

// Sends a whole configuration in one request.
//
// /api/config/import is atomic by default: it validates every key before writing
// any, so a rejected value cannot leave the panel half configured. It also commits
// to flash itself, so there is no separate apply step. That is the entire reason
// this path exists - the previous per-entity writes had neither property.
export async function importPanelConfig(
  api: DeviceApi,
  envelope: unknown,
): Promise<ConfigImportOutcome> {
  const result = await api.request(CONFIG_API_IMPORT_PATH, {
    method: "POST",
    // Required, not decorative: the firmware answers 415 to a POST that does not
    // declare JSON, because the web server only leaves the body unread in the
    // socket - where the handler can take it - for content types it does not itself
    // consume (web_server_idf.cpp, request_post_handler).
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(envelope),
  });
  // Anything that did not come back with a response at all. Tested by kind rather
  // than by `ok`, because a 400 still carries the report that says which key the
  // panel refused, and that is the whole point of reading the body below.
  if (result.kind !== "success" && result.kind !== "http-error") {
    return { kind: "unreachable", message: IMPORT_UNREACHABLE_MESSAGE };
  }
  let report: ConfigImportReport | null = null;
  try {
    report = (await result.value.json()) as ConfigImportReport;
  } catch (_) {
    report = null;
  }
  if (result.ok && report && report.ok) {
    return { kind: "applied", warning: report.warning ? String(report.warning) : "" };
  }
  return { kind: "rejected", message: importFailureMessage(report) };
}

export interface CardEnvelope {
  buttons?: readonly Record<string, unknown>[];
}

// Gives every card the encoded string the firmware imports from.
//
// The firmware reads cards from `raw` and reports - rather than guesses at - a card
// that has none, because rebuilding the string in C++ would mean porting
// serializeButtonConfig and its ~120 lines of per-type canonicalisation. An envelope
// the panel exported already carries `raw`; one this page builds does not, so it is
// attached here, by the same encoder the rest of the page saves cards with.
//
// `slot` and `raw` are written first so a hand-inspected envelope reads sensibly,
// and the parsed fields are kept alongside them: the firmware ignores them, but they
// are what makes an exported backup readable and diffable.
export function withSerializedCards<T extends CardEnvelope>(
  envelope: T,
  serializeCard: (card: Record<string, unknown>) => string,
): T & { buttons: Record<string, unknown>[] } {
  const buttons = (envelope.buttons || []).map((card, index) => {
    const withRaw: Record<string, unknown> = { slot: index + 1, raw: serializeCard(card) };
    for (const field in card) withRaw[field] = card[field];
    return withRaw;
  });
  return { ...envelope, buttons };
}
