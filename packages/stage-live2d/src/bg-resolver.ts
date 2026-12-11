/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Background resolver & `.ExportJson` animated background metadata extractor (`410/411 DisplayBg`).
 * Implements T1 §3.3 & T3 §4.4 exact scaling (`1024x768`), short-viewport compensation,
 * portrait rotation (`-90deg`, `scale=1.35`), and `.ExportJson` texture fallback resolution.
 */

export interface BgCommandPayload {
  readonly filename?: string;
  readonly filedir?: string;
  readonly fade?: { readonly type?: number; readonly time?: number };
  readonly isPortrait?: boolean;
}

export interface ResolvedBgSpec {
  readonly filename: string;
  readonly filedir: string;
  readonly relPath: string;
  readonly isExportJson: boolean;
  readonly fadeType: number; // -1 instant, 0 fadeIn, 1 fadeOutIn
  readonly fadeTimeSec: number;
  readonly isPortrait: boolean;
}

export function resolveBgCommand(payload: BgCommandPayload | null | undefined): ResolvedBgSpec {
  const filename =
    payload && typeof payload.filename === 'string' && payload.filename.trim()
      ? payload.filename.trim().replace(/^\/+/, '')
      : 'web_xxxx.jpg';
  const rawDir =
    payload && typeof payload.filedir === 'string' && payload.filedir.trim()
      ? payload.filedir.trim().replace(/^\/+|\/+$/g, '')
      : 'resource/image_native/bg/web';
  const filedir = rawDir.startsWith('resource/') ? rawDir : `resource/image_native/${rawDir}`;
  const relPath = `${filedir}/${filename}`;
  const fadeType = typeof payload?.fade?.type === 'number' ? payload.fade.type : -1;
  const fadeTimeSec =
    typeof payload?.fade?.time === 'number' && Number.isFinite(payload.fade.time)
      ? Math.max(0, payload.fade.time)
      : 0;

  return {
    filename,
    filedir,
    relPath,
    isExportJson: filename.endsWith('.ExportJson'),
    fadeType,
    fadeTimeSec,
    isPortrait: Boolean(payload?.isPortrait),
  };
}

/**
 * Extracts primary texture PNG paths referenced by a CocoStudio `.ExportJson` animated background
 * (e.g. `web_common.ExportJson`, `web_0015.ExportJson`).
 */
export function extractExportJsonTextures(exportJsonText: string, filedir: string): string[] {
  try {
    const parsed = JSON.parse(exportJsonText) as {
      config_file_path?: string[];
      config_png_path?: string[];
    };
    const out: string[] = [];
    const baseDir = filedir.replace(/\/+$/, '');
    if (Array.isArray(parsed.config_png_path)) {
      for (const p of parsed.config_png_path) {
        if (typeof p === 'string' && p.trim()) {
          out.push(`${baseDir}/${p.trim().replace(/^\/+/, '')}`);
        }
      }
    }
    if (out.length === 0 && Array.isArray(parsed.config_file_path)) {
      for (const p of parsed.config_file_path) {
        if (typeof p === 'string' && p.endsWith('.plist')) {
          out.push(`${baseDir}/${p.slice(0, -6)}.png`);
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function computeBgTransform(
  visWidth: number,
  visHeight: number,
  isPortrait: boolean
): { cx: number; cy: number; rotateDeg: number; portraitScale: number } {
  const cx = visWidth * 0.5;
  const cy = visHeight * 0.5 + (visHeight < 576 ? 0.25 * (visHeight - 576) : 0);
  return {
    cx,
    cy,
    rotateDeg: isPortrait ? -90 : 0,
    portraitScale: isPortrait ? 1.35 : 1.0,
  };
}
