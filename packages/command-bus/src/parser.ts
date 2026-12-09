/* SPDX-License-Identifier: GPL-3.0-only */

export interface ParsedGameCommand {
  readonly raw: string;
  readonly code: number;
  readonly codeStr: string;
  readonly payloadRaw: string;
  readonly payload: unknown;
  readonly timestamp: number;
}

export function parseGameCommand(rawCmd: string): ParsedGameCommand {
  const raw = String(rawCmd || '');
  const comma = raw.indexOf(',');
  const codeStr = (comma >= 0 ? raw.slice(0, comma) : raw).trim();
  const code = Number(codeStr);
  const payloadRaw = comma >= 0 ? raw.slice(comma + 1) : '';
  let payload: unknown = payloadRaw;
  if (payloadRaw) {
    try {
      payload = JSON.parse(payloadRaw);
    } catch {
      payload = payloadRaw;
    }
  }
  return {
    raw,
    code: Number.isFinite(code) ? code : -1,
    codeStr,
    payloadRaw,
    payload,
    timestamp: Date.now(),
  };
}
