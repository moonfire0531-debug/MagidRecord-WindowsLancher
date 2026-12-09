/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNGalleryCaptionMarkup.java.
 * Adjusts cnPanelCaption159 layout geometry for CharaCollection and MyPage voiced captions.
 */
import { sha256Hex } from '../hash';

export function applyGalleryCaptionMarkup(relPath: string, source: string): string {
  if (relPath !== 'js/_common/nativeCommand.js') return source;
  const begin = 'function cnPanelCaption159(';
  const end = 'b.startL2d=';
  const a = source.indexOf(begin);
  const b = a < 0 ? -1 : source.indexOf(end, a);
  if (a < 0 || b < 0 || source.indexOf(begin, a + 1) >= 0) return source;
  const block = source.slice(a, b);
  if (
    sha256Hex(Buffer.from(block.replace(/\r\n/g, '\n'), 'utf8')) !==
    'c494fccaf622327fb68b03d767ef8dc8a8bda520e9430495c85a692c71f375d9'
  ) {
    return source;
  }

  let updated = block
    .split('if(!cmd||typeof cmd.x!=="number"||!isFinite(cmd.x)||!e.doc)return cmd;')
    .join(
      'if(!cmd||!e.doc)return cmd;' +
        'var hasActorX=typeof cmd.x==="number"&&isFinite(cmd.x);' +
        'if(!hasActorX&&!(e.location==="CharaCollection"&&typeof cmd.voice==="string"&&' +
        'cmd.textFieldSizeY===260&&typeof cmd.txtAdjustX==="number"&&isFinite(cmd.txtAdjustX)))return cmd;'
    )
    .split('cmd.textFieldSizeY=260;')
    .join('cmd.textFieldSizeY=(route==="CharaCollection"?259:260);')
    .split('cmd.txtAdjustX=Math.floor((left+right)/2)-cmd.x;')
    .join('if(hasActorX)cmd.txtAdjustX=Math.floor((left+right)/2)-cmd.x;');

  updated = updated
    .split('var hasActorX=')
    .join(
      'if(e.location==="MyPage"&&(typeof cmd.voice==="string"||typeof cmd.key==="string")&&' +
        '/^vo_char_[0-9]+_[0-9]+_[0-9]+$/.test(cmd.voice||cmd.key)&&' +
        'cmd.textFieldSizeX==null&&cmd.textFieldSizeY==null&&e.doc.getElementById("MyPage")){' +
        'cmd.textFieldSizeX=550;cmd.textFieldSizeY=318;return cmd;}var hasActorX='
    );

  return source.slice(0, a) + updated + source.slice(b);
}
