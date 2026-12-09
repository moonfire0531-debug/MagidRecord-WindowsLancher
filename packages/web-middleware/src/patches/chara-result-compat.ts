/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNOfflineCharaResultCompat.java (including 1.7.5 trainingMini() fix).
 */
import { countOccurrences, sha256Hex } from '../hash';

const LABELS: ReadonlyArray<readonly [string, string, number]> = [
  ['>Lvl.</p>', '>Lv</p>', 1],
  ['>Magic Lvl.</p>', '>魔力解放</p>', 1],
  ['>Magia Lvl.</p>', '>Magia等级</p>', 1],
  ['>Episode Lvl.</p>', '>事件Lv</p>', 1],
  ['>Memoria Slots</p>', '>记忆结晶装备选框</p>', 1],
  ['>Gained Magia Stones</div>', '>获得魔法石</div>', 1],
  ['>Magical Girl Story</div>', '>魔法少女剧情</div>', 1],
  ['Chapter <%= model.questArr[count].section.genericIndex %>「', '<%= model.questArr[count].section.genericIndex %>话「', 1],
  ['>Unlock Magical Girl Story</div>', '>魔法少女剧情解放</div>', 1],
  ['>Ep <%= model.questArr[count].section.genericIndex %><br>', '><%= model.questArr[count].section.genericIndex %>话<br>', 1],
  ['>Magia Lvl. <%= magiaLevel %>&nbsp;Unlocked</div>', '>Magia等级<%= magiaLevel %>&nbsp;解锁</div>', 1],
  ['>Magia Lvl. can now be raised to <%= magiaLevel %></div>', '>通过强化可以将Magia等级提升到<%= magiaLevel %>级了</div>', 1],
  ['>Doppel Quest</div>', '>魔女化身副本</div>', 2],
  ['Doppel Quest「', '魔女化身副本「', 2],
  ['>Unlock Doppel Quest</div>', '>魔女化身副本解放</div>', 2],
  ['>Doppel Quest<br>', '>魔女化身副本<br>', 2],
];

const SELECTOR = '#charaComposeResult .resultMessageWrap .rowBox.close .titleBox:after';
const FIT = '#charaComposeResult .resultInner .inner .statusWrap.equip .title{font-size:16px;white-space:nowrap}';

const TARGETS = new Set<string>([
  'js/chara/CharaCommon.js',
  'js/chara/CharaCompose.js',
  'js/chara/CharaComposeAttribute/ComposeAttributeListModel.js',
  'template/chara/CharaResult.html',
  'css/_common/common.css',
  'js/quest/QuestUtil.js',
  'js/chara/CharaComposeMagia.js',
  'js/view/memoria/MemoriaComposeTopView.js',
  'js/view/shop/ShopPopupView.js',
  'js/view/shop/ShopTopPartsView.js',
  'js/view/present/PresentListPageView.js',
]);

export function handlesCharaResultCompat(relPath: string): boolean {
  return TARGETS.has(relPath);
}

function trainingMini(s: string): string {
  if (sha256Hex(Buffer.from(s, 'utf8')) !== '95ebc085b976981db9b62c28192a8673e3ecff1105a83387ca963b0ef6977cf8') {
    return s;
  }
  return s
    .split(
      'var f=null;a.showMiniChara=function(a,e,u){if(a!=f||f&&e||u){e||(f=a);var c={};c.id=String(f);c.x=1024===b.displayWidth?400:440;c.y=1024===b.displayWidth?Math.floor(b.doc.getElementsByTagName("body")[0].offsetHeight/2)+95:Math.ceil(b.shortSize/2)+135;c.fade=.3;c.animeList=[b.miniCharaStandPose];d.hideMiniChara();setTimeout(function(){d.showMiniChara(c)},\n50)}};'
    )
    .join(
      'var f=null;\nfunction cnMiniData(){var v=a.charaDataView,m=v&&v.model,x=m&&m.toJSON();return x&&x.card&&x.card.miniCharaNo;}\nfunction cnMiniShow(id,detail,force){\n  var target=detail?(f||cnMiniData()):id;\n  if(!target||!/^\\d+$/.test(String(target)))return;\n  var same=String(target)===String(f);f=target;\n  var c={id:String(target),x:1024===b.displayWidth?400:440,y:1024===b.displayWidth?Math.floor(b.doc.getElementsByTagName("body")[0].offsetHeight/2)+95:Math.ceil(b.shortSize/2)+135,fade:(same&&!force?0:.3),animeList:[b.miniCharaStandPose]};\n  if(!same||force)d.hideMiniChara();\n  d.showMiniChara(c);\n}\na.showMiniChara=cnMiniShow;\nfunction cnMiniBeforeEffect(page){var id;if(b.location===page&&(id=cnMiniData())&&String(id)===String(f))cnMiniShow(id,false,false);}\n'
    )
    .split('a.playComposeEffect=function(){')
    .join('a.playComposeEffect=function(){cnMiniBeforeEffect("CharaListCompose");')
    .split('a.playCustomizeEffect=function(a,e){')
    .join('a.playCustomizeEffect=function(a,e){cnMiniBeforeEffect("CharaListCustomize");')
    .split('a.playBulkCustomizeEffect=function(a){')
    .join('a.playBulkCustomizeEffect=function(a){cnMiniBeforeEffect("CharaListCustomize");');
}

function attributeCosts(s: string): string {
  if (s.includes('CN_OFFLINE_ATTRIBUTE_COST_SUFFIX_V1')) return s;
  if (sha256Hex(Buffer.from(s, 'utf8')) !== '78683b117642f1ed65a60a535017edb1e5544d7c1bf36bdf022b8850d19c1df5') {
    return s;
  }
  const from =
    'h.needItem=[];var c={},e=[{getKey:"needItemCode1",setKey:"id"},{getKey:"needValue1",setKey:"quantity"},{getKey:"needItemCode2",setKey:"id"},{getKey:"needValue2",\nsetKey:"quantity"},{getKey:"needItemCode3",setKey:"id"},{getKey:"needValue3",setKey:"quantity"}];a.each(Object.keys(g),function(b,d,t){a.each(e,function(a,d,q){b==a.getKey&&(c[a.setKey]=g[b])});2==Object.keys(c).length&&(c.have=0,a.each(f,function(b,a,q){b.itemId==c.id&&(c.have=b.quantity)}),a.each(p,function(b,a,q){b.itemCode==c.id&&(c.name=b.name)}),h.needItem.push(c),c={})})';
  if (countOccurrences(s, from) !== 1) return s;
  return s
    .split(from)
    .join(
      'h.needItem=[];/*CN_OFFLINE_ATTRIBUTE_COST_SUFFIX_V1*/a.each([1,2,3],function(b){var c={id:g["needItemCode"+b],quantity:g["needValue"+b],have:0};if(!c.id||c.quantity==null)return;a.each(f,function(b,a,q){b.itemId==c.id&&(c.have=b.quantity)});a.each(p,function(b,a,q){b.itemCode==c.id&&(c.name=b.name)});h.needItem.push(c)})'
    );
}

function composeAnimation(s: string): string {
  if (s.includes('CN_COMPOSE_SEGMENT_GUARD_V2')) return s;
  const changes: ReadonlyArray<readonly [string, string]> = [
    ['var D=null,r=', 'var D=null,cnComposeCancel=null,r='],
    [
      'L=function(){a.tapBlock(!0);',
      'L=function(){/*CN_COMPOSE_SEGMENT_GUARD_V2*/if(cnComposeCancel)cnComposeCancel(true);\nvar cnAlive=true,cnDone=false,cnTimers=[],cnGauge=null,cnText=null,cnArmed=false,cnEpoch=0,cnWatch=0,cnStarted=0;\nfunction cnNow(){return window.performance&&typeof window.performance.now==="function"?window.performance.now():Date.now();}\nfunction cnLater(fn,ms){var id=setTimeout(function(){var i=cnTimers.indexOf(id);if(i>=0)cnTimers.splice(i,1);if(cnAlive)fn();},ms);cnTimers.push(id);return id;}\nfunction cnClear(){for(var i=0;i<cnTimers.length;i++)clearTimeout(cnTimers[i]);cnTimers=[];}\nfunction cnDetach(){if(cnGauge)$(cnGauge).off(".cnComposeAnim");if(cnText)$(cnText).off(".cnComposeAnim");$("#tapBlock").off(a.cgti+".cnComposeAnim");}\nfunction cnRetire(){cnAlive=false;cnArmed=false;cnClear();cnDetach();if(cnComposeCancel===cnCancel)cnComposeCancel=null;}\nfunction cnCancel(keepKeyStop){if(!cnAlive)return;cnRetire();u.stopComposeEffect();a.tapBlock(!1);if(!keepKeyStop)a.androidKeyStop=!1;}\ncnComposeCancel=cnCancel;a.tapBlock(!0);',
    ],
    [
      'a.responseSetStorage(b);var e=Number(N[b.composeEffect])||1;',
      'a.responseSetStorage(b);if(!cnAlive)return;var e=Number(N[b.composeEffect])||1;',
    ],
    [
      'var p=O(k,v,x,m);u.startSe(1007);$(l).on("transitionend",function(a){p.lvDef--;0<=p.lvDef?($(t).trigger("lvUp"),setTimeout(function(){l.style.transitionDuration="0s";l.style.width=0;$(l).trigger("gaugeReset")},30)):$(l).trigger("resultAnimeComp")});',
      'var p=O(k,v,x,m);cnGauge=l;cnText=t;\nfunction cnArm(){var epoch=++cnEpoch;cnArmed=true;cnStarted=cnNow();cnWatch=cnLater(function(){if(cnArmed&&epoch===cnEpoch)cnAdvance(null);},parseFloat(p.duration)*1000+100);}\nfunction cnAdvance(event){if(!cnAlive||cnDone||!cnArmed)return;if(event){var raw=event.originalEvent||event;if(event.target&&event.target!==l||raw.propertyName&&raw.propertyName!=="width"||cnNow()+16<cnStarted+parseFloat(p.duration)*1000)return;}\ncnArmed=false;clearTimeout(cnWatch);p.lvDef--;0<=p.lvDef?($(t).trigger("lvUp"),cnLater(function(){l.style.transitionDuration="0s";l.style.width=0;$(l).trigger("gaugeReset")},30)):$(l).trigger("resultAnimeComp");}\nu.startSe(1007);$(l).on("transitionend.cnComposeAnim",cnAdvance);',
    ],
    ['$(t).on("lvUp",function(a){', '$(t).on("lvUp.cnComposeAnim",function(a){'],
    [
      '$(l).on("gaugeReset",function(){u.startSe(1007);setTimeout(function(){l.style.transitionDuration=p.duration;p.lvDef?l.style.width="100%":p.resultRatio?l.style.width=p.resultRatio+"%":$(l).trigger("resultAnimeComp")},30)});',
      '$(l).on("gaugeReset.cnComposeAnim",function(){u.startSe(1007);cnLater(function(){l.offsetWidth;l.style.transitionDuration=p.duration;if(p.lvDef||p.resultRatio){l.style.width=p.lvDef?"100%":p.resultRatio+"%";cnArm();}else $(l).trigger("resultAnimeComp");},30)});',
    ],
    [
      '$(l).on("resultAnimeComp",function(){$(t).off();$(l).off();setTimeout(function(){',
      '$(l).on("resultAnimeComp.cnComposeAnim",function(){if(!cnAlive||cnDone)return;cnDone=true;cnArmed=false;cnClear();cnDetach();cnLater(function(){',
    ],
    ['setTimeout(function(){a.tapBlock(!1);if(k==v)', 'cnLater(function(){a.tapBlock(!1);if(k==v)'],
    ['a.tapBlock(!1)}},1500)},750)});', 'a.tapBlock(!1)}cnRetire();},1500)},750)});'],
    [
      '$("#tapBlock").on(a.cgti,function(){$(l).trigger("resultAnimeComp");',
      '$("#tapBlock").on(a.cgti+".cnComposeAnim",function(){if(!cnAlive||cnDone)return;$(l).trigger("resultAnimeComp");',
    ],
    [
      'setTimeout(function(){l.style.transitionDuration=p.duration;l.style.width=p.lvDef?"100%":p.resultRatio+"%";f.playComposeEffect()},100)',
      'cnLater(function(){l.offsetWidth;l.style.transitionDuration=p.duration;l.style.width=p.lvDef?"100%":p.resultRatio+"%";cnArm();f.playComposeEffect()},100)',
    ],
    ['remove:function(b){clearTimeout(C);', 'remove:function(b){if(cnComposeCancel)cnComposeCancel();clearTimeout(C);'],
  ];
  for (const [from] of changes) {
    if (countOccurrences(s, from) !== 1) return s;
  }
  let out = s;
  for (const [from, to] of changes) out = out.split(from).join(to);
  return out;
}

function presentRequest(s: string): string {
  if (s.includes('_offlinePresentToken')) return s;
  const from = [
    'var b=this,c=f.getPageJson();',
    'receiveFunc:function(b){',
    'function(b){d.pagingView.model.set({count:b.presentCount',
  ];
  for (const anchor of from) if (countOccurrences(s, anchor) !== 1) return s;
  const guard =
    'if(window.__MAGIA_OFFLINE_TRANSPORT__||(window.CNOfflineHost&&window.CNOfflineHost.active()===true)){b._offlinePresentToken=this.offlinePresentToken;}';
  const to = [
    `${from[0]}this.offlinePresentToken=c.offlinePresentToken;`,
    `${from[1]}${guard}`,
    'function(b){d.offlinePresentToken=b.offlinePresentToken;d.pagingView.model.set({count:b.presentCount',
  ];
  let out = s;
  for (let i = 0; i < from.length; i++) out = out.split(from[i]).join(to[i]);
  return out;
}

function shopRequest(s: string): string {
  let out = s;
  const anchor = 'b={shopId:d.shopId,shopItemId:d.id,num:this.amounts};1<this.tapCount||r.ajaxPost';
  const guard =
    'if(window.__MAGIA_OFFLINE_TRANSPORT__||(window.CNOfflineHost&&window.CNOfflineHost.active()===true))' +
    '{b._offlineShopFrom=this.parentView.userShopModel?Number(this.parentView.userShopModel.num):0;' +
    'b._offlineShopPeriod=d.offlineShopPeriod;}';
  if (!out.includes(guard) && countOccurrences(out, anchor) === 1) {
    out = out
      .split(anchor)
      .join(`b={shopId:d.shopId,shopItemId:d.id,num:this.amounts};${guard}1<this.tapCount||r.ajaxPost`);
  }
  const done = 'c.parentView.amountChange(b.userShopItemList,c.amounts);';
  const refresh = `${done}if(window.__MAGIA_OFFLINE_TRANSPORT__||(window.CNOfflineHost&&window.CNOfflineHost.active()===true))c.parentView.rootView.trigger("haveNumberAllCheck");`;
  if (!out.includes(refresh) && countOccurrences(out, done) === 1) {
    out = out.split(done).join(refresh);
  }
  return out;
}

function shopIconOptions(s: string): string {
  const from = '{model:this.model,type:this.model.shopItemType,isHideQuantity:!0}';
  if (countOccurrences(s, from) !== 2) return s;
  if (sha256Hex(Buffer.from(s, 'utf8')) !== '69865aa95655af6ef8b0a9ad9e2a7e4b44edc13c7b0956b3c4a3d73a699a7b6a') {
    return s;
  }
  return s.split(from).join('{model:this.model,type:this.model.shopItemType,isHideQuantity:!0,displayIconId:this.model.displayIconId}');
}

function shopStock(s: string): string {
  const anchor = 'amountChange:function(a,c){this.toggleAction();';
  const guard =
    'if(window.__MAGIA_OFFLINE_TRANSPORT__||(window.CNOfflineHost&&window.CNOfflineHost.active()===true)){' +
    'var _magiaShopPage=q.getPageJson(),_magiaShopRows=_magiaShopPage.userShopItemList||(_magiaShopPage.userShopItemList=[]),' +
    '_magiaShopBefore=this.userShopModel?Number(this.userShopModel.num):0,_magiaShopBought=l.findWhere(a,{shopItemId:this.model.id});' +
    'l.each(a,function(row){var old=l.findWhere(_magiaShopRows,{shopItemId:row.shopItemId});' +
    'if(old)_magiaShopRows[_magiaShopRows.indexOf(old)]=row;else _magiaShopRows.push(row);});' +
    'if(_magiaShopBought){c=Number(_magiaShopBought.num)-_magiaShopBefore;this.userShopModel=this.model.limitedNumber?null:_magiaShopBought;}}';
  if (s.includes(guard) || countOccurrences(s, anchor) !== 1) return s;
  return s.split(anchor).join(`amountChange:function(a,c){${guard}this.toggleAction();`);
}

function pieceRequest(s: string): string {
  const anchor = 'var b=this;p.ajaxPost(a.linkList.userPieceCompose,this.composeArray,function(c)';
  const guard =
    'if(window.__MAGIA_OFFLINE_TRANSPORT__||(window.CNOfflineHost&&window.CNOfflineHost.active()===true)){' +
    'if(this.currentTab==="memoria")delete this.composeArray.useItem;else delete this.composeArray.materialUserPieceIdList;' +
    'var _magiaPieceBefore=a.storage.composeTarget;this.composeArray._offlinePieceFrom=[_magiaPieceBefore.level,_magiaPieceBefore.experience,_magiaPieceBefore.lbCount];}';
  if (s.includes(guard) || countOccurrences(s, anchor) !== 1) return s;
  return s.split(anchor).join(`var b=this;${guard}p.ajaxPost(a.linkList.userPieceCompose,this.composeArray,function(c)`);
}

function magiaRequest(s: string): string {
  const original = 'b.userCardId=c.charaDataView.model.toJSON().id;';
  const guard = 'b._offlineMagiaFromLevel=c.charaDataView.model.toJSON().magiaLevel;';
  if (s.includes(guard)) return s;
  if (countOccurrences(s, original) !== 1 || countOccurrences(s, 'm.ajaxPost(a.linkList.userCardComposeMagia,b,') !== 1) {
    return s;
  }
  return s.split(original).join(original + guard);
}

function template(s: string): string {
  for (const [from, to, expected] of LABELS) {
    if (countOccurrences(s, from) + countOccurrences(s, to) !== expected) return s;
  }
  let out = s;
  for (const [from, to] of LABELS) out = out.split(from).join(to);
  return out;
}

function css(s: string): string {
  const escaped = SELECTOR.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${escaped}\\s*\\{[^{}]*\\}`, 'gs');
  const first = re.exec(s);
  if (!first) return s;
  if (re.exec(s)) return s;
  let rule = first[0];
  const contentRe = /content\s*:\s*(["'])条件クリアで解放\1/;
  if (contentRe.test(rule)) {
    rule = rule.replace(contentRe, (m) => m.replace('条件クリアで解放', '达成条件即可解锁'));
  } else if (!/content\s*:\s*(["'])达成条件即可解锁\1/.test(rule)) {
    return s;
  }
  let out = s.slice(0, first.index) + rule + s.slice(first.index + first[0].length);
  if (!out.includes(FIT)) {
    out += `\n/* Offline official-CN equipment label fit. */\n${FIT}\n`;
  }
  return out;
}

function eventTabs(s: string): string {
  const from = 'case "training":b=\'url("/magica/resource/image_web/event/training/common/tab_limited_quest_s_a.png")\';break;';
  if (countOccurrences(s, from) !== 1) return s;
  return s
    .split(from)
    .join(
      'case "training":b=-1<[1022,1026,1029,1031,1034,1037,1043,1044,1047,1048,1051,1052,1073,1076,1079,1084,1089,1094,1095].indexOf(Number(d.eventId))?\'url("/magica/resource/image_web/event/training/\'+d.eventId+\'/tab_limited_quest_s.png")\':\'url("/magica/resource/image_web/event/training/common/tab_limited_quest_s_a.png")\';break;'
    );
}

function originalEventTabImages(s: string): string {
  const from =
    'if(d.cnOfflineTextHeader){b="none";c.querySelector(".bg").textContent=d.name;c.querySelector(".bg").style.cssText="color:#fff;background:#926d93;padding:8px;font-size:16px;line-height:20px";';
  if (countOccurrences(s, from) !== 1 || countOccurrences(s, 'c.querySelector(".bg").style.background=b;') !== 1) {
    return s;
  }
  return s
    .split(from)
    .join(
      from.replace(
        'if(d.cnOfflineTextHeader)',
        'if(d.cnOfflineTextHeader&&-1==[1117,1127,1166,1183,1190,1191].indexOf(Number(d.eventId)))'
      )
    );
}

function conditions(s: string): string {
  const key = '.openConditionJson=function';
  const start = s.indexOf(key);
  if (start < 0 || s.indexOf(key, start + key.length) >= 0) return s;
  const brace = s.indexOf('{', start + key.length);
  if (brace < 0) return s;
  let end = -1;
  let depth = 0;
  let quote = '';
  let escape = false;
  for (let i = brace; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}' && --depth === 0) {
      end = i + 1;
      break;
    }
  }
  if (end < 0) return s;
  let body = s.slice(start, end);
  const rules: ReadonlyArray<readonly [string, string, number]> = [
    ['"通关话数"', '"话通关"', 2],
    ['"剧情等级"', '"事件Lv"', 1],
    ['"魔法等级"', '"Magia等级"', 1],
  ];
  for (const [from, to, expected] of rules) {
    if (countOccurrences(body, from) + countOccurrences(body, to) !== expected) return s;
  }
  for (const [from, to] of rules) body = body.split(from).join(to);
  return s.slice(0, start) + body + s.slice(end);
}

export function applyCharaResultCompat(relPath: string, text: string): string {
  if (!handlesCharaResultCompat(relPath)) return text;
  if (relPath === 'js/chara/CharaCommon.js') return trainingMini(text);
  if (relPath === 'js/chara/CharaCompose.js') return composeAnimation(text);
  if (relPath === 'js/chara/CharaComposeAttribute/ComposeAttributeListModel.js') return attributeCosts(text);
  if (relPath === 'template/chara/CharaResult.html') return template(text);
  if (relPath === 'css/_common/common.css') return css(text);
  if (relPath === 'js/quest/QuestUtil.js') return conditions(originalEventTabImages(eventTabs(text)));
  if (relPath === 'js/chara/CharaComposeMagia.js') return magiaRequest(text);
  if (relPath === 'js/view/memoria/MemoriaComposeTopView.js') return pieceRequest(text);
  if (relPath === 'js/view/shop/ShopPopupView.js') return shopRequest(text);
  if (relPath === 'js/view/shop/ShopTopPartsView.js') return shopStock(shopIconOptions(text));
  if (relPath === 'js/view/present/PresentListPageView.js') return presentRequest(text);
  return text;
}
