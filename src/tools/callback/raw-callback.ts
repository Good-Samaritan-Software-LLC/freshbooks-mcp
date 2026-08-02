/**
 * Raw events-API helpers shared by the callback tools.
 *
 * Every callback tool bypasses the SDK's `callbacks.*` methods and talks to
 * the events API directly, for two live-confirmed reasons:
 *
 * 1. The SDK's transformCallbackResponse already unwraps
 *    `response.result.callback` and returns the callback object itself. The
 *    original tools then re-extracted `.callback` from that, yielding
 *    `undefined` — which the hosted server serialized into an MCP content
 *    block with no `text` field (a protocol violation on every single/create/
 *    update/resend call, live-reproduced 2026-08-02).
 * 2. The SDK runs `updated_at` through strict luxon parsing; one webhook with
 *    an unparseable timestamp throws "Invalid time value" (#70). callback_list
 *    was already converted to raw fetch for this — the rest of the family now
 *    uses the same guard.
 */

/** Wire shape of a callback from the events API (snake_case). */
interface RawApiCallback {
  callbackid: number;
  event: string;
  uri: string;
  verified: boolean;
  created_at?: string;
  updated_at?: string;
}

/** Tool-facing callback shape (matches CallbackSchema). */
export interface MappedCallback {
  id: number;
  event: string;
  uri: string;
  verified: boolean;
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
}

/**
 * Convert a FreshBooks date string to ISO 8601, or pass it through unchanged if
 * it cannot be parsed. Never throws — this is the guard that prevents one bad
 * `updated_at` from crashing a callback tool (#70).
 *
 * FreshBooks events API emits SQL-style "YYYY-MM-DD HH:mm:ss" (UTC). We treat a
 * bare SQL timestamp as UTC by appending "Z" before parsing.
 */
export function safeIsoDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') {
    return undefined;
  }

  // Normalize "YYYY-MM-DD HH:mm:ss" → "YYYY-MM-DDTHH:mm:ssZ" for Date parsing.
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(' ', 'T')}Z`
    : value;

  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    // Unparseable — return the original string rather than crashing.
    return value;
  }

  return parsed.toISOString();
}

/** Map a raw events-API callback to the tool output shape. */
export function mapRawCallback(cb: RawApiCallback): MappedCallback {
  return {
    id: cb.callbackid,
    event: cb.event,
    uri: cb.uri,
    verified: cb.verified,
    createdAt: safeIsoDate(cb.created_at),
    updatedAt: safeIsoDate(cb.updated_at),
  };
}

/**
 * Pull the single callback object out of a raw events-API response
 * (`{ response: { result: { callback: {...} } } }`). Throws if the response
 * doesn't carry one — better a clear error than an undefined tool result.
 */
export function extractRawCallback(data: unknown, operation: string): RawApiCallback {
  const callback = (data as { response?: { result?: { callback?: RawApiCallback } } })
    ?.response?.result?.callback;
  if (!callback) {
    throw new Error(`${operation}: events API response did not contain a callback object`);
  }
  return callback;
}
