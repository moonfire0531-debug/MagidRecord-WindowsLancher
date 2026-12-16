/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNAccomplishOriginal.java (v1.7.9–1.8.2).
 * Exact installed EventAccomplishTop.js transform using the paired offline-bootstrap
 * cnSelectionOriginals source witness and Pack 17 original 1106 artwork.
 */
import { sha256Hex } from '../hash';

const EXPECTED_INPUT_SHA = '2a09fd86c403b74a8e6e00f6b689b0607234c9831427b0f7f7a0585ba99b259a';
const EXPECTED_OUTPUT_SHA = '46dc2fb1a60bd385c4d9674a7e18042d5a358fc74d26b07bbcdd8b25ae08a4c9';

export function applyAccomplishOriginal(original: Buffer): Buffer {
  if (sha256Hex(original) !== EXPECTED_INPUT_SHA) return original;
  let s = original.toString('utf8');

  s = s.split(' function historical(){ if(scoped)return scoped;').join(
    ' // Match reviewed rules against the actual source, not a many-to-one\n' +
      ' // localized label. The normal text fallback still uses the displayed row.\n' +
      ' function selectionOriginal(s,cap){\n' +
      '  if(!s||!cap||!cap.cnSelectionOriginals)return s;\n' +
      '  var raw=cap.cnSelectionOriginals[s.sectionId];\n' +
      '  if(!raw||s.eventId!==cap.eventId)return null;\n' +
      '  var copy=Object.assign({},s);\n' +
      "  [['charaName','n'],['title','t'],['message','m']].forEach(function(pair){\n" +
      '   if(Object.prototype.hasOwnProperty.call(raw,pair[1]))copy[pair[0]]=raw[pair[1]];\n' +
      '   else delete copy[pair[0]];\n' +
      '  });\n' +
      "  // Require the very same parser's display image too; never overwrite a\n" +
      '  // later edit. The ID, card, actor, date and progress checks remain in force.\n' +
      '  var shown=JSON.parse(JSON.stringify(copy));\n' +
      "  return ['charaName','title','message'].every(function(k){return shown[k]===s[k];})?copy:null;\n" +
      ' }\n' +
      ' function historical(){ if(scoped)return scoped;\n' +
      '  // The embedded 1027 catalog goes through that same JSON hook. Save its\n' +
      '  // original primitive source fields for comparison with the raw page.\n' +
      '  var originals1027={};\n' +
      '  function read1027(text){\n' +
      '   return JSON.parse(text,function(k,v){\n' +
      "    if(k==='sourceSection'&&v)originals1027[v.sectionId]=Object.assign({},v);\n" +
      '    return v;\n' +
      '   });\n' +
      '  }'
  );

  s = s.split('cnAccomplishCatalog=JSON.parse(cnAtomsText)').join('cnAccomplishCatalog=read1027(cnAtomsText)');

  s = s.split('    var matches = catalog.rows.filter').join(
    '    var cap=page&&page.offlineAccomplishSelection;\n' +
      '    section=selectionOriginal(section,cap);\n' +
      "    if(!section)fail('source_projection');\n" +
      '    var matches = catalog.rows.filter'
  );

  s = s
    .split('var row=matches[0], source=row.sourceSection, atom=')
    .join('var row=matches[0], source=cap&&cap.cnSelectionOriginals?originals1027[section.sectionId]:row.sourceSection, atom=');

  s = s
    .split('uid=page.gameUser.userId,s=last.section,rule=')
    .join('uid=page.gameUser.userId,s=selectionOriginal(last.section,cap),rule=');

  s = s.split('if(s.sectionId!==last.sectionId||').join('if(!s||s.sectionId!==last.sectionId||');

  s = s.split('var wd = workbookAccomplishDisplay(e,n,c,m,p) || wings1042Display(e,n,c,m,p);').join(
    'var checked=Object.assign({},e,{section:selectionOriginal(e.section,k.offlineHistoricalAccomplish)});\n' +
      '        var wd = workbookAccomplishDisplay(checked,n,c,m,p) || wings1042Display(checked,n,c,m,p);'
  );

  s = s
    .split(
      'poster=e.sectionId===510601 && n.model.questBattleId===5106011 && e.section.charaId===2005 && e.section.charaName==="巴 マミ" && !Object.prototype.hasOwnProperty.call(e.section,"message")'
    )
    .join(
      'poster=checked.section && e.sectionId===510601 && n.model.questBattleId===5106011 && checked.section.charaId===2005 && checked.section.charaName==="巴 マミ" && !Object.prototype.hasOwnProperty.call(checked.section,"message")'
    );

  // No project captions over the original dialogue. Preserve the real
  // completion/date notice as a description on the existing event root.
  const notice = s.indexOf('  <div id=\\"historicalProgress');
  const root = notice >= 0 ? s.lastIndexOf("<div id='EventAccomplishTop'>", notice) : -1;
  const dialogue = notice >= 0 ? s.indexOf('  <div class=\\"charaSerif', notice) : -1;
  if (notice < 0 || root < 0 || dialogue < 0) return original;
  s =
    s.slice(0, root) +
    "<div id='EventAccomplishTop'<% if(offlineHistoricalAccomplish.nextQuestId===null){ %> aria-description=\\\"<%- offlineHistoricalAccomplish.notice %>\\\"<% } %>>" +
    s.slice(root + "<div id='EventAccomplishTop'>".length, notice) +
    s.slice(dialogue);

  s = s.split('b.doc.querySelector("#historicalProgress").innerText="原始资料未保留本段选关台词。";').join('');

  // 1027: the banner overlaps the HUD. Keep its information off-screen,
  // without removing the separate no-selection error path.
  s = s
    .split(
      '<div id=\\"EventAccomplishTop\\"><p id=\\"accomplishReadOnlyNotice\\" style=\\"position:absolute;left:20px;right:20px;top:10px;z-index:10;color:white;background:#403747\\"><%= offlineAccomplishSelection.message %></p>'
    )
    .join('<div id=\\"EventAccomplishTop\\" aria-description=\\"<%- offlineAccomplishSelection.message %>\\">');

  // Pack 17 now includes the 1106 artwork. Use the same original
  // logo, section titles, quest frames and gauge digits as 1042/1085.
  const art = '<% if(eventId!==1106){ %>';
  const text = '<% if(eventId===1106){ %>';
  const end = '<% } %>';
  for (let i = 0; i < 2; i++) {
    const start = s.indexOf(art);
    const fallback = start >= 0 ? s.indexOf('<% }else{ %>', start) : -1;
    const close = fallback >= 0 ? s.indexOf(end, fallback) : -1;
    if (start < 0 || fallback < 0 || close < 0) return original;
    s = s.slice(0, start) + s.slice(start + art.length, fallback) + s.slice(close + end.length);
  }
  for (let i = 0; i < 2; i++) {
    const start = s.indexOf(text);
    const close = start >= 0 ? s.indexOf(end, start) : -1;
    if (start < 0 || close < 0) return original;
    s = s.slice(0, start) + s.slice(close + end.length);
  }

  const out = Buffer.from(s, 'utf8');
  return sha256Hex(out) === EXPECTED_OUTPUT_SHA ? out : original;
}
