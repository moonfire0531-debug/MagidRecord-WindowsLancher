/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Complete TypeScript port of `magia-native/src/ArchiveCaption.h` (`MAGIA_ARCHIVE_CAPTION_WRAP_V1`).
 * Implements CJK kinsoku (line-start/line-end punctuation avoidance), unbroken Latin/number tokens,
 * unbroken em-dash pairs (`——`), bounded dynamic programming (`measuredWrap`), fast binary-search
 * runtime wrap (`runtimeWrap`), and compact panel caption layout (`voicePanel`).
 * Removes the legacy 3-line truncation limit so arbitrarily long Chinese subtitles fit cleanly.
 */

export type WrapError =
  | 'none'
  | 'invalid_width'
  | 'invalid_utf8'
  | 'embedded_nul'
  | 'text_too_long'
  | 'measure_failed'
  | 'measurement_budget'
  | 'no_legal_layout';

export interface WrapResult {
  readonly ok: boolean;
  readonly error: WrapError;
  readonly text: string;
  readonly insertedBreaks: readonly number[];
  readonly measurements: number;
  readonly shortLines: number;
}

export interface TextBoxSize {
  readonly x: number;
  readonly y: number;
}

interface Rune {
  readonly value: number;
  readonly begin: number;
  readonly end: number;
}

export function acceptsArchivePanel(width: number, height: number): boolean {
  return Number.isFinite(width) && width >= 200 && width <= 560 && height === 260;
}

export function paragraphFromGameText(text: string): string {
  if (!text || text.length > 16384) return '';
  return text.replace(/@/g, '\n');
}

export function compactParagraph(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === '\r' && i + 1 < input.length && input[i + 1] === '\n') continue;
    if (c === '\n' && out.length > 0 && out[out.length - 1] === '\n') continue;
    out += c;
  }
  return out;
}

export function fitScale(
  width: number,
  height: number,
  availableWidth: number,
  availableHeight: number
): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 1.0;
  }
  return Math.min(1.0, Math.min(availableWidth / width, availableHeight / height));
}

function decodeRunes(text: string): Rune[] | null {
  const out: Rune[] = [];
  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i);
    if (cp === undefined) return null;
    const step = cp > 0xffff ? 2 : 1;
    // Reject unpaired UTF-16 surrogates
    if (cp >= 0xd800 && cp <= 0xdfff) return null;
    out.push({ value: cp, begin: i, end: i + step });
    i += step;
  }
  return out;
}

const CLOSED_PUNCT = new Set<number>([
  0x2c, 0x2e, 0x21, 0x3f, 0x3a, 0x3b, 0x29, 0x5d, 0x7d, 0x25,
  0x3001, 0x3002, 0xff0c, 0xff0e, 0xff01, 0xff1f, 0xff1b, 0xff1a,
  0xff09, 0xff3d, 0xff5d, 0xff05, 0x3009, 0x300b, 0x300d, 0x300f,
  0x3011, 0x3015, 0x3017, 0x3019, 0x301b, 0x2019, 0x201d, 0x2026,
  0x2030, 0x2031, 0xff5e, 0x301c,
]);

const OPENED_PUNCT = new Set<number>([
  0x28, 0x5b, 0x7b, 0xff08, 0xff3b, 0xff5b, 0x3008, 0x300a,
  0x300c, 0x300e, 0x3010, 0x3014, 0x3016, 0x3018, 0x301a, 0x2018, 0x201c,
]);

const PHRASE_END_PUNCT = new Set<number>([
  0x3002, 0xff1f, 0xff01, 0xff0c, 0xff1b, 0x2026, 0x3001,
]);

export function isClosedPunct(c: number): boolean {
  return CLOSED_PUNCT.has(c);
}

export function isOpenedPunct(c: number): boolean {
  return OPENED_PUNCT.has(c);
}

function isSpace(c: number): boolean {
  return c === 0x20 || c === 0x09 || c === 0x3000;
}

function isNoBreak(c: number): boolean {
  return c === 0xa0 || c === 0x202f || c === 0x2060 || c === 0xfeff;
}

function isContinuation(c: number): boolean {
  return (
    (c >= 0x300 && c <= 0x36f) ||
    (c >= 0x1ab0 && c <= 0x1aff) ||
    (c >= 0x1dc0 && c <= 0x1dff) ||
    (c >= 0x20d0 && c <= 0x20ff) ||
    (c >= 0xfe00 && c <= 0xfe0f) ||
    (c >= 0xfe20 && c <= 0xfe2f) ||
    (c >= 0x1f3fb && c <= 0x1f3ff) ||
    (c >= 0xe0100 && c <= 0xe01ef)
  );
}

function isLatinToken(c: number): boolean {
  return (
    (c >= 0x41 && c <= 0x5a) ||
    (c >= 0x61 && c <= 0x7a) ||
    (c >= 0x30 && c <= 0x39) ||
    c === 0x5f ||
    c === 0x2d ||
    c === 0x2e
  );
}

function isFlowIdeograph(c: number): boolean {
  return (c >= 0x3400 && c <= 0x9fff) || (c >= 0x3040 && c <= 0x30ff) || (c >= 0x20000 && c <= 0x3134f);
}

function isLegalBoundary(chars: readonly Rune[], cut: number): boolean {
  const left = chars[cut - 1].value;
  const right = chars[cut].value;
  return (
    !isOpenedPunct(left) &&
    !isClosedPunct(right) &&
    !isSpace(right) &&
    !isNoBreak(left) &&
    !isNoBreak(right) &&
    !isContinuation(right) &&
    left !== 0x200d &&
    right !== 0x200d &&
    !(left === 0x2014 && right === 0x2014)
  );
}

export function panelSource(raw: string, flow = false): string {
  const chars = decodeRunes(raw);
  if (!chars) return paragraphFromGameText(raw);
  let s = '';
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c.value !== 0x40 /* '@' */) {
      s += raw.slice(c.begin, c.end);
    } else if (
      i === 0 ||
      i + 1 === chars.length ||
      !(isFlowIdeograph(chars[i - 1].value) || (flow && isClosedPunct(chars[i - 1].value))) ||
      !isFlowIdeograph(chars[i + 1].value)
    ) {
      s += '\n';
    }
  }
  return s;
}

interface DpChoice {
  reachable: boolean;
  next: number;
  lines: number;
  shorts: number;
  tokenCuts: number;
  phraseCuts: number;
  raggedness: number;
}

function isBetterChoice(a: DpChoice, b: DpChoice): boolean {
  if (!b.reachable) return true;
  if (a.lines !== b.lines) return a.lines < b.lines;
  if (a.shorts !== b.shorts) return a.shorts < b.shorts;
  if (a.tokenCuts !== b.tokenCuts) return a.tokenCuts < b.tokenCuts;
  if (a.phraseCuts !== b.phraseCuts) return a.phraseCuts < b.phraseCuts;
  if (a.raggedness !== b.raggedness) return a.raggedness < b.raggedness;
  return a.next > b.next;
}

function failWrap(error: WrapError, measurements = 0): WrapResult {
  return { ok: false, error, text: '', insertedBreaks: [], measurements, shortLines: 0 };
}

/**
 * Exhaustive bounded DP reference wrapper matching `magia_archive_caption::measured_wrap`.
 */
export function measuredWrap(
  input: string,
  contentWidth: number,
  measure: (substr: string) => number,
  measurementBudget = 32768
): WrapResult {
  if (!Number.isFinite(contentWidth) || contentWidth <= 0) return failWrap('invalid_width');
  if (input.length > 16384) return failWrap('text_too_long');
  const chars = decodeRunes(input);
  if (!chars) return failWrap('invalid_utf8');
  for (const c of chars) {
    if (c.value === 0) return failWrap('embedded_nul');
  }

  let measurements = 0;
  let shortLines = 0;
  const insertedBreaks: number[] = [];

  let paragraphStart = 0;
  while (paragraphStart < chars.length) {
    let paragraphEnd = paragraphStart;
    while (paragraphEnd < chars.length && chars[paragraphEnd].value !== 0x0a) paragraphEnd++;
    const length = paragraphEnd - paragraphStart;
    if (length > 0) {
      if (measurements >= measurementBudget) return failWrap('measurement_budget', measurements);
      let wholeWidth: number;
      measurements++;
      try {
        wholeWidth = measure(input.slice(chars[paragraphStart].begin, chars[paragraphEnd - 1].end));
      } catch {
        return failWrap('measure_failed', measurements);
      }
      if (!Number.isFinite(wholeWidth) || wholeWidth < 0) return failWrap('measure_failed', measurements);
      if (wholeWidth <= contentWidth) {
        paragraphStart = paragraphEnd + (paragraphEnd < chars.length ? 1 : 0);
        continue;
      }

      const contentCount = new Array<number>(length + 1).fill(0);
      for (let k = 0; k < length; k++) {
        const cp = chars[paragraphStart + k].value;
        const content =
          !isSpace(cp) &&
          !isClosedPunct(cp) &&
          !isOpenedPunct(cp) &&
          !isContinuation(cp) &&
          !isNoBreak(cp) &&
          cp !== 0x200d &&
          cp !== 0x2014;
        contentCount[k + 1] = contentCount[k] + (content ? 1 : 0);
      }

      const best: DpChoice[] = Array.from({ length: length + 1 }, () => ({
        reachable: false,
        next: 0,
        lines: 0,
        shorts: 0,
        tokenCuts: 0,
        phraseCuts: 0,
        raggedness: 0,
      }));
      best[length].reachable = true;

      for (let i = length - 1; i >= 0; i--) {
        if (i > 0 && !isLegalBoundary(chars, paragraphStart + i)) continue;
        for (let j = i + 1; j <= length; j++) {
          if (i === 0 && j === length) continue;
          if (!best[j].reachable) continue;
          if (j < length && !isLegalBoundary(chars, paragraphStart + j)) continue;
          if (measurements >= measurementBudget) return failWrap('measurement_budget', measurements);

          const begin = chars[paragraphStart + i].begin;
          const end = chars[paragraphStart + j - 1].end;
          let width: number;
          measurements++;
          try {
            width = measure(input.slice(begin, end));
          } catch {
            return failWrap('measure_failed', measurements);
          }
          if (!Number.isFinite(width) || width < 0) return failWrap('measure_failed', measurements);
          if (width > contentWidth) continue;

          const choice: DpChoice = {
            ...best[j],
            next: j,
            lines: best[j].lines + 1,
          };
          if (contentCount[length] > 2 && contentCount[j] - contentCount[i] <= 2) {
            choice.shorts += 1;
          }
          if (
            j < length &&
            isLatinToken(chars[paragraphStart + j - 1].value) &&
            isLatinToken(chars[paragraphStart + j].value)
          ) {
            choice.tokenCuts += 1;
          }
          if (
            j < length &&
            !isClosedPunct(chars[paragraphStart + j - 1].value) &&
            !isSpace(chars[paragraphStart + j - 1].value)
          ) {
            choice.phraseCuts += 1;
          }
          const slack = (contentWidth - width) / contentWidth;
          choice.raggedness += slack * slack;
          if (isBetterChoice(choice, best[i])) {
            best[i] = choice;
          }
        }
      }

      if (!best[0].reachable) return failWrap('no_legal_layout', measurements);
      shortLines += best[0].shorts;
      for (let at = 0; best[at].next < length; ) {
        at = best[at].next;
        insertedBreaks.push(chars[paragraphStart + at].begin);
      }
    }
    paragraphStart = paragraphEnd + (paragraphEnd < chars.length ? 1 : 0);
  }

  let outText = '';
  let previous = 0;
  for (const cut of insertedBreaks) {
    outText += input.slice(previous, cut) + '\n';
    previous = cut;
  }
  outText += input.slice(previous);
  return { ok: true, error: 'none', text: outText, insertedBreaks, measurements, shortLines };
}

/**
 * Fast runtime lane matching `magia_archive_caption::runtime_wrap`.
 */
export function runtimeWrap(
  input: string,
  limit: number,
  measure: (substr: string) => number,
  budget = 64
): WrapResult {
  if (!Number.isFinite(limit) || limit <= 0) return failWrap('invalid_width');
  if (input.length > 16384) return failWrap('text_too_long');
  if (input.includes('<') || input.includes('>')) return failWrap('no_legal_layout');
  const chars = decodeRunes(input);
  if (!chars) return failWrap('invalid_utf8');
  for (const c of chars) {
    if (c.value === 0) return failWrap('embedded_nul');
  }

  let measurements = 0;
  let err: WrapError = 'none';
  const insertedBreaks: number[] = [];

  const width = (a: number, b: number): number => {
    if (measurements >= budget) {
      err = 'measurement_budget';
      return -1;
    }
    measurements++;
    let w = -1;
    try {
      w = measure(input.slice(chars[a].begin, chars[b - 1].end));
    } catch {
      err = 'measure_failed';
      return -1;
    }
    if (!Number.isFinite(w) || w < 0) {
      err = 'measure_failed';
      return -1;
    }
    return w;
  };

  const bodyCount = (a: number, b: number): number => {
    let n = 0;
    for (let i = a; i < b; i++) {
      const c = chars[i].value;
      if (!isClosedPunct(c) && !isOpenedPunct(c) && !isSpace(c) && !isContinuation(c) && c !== 0x200d) {
        n++;
      }
    }
    return n;
  };

  for (let begin = 0; begin < chars.length; ) {
    let end = begin;
    while (end < chars.length && chars[end].value !== 0x0a) end++;
    const cuts: number[] = [];
    for (let at = begin; at < end; ) {
      const all = width(at, end);
      if (err !== 'none') return failWrap(err, measurements);
      if (all <= limit) {
        at = end;
        break;
      }
      const boundaries: number[] = [];
      for (let k = at + 1; k < end; k++) {
        if (isLegalBoundary(chars, k)) boundaries.push(k);
      }
      let lo = 0;
      let hi = boundaries.length;
      let chosen = at;
      while (lo < hi) {
        const m = lo + ((hi - lo) >> 1);
        const w = width(at, boundaries[m]);
        if (err !== 'none') return failWrap(err, measurements);
        if (w <= limit) {
          chosen = boundaries[m];
          lo = m + 1;
        } else {
          hi = m;
        }
      }
      if (chosen === at) return failWrap('no_legal_layout', measurements);

      if (isLatinToken(chars[chosen - 1].value) && isLatinToken(chars[chosen].value)) {
        for (let k = chosen; k > at + 1; ) {
          k--;
          if (
            isLegalBoundary(chars, k) &&
            !(isLatinToken(chars[k - 1].value) && isLatinToken(chars[k].value))
          ) {
            const w = width(at, k);
            if (err !== 'none') return failWrap(err, measurements);
            if (w >= limit * 0.5 && w <= limit) chosen = k;
            break;
          }
        }
      }
      cuts.push(chosen);
      at = chosen;
    }

    if (cuts.length > 0) {
      const cut = cuts[cuts.length - 1];
      const prev = cuts.length > 1 ? cuts[cuts.length - 2] : begin;
      if (bodyCount(cut, end) <= 2) {
        let trials = 0;
        for (let k = cut; k > prev + 1 && trials < 4; ) {
          k--;
          if (!isLegalBoundary(chars, k) || bodyCount(k, end) < 3 || bodyCount(prev, k) < 3) continue;
          trials++;
          const left = width(prev, k);
          const right = width(k, end);
          if (err !== 'none') return failWrap(err, measurements);
          if (left <= limit && right <= limit) {
            cuts[cuts.length - 1] = k;
            break;
          }
        }
      }
    }

    if (cuts.length === 1 && measurements + 6 <= budget) {
      const old = cuts[0];
      const mid = begin + ((end - begin) >> 1);
      let balanced = old;
      for (let delta = 0; delta < end - begin; delta++) {
        let k = mid + delta;
        if (k < end && k > begin && isLegalBoundary(chars, k)) {
          balanced = k;
          break;
        }
        if (mid >= delta) {
          k = mid - delta;
          if (k > begin && k < end && isLegalBoundary(chars, k)) {
            balanced = k;
            break;
          }
        }
      }
      if (balanced !== old) {
        const a = width(begin, old);
        const b = width(old, end);
        const c = width(begin, balanced);
        const d = width(balanced, end);
        if (err !== 'none') return failWrap(err, measurements);
        if (c <= limit && d <= limit && Math.abs(c - d) < Math.abs(a - b)) {
          cuts[0] = balanced;
        }
      }
    }

    let at = begin;
    for (let k = 0; k <= cuts.length && at < end; k++) {
      const next = k < cuts.length ? cuts[k] : end;
      const w = width(at, next);
      if (err !== 'none') return failWrap(err, measurements);
      if (w > limit) return failWrap('no_legal_layout', measurements);
      if (next < end) insertedBreaks.push(chars[next].begin);
      at = next;
    }
    begin = end + (end < chars.length ? 1 : 0);
  }

  let outText = '';
  let at = 0;
  for (const cut of insertedBreaks) {
    outText += input.slice(at, cut) + '\n';
    at = cut;
  }
  outText += input.slice(at);
  return { ok: true, error: 'none', text: outText, insertedBreaks, measurements, shortLines: 0 };
}

/**
 * Full compact panel / home voice caption layout matching `magia_archive_caption::voice_panel`.
 * Never truncates long dialogue at 3 lines; automatically wraps at punctuation/kinsoku boundaries
 * and returns a scale recommendation when the text box exceeds height.
 */
export function layoutVoicePanel(
  rawText: string,
  boxWidth: number,
  boxHeight: number,
  measureBox: (text: string) => TextBoxSize
): WrapResult & { readonly scale: number } {
  if (
    !rawText ||
    rawText.length > 16384 ||
    rawText.includes('<') ||
    rawText.includes('>') ||
    rawText.includes('\0') ||
    !Number.isFinite(boxWidth) ||
    !Number.isFinite(boxHeight) ||
    boxWidth <= 0 ||
    boxHeight <= 0
  ) {
    return { ...failWrap('no_legal_layout'), scale: 1.0 };
  }

  let measurements = 0;
  const valid = (e: TextBoxSize) =>
    Number.isFinite(e.x) && Number.isFinite(e.y) && e.x > 0 && e.y > 0;

  let t = panelSource(rawText, false);
  const box = measureBox(t);
  measurements++;
  if (!valid(box)) return { ...failWrap('measure_failed', measurements), scale: 1.0 };

  const natural = Math.min(boxWidth / box.x, boxHeight / box.y);
  if (natural >= 0.74) {
    return {
      ok: true,
      error: 'none',
      text: t,
      insertedBreaks: [],
      measurements,
      shortLines: 0,
      scale: Math.min(1.0, natural),
    };
  }

  t = panelSource(rawText, true);
  const limit = boxWidth / 0.84;
  let planned = '';
  let pos = 0;
  while (pos <= t.length && measurements < 48) {
    const nl = t.indexOf('\n', pos);
    const end = nl < 0 ? t.length : nl;
    let row = t.slice(pos, end);
    while (row.length > 0 && measurements < 48) {
      const full = measureBox(row);
      measurements++;
      if (!valid(full) || full.x <= limit) break;
      const chars = decodeRunes(row);
      if (!chars) break;
      let chosen = 0;
      let penalty = 1e30;
      for (let i = 2; i + 3 < chars.length && measurements < 48; i++) {
        if (!PHRASE_END_PUNCT.has(chars[i].value) || !isLegalBoundary(chars, i + 1)) continue;
        const w = measureBox(row.slice(0, chars[i].end)).x;
        measurements++;
        const goal = full.x < 2 * limit ? full.x * 0.5 : limit * 0.9;
        const stop = chars[i].value;
        const score = Math.abs(w - goal) + (stop === 0xff0c || stop === 0x3001 ? limit * 0.16 : 0);
        if (w >= limit * 0.4 && w <= limit && score < penalty) {
          chosen = chars[i].end;
          penalty = score;
        }
      }
      if (!chosen) break;
      planned += row.slice(0, chosen) + '\n';
      row = row.slice(chosen);
    }
    planned += row;
    if (nl < 0) break;
    planned += '\n';
    pos = nl + 1;
    if (measurements >= 48) {
      planned += t.slice(pos);
      break;
    }
  }

  const lines = runtimeWrap(planned, limit, (sub) => measureBox(sub).x, 112);
  const finalText = lines.ok ? lines.text : planned;
  const finalBox = measureBox(finalText);
  const scale = valid(finalBox) ? fitScale(finalBox.x, finalBox.y, boxWidth, boxHeight) : 1.0;

  return {
    ok: lines.ok,
    error: lines.error,
    text: finalText,
    insertedBreaks: lines.insertedBreaks,
    measurements: lines.measurements + measurements + 1,
    shortLines: lines.shortLines,
    scale,
  };
}
