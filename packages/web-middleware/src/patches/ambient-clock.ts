/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNOfflineAmbientClock.java.
 * Reads Windows physical wall-clock hours/minutes for MyPage & PatrolTop day/night backgrounds,
 * decoupled from the historical content calendar.
 */
import { sha256Hex } from '../hash';

export function applyAmbientClockHome(js: string): string {
  const old =
    'var c=Number(g.currentTime.split(" ")[1].split(":")[0]),e=Number(g.currentTime.split(" ")[1].split(":")[1]);';
  const needle = `if(a.loginBonus)return 23;${old}`;
  if (!js.includes(needle)) return js;
  return js
    .split(needle)
    .join('if(a.loginBonus)return 23;var cnAmbientNow=new Date(),c=cnAmbientNow.getHours(),e=cnAmbientNow.getMinutes();');
}

export function applyAmbientClockPatrol(js: string): string {
  let out = js;
  const remove = 'remove:function(a){f.PatrolDeckView&&';
  if (
    out.includes(remove) &&
    sha256Hex(Buffer.from(out, 'utf8')) === 'ea9c207fc534634d8e0d268b894445f9718f38e7699c15201d39869b4a26292f'
  ) {
    out = out.split(remove).join('remove:function(a){f&&f.PatrolDeckView&&');
  }
  const begin = 'var a=parseInt(k.currentTime.slice(11,13));b.patrolBgIndex=';
  const end = ';q.changeBg("web_patrol_top_0"+b.patrolBgIndex+".ExportJson");';
  const resume = 'awakeSuspend:function(a){f.awakeSuspend(a)}';
  const i = out.indexOf(begin);
  const j = i < 0 ? -1 : out.indexOf(end, i + begin.length);
  if (i < 0 || j < 0 || !out.includes(resume)) return out;
  const rule = out.slice(i + begin.length, j).trim();
  if (rule !== '7<=a&&16>=a?1:16<a&&19>=a?2:3') return out;
  const decl = 'm.Model.extend();var k,';
  if (!out.includes(decl)) return out;
  return (out.slice(0, i) + 'cnAmbientPatrol(true);' + out.slice(j + end.length))
    .split(decl)
    .join(
      `function cnAmbientPatrol(force){var a=(new Date()).getHours(),next=${rule};if(force||next!==b.patrolBgIndex){b.patrolBgIndex=next;q.changeBg("web_patrol_top_0"+next+".ExportJson");}}${decl}`
    )
    .split(resume)
    .join('awakeSuspend:function(a){cnAmbientPatrol(false);f.awakeSuspend(a)}');
}
