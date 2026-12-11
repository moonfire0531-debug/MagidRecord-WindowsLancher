/* SPDX-License-Identifier: GPL-3.0-only */
import { getCommandBucket, VALID_COMMAND_BUCKETS } from './codes';

export interface ParsedGameCommand {
  /** Original raw message string (may include leading "game:") */
  readonly raw: string;
  /** Stripped body after removing optional "game:" prefix */
  readonly body: string;
  /** Parsed command code (integer, or -1 if invalid) */
  readonly code: number;
  /** Bucket = Math.trunc(code / 100) */
  readonly bucket: number;
  /** Whether bucket is registered in native mCommandMap (0,1,2,3,4,5,6,10) */
  readonly validBucket: boolean;
  /** Raw code token before first comma */
  readonly codeStr: string;
  /** Exact raw substring after the first comma (never split by ',') */
  readonly payloadRaw: string;
  /** JSON-parsed payload when valid JSON, otherwise payloadRaw */
  readonly payload: unknown;
  /** Whether payloadRaw was valid JSON */
  readonly payloadIsJson: boolean;
  /** True when emitted internally via createCommandMessage (e.g. Display* -> 430) */
  readonly internal: boolean;
  readonly timestamp: number;
}

/**
 * Parses a raw command frame (`"game:<code>,<payload>"` or `"<code>,<payload>"`)
 * strictly matching `web::CommandManager::executeCommand` (0xd09578):
 * 1. Strips leading `"game:"` if present (5 bytes).
 * 2. Splits on the FIRST comma `','` only.
 * 3. Parses integer code (`atoi` semantics) and computes `bucket = Math.trunc(code / 100)`.
 */
export function parseGameCommand(rawCmd: string, options?: { internal?: boolean }): ParsedGameCommand {
  const raw = String(rawCmd ?? '');
  const body = raw.startsWith('game:') ? raw.slice(5) : raw;
  const comma = body.indexOf(',');
  const codeStr = (comma >= 0 ? body.slice(0, comma) : body).trim();
  const parsedCode = /^[+-]?\d+/.exec(codeStr);
  const code = parsedCode ? Number.parseInt(parsedCode[0], 10) : -1;
  const bucket = code >= 0 ? getCommandBucket(code) : -1;
  const payloadRaw = comma >= 0 ? body.slice(comma + 1) : '';

  let payload: unknown = payloadRaw;
  let payloadIsJson = false;
  if (payloadRaw.length > 0) {
    try {
      payload = JSON.parse(payloadRaw);
      payloadIsJson = true;
    } catch {
      payload = payloadRaw;
      payloadIsJson = false;
    }
  }

  return {
    raw,
    body,
    code,
    bucket,
    validBucket: VALID_COMMAND_BUCKETS.has(bucket),
    codeStr,
    payloadRaw,
    payload,
    payloadIsJson,
    internal: Boolean(options?.internal),
    timestamp: Date.now(),
  };
}

/**
 * Formats an internal command message matching `web::CommandManager::createCommandMessage`.
 */
export function formatGameCommand(code: number, payload?: unknown): string {
  if (payload === undefined || payload === null || payload === '') {
    return `game:${code}`;
  }
  const str = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return `game:${code},${str}`;
}
