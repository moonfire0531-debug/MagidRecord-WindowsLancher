/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNRaid1129Opening.java (synced to v1.8.2).
 * Handles:
 *   - held-start interception for 1065/1101/1129 single-raid opening quests (ajaxControl.js)
 *   - selectionText CN wording restoration (template/event/singleraid/EventSingleRaidSelect.html)
 *   - EventSingleRaidTop.js period selection frames, mission bars, battle buttons & 1109 Kazumi rerun
 */
import { occursOnce, sha256Hex } from '../hash';

function replaceAllStr(src: string, target: string, replacement: string): string {
  return src.split(target).join(replacement);
}

export function applyRaid1129HeldStart(src: string): string {
  const anchor = 'f(document).ajaxComplete(function(a,b){';
  if (!occursOnce(src, anchor) || src.includes('raid1129_first_settlement_unavailable')) return src;
  const replacement =
    'f(document).ajaxComplete(function(a,b,settings){' +
    'if(settings&&settings.url==="/magica/api/quest/start"&&b.status===409&&b.responseJSON&&b.responseJSON.errorCode==="rebel1065_settlement_unverified"&&c.questBattleModel&&c.questBattleModel.eventId===1065&&c.questBattleModel.questBattle&&c.questBattleModel.questBattle.questBattleId===5065011&&b.responseJSON.offlineRebel1065Formation&&b.responseJSON.offlineRebel1065Formation.questBattleId===5065011&&b.responseJSON.offlineRebel1065Formation.chargedAP===0){d.setWebView(true);c.tapBlock(false);c.loading.hide();c.androidKeyStop=false;c.ready.hide();var ff=b.responseJSON.offlineRebel1065Formation,popup=new c.PopupClass({title:"首战编队已核对",popupId:"rebel1065FormationHold",content:"己方 "+Number(ff.ownedCards)+" 人、助战 1 人；敌方 "+Number(ff.waves)+" 波、"+Number(ff.enemyPositions)+" 个位置。原掉落和结算尚未恢复，本次未开战、未消耗 AP。",decideBtnText:"返回首区",canClose:false},null,function(){f("#rebel1065FormationHold .decideBtn").one(c.cgti,function(e){e.preventDefault();if(popup&&popup.remove)popup.remove();c.tapBlock(false);c.androidKeyStop=false;location.hash="#/EventSingleRaidTop/5065011";});});return;}' +
    'if(settings&&settings.url==="/magica/api/quest/start"&&b.status===409&&b.responseJSON&&b.responseJSON.errorCode==="rebel_first_formation_only"&&c.questBattleModel&&c.questBattleModel.questBattle&&c.questBattleModel.questBattle.questBattleId===5101011){d.setWebView(true);c.tapBlock(false);c.loading.hide();c.androidKeyStop=false;c.ready.hide();var popup=new c.PopupClass({title:"首战编队已核对",popupId:"rebelFirstHold",content:"首战为 3 回合，暗属性敌人 3 名。本期战利品尚未核实，未开战，也未消耗 AP。",decideBtnText:"返回活动地图",canClose:false},null,function(){f("#rebelFirstHold .decideBtn").one(c.cgti,function(e){e.preventDefault();if(popup&&popup.remove)popup.remove();c.tapBlock(false);c.androidKeyStop=false;location.hash="#/EventSingleRaidTop";});});return;}' +
    'if(settings&&settings.url==="/magica/api/quest/start"&&b.status===409&&b.responseJSON&&b.responseJSON.errorCode==="raid1129_first_settlement_unavailable"&&c.questBattleModel&&c.questBattleModel.questBattle&&c.questBattleModel.questBattle.questBattleId===5129011){d.setWebView(true);c.tapBlock(false);c.loading.hide();c.androidKeyStop=false;c.ready.hide();var popup=new c.PopupClass({title:"首关尚未开放出击",popupId:"raid1129Hold",content:"本期首关的掉落与区域结算记录尚未补齐，未开战，也未消耗AP。",decideBtnText:"返回活动地图",canClose:false},null,function(){f("#raid1129Hold .decideBtn").one(c.cgti,function(e){e.preventDefault();if(popup&&popup.remove)popup.remove();c.tapBlock(false);c.androidKeyStop=false;location.hash="#/EventSingleRaidTop";});});return;}';
  return replaceAllStr(src, anchor, replacement);
}

const SELECTION_TEXT_SHA = '5628e66d84f4f34b1b8b1b6e84c114fe28a61997875ed839c493ef20240f7809';

export function applyRaid1129SelectionText(input: Buffer): Buffer {
  if (sha256Hex(input) !== SELECTION_TEXT_SHA) return input;
  const text = input.toString('utf8');
  const out = replaceAllStr(
    replaceAllStr(
      replaceAllStr(
        replaceAllStr(
          replaceAllStr(
            replaceAllStr(text, ' ? "体" :', ' ? "只" :'),
            '"面积"',
            '"区域"'
          ),
          '"打败首领吧！"',
          '"打倒首领吧！"'
        ),
        'pointModel.point.missionRequiredCount + "给伤害吧！"',
        '"给予" + pointModel.point.missionRequiredCount + "点伤害吧！"'
      ),
      '"Magia" + pointModel.point.missionRequiredCount + "让我们使用它两次吧！"',
      '"发动Magia" + pointModel.point.missionRequiredCount + "次吧！"'
    ),
    '"敌方" + pointModel.point.missionRequiredCount + "让我们崩溃吧！"',
    '"打倒敌人" + pointModel.point.missionRequiredCount + "只！"'
  );
  return Buffer.from(out, 'utf8');
}

function showEarnedAreaMark(page: string, edition: number): string {
  const panel =
    ` temp.innerHTML=render({eventObj:{eventId:${edition},eventType:'SINGLERAID',shortName:'魔法少女和美',parameterMap:{}},section:{questBattleList:[]},pointModel:{point,missionCount:p.count||0,missionRewardObjArr:[]}});let panel=temp.content.querySelector('#EventSingleRaidSelect');if(!panel)throw Error('native selection template');scene.replaceChildren(panel);`;
  let out = replaceAllStr(
    page,
    panel,
    panel +
      "\n if(goal && p.done===true){const w=panel.querySelector('#areaMissionWrap');w.classList.add('dazeAreaDone');w.querySelector('.missionState').classList.add('clear');}"
  );
  const style = `#daze${edition} #areaMissionWrap .bg,#daze${edition} #areaMissionWrap .missionState{display:none}`;
  out = replaceAllStr(
    out,
    style,
    style +
      `#daze${edition} #EventSingleRaidSelect #areaMissionWrap.dazeAreaDone{padding-left:82px;box-sizing:border-box}` +
      `#daze${edition} #EventSingleRaidSelect #areaMissionWrap.dazeAreaDone .missionState.clear{display:block;background:none;left:5px;top:50%;width:122px;height:122px;transform:translateY(-50%) scale(.56);transform-origin:left center;pointer-events:none}` +
      `#daze${edition} #EventSingleRaidSelect #areaMissionWrap.dazeAreaDone .missionState.clear .icon{left:0;top:0}` +
      `#daze${edition} #EventSingleRaidSelect #areaMissionWrap.dazeAreaDone .missionState.clear .text{left:0;top:48px}`
  );
  return out;
}

const BELL1015_PERIOD_PAIRS =
  "function bell1015WitnessPair(k,v,n,t){if(rebelFitPair(v,n,t))return true;if(typeof n!=='string'||typeof t!=='string')return false;var raw=t.replace(/<br\\s*\\/?>|[@＠]|\\r\\n?/gi,'\\n');if(k==='3-BOSS'||k==='8-BOSS'||k==='6-BOSS'||k==='10-BOSS'||k==='4-3'||k==='11-3'||k==='10-2')return n==='メリッサ・ド・ヴィニョル'&&raw===v.ja;return k==='9-3'&&(n==='環 いろは'||n==='環　いろは'||n==='環いろは')&&raw==='こんなときのキュゥべえ…\\nじゃなくて、キューブは\\nやっぱり頼りになるよね';}\n  function bell1015Native(mdl){";

function bell1015Mission(page: string, area: string, next: string, value: string): string {
  const table = page.indexOf('var bell1015Defs={');
  if (table < 0) return page;
  const tableEnd = page.indexOf(',bell1015Edges=', table);
  const row = page.indexOf(`"${area}":{"c":`, table);
  const end = row < 0 ? -1 : page.indexOf(`},"${next}":{"c":`, row);
  if (row < 0 || end < row || end >= tableEnd) return page;
  const missing = '"m":null,"xy":';
  const slot = page.indexOf(missing, row);
  if (slot < row || slot >= end) return page;
  return page.slice(0, slot) + `"m":${value},"xy":` + page.slice(slot + missing.length);
}

function bell1015RecordedMissions(page: string): string {
  let out = bell1015Mission(page, '2-3', '2-BOSS', '["TOTAL_DAMAGE",240000]');
  out = bell1015Mission(out, '8-BOSS', '9-1', '["BOSS_MISSION_HP",550000]');
  return bell1015Mission(out, '11-BOSS', '12-1', '["BOSS_MISSION_HP",600000]');
}

function cross1072BookTitle(page: string): string {
  return replaceAllStr(
    replaceAllStr(
      page,
      '"[1072,507265,0,9,2,\\"１８：１０\\",\\"詩音千里\\",\\"「おだんごくんのぼうけん」…あった！これだ！\\"]":["诗音千里","《丸子历险记》……<br>找到了！就是这本！"]',
      '"[1072,507265,0,9,2,\\"１８：１０\\",\\"詩音千里\\",\\"「おだんごくんのぼうけん」…あった！これだ！\\"]":["诗音千里","《团子君的大冒险》……<br>找到了！就是这本！"]'
    ),
    '"507265":{"primary":{"jn":"詩音　千里","ja":"「おだんごくんのぼうけん」…\\nあった！これだ！","cnName":"诗音千里","cn":"《丸子历险记》……\\n找到了！就是这本！"',
    '"507265":{"primary":{"jn":"詩音　千里","ja":"「おだんごくんのぼうけん」…\\nあった！これだ！","cnName":"诗音千里","cn":"《团子君的大冒险》……\\n找到了！就是这本！"'
  );
}

function originalDialogue(page: string): string {
  return page.replace(
    /(#\w+ #EventSingleRaidSelect \.charaSerif)\{box-sizing:border-box;left:1%;bottom:2%;width:46%;height:min\(33%,160px\);[^}]*\}\1 \.serifFont\{[^}]*\}\1 \.charaName\{max-width:92%\}/g,
    '$1 .serifFont{white-space:pre-line}'
  );
}

function detailStyle(id: string): string {
  const r = `#${id} `;
  return (
    `${r}#questListWrap{pointer-events:auto;overflow-y:auto}` +
    `${r}#questListWrap .scrollInner{height:auto;min-height:100%}` +
    `${r}.charaSerif .serifFont{white-space:pre-line}` +
    `${r}.memoriaEquip{display:none}` +
    `${r}.rscene:not([hidden])~.rback{top:0;left:0;bottom:auto;right:auto;width:96px;height:65px;` +
    'background:transparent url(/magica/resource/image_web/common/global/global_back.png) right 9px/89px 43px no-repeat;border:0;font-size:0}'
  );
}

function detailRow(): string {
  return (
    'function singleRaidRow(row,eventId,r,z,st,title,available,reward){' +
    "var two=eventId===1122?[5122601,5122661,5122751,5122791].indexOf(z[0])>=0:r.k==='BOSS'," +
    "code=reward||(r.k==='CHALLENGE'?'ITEM_EVENT_SINGLERAID_'+eventId+'_EXCHANGE_1_'+(10+10*z[1]):'ITEM_PRESENTED_MONEY_'+(two?2:1))," +
    "model={title:title,fontColor:r.k==='BOSS'?'colorB':r.k==='CHALLENGE'?'colorD':'colorA',canPlay:!!st||available,cleared:!!(st&&st.cleared),missionRewardObj:a.itemSet(code),questBattle:{sectionIndex:z[1]}};" +
    "z[5].forEach(function(line,i){model.questBattle['missionMaster'+(i+1)]={description:line};if(st&&st.missions[i]===true)model['missionStatus'+(i+1)]='CLEARED';});" +
    "var li=a.doc.createElement('li');li.className='quest';li.dataset.quest=z[0];li.title=title+' · 难度 '+z[3]+' · AP '+z[2]+' · '+z[4]+' 回合';" +
    "li.setAttribute('aria-disabled','true');li.innerHTML=row({model:model});return li;}\n"
  );
}

function restoreDetailStyle(page: string, root: string): string {
  const r = `#${root} `;
  const style = page.indexOf(`${r}#EventSingleRaidSelect #titleWrap`);
  const lock = page.indexOf(`${r}.rpin.rlock{`, style);
  const overrides = page.indexOf(`${r}#EventSingleRaidSelect #questListWrap .scrollInner`, lock);
  const tail = page.indexOf('}', page.indexOf('#questLinkList{position:static;', overrides)) + 1;
  let out = page.slice(0, overrides) + page.slice(tail);
  out = out.slice(0, style) + detailStyle(root) + out.slice(lock);
  return out;
}

function periodSelection(page: string, root: string, route: string, event: number): string {
  let out = restoreDetailStyle(page, root);
  const start = out.indexOf(`function ${route}(cap){`);
  const end = out.indexOf('return {dispose:function()', start);
  let s = out.slice(start, end);
  const css = s.indexOf("root.innerHTML='<style>'");
  s = s.slice(0, css) + "root.innerHTML='<style>'+T+U+" + s.slice(s.indexOf("'</style><style>'", css));
  const label = s.indexOf('var label=', s.indexOf("var native=temp.content.querySelector('#EventSingleRaidSelect')"));
  const set = "native.querySelector('.missionTitle').textContent=label;";
  s = s.slice(0, label) + s.slice(s.indexOf(set, label) + set.length);
  const rows = s.indexOf("var apBox=native.querySelector('.needAp')");
  const tier = s.indexOf("var li=el('li','rumorTier')", rows);
  const lab = s.indexOf('var lab=', tier);
  const append = 'ul.appendChild(li);';
  let tailRows = s.slice(s.indexOf(append, lab) + append.length);
  let setup = '';
  let available = 'false';
  if (event === 1061 || event === 1065) {
    const gate = 'if(!mission&&';
    const test = tailRows.indexOf(gate);
    const endTest = tailRows.indexOf('){', test);
    setup = tailRows.slice(0, test) + 'var canSelect=' + tailRows.slice(test + gate.length, endTest) + ';';
    available = event === 1061 ? 'canSelect&&play' : 'canSelect';
    tailRows = 'if(!mission&&canSelect' + tailRows.slice(endTest);
  }
  s =
    s.slice(0, rows) +
    "var row=f.template(temp.content.querySelector('#questPartsTemp').textContent);" +
    s.slice(s.indexOf('var req=native.querySelector', rows), tier) +
    s.slice(lab, s.indexOf("li.appendChild(el('strong'", lab)) +
    setup +
    `var li=singleRaidRow(row,${event},r,z,st,lab,${available});` +
    append +
    tailRows;
  const bound = event === 1075 ? 'returnBound' : 'backBound';
  s = replaceAllStr(s, "req.textContent=mission?'难度':'任务';", "ul.className=mission?'second':'first';");
  s = replaceAllStr(s, "li.lastElementChild.textContent+=' · 助战与编队';li.title=", "li.title+=' · '+");
  s = replaceAllStr(s, "li.title='选择助战与编队';", "li.title+=' · 选择助战与编队';");
  s = replaceAllStr(
    s,
    "var reason=document.createElement('span');reason.textContent='　暂无可用助战';li.appendChild(reason);",
    "li.title+=' · 暂无可用助战';li.setAttribute('aria-label',li.title);"
  );
  s = replaceAllStr(
    s,
    "li.tabIndex=0;li.setAttribute('role','button');",
    "li.removeAttribute('aria-disabled');li.tabIndex=0;li.setAttribute('role','button');"
  );
  s = replaceAllStr(
    s,
    'scene.hidden=false;',
    `scene.hidden=false;var globalBack=doc.querySelector('#globalBackBtn:not(.off)');back.hidden=!!(${bound}&&globalBack&&globalBack.offsetWidth);`
  );
  s = replaceAllStr(s, "back.textContent='返回首页';", "back.hidden=false;back.textContent='返回首页';");
  s = replaceAllStr(
    s,
    "d.changeBg('bg_adv_'+r.bg+'.jpg');if(nativeActor)Y(id);",
    "if(note.textContent){native.setAttribute('aria-description',note.textContent);note.textContent='';}" +
      "d.changeBg('bg_adv_'+r.bg+'.jpg');if(nativeActor)Y(id);"
  );
  return out.slice(0, start) + s + out.slice(end);
}

function tierStyle(page: string, root: string): string {
  const out = restoreDetailStyle(page, root);
  const css = out.indexOf(`#${root} .rpin.rlock{`);
  const endCss = out.indexOf(`function ${root}Norm(`, css);
  const rules = out.slice(css, endCss);
  const cleaned = rules.replace(
    new RegExp(`#${root} (?:\\.rumorTier|#areaMissionWrap |#questLinkList )[^{}]*\\{[^{}]*\\}`, 'g'),
    ''
  );
  return out.slice(0, css) + cleaned + out.slice(endCss);
}

function tierPanel(s: string): string {
  const first = s.indexOf("root.innerHTML='<style>'");
  let out = s.slice(0, first) + "root.innerHTML='<style>'+T+U+" + s.slice(s.indexOf("'</style><style>'", first));
  out = replaceAllStr(out, 'pointModel:{point,missionCount:', 'pointModel:{point,completedAt:p.done===true,missionCount:');
  out = replaceAllStr(
    out,
    'scene.hidden=false;',
    "scene.hidden=false;const globalBack=doc.querySelector('#globalBackBtn:not(.off)');back.hidden=!!(backBound&&globalBack&&globalBack.offsetWidth);"
  );
  out = replaceAllStr(out, "back.textContent='返回首页';", "back.hidden=false;back.textContent='返回首页';");
  out = replaceAllStr(
    out,
    'const bg=p.bg||r.bg;',
    "if(note.textContent){panel.setAttribute('aria-description',note.textContent);note.textContent='';}const bg=p.bg||r.bg;"
  );
  return out;
}

function dazeSelection(page: string, event: number): string {
  const root = `daze${event}`;
  const out = tierStyle(page, root);
  const start = out.indexOf(`function openDaze${event}(cap){`);
  const end = out.indexOf('return {dispose()', start);
  let s = tierPanel(out.slice(start, end));
  s = s.slice(0, s.indexOf('if(goal){const [mt,v]')) + s.slice(s.indexOf("for(const e of ['.gaugeWrap'"));
  s = replaceAllStr(
    s,
    "$('.needAp')?.classList.remove('pointFrame');",
    "const row=f.template(temp.content.querySelector('#questPartsTemp').textContent);"
  );
  const custom = s.indexOf('toggle.textContent=mission?');
  const guard = s.indexOf(event === 1008 ? 'const peek=' : 'const offer=cap.firstHelpers,peek=', custom);
  const helpers = event === 1008 ? 'dzHelp' : 'offer';
  const allowed = replaceAllStr(
    s.slice(guard, s.indexOf(';', guard) + 1),
    'peek=!review&&!mission&&',
    'eligible=!review&&'
  );
  s =
    s.slice(0, custom) +
    "ul.className=mission?'second':'first';qs.forEach((q,i)=>{" +
    allowed +
    `const peek=eligible&&!mission,available=!!(eligible&&${helpers}.available);` +
    'const cleared=p.clearedQuests?.includes(q.id),st=cleared?{cleared:true,missions:p.stars?.[q.id]||[]}:null;' +
    "const reward=r.k==='CHALLENGE'?'ITEM_EVENT_SINGLERAID_1109_EXCHANGE_1_'+(20+10*q.rank):" +
    "'ITEM_PRESENTED_MONEY_'+(r.k==='BOSS'?(r.c>=6?3:2):qs.length===1?4:q.rank===3?2:1);" +
    "const title=r.k==='BOSS'?'首领战斗':'战斗◆'+['初级','中级','上级'][q.rank-1];" +
    `const li=singleRaidRow(row,${event},r,[q.id,q.rank,q.ap,q.difficulty,q.limit,q.missions],st,title,available,reward);` +
    "const icon=li.querySelector('.treasure .itemImg');if(icon)icon.onerror=()=>{icon.style.visibility='hidden';};" +
    "li.dataset.rank=String(q.rank);li.dataset.selected=String(i===slot);li.tabIndex=0;li.removeAttribute('aria-disabled');" +
    "li.setAttribute('role','button');li.setAttribute('aria-pressed',String(i===slot));" +
    "if(eligible)li.title+=available?' · 仅查看本档助战':' · 本档暂无可用助战';" +
    s.slice(s.indexOf('const set=()=>', guard));

  if (event === 1008) {
    const ao = s.indexOf('function areaOffer()');
    s = s.slice(0, ao) + s.slice(s.indexOf('\n', ao));
    s = replaceAllStr(s, ',areaBtn=null', '');
    s = replaceAllStr(s, 'areaOffer();', '');
    s = replaceAllStr(s, 'if(b===areaBtn){areaStart(true);return;}', '');
    s = replaceAllStr(s, 'if(areaBtn)areaBtn.disabled=false;', '');
    s = replaceAllStr(s, "if(z.fromPanel&&z.actor&&selected==='1-1'){Y(db['1-1'].asset);playing=true;}", '');
    s = replaceAllStr(s, 'if(areaBtn){areaBtn.remove();areaBtn=null;}if(!z.fromPanel)', '');
    s = replaceAllStr(s, 'function areaStart(fromPanel)', 'function areaStart()');
    s = replaceAllStr(s, 'fromPanel:fromPanel,actor:false,', '');
    s = replaceAllStr(
      s,
      'if(fromPanel&&playing){z.actor=true;d.endL2d();playing=false;}if(areaBtn)areaBtn.disabled=true;',
      ''
    );
    s = replaceAllStr(
      s,
      "&&dzArea.mode==='first')areaStart(false);else enter(b.dataset.label);",
      "&&(dzArea.mode==='first'||dzArea.mode==='choice'))areaStart();else{areaQuiet=false;enter(b.dataset.label);}"
    );
  }
  return out.slice(0, start) + s + out.slice(end);
}

function crossSelection(page: string): string {
  const out = tierStyle(page, 'cross1023');
  const start = out.indexOf('function openCross1023(cap){');
  const end = out.indexOf('return {dispose()', start);
  let s = replaceAllStr(
    tierPanel(out.slice(start, end)),
    "$('.needAp')?.classList.remove('pointFrame');",
    "const tpl=temp.content.querySelector('#questPartsTemp').textContent," +
      'row=f.template(tpl.replace(\'<span class="treasure">\',\'<% if(model.missionRewardObj){ %>$&\')' +
      '.replace(\'<span class="touchObj">\',\'<% } %>$&\'));'
  );
  const custom = s.indexOf('toggle.textContent=mission?');
  s =
    s.slice(0, custom) +
    "ul.className=mission?'second':'first';qs.forEach((q,i)=>{" +
    'const reward=known&&q.id===known.questBattleId,lines=q.missions||[],battle={sectionIndex:q.rank};' +
    "const tier=['初级','中级','上级'][q.rank-1],title=r.k==='BOSS'?'首领战斗':tier?'战斗◆'+tier:'战斗';" +
    'const model={title:title+(q.difficulty==null?\'\':\'　<small style="color:inherit">难度 \'+q.difficulty+\'</small>\'),' +
    "fontColor:r.k==='BOSS'?'colorB':r.k==='CHALLENGE'?'colorD':'colorA',canPlay:q.cleared===true,cleared:q.cleared===true," +
    "missionRewardObj:reward?a.itemSet('ITEM_PRESENTED_MONEY_1'):null,questBattle:battle};" +
    "for(let j=0;j<3;j++){battle['missionMaster'+(j+1)]={description:lines[j]||''};" +
    "if(p.stars?.[q.id]?.[j])model['missionStatus'+(j+1)]='CLEARED';}" +
    "const li=el('li','quest');li.innerHTML=row({model});" +
    "if(lines.filter(Boolean).length<3)li.querySelector('.mission').remove();" +
    "Array.from(li.querySelector('.secondView').children).forEach((e,j)=>{if(!lines[j])e.remove();});" +
    s.slice(s.indexOf('li.dataset.rank=', custom), s.indexOf("li.append(el('strong'", custom)) +
    s.slice(s.indexOf('const set=()=>', custom));
  return out.slice(0, start) + s + out.slice(end);
}

function bellSelection(page: string): string {
  const start = page.indexOf('function openBell1015(cap){');
  const end = page.indexOf('return {dispose:', start);
  let s = page.slice(start, end);
  const img = '/magica/resource/image_web/event/singleraid/';
  const area = '#bell1015 #EventSingleRaidSelect #areaMissionWrap';
  const css =
    replaceAllStr(detailStyle('bell1015'), '.rscene:not([hidden])~.rback', '.details:not([hidden])~.foot button') +
    '#bell1015 .details:not([hidden])~.foot{position:absolute;inset:0;max-width:none;pointer-events:none}' +
    '#bell1015 .details:not([hidden])~.foot button{position:absolute;pointer-events:auto;z-index:10}' +
    `${area}{width:530px;right:0}` +
    `${area} .bg{background-image:url(${img}1015/quest/bg_area_mission.png)}` +
    `${area} .missionState{top:-17px;left:-105px;background-image:url(${img}1015/quest/bg_icon_area_mission.png)}` +
    `${area} .missionState .icon{top:1px;left:11px;background-image:url(${img}common/quest/icon_area_mission_notclear.png)}` +
    `${area} .missionState.clear .icon{background-image:url(${img}common/quest/icon_area_mission_clear.png)}` +
    `${area} .missionState.clear .text{top:50px;left:11px;background-image:url(${img}common/quest/icon_area_mission_clear_text.png)}`;
  s = s.slice(0, s.indexOf('#bell1015 .right{')) + s.slice(s.indexOf('#bell1015 .foot{'));
  s = s.slice(0, s.indexOf('<article class="right">')) + s.slice(s.indexOf('</div><div class="foot">'));
  s = replaceAllStr(
    s,
    "root.innerHTML='<style>#bell1015",
    `root.innerHTML='<style>'+T.replace(/common\\/quest\\/(bg_title_header|bg_quest_battle|bg_boss_battle)\\.png/g,'1015/quest/$1.png')+U+'${css}</style><style>#bell1015`
  );
  const tiers = s.indexOf('function tiers(r)');
  s =
    s.slice(0, tiers) +
    'const backgrounds={' +
    "'1-1':20073,'1-2':46001,'1-4':20073,'1-BOSS':46001," +
    "'2-1':20083,'2-2':20083,'2-3':46105,'2-BOSS':46001," +
    "'3-1':21203,'3-2':46104,'3-3':20103,'3-4':20101,'3-BOSS':46103," +
    "'4-1':20091,'4-2':20073,'4-3':46103,'4-4':20093,'4-BOSS':46000," +
    "'5-1':20101,'5-2':20091,'5-3':20073,'5-4':20093,'5-BOSS':46105," +
    "'6-1':21203,'6-2':20081,'6-3':20103," +
    "'7-BOSS':46001," +
    "'8-1':20091,'8-2':20092,'8-3':20092,'8-4':20103,'8-BOSS':46000," +
    "'9-2':21203," +
    "'10-2':20121,'10-BOSS':46001," +
    "'11-1':20093,'11-2':20073,'11-3':20112," +
    "'12-1':20111,'12-2':20111,'12-BOSS':46000," +
    "'13-BOSS':20111," +
    '},render=f.template(S);' +
    "function fit(){const text=q('.serifFont'),box=q('.charaSerif');if(!picked||!text||box.hidden)return;" +
    "for(let size=20;size>=12;size--){text.style.fontSize=size+'px';const rect=text.getBoundingClientRect();" +
    "if(text.scrollWidth<=text.clientWidth+1&&rect.top>=q('.charaName').getBoundingClientRect().bottom+5&&rect.bottom<=box.getBoundingClientRect().bottom-4)break;}}" +
    "function detail(k,r,p){const boss=r.k==='BOSS',goal=r.m,done=p.state==='任务已达成',first=r.q[0]," +
    "point={eventId:1015,pointType:boss?'BOSS':'LARGE',areaNo:r.c,areaSubNo:k.split('-')[1],title:r.title," +
    "missionType:goal?goal[0]:'',missionRequiredCount:goal?goal[1]:0,displayCharaName:'',displayCharaMessage:''};" +
    "const temp=doc.createElement('template');temp.innerHTML=render({eventObj:{eventId:1015,eventType:'SINGLERAID',parameterMap:{}}," +
    'section:{questBattleList:[{questBattle:{ap:first[2],limitTurn:first[3]}}]},' +
    'pointModel:{point,completedAt:done,missionCount:done?point.missionRequiredCount:0,missionRewardObjArr:[]}});' +
    "const rowText=temp.content.querySelector('#questPartsTemp').textContent," +
    'row=f.template(rowText.slice(0,rowText.indexOf(\'<span class="treasure">\')));' +
    "det.replaceChildren(temp.content.querySelector('#EventSingleRaidSelect'));" +
    "q('.debugArea')?.remove();q('.rewardWrap').hidden=true;q('#areaMissionWrap').hidden=!goal;" +
    "q('.gaugeWrap').hidden=q('#arenaMissionCountWrap').hidden=!done||!goal;" +
    "if(boss&&goal)q('.missionTitle').textContent='击败首领 · '+goal[1].toLocaleString('zh-CN')+' HP';" +
    "q('.turn').hidden=first[3]==null;q('.needAp').hidden=first[2]==null;" +
    "const ul=q('#questLinkList'),toggle=q('.missionBtn');" +
    "r.q.forEach(function(t,i){const battle={sectionIndex:i+1},lines=t[4],li=node('li','quest');" +
    "lines.forEach((line,j)=>battle['missionMaster'+(j+1)]={description:line||''});" +
    'li.innerHTML=row({model:{title:(boss?\'首领战斗\':\'战斗◆\'+t[0])+\'　<small style="color:inherit">难度 \'+t[1]+\'</small>\',' +
    "fontColor:boss?'colorB':'colorA',questBattle:battle}});" +
    "if(lines.filter(Boolean).length<3)li.querySelector('.mission').remove();" +
    "Array.from(li.querySelector('.secondView').children).forEach((e,j)=>{if(!lines[j])e.remove();});" +
    "li.setAttribute('aria-disabled','true');ul.appendChild(li);});" +
    "function flip(){stars=!stars;ul.className=stars?'second':'first';toggle.setAttribute('aria-pressed',String(stars));}" +
    "toggle.setAttribute('role','button');toggle.tabIndex=0;toggle.setAttribute('aria-pressed','false');" +
    "toggle.addEventListener('click',flip);toggle.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();flip();}});" +
    "const globalBack=doc.querySelector('#globalBackBtn:not(.off)');bk.hidden=!!(bound&&globalBack&&globalBack.offsetWidth);}" +
    s.slice(s.indexOf('function choose(k)', tiers));
  s =
    s.slice(0, s.indexOf("q('h2').textContent")) +
    "detail(k,r,p);q('.charaSerif').hidden=!paired;q('.charaName').textContent=paired?l.cnName:'';" +
    "q('.serifFont').textContent=paired?l.cn:'';note.textContent='';fit();d.changeBg(backgrounds[k]?'bg_adv_'+backgrounds[k]+'.jpg':'web_black.jpg');" +
    s.slice(s.indexOf('if(paired&&r.ids.includes(id))'));
  s = replaceAllStr(s, 'var preserved=false;', '');
  s = replaceAllStr(s, 'paired=true;preserved=true;', 'paired=true;');
  s = replaceAllStr(s, "picked='';menu.hidden=false;", "picked='';det.replaceChildren();bk.hidden=false;menu.hidden=false;");
  s = replaceAllStr(
    s,
    "if(picked){if(b.dataset.a==='tiers'){stars=!stars;tiers(bell1015Defs[picked]);}return;}",
    'if(picked)return;'
  );
  s = replaceAllStr(s, 'a.setGlobalView();', "window.addEventListener('resize',fit);a.setGlobalView();");
  let out = page.slice(0, start) + s + page.slice(end);
  const dispose = out.indexOf('closed=true;', start);
  out = out.slice(0, dispose) + "window.removeEventListener('resize',fit);" + out.slice(dispose);
  return out;
}

function nanoSelection(page: string): string {
  const start = page.indexOf('function openBlueMap(cap) {');
  const end = page.indexOf('return {dispose:function()', start);
  let s = page.slice(start, end);
  const scope = '#dependenceBlueSelection';
  const area = `${scope} #EventSingleRaidSelect #areaMissionWrap`;
  const img = '/magica/resource/image_web/event/singleraid/common/quest/';
  const css =
    detailStyle('dependenceBlueSelection') +
    `${scope}.nanoDetail .dbReturn{top:0!important;left:0;right:auto!important;bottom:auto!important;width:96px;height:65px;` +
    'background:transparent url(/magica/resource/image_web/common/global/global_back.png) right 9px/89px 43px no-repeat;' +
    'border:0;padding:0;border-radius:0;font-size:0;z-index:12}' +
    `${area}{width:530px;right:0}` +
    `${area} .missionState{top:-17px;left:-105px}` +
    `${area} .missionState .icon{top:1px;left:11px;background-image:url(${img}icon_area_mission_notclear.png)}` +
    `${area} .missionState.clear .icon{background-image:url(${img}icon_area_mission_clear.png)}` +
    `${area} .missionState.clear .text{top:50px;left:11px;background-image:url(${img}icon_area_mission_clear_text.png)}`;
  const detail =
    '    var nanoPage=null;\n' +
    '    if(nano){\n' +
    '      root.dataset.selectionEdition=String(cap.eventId);\n' +
    "      window.addEventListener('resize',fitNanoCaption);\n" +
    '    }\n' +
    '    function fitNanoCaption(){\n' +
    '      if(!nanoPage)return;\n' +
    "      var text=find('.serifFont'),name=find('.charaName'),box=find('.charaSerif');\n" +
    '      for(var size=20;size>=12;size--){\n' +
    "        text.style.fontSize=size+'px';\n" +
    '        var rect=text.getBoundingClientRect();\n' +
    '        if(text.scrollWidth<=text.clientWidth+1&&rect.top>=name.getBoundingClientRect().bottom+4&&rect.bottom<=box.getBoundingClientRect().bottom-4)break;\n' +
    '      }\n' +
    '    }\n' +
    '    function nanoOffer(p,id){\n' +
    '      if(review)return null;\n' +
    '      if(cup){\n' +
    '        var offer=cap.firstSupportPreview,q=offer&&offer.questBattle;\n' +
    "        return p.source==='opening'&&cap.mode==='opening'&&p.sectionId===506301&&id===5063011&&offer&&offer.scope==='ordinary-support-formation-only'&&q&&q.questBattleId===id&&q.sectionId===p.sectionId&&q.eventId===1063&&q.npcHelpId==='162'?q:null;\n" +
    '      }\n' +
    '      var first=p.pointId===11&&p.sectionId===509601?cap.openingFormation:p.pointId===12&&p.sectionId===509602?cap.secondFormation:p.pointId===21&&p.sectionId===509604?cap.area21Formation:null;\n' +
    '      if(!first)return null;\n' +
    '      return [first].concat(p.pointId===21&&Array.isArray(cap.area21Upper)?cap.area21Upper:[]).find(function(q){\n' +
    '        return q&&[1,2,3].includes(q.sectionIndex)&&q.sectionId===p.sectionId&&q.questBattleId===id&&id===p.sectionId*10+q.sectionIndex;\n' +
    '      });\n' +
    '    }\n' +
    '    function nanoDetail(p,c,g,r){\n' +
    '      var id=cap.eventId,opts=levelDetails[p.sectionId],m=(cup?cupMissions:nanoMissions)[p.sectionId];\n' +
    '      var goal=!review&&Array.isArray(p.observedObjective)?p.observedObjective:m;\n' +
    "      var boss=!c&&(g[7]==='BOSS'||g[7]==='EXTRA_BOSS'),done=!review&&p.observedMissionComplete===true;\n" +
    "      var known=!review&&(Number.isSafeInteger(p.observedMissionCount)||cap.mode==='opening'||done);\n" +
    "      var point={eventId:id,pointType:c?'CHALLENGE':g[7],areaNo:p.chapter,areaSubNo:p.area,title:m[2]||'',missionType:goal[0],missionRequiredCount:goal[1],displayCharaName:'',displayCharaMessage:''};\n" +
    "      var tmp=doc.createElement('template');\n" +
    "      tmp.innerHTML=f.template(S)({eventObj:{eventId:id,eventType:'SINGLERAID',parameterMap:{}},\n" +
    '        section:{questBattleList:[{questBattle:{ap:opts[0][2],limitTurn:opts[0][4]}}]},\n' +
    '        pointModel:{point:point,completedAt:done,missionCount:done?goal[1]:known?Math.min(goal[1],p.observedMissionCount||0):0,missionRewardObjArr:[]}});\n' +
    "      var row=f.template(tmp.content.querySelector('#questPartsTemp').textContent);\n" +
    "      nanoPage=tmp.content.querySelector('#EventSingleRaidSelect');\n" +
    "      var style=doc.createElement('style');\n" +
    `      style.textContent=T.replace(/common\\/quest\\/((?:bg_area_mission(?:_boss|_challenge)?|bg_boss_battle|bg_title_header|bg_quest_(?:battle|challenge)|bg_icon_area_mission|boss_gauge_[clr]|boss_num_(?:\\d|diagonal))\\.png)/g,id+'/quest/$1')+U+'${css}';\n` +
    "      nanoPage.appendChild(style);root.classList.add('nanoDetail');root.appendChild(nanoPage);\n" +
    "      find('.debugArea')?.remove();find('.rewardWrap').hidden=true;\n" +
    "      find('.charaName').textContent=r.name;find('.serifFont').textContent=r.cn.replace(/<br\\s*\\/?>|＠|\\r\\n?/gi,'\\n');\n" +
    "      find('.gaugeWrap').hidden=find('#arenaMissionCountWrap').hidden=!known;\n" +
    "      if(boss&&!known)find('.missionTitle').textContent='击败首领 · '+goal[1].toLocaleString('zh-CN')+' HP';\n" +
    "      var ul=find('#questLinkList'),toggle=find('.missionBtn');\n" +
    "      function flip(){ul.className=ul.className==='first'?'second':'first';toggle.setAttribute('aria-pressed',String(ul.className==='second'));}\n" +
    "      ul.className='first';toggle.tabIndex=0;toggle.setAttribute('role','button');toggle.setAttribute('aria-pressed','false');\n" +
    "      toggle.addEventListener('click',flip);toggle.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();flip();}});\n" +
    '      opts.forEach(function(opt,i){\n' +
    "        var quest=nanoOffer(p,opt[0]),label=['初级','中级','上级'][opt[1]-1];\n" +
    '        var st=!review&&Array.isArray(p.difficultyProgress)&&p.difficultyProgress.find(function(z){return z.id===opt[0];});\n' +
    '        // Only the three translated objectives are identical across both editions.\n' +
    '        var z=opt.slice(0,5).concat([cupDetails[cup?p.sectionId:p.sectionId-3300][i][5]]);\n' +
    '        var title=(boss?\'首领战斗\':\'战斗◆\'+label)+\'　<small style="color:inherit">难度 \'+opt[3]+\'</small>\';\n' +
    '        var state=st&&st.cleared?{cleared:true,missions:st.missions||[]}:null;\n' +
    "        var li=singleRaidRow(row,id,{k:boss?'BOSS':c?'CHALLENGE':'AREA'},z,state,title,!!quest,null);\n" +
    "        li.title=(boss?'首领战斗':'战斗◆'+label)+' · 难度 '+opt[3]+' · AP '+opt[2]+' · '+opt[4]+' 回合';\n" +
    '        ul.appendChild(li);\n' +
    '        if(!quest)return;\n' +
    "        li.setAttribute('aria-disabled','false');\n" +
    "        li.addEventListener('click',function(ev){\n" +
    "          ev.stopPropagation();if(dead||review||!map.hidden||active!==p.sectionId||!root.contains(li)||ul.className!=='first')return;\n" +
    '          a.questSupportModel=null;a.supportUserList=null;a.strSupportPickUpUserIds=null;\n' +
    "          a.questBattleModel={questType:'SINGLERAID',eventFlag:true,eventId:id,title:cup?'Magia Clash！ 第1章 区域1':'Magia Clash！复刻 第'+(p.pointId===21?'2章 区域1':'1章 区域'+(p.pointId===11?'1':'2')),questClass:'BATTLE◆'+label,ap:quest.ap,difficulty:quest.difficulty,questBattle:quest,userQuestAdventureList:[]};\n" +
    "          location.hash='#/SupportSelect';\n" +
    '        });\n' +
    '      });\n' +
    '      fitNanoCaption();\n' +
    '    }\n';
  const setup = s.indexOf("    // Keep the current APK's original selection nameplate");
  s = s.slice(0, setup) + detail + s.slice(s.indexOf(' function firstCupCoords(e)', setup));
  s = replaceAllStr(
    s,
    'if(nano){nanoMission.hidden=true;nanoTitle.hidden=true;}',
    "if(nano){if(nanoPage)nanoPage.remove();nanoPage=null;root.classList.remove('nanoDetail');tip.hidden=back.hidden=false;}"
  );
  const select = s.indexOf('function select(p)');
  const name = s.indexOf("find('.dbName')", select);
  const other = s.indexOf('var q1096=nano', name);
  const others = replaceAllStr(
    s.slice(name, other),
    'if(cup){paintCupDifficulty(p,g,c);}else if(flower||legend||nano)',
    'if(flower||legend)'
  );
  s =
    s.slice(0, name) +
    'if(nano){bubble.hidden=tip.hidden=true;nanoDetail(p,c,g,r);}else{' +
    others +
    '}' +
    s.slice(s.indexOf('var bg=cup&&p.observedBg', other));
  s = replaceAllStr(
    s,
    'a.addBackHandler(overview);boundBack=true;}}',
    "a.addBackHandler(overview);boundBack=true;}if(nano){var globalBack=doc.querySelector('#globalBackBtn:not(.off)');back.hidden=!!(boundBack&&globalBack&&globalBack.offsetWidth);}}"
  );
  return page.slice(0, start) + s + page.slice(end);
}

function rebelSelection(page: string): string {
  const start = page.indexOf('function openRebel1101(cap){');
  const end = page.indexOf('return {dispose:function()', start);
  let s = page.slice(start, end);
  s =
    s.slice(0, s.indexOf('var story1101Busy')) +
    'var story1101Busy=false,story1101Signal=null,shown=false;\n' +
    "function leave1101Story(restore){if(story1101Signal){story1101Signal.off('nativeCallback.rebel1101PointStory');story1101Signal=null;}" +
    'if(!story1101Busy)return;story1101Busy=false;d.setWebView(true);if(a.tapBlock)a.tapBlock(false);' +
    "if(restore&&!dead&&selected===510101){d.startBgm('bgm03_story23');d.changeBg('bg_adv_'+defs[510101].bg+'.jpg');Y(510101);}}\n" +
    "function opening(){var key='510101-1_oOSSr',seen=a.storage&&a.storage.userQuestAdventureList;" +
    "if(shown||cap.partial||review||!records[510101]||records[510101].from!=='opening'||typeof d.startStory!=='function'||(seen&&seen.findWhere&&seen.findWhere({adventureId:key})))return false;" +
    "var signal=$('#commandDiv');if(!signal.length)return false;shown=story1101Busy=true;story1101Signal=signal;" +
    "signal.one('nativeCallback.rebel1101PointStory',function(){leave1101Story(true);});" +
    'try{if(a.tapBlock)a.tapBlock(true);d.setWebView(false);d.startStory(key);return true;}' +
    'catch(err){shown=false;leave1101Story(true);return true;}}\n' +
    s.slice(s.indexOf('var doc=a.doc'));
  const css = s.indexOf("root.innerHTML='<style>'");
  s = s.slice(0, css) + "root.innerHTML='<style>'+T+U+'</style><style>'+\"" + s.slice(s.indexOf('#rebel1101{position', css));
  const skin = s.indexOf('#rebel1101 #EventSingleRaidSelect #titleWrap');
  s = s.slice(0, skin) + detailStyle('rebel1101') + s.slice(s.indexOf('#rebel1101 .rover{', skin));
  s = replaceAllStr(
    s,
    "native.querySelector('.chapter').textContent=r.k==='CHALLENGE'?'挑战区域':'第 '+r.c+' 章'+(r.k==='BOSS'?' · 首领':' · 区域 '+r.a);",
    "if(r.k==='CHALLENGE')native.querySelector('.chapter').textContent='挑战区域';"
  );
  s = replaceAllStr(
    s,
    "note.textContent=r.k==='BOSS'&&p.state==='任务已达成'?'首领已击败 · 仅回看':credit;",
    "note.textContent='';"
  );
  s = replaceAllStr(s, 'function select(id){', 'function select(id,enter){');
  s = replaceAllStr(s, 'else if(b.dataset.sid)select(Number(b.dataset.sid));', 'else if(b.dataset.sid)select(Number(b.dataset.sid),true);');
  s = replaceAllStr(
    s,
    "d.changeBg('bg_adv_'+r.bg+'.jpg');if(nativeActor)Y(id);fit();",
    "fit();if(enter&&id===510101&&nativeActor&&opening())return;d.changeBg('bg_adv_'+r.bg+'.jpg');if(nativeActor)Y(id);"
  );
  s = replaceAllStr(
    s,
    "back.textContent='返回关区';",
    "back.textContent='返回关区';var globalBack=doc.querySelector('#globalBackBtn:not(.off)');back.hidden=!!(backBound&&globalBack&&globalBack.offsetWidth);"
  );
  s = replaceAllStr(s, "back.textContent='返回首页';", "back.hidden=false;back.textContent='返回首页';");
  const rows = s.indexOf("var apBox=native.querySelector('.needAp')");
  s =
    s.slice(0, rows) +
    "var req=native.querySelector('#questDetailWrap .missionBtn'),ul=native.querySelector('#questLinkList')," +
    "row=f.template(temp.content.querySelector('#questPartsTemp').textContent);" +
    "req.dataset.act='missions';req.setAttribute('role','button');req.tabIndex=0;req.setAttribute('aria-pressed','false');" +
    "function toggle(e){if(dead||selected!==id||story1101Busy)return;e.preventDefault();mission=!mission;ul.className=mission?'second':'first';req.setAttribute('aria-pressed',String(mission));}" +
    "req.addEventListener('click',toggle);req.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' ')toggle(e);});" +
    'r.q.forEach(function(z){var st=(p.q||[]).find(function(q){return q.id===z[0];}),' +
    "title=r.k==='BOSS'?'战斗':'战斗◆'+['初级','中级','上级'][z[1]-1]," +
    "li=singleRaidRow(row,1101,r,z,st,title,!review&&id===510101&&p.from==='opening');ul.appendChild(li);});\n" +
    s.slice(s.indexOf('var quest=cap.firstFormationQuest;', rows));
  const pick = s.indexOf("var pick=el('button'");
  s =
    s.slice(0, pick) +
    'var pick=ul.querySelector(\'[data-quest="5101011"]\');pick.removeAttribute(\'aria-disabled\');pick.setAttribute(\'role\',\'button\');pick.tabIndex=0;' +
    "pick.title+=' · 只核对当前队伍与本关敌人；未开放结算，不消耗 AP。';pick.setAttribute('aria-label',pick.title);" +
    "pick.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();pick.click();}});" +
    s.slice(s.indexOf("pick.addEventListener('click'", pick));
  return page.slice(0, start) + s + page.slice(end);
}

function originalSelections(page: string): string {
  let out = page;
  out = periodSelection(out, 'rumorsFirst1075', 'openRumorsFirst', 1075);
  out = periodSelection(out, 'rumorsReplay1122', 'openRumorsReplay', 1122);
  out = periodSelection(out, 'rebel1065', 'openRebel1065', 1065);
  out = periodSelection(out, 'rebel1061', 'openRebel1061', 1061);
  out = periodSelection(out, 'rebel1072', 'openRebel1072', 1072);
  out = dazeSelection(out, 1008);
  out = dazeSelection(out, 1109);
  out = crossSelection(out);
  out = bellSelection(out);
  out = nanoSelection(out);
  const insertAt = out.indexOf('function openRumorsFirst(cap){');
  out = out.slice(0, insertAt) + detailRow() + out.slice(insertAt);
  return originalDialogue(rebelSelection(out));
}

function withRecordedFlowerSix(page: string): string {
  return replaceAllStr(
    page,
    'function coords(e){if(cup)return firstCupCoords(e);',
    "function coords(e){if(e&&e.source==='owned-dated-1123-six-quest'){\n" +
      " var t=C.getPageJson().currentTime,late=t>='2021/01/29 16:00:00',q=e.difficultyProgress;\n" +
      " if(!flower||cap.eventId!==1123||cap.schema!=='selection-map-1123/1'||cap.readOnly!==true||cap.mode!=='saved'||cap.chapterSixClear!==true||e.kind!=null||e.status!=='RECORDED'||e.sectionId!==512320||e.pointId!==61||e.chapter!==6||e.area!==1||e.x!==1840||e.y!==1184||typeof t!=='string'||!/^2021\\/(01\\/(2[5-9]|3[01])|02\\/0[1-5]) ([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d$/.test(t)||t<'2021/01/25 18:00:00'||t>'2021/02/05 14:59:59'||cap.phase!==(late?2:1))return false;\n" +
      ' return Array.isArray(q)&&q.length===3&&q.every(function(z,i){return z&&z.id===5123201+i&&(z.playable===null&&z.cleared===null||z.playable===true&&z.cleared===true);})&&q.some(function(z){return z.cleared===true&&z.playable===true;});\n' +
      ' }if(cup)return firstCupCoords(e);'
  );
}

function bindDazeRerun(page: string, retailRows: boolean): string {
  const prefix = retailRows ? 'eligible=!review&&' : 'peek=!review&&!mission&&';
  const match = `const offer=cap.firstHelpers,${prefix}selected==='1-1'&&q.id===5109111&&offer&&offer.mode==='support-readonly'&&offer.quest&&offer.quest.eventId===1109&&offer.quest.sectionId===510911&&offer.quest.questBattleId===5109111;`;
  const both = `const second=selected==='1-2'&&q.id===5109121,offer=second?cap.secondHelpers:cap.firstHelpers,${prefix}(second||selected==='1-1'&&q.id===5109111)&&offer&&offer.mode==='support-readonly'&&offer.quest&&offer.quest.eventId===1109&&offer.quest.sectionId===(second?510912:510911)&&offer.quest.questBattleId===q.id;`;
  let out = replaceAllStr(page, match, both);
  out = replaceAllStr(out, "title:'Another Daze 复刻 第1章 区域1'", "title:'Another Daze 复刻 第1章 区域'+(second?'2':'1')");
  out = replaceAllStr(
    out,
    "difficulty:offer.quest.difficulty,questBattle:offer.quest,userQuestAdventureList:rows,offlineDazeSupportPreview:true};location.hash='#/SupportSelect';return;}slot=i;paint();};",
    "difficulty:offer.quest.difficulty,questBattle:offer.quest,userQuestAdventureList:rows,offlineDazeSupportPreview:true};if(second)a.historyArr=['MyPage','EventSingleRaidTop/5109121'];location.hash='#/SupportSelect';return;}slot=i;paint();};"
  );
  const fm = out.indexOf('function openDaze1109(cap){');
  const ft = fm < 0 ? -1 : out.indexOf('function tap(e)', fm);
  const fe = ft < 0 ? -1 : out.indexOf('root.remove();}};', ft);
  if (fm >= 0 && ft > fm && fe > ft && fm === out.lastIndexOf('function openDaze1109(cap){')) {
    let sub = out.slice(ft, fe);
    if (sub.includes('else if(b.dataset.label)enter(b.dataset.label);') && sub.includes('if(dead)return;dead=true;if(backBound)')) {
      sub = replaceAllStr(
        replaceAllStr(sub, 'else if(b.dataset.label)enter(b.dataset.label);', 'else if(b.dataset.label)chooseMemory(b.dataset.label);'),
        'if(dead)return;dead=true;if(backBound)',
        'if(dead)return;dead=true;stopMemory();if(backBound)'
      );
      if (retailRows) sub = replaceAllStr(sub, 'function tap(e){', 'function tap(e){if(memoryRun)return;');
      let firstRoute =
        " let memoryRun=null;\n function stopMemory(){const z=memoryRun;if(!z)return;memoryRun=null;if(z.signal)z.signal.off('.cnDz1109First');if(z.native)d.setWebView(true);if(a.tapBlock)a.tapBlock(false);}\n function chooseMemory(k){\n  const m=cap.firstMemory;if(k!=='1-1'||review||!m||m.story!=='510911-1_RK87H'||m.sectionId!==510911||!m.ticket){enter(k);return;}\n  if(memoryRun||dead)return;const z={};memoryRun=z;if(a.tapBlock)a.tapBlock(true);const live=()=>!dead&&memoryRun===z,fail=()=>{if(live())stopMemory();};\n  function send(action,cb){const arg={sectionId:m.sectionId,adventureId:m.story,offlineDazeMemoryTicket:m.ticket,offlineDazeMemoryAction:action};\n   const req=C.ajaxPost(a.linkList.userQuestAdventureRegist,arg,r=>{if(live())cb(r);});if(req&&req.fail)req.fail(fail);}\n  try{send('prepare',r=>{if(!r||!r.offlineDazeMemoryPrepared)return fail();try{\n   z.signal=window.jQuery('#commandDiv');z.signal.one('nativeCallback.cnDz1109First',(e,v)=>{if(!live())return;if(v&&(v.isSaved||v.error||v.cancelled))return fail();if(z.native){z.native=false;d.setWebView(true);}try{\n    send('played',s=>{if(!s||!s.offlineDazeMemoryPlayed)return fail();if(s.userQuestAdventureList&&a.responseSetStorage)a.responseSetStorage(s);cap.firstMemory=null;stopMemory();enter(k);});}catch(e){fail();}});\n   z.native=true;d.setWebView(false);d.startStory(m.story);\n  }catch(e){fail();}});}catch(e){fail();}\n }\n";
      if (retailRows) {
        const post = 'const req=C.ajaxPost(a.linkList.userQuestAdventureRegist,arg,r=>{if(live())cb(r);});if(req&&req.fail)req.fail(fail);';
        const send =
          'const url=a.linkList.userQuestAdventureRegist,body=JSON.stringify(arg),doc=window.jQuery(a.doc);' +
          'const done=(e,x,s)=>{if(live()&&s&&s.url===url&&s.data===body)fail();};' +
          "z.unbind=()=>{doc.off('ajaxComplete.cnDz1109First',done);z.unbind=null;};doc.on('ajaxComplete.cnDz1109First',done);" +
          'C.ajaxPost(url,arg,r=>{if(live()){z.unbind();cb(r);}});';
        firstRoute = replaceAllStr(
          replaceAllStr(firstRoute, 'memoryRun=null;if(z.signal)', 'memoryRun=null;if(z.unbind)z.unbind();if(z.signal)'),
          post,
          send
        );
      }
      out = out.slice(0, ft) + firstRoute + sub + out.slice(fe);
    }
  }
  return out;
}

const JS91_HASH = '104db793883fdef776a08e45c447a07aff52509cff1e91ed6764e78c03079c03';

const LEGACY_CUMULATIVE_HASHES = new Set<string>([
  'ef8d505d8d0fec637fa3fce79f5ab59d39e4aee8c4df65ec2b1da32494e18ba8',
  '23cef57647d8e9ad0c1ca9929fbfefed2a65cf6203745b5f792d079b38d39dea',
  '167ab1c30dfb8815829d21b51158a02f4be6c2b93fee49c668c768f7a31124f2',
  '6967e9be96d5edb9a60e5b1a8222974b4b14e6c5aab1177a7ba4c7462e4c1747',
  '32d0bd597dc96c16a1a10331b3b979eed21bcaee12c1c8d13eca21094d0f8489',
  '84cce06cb3b0233bb25c0f0a220704f66386f170b6dc4c189f95731d2f2d26f7',
  '067e68b25c21fcc77258ba7018898efc901737fa7df87b818909ea7309107901',
  'c2456cbda8f7fba603781760153366a8e6321c48a2b7a8961507ee8dd7ca6fdd',
  '89fb671c90c2301fa1ca4d897e3d67be4780c7290202ebf3e4ff993dccf6064c',
  '5f0ca1eda570a3e1b5654bd3cd25cbe7dde1876bc0f117863579d08befa909ff',
  '3e36f6692dde3d3ed564314ab40b832cf10a1cc7baf715aada413bd3941f08f4',
  'de62cec6cd16d6478200277b36394a3f22ea96ce80b687a95e19446baef44f46',
  'd4dc82d8e99a7a07d3321e7fa56220758b3e4e92ff40a599f6b1b036e361ab36',
  'd15a89ef83cf6565db5c7572040e6b31c60d3d04b117e2c03d2e44594dc39b93',
  'a94a44555a04c915bcca18baef9fa246448e9ef2cfb614b91fddb82d5e68cb01',
  '171806d066bfbbde236d8d3c3839214e3612955445fe43ecef4610fbc322cfc6',
  '2055f3f7bbc23e46530f256552c94f64e9211e8c26f0c97c764cc85e6231d92c',
  'a398b13c6d5e12f50171b2c2057d47cd0a08e914d4dea0841772504fd5cb6a83',
  '5c5a3d5058a7fe07fe6f80fa879308da9af7928c70498a4847176f9c34fbe1a9',
  '96b932605ccdb45a32fdf2fc7d04f7dc2031eb68fda83213f2a7b2da6e039611',
  '6f9aaa5e52573175313f669bfc8d4df8f68e60d2c966c36b15597125f104f4a3',
  'a833cabd9d87169247a4793b066dc41c3e827ea020ff3086f7e48873182a5844',
  'c902ee2522596095348bd60b7dbe2b703fc1746bbe9ec8516b3cc69e11349c63',
  'dbc52d0d2744bd78485bc725999e72d1ff8cecb00f50038f6d6b71f8e61b1043',
  'd9b89fa5c41bffd487145bd81ae2d8244f0d564f187f0b7c1ce69e8b148c0f75',
  '8fdb6b1ee15264e8a75728e76e0fb2e75c458ccf8cf203a3255682e0f5b3e2cd',
  'c880df3fd0ccea3fb9e70699a96e73c642accf5ccdd817fd1219a718e5119acf',
  '6e308f6453f0fd374830324d1242a8d9a5f75e40d7d06e6756ea898b747593a5',
  '6e63af5515cf6cb697027fb853485eadc070f60c567e8780e49b041f6040b762',
  'c40bc785e7849897e7edba8771452cbca61c2316526b4d6d619dd8588ec580ae',
  'a7e33667ef0e84c97cddc080eb655e39852ebcb681176c53b54a480bf8d49dfd',
]);

const PACK56_DAZE_HASHES = new Set<string>([
  '8fdb6b1ee15264e8a75728e76e0fb2e75c458ccf8cf203a3255682e0f5b3e2cd',
  'c880df3fd0ccea3fb9e70699a96e73c642accf5ccdd817fd1219a718e5119acf',
  '6e308f6453f0fd374830324d1242a8d9a5f75e40d7d06e6756ea898b747593a5',
  '6e63af5515cf6cb697027fb853485eadc070f60c567e8780e49b041f6040b762',
  'c40bc785e7849897e7edba8771452cbca61c2316526b4d6d619dd8588ec580ae',
]);

const PERIOD_FRAME_HASH = '6e308f6453f0fd374830324d1242a8d9a5f75e40d7d06e6756ea898b747593a5';
const RAID1129_OPENING_HASH = '7a7cad3bfd6edcc55de6b41a1ea6fd0ec14e3d436a755504153ef2b3da7e2c35';

export function applyRaid1129SingleRaidTop(input: Buffer): Buffer {
  const digest = sha256Hex(input);
  if (digest === JS91_HASH) {
    let page = input.toString('utf8');
    page = replaceAllStr(
      page,
      'function bell1015Native(mdl){',
      replaceAllStr(BELL1015_PERIOD_PAIRS, "||k==='10-2')return n===", "||k==='10-2'||k==='7-3'||k==='9-BOSS')return n===")
    );
    page = replaceAllStr(page, 'bothEmpty&&!rebelFitPair(r.line,n,t))', 'bothEmpty&&!bell1015WitnessPair(key,r.line,n,t))');
    page = replaceAllStr(
      page,
      'r=bell1015Defs[k],p=saved[k]||{},l=r.line,paired=!p.line||rebelFitPair(l,p.line[0],p.line[1])',
      'r=bell1015Defs[k],p=saved[k]||{},l=r.line,paired=!p.line||bell1015WitnessPair(k,l,p.line[0],p.line[1])'
    );
    page = replaceAllStr(
      page,
      'var opts=levelDetails[p.sectionId];opts.forEach(function(opt){',
      'var opts=levelDetails[p.sectionId];opts.forEach(function(opt){if(legend&&!review&&c&&Array.isArray(p.recordedChallengeRanks)&&p.recordedChallengeRanks.indexOf(opt[0])<0)return;'
    );
    page = replaceAllStr(
      page,
      'var point=Object.assign({},p,{displayCharaName:r.name,displayCharaMessage:r.cn});',
      'var point=Object.assign({},p,{displayCharaName:r.name,displayCharaMessage:r.cn});\n    var area=e===1101 && rebel1101Defs && rebel1101Defs[id];\n    if(area && area.pid===p.pointId && p.title===area.jpTitle)point.title=area.title;'
    );
    page = bell1015RecordedMissions(cross1072BookTitle(page));
    const label =
      "var label=!r.m?'区域任务':r.k==='BOSS'?'击败首领':r.m[0]==='TOTAL_DAMAGE'?'累计造成 '+r.m[1].toLocaleString('en-US')+' 点伤害':'击败 '+r.m[1]+' 名敌人';native.querySelector('.missionTitle').textContent=label;";
    const start = page.indexOf('function openRebel1101(cap){');
    const at = start < 0 ? -1 : page.indexOf(label, start);
    if (at >= 0) page = page.slice(0, at) + page.slice(at + label.length);
    return Buffer.from(bindDazeRerun(originalSelections(withRecordedFlowerSix(page)), true), 'utf8');
  }

  if (LEGACY_CUMULATIVE_HASHES.has(digest)) {
    let page = input.toString('utf8');
    page = replaceAllStr(
      page,
      '    var shown=cap.points.filter(coords)',
      "    var hand=C.getPageJson().offlineBlueFirstAction||null,firstButton=null,firstBusy=false,firstListening=false;\r\n" +
        '    function clearFirst(){if(firstListening){$("#commandDiv").off(".blueFirst11");firstListening=false;d.setWebView(true);}if(firstButton){firstButton.remove();firstButton=null;}firstBusy=false;}\r\n' +
        "    function showFirst(pt){\r\n" +
        "      clearFirst();if(dead||review||!hand||cap.eventId!==1129||cap.mode!=='opening'||cap.incomplete||hand.eventId!==1129||pt.pointId!==11||hand.pointId!==11||pt.status!=='NEW'||pt.sectionId!==512901||hand.sectionId!==512901||hand.questBattleId!==5129011)return;\r\n" +
        '      var stage=hand.stage,quest=hand.quest,sm=hand.section;\r\n' +
        "      if(stage==='formation'&&(!quest||!sm||quest.questBattleId!==5129011||sm.sectionId!==512901||quest.sectionId!==sm.sectionId||sm.questType!=='SINGLERAID'||quest.ap!==8))return;\r\n" +
        "      firstButton=doc.createElement('button');firstButton.type='button';firstButton.className='dbFirstAction';firstButton.style.cssText='position:absolute;right:4%;bottom:18%;pointer-events:auto;max-width:47%';\r\n" +
        "      var title=doc.createElement('span');title.className='questTitle';title.textContent=stage==='opening'?'播放本期序章':stage==='pointStory'?'播放区域剧情':'进入首关编队 · AP 8（出击未开放）';firstButton.appendChild(title);\r\n" +
        "      var idx=doc.createElement('span');idx.className='questIndex';idx.dataset.questindex='1';firstButton.appendChild(idx);root.appendChild(firstButton);\r\n" +
        "      var button=firstButton;firstButton.addEventListener('click',function(ev){\r\n" +
        '        if(dead||review||firstButton!==button||!button.isConnected||active!==512901||firstBusy||a.isScrolled&&a.isScrolled())return;ev.stopPropagation();ev.preventDefault();\r\n' +
        "        if(stage==='formation'){\r\n" +
        '          var q={questBattleId:quest.questBattleId,questBattle:quest,canPlay:true},section={sectionId:sm.sectionId,section:Object.assign({},sm,{title:hand.displayTitle,questBattleList:[q]})};\r\n' +
        '          // Use the retail AP check and its unmodified SupportSelect branch. No set of earned saves, fake helper or start request here.\r\n' +
        '          var el=firstButton;D.prototype.questStart.call({model:q,parentView:{modelSend:function(){return section;}},questStart:function(){if(!dead&&el.isConnected)el.click();}},\r\n' +
        '            {preventDefault:function(){},currentTarget:title});\r\n' +
        '          return;\r\n' +
        '        }\r\n' +
        "        if((stage!=='opening'||hand.storyId!=='512901-0')&&(stage!=='pointStory'||hand.storyId!=='512901-1_xkLfz')||!hand.ticket)return;\r\n" +
        "        if(window.isBrowser){title.textContent='剧情需要游戏内播放器';return;}\r\n" +
        '        firstBusy=true;firstListening=true;firstButton.disabled=true;\r\n' +
        '        $("#commandDiv").one("nativeCallback.blueFirst11",function(){if(!firstListening||dead||review||firstButton!==button||!button.isConnected||active!==512901)return;firstListening=false;d.setWebView(true);\r\n' +
        "          var body={adventureId:hand.storyId};body[stage==='opening'?'offlinePlaybackTicket':'offlineBluePointTicket']=hand.ticket;\r\n" +
        "          C.ajaxPost(a.linkList.userQuestAdventureRegist,body,function(reply){if(dead||active!==512901||!reply||reply.resultCode!=='success')return;a.responseSetStorage(reply);\r\n" +
        "            hand=null;title.textContent='已登记，正在载入地图';a.pageObj.fetch();});\r\n" +
        '        });\r\n' +
        '        try{d.setWebView(false);d.startStory(hand.storyId,{canAuto:false,canOpenLog:false,canSkip:false});}catch(err){clearFirst();showFirst(pt);}\r\n' +
        '      });\r\n' +
        '    }\r\n\r\n\r\n' +
        '    var shown=cap.points.filter(coords)'
    );
    page = replaceAllStr(page, 'function overview(){if(dead)return;clearBack();', 'function overview(){if(dead)return;clearFirst();clearBack();');
    page = replaceAllStr(page, 'active=p.sectionId;Y(p.sectionId);', 'active=p.sectionId;Y(p.sectionId);showFirst(p);');
    page = replaceAllStr(
      page,
      'if(dead)return;dead=true;clearBack();cancelAnimationFrame(ticket);',
      'if(dead)return;dead=true;clearFirst();clearBack();cancelAnimationFrame(ticket);'
    );
    if (PACK56_DAZE_HASHES.has(digest)) {
      if (digest !== 'c40bc785e7849897e7edba8771452cbca61c2316526b4d6d619dd8588ec580ae') {
        page = showEarnedAreaMark(showEarnedAreaMark(page, 1008), 1109);
      }
      page = bindDazeRerun(page, false);
      page = replaceAllStr(page, 'function bell1015Native(mdl){', BELL1015_PERIOD_PAIRS);
      page = replaceAllStr(
        page,
        'bothEmpty&&!rebelFitPair(r.line,n,t)){\n    // Preserve a differing existing Chinese pair',
        'bothEmpty&&!bell1015WitnessPair(key,r.line,n,t)){\n    // Preserve a differing existing Chinese pair'
      );
      page = replaceAllStr(
        page,
        'r=bell1015Defs[k],p=saved[k]||{},l=r.line,paired=!p.line||rebelFitPair(l,p.line[0],p.line[1])',
        'r=bell1015Defs[k],p=saved[k]||{},l=r.line,paired=!p.line||bell1015WitnessPair(k,l,p.line[0],p.line[1])'
      );
    }
    if (digest === PERIOD_FRAME_HASH) {
      page = replaceAllStr(
        page,
        '    if(nano){\n      root.dataset.selectionEdition=String(cap.eventId);',
        '    var selectedFrameKey=0,periodFrame=cap.eventId===1102||cap.eventId===1123||cap.eventId===1129||cap.eventId===1158;\n    function mountSelectionFrame(){\n      if(dead||nativeBalloon)return;\n      root.dataset.selectionEdition=String(cap.eventId);'
      );
      page = replaceAllStr(
        page,
        'originalBubble.hidden=true;bubble.replaceWith(originalBubble);',
        "originalName.textContent=bubble.querySelector('.dbName').textContent;originalText.textContent=bubble.querySelector('.dbText').textContent;originalBubble.hidden=bubble.hidden;bubble.replaceWith(originalBubble);"
      );
      page = replaceAllStr(
        page,
        "      nanoTitle=doc.createElement('div');nanoTitle.setAttribute('class','nanoTitle');",
        "    }\n    var periodImage=null;\n    if(periodFrame){\n      periodImage=new Image();periodImage.onload=function(){if(!dead&&periodImage.naturalWidth===448&&periodImage.naturalHeight===160){mountSelectionFrame();fitNanoCaption();}};\n      periodImage.src='/magica/resource/image_web/page/quest/questBattle/bg_serif_2.png';\n    }\n    if(nano){mountSelectionFrame();\n      nanoTitle=doc.createElement('div');nanoTitle.setAttribute('class','nanoTitle');"
      );
      page = replaceAllStr(
        page,
        "      window.addEventListener('resize',fitNanoCaption);\n    }",
        "    }\n    if(nano||periodFrame)window.addEventListener('resize',fitNanoCaption);"
      );
      page = replaceAllStr(
        page,
        'function fitNanoCaption(){if(!nano||!nativeBalloon||bubble.hidden)return;',
        "function fitNanoCaption(){if(!nativeBalloon||bubble.hidden)return;if(periodFrame)bubble.style.left=first&&selectedFrameKey===510201&&root.clientWidth===1024&&root.clientHeight===576?'12.5px':'';"
      );
      page = replaceAllStr(
        page,
        'if(nano){showNanoPanel(p,c,g,r);fitNanoCaption();}var bg=',
        'selectedFrameKey=p.sectionId;if(nano)showNanoPanel(p,c,g,r);if(nano||periodFrame)fitNanoCaption();var bg='
      );
      page = replaceAllStr(
        page,
        "if(nano)window.removeEventListener('resize',fitNanoCaption);",
        "if(periodImage)periodImage.onload=null;if(nano||periodFrame)window.removeEventListener('resize',fitNanoCaption);"
      );
      page = withRecordedFlowerSix(page);
      page = replaceAllStr(
        page,
        "      find('.dbName').textContent=r.name;",
        "      if(!review&&flower&&p.status==='RECORDED'&&p.source==='owned-dated-1123-six-quest')tip.textContent+=' · 战斗记录回看（地图状态未留存）'; find('.dbName').textContent=r.name;"
      );
      page = cross1072BookTitle(page);
    }
    return Buffer.from(bell1015RecordedMissions(page), 'utf8');
  }

  if (digest !== RAID1129_OPENING_HASH) return input;
  let src = input.toString('utf8');
  src = replaceAllStr(
    src,
    '  return {\n    renderRetainedSelection:',
    '  var cnRaid1129Local=null;\n  function cnRaid1129Exit(){\n    var x=cnRaid1129Local;if(!x)return;\n    cnRaid1129Local=null;$("#commandDiv").off(".cnRaid1129");\n    if(x.box&&x.box.parentNode)x.box.parentNode.removeChild(x.box);\n    if(x.hidden)d.setWebView(true);\n    a.tapBlock(false);a.androidKeyStop=false;\n  }\n  function cnRaid1129Open(x){\n    cnRaid1129Exit();\n    var box=document.createElement("section"),msg=document.createElement("p"),home=document.createElement("a");\n    box.id="cnOfflineRaid1129Opening";box.className="commonFrame3";home.textContent="返回首页";home.href="#/MyPage";\n    box.appendChild(msg);box.appendChild(home);a.content.append(box);\n    var state=cnRaid1129Local={box:box,hidden:false};\n    a.historyArr=["MyPage","EventSingleRaidTop"];a.ready.hide();a.tapBlock(false);a.androidKeyStop=false;\n    var note="原地图缺少本期开放条件和尺寸，尚未进入地图，未消耗AP。";\n    if(w||!x||x.version!==1||x.eventId!==1129||x.storyId!=="512901-0"){msg.textContent=note;return;}\n    if(x.alreadyRegistered){msg.textContent="已登记本期序章。"+note;return;}\n    if(window.isBrowser||!x.playbackTicket){msg.textContent="本期序章需要游戏内剧情播放器。"+note;return;}\n    msg.textContent="正在播放本期序章。";\n    $("#commandDiv").one("nativeCallback.cnRaid1129",function(){\n      if(cnRaid1129Local!==state||!state.hidden)return;\n      state.hidden=false;d.setWebView(true);a.tapBlock(false);a.androidKeyStop=false;\n      msg.textContent="序章播放已返回。"+note;\n      C.ajaxPost(a.linkList.userQuestAdventureRegist,{adventureId:x.storyId,offlinePlaybackTicket:x.playbackTicket},function(reply){\n        if(cnRaid1129Local!==state)return;\n        if(reply&&reply.resultCode==="success"){a.responseSetStorage(reply);msg.textContent="已登记本期序章。"+note;}\n      });\n    });\n    try{state.hidden=true;d.setWebView(false);d.startStory(x.storyId,{canAuto:false,canOpenLog:false,canSkip:false});}\n    catch(err){$("#commandDiv").off(".cnRaid1129");state.hidden=false;d.setWebView(true);msg.textContent="序章播放器未能启动。"+note;}\n  }\n\n\n  return {\n    renderRetainedSelection:'
  );
  src = replaceAllStr(
    src,
    '      k = C.getPageJson();\n      a.historyArr = ["MyPage", "EventSingleRaidTop"];',
    '      k = C.getPageJson();\n      if(k&&k.offlineSingleRaidOpening){cnRaid1129Open(k.offlineSingleRaidOpening);return;}\n      a.historyArr = ["MyPage", "EventSingleRaidTop"];'
  );
  src = replaceAllStr(
    src,
    '    remove: function(b)\n    {\n      h &&',
    '    remove: function(b)\n    {\n      if(cnRaid1129Local){cnRaid1129Exit();w=null;b();return;}\n      h &&'
  );
  return Buffer.from(src, 'utf8');
}
