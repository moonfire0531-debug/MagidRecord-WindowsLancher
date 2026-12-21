/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNOfflineTemplateCompat.java (synced to v1.8.2).
 * Covers 25+ frontend modules including 1.7.6-1.8.2 additions:
 *   - archivePanelCompat (RetainedSelectionEntry.js)
 *   - dailyTowerShopLink (EventDailyTowerTop.html, regex guard)
 *   - lostRecordBranch + summerParts (EventBranchTop.js/html)
 *   - arenaMissionResultScript local result restore (EventArenaMissionResult.js)
 *   - diaryRerunBadgeWindow + ordinaryAccomplishBadge (GlobalMenuView.js)
 *   - RegularEventGroupBattleTop.js null challenge guard
 *   - ajaxControl.js cnUnconfirmedResult (500/504 compose/patrol prompt)
 */
import { countOccurrences, occursOnce, sha256Hex } from '../hash';

export function archivePanelCompat(source: Buffer): Buffer {
  if (source.length !== 8681) return source;
  if (sha256Hex(source) !== '4edb6f180fd8a85ca06277b231a6d34c1e5eb917d326f6b74330936b7d71a266') {
    return source;
  }
  return Buffer.from('define([],function(){return {attach:function(){},disposeAll:function(){}};});', 'utf8');
}

export function dailyTowerShopLink(html: string): string {
  const link = '<div class="shopLinkBtn se_decide TE linkBtn" data-href="#/ShopTop/<%= shopId %>"></div>';
  const guard = '<% if(/^[1-9][0-9]*$/.test(String(shopId))){ %>';
  if (html.includes('<% if(Number(eventId)!==1199 || Number(shopId)>0){ %>')) return html;
  if (
    html.includes(guard) ||
    countOccurrences(html, link) !== 1 ||
    countOccurrences(html, 'var eventId = model.eventMaster.eventId;') !== 1 ||
    countOccurrences(html, 'var shopId  = model.eventMaster.shopId;') !== 1
  ) {
    return html;
  }
  return html.split(link).join(`${guard}${link}<% } %>`);
}

export function handlesFeedbackRepair(relPath: string): boolean {
  return (
    relPath === 'js/formation/FormationQuest.js' ||
    relPath === 'js/_common/backboneCommon.js' ||
    relPath === 'js/arena/ArenaFreeRank.js' ||
    relPath === 'js/chara/CharaComposeAttribute/CharaComposeAttribute.js'
  );
}

function feedbackFormationQuest(script: string): string {
  const original =
    'needModelIdObj:[{id:"user"},{id:"gameUser"},{id:"itemList"},{id:"userItemList"},{id:"userStatusList"},{id:"userDeckList"},{id:"userFormationSheetList"},{id:"userCharaList"},{id:"userCardList"},{id:"userDoppelList"},{id:"userLive2dList"},{id:"userPieceList"}]';
  const prior =
    'needModelIdObj:[{id:"userPieceSetList"},{id:"user"},{id:"gameUser"},{id:"itemList"},{id:"userItemList"},{id:"userStatusList"},{id:"userDeckList"},{id:"userFormationSheetList"},{id:"userCharaList"},{id:"userCardList"},{id:"userDoppelList"},{id:"userLive2dList"},{id:"userPieceList"}]';
  const complete =
    'needModelIdObj:[{id:"userPieceSetList"},{id:"userCharaEnhancementCellList"},{id:"userCharaAtbEnhancementCellList"},{id:"user"},{id:"gameUser"},{id:"itemList"},{id:"userItemList"},{id:"userStatusList"},{id:"userDeckList"},{id:"userFormationSheetList"},{id:"userCharaList"},{id:"userCardList"},{id:"userDoppelList"},{id:"userLive2dList"},{id:"userPieceList"}]';
  if (countOccurrences(script, 'needModelIdObj:') !== 1) return script;
  let present: string;
  if (countOccurrences(script, complete) === 1) present = complete;
  else if (countOccurrences(script, prior) === 1) present = prior;
  else if (countOccurrences(script, original) === 1) present = original;
  else return script;

  const powerChanges: ReadonlyArray<readonly [string, string]> = [
    [
      'teamStatusUpdate:function(){var b=0;e.each(this.deckModel.userCard,function(a){a&&(b+=a.addHp+a.addAttack+a.addDefense)});a.doc.querySelector("#deckStatus").textContent=b+"Pt"}',
      'teamStatusUpdate:function(){var b=0;if(r&&22===this.deckModel.deckType){var d=a.storage.userDeckList.findWhere({deckType:22}).toJSON();e.each(this.deckModel.userCard,function(c){if(c){var h=c.hp+c.addendHp+c.composeAttribute.composed.HP,k=c.attack+c.addendAttack+c.composeAttribute.composed.ATTACK,f=c.defense+c.addendDefense+c.composeAttribute.composed.DEFENSE;for(var n=1;5>=n;n++)if(d["userCardId"+n]===c.userCardId)for(var j=1;4>=j;j++){var p=d["userPieceId"+("00"+n).slice(-2)+j];if(p){p=a.storage.userPieceList.findWhere({id:p}).toJSON();if(j<=c.revision+1&&(!p.piece.charaList||e.findWhere(p.piece.charaList,{charaId:c.charaId|0}))&&("ALL"===p.piece.attributeId||p.piece.attributeId===c.chara.attributeId)){h+=p.hp;k+=p.attack;f+=p.defense}}}b+=Math.max(0,h)+Math.max(0,k)+Math.max(0,f)}})}else e.each(this.deckModel.userCard,function(a){a&&(b+=a.addHp+a.addAttack+a.addDefense)});a.doc.querySelector("#deckStatus").textContent=b+"Pt"}',
    ],
    [
      'this.deckChangeCheck(!1)},deckChangeCheck:function',
      'r&&this.teamStatusUpdate();this.deckChangeCheck(!1)},deckChangeCheck:function',
    ],
    [
      'c.deckModel=d;Q();c.prevDeckModel||',
      'c.deckModel=d;Q();r&&c.teamStatusUpdate();c.prevDeckModel||',
    ],
  ];

  let normalized = script.split(present).join(original);
  for (const [before, after] of powerChanges) {
    const afterCount = countOccurrences(normalized, after);
    const beforeCount = countOccurrences(normalized.split(after).join(''), before);
    if (afterCount === 1 && beforeCount === 0) normalized = normalized.split(after).join(before);
    else if (afterCount !== 0 || beforeCount !== 1) return script;
  }
  const digest = sha256Hex(Buffer.from(normalized, 'utf8'));
  if (
    digest !== '2d19c70c9af5246ae3e48b76d2b09da6035508b247abbf6c74042c7722df05ed' &&
    digest !== '5cec127da3f4edb477d3de8fdfa28c9fc3d696882a7fc71c2ba0adf21020daa4'
  ) {
    return script;
  }
  let result = script.split(present).join(complete);
  for (const [before, after] of powerChanges) {
    if (!result.includes(after)) result = result.split(before).join(after);
  }
  return result;
}

function freeRankResumeScript(script: string): string {
  const old = 'awakeSuspend:function(b){a.infoView.awakeSuspend(b);a.checkMatchingSpend(b)}';
  if (
    countOccurrences(script, old) !== 1 ||
    !script.includes('function(h,k,c,d,e,f,g){var a;') ||
    !script.includes('fetch:function(){d.pageModelGet(this.needModelIdObj)}')
  ) {
    return script;
  }
  const next =
    'awakeSuspend:function(b){if(window.__MAGIA_OFFLINE_DOCUMENT__===true){' +
    "if(location.hash.split('?')[0]!=='#/ArenaFreeRank'||!a)return;" +
    'var now=Math.floor(Date.now()/1000),elapsed=now-a.accessClientTime,mirror=a.accessServerTime+elapsed;' +
    "var list=a;function here(){return a===list&&location.hash.split('?')[0]==='#/ArenaFreeRank'&&!window.__cnArenaListLeaving;}" +
    "function renew(){if(here()){window.__cnArenaListLeaving=true;if(window.isBrowser)location.reload();else e.nativeReload('#/ArenaFreeRank');}}" +
    'if(!Number.isFinite(mirror)||!Number.isFinite(a.matchExpiredAt)||elapsed<0||mirror>a.matchExpiredAt){renew();return;}' +
    'if(mirror===a.matchExpiredAt){if(!list.cnArenaChecking){list.cnArenaChecking=true;' +
    "var shown=list.model.userArenaBattleMatch;d.ajaxSimpleGet('/magica/api/page/ArenaFreeRank?value=','',function(res){" +
    'if(!here()||list.model.userArenaBattleMatch!==shown)return;var m=res&&res.userArenaBattleMatch;' +
    'if(!m||m.matchedAt!==shown.matchedAt||m.expiredAt!==shown.expiredAt){renew();return;}' +
    'list.infoView.awakeSuspend(mirror-1);list.checkMatchingSpend(mirror-1);},function(){list.cnArenaChecking=false;});}return;}b=mirror;}' +
    'a.infoView.awakeSuspend(b);a.checkMatchingSpend(b)}';
  return script.split(old).join(next);
}

export function feedbackRepairScript(relPath: string, script: string): string {
  if (!handlesFeedbackRepair(relPath)) return script;
  if (relPath === 'js/arena/ArenaFreeRank.js') return freeRankResumeScript(script);
  if (relPath === 'js/formation/FormationQuest.js') return feedbackFormationQuest(script);

  let prefix: string;
  let changes: ReadonlyArray<readonly [string, string]>;
  if (relPath === 'js/_common/backboneCommon.js') {
    prefix = 'define(["jquery","underscore","backbone"],function(l,q,x){';
    changes = [
      [
        'b.charaEnhancementCellId&&(f=',
        '"atbEnhancementCellList"===c&&(f={atbEnhancementCellId:b.atbEnhancementCellId});b.charaEnhancementCellId&&(f=',
      ],
    ];
  } else if (relPath === 'js/chara/CharaComposeAttribute/CharaComposeAttribute.js') {
    prefix =
      'define("underscore backbone backboneCommon ajaxControl command js/chara/CharaComposeAttribute/ComposeAttributeListModel text!template/chara/CharaComposeAttribute/CharaComposeAttribute.html text!css/chara/CharaComposeAttribute.css text!css/chara/CharaCommon.css cardUtil CharaCommon js/chara/CharaComposeAttribute/ComposeAttributeList js/chara/CharaComposeAttribute/ComposeAttributeResult js/chara/CharaComposeAttribute/ComposeAttributeBulkResult".split(" "),function(h,v,b,w,l,m,C,D,E,F,d,n,G,H){';
    changes = [
      [
        'k=a.$_selectedElm.parent().find(".effectWrap"),g=0;',
        'k=a.$_selectedElm.parent().find(".effectWrap"),g=0,cnAttributeResultDone=false;',
      ],
      [
        'var h=function(){d.playComposeAttributeEffect(e,',
        'var h=function(){if(cnAttributeResultDone)return;cnAttributeResultDone=true;d.playComposeAttributeEffect(e,',
      ],
      ['A=function(a){var c=a.composeItem,e=0;', 'A=function(a){var c=a.composeItem,e=0,cnAttributeResultDone=false;'],
      [
        'var f=function(){var a=[];h.each(c,',
        'var f=function(){if(cnAttributeResultDone)return;cnAttributeResultDone=true;var a=[];h.each(c,',
      ],
    ];
  } else {
    return script;
  }

  if (!script.startsWith(prefix) || countOccurrences(script, prefix) !== 1) return script;
  const applied = new Array<boolean>(changes.length).fill(false);
  for (let i = 0; i < changes.length; i++) {
    const [before, after] = changes[i];
    const afterCount = countOccurrences(script, after);
    const beforeCount = countOccurrences(script.split(after).join(''), before);
    if (afterCount === 1 && beforeCount === 0) applied[i] = true;
    else if (afterCount !== 0 || beforeCount !== 1) return script;
  }
  let result = script;
  for (let i = 0; i < changes.length; i++) {
    if (!applied[i]) result = result.split(changes[i][0]).join(changes[i][1]);
  }
  return result;
}

export function tutorialCharaListScript(script: string): string {
  const marker = 'cnOfflineTu560FilterV1';
  if (script.includes(marker)) return script;
  const aliases = ['b', 'common'];
  const factories = [
    'function(c,u,b,z,v,g,w,x,y){return u.View.extend(',
    'function(_,Backbone,common,ajaxControl,cmd,CharaListPartsView,temp,partsTemp,CardSort){return Backbone.View.extend(',
  ];
  const heads = [
    'filterFunc:function(){if(this.cardSort){var a=null,h=this.cardSort.getFilterType(),d=this.cardSort.getFilterRare(),f=this.cardSort.getFilterEnhance(),g=this.cardSort.getFilterInitial(),m=this.cardSort.getFilterComposeAttribute(),',
    'filterFunc:function(){if(this.cardSort){var selectId=null,attFilter=common.tutorialId?null:this.cardSort.getFilterType(),rankFilter=common.tutorialId?null:this.cardSort.getFilterRare(),enhanceFilter=this.cardSort.getFilterEnhance(),initialFilter=this.cardSort.getFilterInitial(),',
  ];
  for (let i = 0; i < heads.length; i++) {
    const head = heads[i];
    const common = aliases[i];
    const at = script.indexOf(head);
    const end = at < 0 ? -1 : script.indexOf(',render:function(){', at);
    const persist = `this.cardSort.memoryHash&&(${common}.sfml[this.cardSort.memoryHash]=this.cardSort.sortPrm,${common}.sfm())`;
    const save = script.indexOf(persist);
    if (at < 0) continue;
    if (
      at !== script.lastIndexOf(head) ||
      !occursOnce(script, 'filterFunc:function(){') ||
      !occursOnce(script, factories[i]) ||
      end < 0 ||
      save < at ||
      save >= end ||
      save !== script.lastIndexOf(persist)
    ) {
      return script;
    }
    let fixed = head
      .split('filterFunc:function(){')
      .join(
        `filterFunc:function(){var ${marker}=typeof window!=="undefined"&&window.__MAGIA_OFFLINE_DOCUMENT__===true&&${common}.tutorialId==="TU560";`
      )
      .split('common.tutorialId?null:this.cardSort.getFilterType()')
      .join(`${marker}?null:common.tutorialId?null:this.cardSort.getFilterType()`)
      .split('common.tutorialId?null:this.cardSort.getFilterRare()')
      .join(`${marker}?null:common.tutorialId?null:this.cardSort.getFilterRare()`);
    if (i === 0) {
      fixed = fixed
        .split('this.cardSort.getFilterType()')
        .join(`${marker}?null:this.cardSort.getFilterType()`)
        .split('this.cardSort.getFilterRare()')
        .join(`${marker}?null:this.cardSort.getFilterRare()`);
    }
    fixed = fixed
      .split('this.cardSort.getFilterEnhance()')
      .join(`${marker}?null:this.cardSort.getFilterEnhance()`)
      .split('this.cardSort.getFilterInitial()')
      .join(`${marker}?null:this.cardSort.getFilterInitial()`)
      .split('this.cardSort.getFilterComposeAttribute()')
      .join(`${marker}?null:this.cardSort.getFilterComposeAttribute()`);
    return (
      script.slice(0, at) +
      fixed +
      script.slice(at + head.length, save) +
      `!${marker}&&${persist}` +
      script.slice(save + persist.length)
    );
  }
  return script;
}

export function trainingQuestRouteScript(script: string): string {
  let out = script;
  const sectionFilter = 'return"EVENT_S"==model.section.questType';
  const questFilter = 'return 5e5<=model.questBattle.sectionId&&model.questBattle.sectionId<7e5';
  if (!out.includes('CN_TRAINING_VIEW_SCOPE_V1') && occursOnce(out, sectionFilter) && occursOnce(out, questFilter)) {
    out = out
      .split(sectionFilter)
      .join(
        '/*CN_TRAINING_VIEW_SCOPE_V1*/return pageJson.offlineTrainingScope?pageJson.offlineTrainingScope.sectionIds.indexOf(Number(model.sectionId))>=0:"EVENT_S"==model.section.questType'
      )
      .split(questFilter)
      .join(
        'return pageJson.offlineTrainingScope?pageJson.offlineTrainingScope.questIds.indexOf(Number(model.questBattleId))>=0:5e5<=model.questBattle.sectionId&&model.questBattle.sectionId<7e5'
      );
  }
  const before =
    'modelSend:function(e){var sectionId=e.currentTarget.parentNode.dataset.sectionId;return _.filter(eventSectionList,function(model){return model.sectionId==sectionId})[0]}';
  const after =
    'modelSend:function(e){var sectionId=e.currentTarget.parentNode.dataset.sectionId,questBattleId=Number(e.currentTarget.parentNode.dataset.scrollHash),source=_.filter(eventSectionList,function(model){return model.sectionId==sectionId})[0],selected=_.findWhere(source.section.questBattleList,{questBattleId:questBattleId}),model=_.clone(source);model.section=_.clone(source.section);delete model.section.questBattleList;model.questBattle=selected;return model}';
  if (!occursOnce(out, before)) return out;
  return out.split(before).join(after);
}

export function formationQuestScript(script: string): string {
  const before =
    'V=function(a){var b=[];e.each(a,function(a,c){a.formationSheet.positionArr=[];e.each(a.formationSheet,function(b,c){-1!=c.indexOf("place")&&(b=Number(c.split("place")[1]),\na.formationSheet.positionArr.push(b))});b.push(a)});b.sort(function(a,b){return a.formationSheetId<b.formationSheetId?-1:a.formationSheetId>b.formationSheetId?1:0});return b}';
  const after =
    'V=function(formationList){var formationListEx=[];return e.each(formationList,function(source){var model=e.clone(source),sheet=model.formationSheet=e.clone(source.formationSheet);sheet.positionArr=[];for(var pos=1;pos<=9;pos++){if(sheet["place"+pos]===undefined&&sheet["placeSkillId"+pos]!==undefined){var skill=sheet["placeSkill"+pos],effects=[];if(!skill||skill.id!==sheet["placeSkillId"+pos])throw Error("formation_missing_preview_skill");Object.keys(skill).filter(function(key){return /^artId[1-9][0-9]*$/.test(key)}).sort(function(a,b){return Number(a.slice(5))-Number(b.slice(5))}).forEach(function(key){var art=skill["art"+key.slice(5)],kind=art&&{FORMATION_ATTACK_UP:"ATTACK",FORMATION_DEFENSE_UP:"DEFENSE"}[art.effectCode],level=art&&{100:1,150:2,200:3}[art.effectValue];if(kind&&level)effects.push(art.attributeId+"_"+kind+"_UP"+level)});sheet["place"+pos]=effects.length?effects.join(","):"ALL_NONE_0"}if(sheet["place"+pos]!==undefined)sheet.positionArr.push(pos)}formationListEx.push(model)}),formationListEx.sort(function(a,b){return a.formationSheetId<b.formationSheetId?-1:a.formationSheetId>b.formationSheetId?1:0}),formationListEx}';
  if (!occursOnce(script, before)) return script;
  return script.split(before).join(after);
}

export function handlesLostRecordBranch(relPath: string): boolean {
  return relPath === 'js/event/branch/EventBranchTop.js' || relPath === 'template/event/branch/EventBranchTop.html';
}

function summerParts(page: string, nl: string): string {
  const change = '          this.el.className = "partChange";';
  const init = `      mapInit: function()${nl}      {${nl}        if(LR.accepts(h)){${nl}          f.eventMaster=h;${nl}          z();`;
  const mount = `          },u);${nl}          a.androidKeyStop=false;this.initFlag=true;`;
  const restored = mount.replace('},u);', '},u,m);');
  if (!page.includes(change) || !page.includes(init) || (!page.includes(mount) && !page.includes(restored))) {
    return page;
  }
  const remount =
    `          if(h.eventId===1058&&LR.accepts(h)){${nl}` +
    `            if(p){p.removeView();p=null;}${nl}` +
    `            u=null;m=m===1?2:1;H();${nl}` +
    `            this.partChangeRender();this.el.className='';${nl}` +
    `            this.$('#EventBranch').addClass('lr-local-map');${nl}` +
    `            r=w=false;this.mapInit(true);return;${nl}` +
    `          }${nl}`;
  return page
    .split(change)
    .join(remount + change)
    .split(init)
    .join(init.replace('function()', 'function(remount)').replace('z();', 'if(!remount)z();'))
    .split(mount)
    .join(restored);
}

function lostRecordBranchBase(relPath: string, text: string): string {
  if (!handlesLostRecordBranch(relPath)) return text;
  const changes: Array<[string, string]> =
    relPath === 'js/event/branch/EventBranchTop.js'
      ? [
          [
            'define("underscore backbone backboneCommon ajaxControl command text!template/event/branch/EventBranchTop.html text!css/event/branch/EventBranch.css text!css/quest/QuestCommon.css QuestUtil js/view/quest/ClearAnimationsView".split(" "), function(l, B, a, t, d, I, J, K, C, L)\n{\n  var F = B.Model.extend(),\n    h, D, u, m, f, y, n, v, G, p, r = !1,\n',
            'define("underscore backbone backboneCommon ajaxControl command text!template/event/branch/EventBranchTop.html text!css/event/branch/EventBranch.css text!css/quest/QuestCommon.css QuestUtil js/view/quest/ClearAnimationsView js/event/branch/LostRecordMap".split(" "), function(l, B, a, t, d, I, J, K, C, L, LR)\n{\n  var F = B.Model.extend(),\n    h, D, u, m, f, y, n, v, G, p, r = !1,\n',
          ],
          [
            '      events: function()\n      {\n        var b = {};\n        window.isBrowser ? b[a.cgti + " #debugChartBtn"] = this.debugChart : (b["touchstart #chartWrap"] = this.touchStart, b["touchmove #chartWrap"] = this.touchMove, b["touchend #chartWrap"] = this.touchEnd);\n        b[a.cgti + " #partLinkBtn"] = this.partChange;\n        b[a.cgti + " #helpBtn"] = this.announceOpen;\n        return b\n',
            '      events: function()\n      {\n        var b = {};\n        LR.accepts(h) ? null : window.isBrowser ? b[a.cgti + " #debugChartBtn"] = this.debugChart : (b["touchstart #chartWrap"] = this.touchStart, b["touchmove #chartWrap"] = this.touchMove, b["touchend #chartWrap"] = this.touchEnd);\n        b[a.cgti + " #partLinkBtn"] = this.partChange;\n        b[a.cgti + " #helpBtn"] = this.announceOpen;\n        return b\n',
          ],
          [
            '        a.partModel = n;\n        a.partOpenFlag = v;\n        this.$el.html(this.template(a));\n        return this\n      },\n      partChangeRender: function()\n',
            '        a.partModel = n;\n        a.partOpenFlag = v;\n        this.$el.html(this.template(a));\n        if(LR.accepts(h))this.$("#EventBranch").addClass("lr-local-map");\n        return this\n      },\n      partChangeRender: function()\n',
          ],
          [
            '      },\n      mapInit: function()\n      {\n        if (e && e.part1.length || e && e.part2.length)\n        {\n          var b = e.part1.length && e.part2.length ? !0 : !1,\n',
            "      },\n      mapInit: function()\n      {\n        if(LR.accepts(h)){\n          f.eventMaster=h;\n          z();\n          LR.mount(a.doc.querySelector('#chartWrap'), f, function(point){\n            if(p){p.removeView();p=null;}r=false;a.removeClass(a.doc.querySelector('#questDetail'),'open');\n            if(point)$('#commandDiv').trigger('nativeCallback',[point]);\n          },u);\n          a.androidKeyStop=false;this.initFlag=true;a.tapBlock(false);e=null;return;\n        }\n        if (e && e.part1.length || e && e.part2.length)\n        {\n          var b = e.part1.length && e.part2.length ? !0 : !1,\n",
          ],
          [
            '      announceOpen: function(b)\n      {\n        b.preventDefault();\n        a.isScrolled() || a.eventFirstNavi(["navi_01", "navi_02", "navi_03", "navi_04_a"], h.eventId, "branch", null, !0)\n      }\n    }),\n    x = function()\n',
            '      announceOpen: function(b)\n      {\n        b.preventDefault();\n        a.isScrolled() || a.eventFirstNavi((1083 === h.eventId ? ["navi_01"] : (1032 === h.eventId || 1049 === h.eventId) ? ["navi_01", "navi_02", "navi_03"] : ["navi_01", "navi_02", "navi_03", "navi_04_a"]), h.eventId, "branch", null, !0)\n      }\n    }),\n    x = function()\n',
          ],
          [
            '        var b = !1;\n        v && l.each(f.userEventBranchPointList, function(a, k)\n        {\n          2 != a.point.eventPartNo || "NEW" != a.status && "已通关" != a.status && "AGAIN" != a.status || (b = !0)\n        });\n        m = b ? 2 : 1\n      }\n',
            '        var b = !1;\n        v && l.each(f.userEventBranchPointList, function(a, k)\n        {\n          2 != a.point.eventPartNo || "NEW" != a.status && "CLEAR" != a.status && "AGAIN" != a.status || (b = !0)\n        });\n        m = b ? 2 : 1\n      }\n',
          ],
          [
            '        b && (1 == b.point.eventPartNo ? e.part1.push(b.pointId) : e.part2.push(b.pointId))\n      }), e.part1.length ? m = 1 : e.part2.length && (m = 2));\n      H();\n      d.startBgm(h.viewParameterMap.BGM);\n      d.changeBg(h.viewParameterMap.BG_IMG + ".ExportJson");\n      a.setStyle(J + K);\n      y = new M\n    },\n    A = B.View.extend(\n',
            "        b && (1 == b.point.eventPartNo ? e.part1.push(b.pointId) : e.part2.push(b.pointId))\n      }), e.part1.length ? m = 1 : e.part2.length && (m = 2));\n      H();\n      if(!LR.accepts(h)){d.startBgm(h.viewParameterMap.BGM);d.changeBg(h.viewParameterMap.BG_IMG + \".ExportJson\");}\n      else d.changeBg(\"web_black.jpg\");\n      a.setStyle(J + K + (LR.accepts(h)?LR.css:''));\n      y = new M\n    },\n    A = B.View.extend(\n",
          ],
          [
            '    {\n      $("#commandDiv").on("nativeCallback", function(b, c)\n      {\n        if (c && c.questBattleId && c.status && ("NEW" == c.status || "已通关" == c.status || "AGAIN" == c.status || "DISABLE" == c.status))\n          if ("DISABLE" == c.status)\n          {\n            var k = l.findWhere(f.userEventBranchPointList,\n',
            '    {\n      $("#commandDiv").on("nativeCallback", function(b, c)\n      {\n        if (c && c.questBattleId && c.status && ("NEW" == c.status || "CLEAR" == c.status || "AGAIN" == c.status || "DISABLE" == c.status))\n          if ("DISABLE" == c.status)\n          {\n            var k = l.findWhere(f.userEventBranchPointList,\n',
          ],
          [
            '          b.missionRewardCode = a.itemSet(b.questModel.questBattle.missionRewardCode);\n          b.chestColor = b.missionRewardCode.chestColor;\n          b.branchCharaId = c.charId;\n          b.eventId = h.eventId;\n          b.pointModel.point.hidden && !g.cleared && (b.sectionModel.section.title = "？？？？？");\n          r = !0;\n',
            '          b.missionRewardCode = a.itemSet(b.questModel.questBattle.missionRewardCode);\n          b.chestColor = b.missionRewardCode.chestColor;\n          b.branchCharaId = c.charId;\n          b.cnLocalMap=LR.accepts(h);\n          b.eventId = h.eventId;\n          b.pointModel.point.hidden && !g.cleared && (b.sectionModel.section.title = "？？？？？");\n          r = !0;\n',
          ],
          [
            '              $("#commandDiv").off();\n              d.setWebView(!0);\n              a.tapBlock(!1);\n              a.eventFirstNavi(["navi_01", "navi_02", "navi_03", "navi_04_a"], h.eventId, "branch", function()\n              {\n                a.tapBlock(!0);\n                x()\n',
            '              $("#commandDiv").off();\n              d.setWebView(!0);\n              a.tapBlock(!1);\n              a.eventFirstNavi((1083 === h.eventId ? ["navi_01"] : (1032 === h.eventId || 1049 === h.eventId) ? ["navi_01", "navi_02", "navi_03"] : ["navi_01", "navi_02", "navi_03", "navi_04_a"]), h.eventId, "branch", function()\n              {\n                a.tapBlock(!0);\n                x()\n',
          ],
          [
            '            $("#commandDiv").on("nativeCallback", function(b, c)\n            {\n              $("#commandDiv").off();\n              c && c.alternativeIdList ? t.ajaxPost(a.linkList.branchAlternativeEnd,\n              {\n                alternativeIdList: c.alternativeIdList\n              }, function(b)\n              {\n                a.responseSetStorage(b);\n                f = b;\n',
            '            $("#commandDiv").on("nativeCallback", function(b, c)\n            {\n              $("#commandDiv").off();\n              (c && c.alternativeIdList || LR.accepts(h)) ? t.ajaxPost(a.linkList.branchAlternativeEnd,\n              LR.accepts(h)?{eventId:h.eventId,alternativeIdList:c&&c.alternativeIdList||[]}:{alternativeIdList:c.alternativeIdList}, function(b)\n              {\n                a.responseSetStorage(b);\n                f = b;\n',
          ],
          [
            '            {\n              d.setWebView(!1);\n              d.startBranchStory(e);\n              window.isBrowser && (window.isBrowser && $("#commandDiv").trigger("nativeCallback"), x())\n            }, 500)\n          }), a.ready.target.classList.contains("preNativeFadeIn") ? $(a.ready.target).trigger("webkitAnimationEnd") : a.addClass(a.ready.target, "preNativeFadeIn")) : x()\n        }\n',
            '            {\n              d.setWebView(!1);\n              d.startBranchStory(e);\n              window.isBrowser && ($("#commandDiv").trigger("nativeCallback"), LR.accepts(h) || x())\n            }, 500)\n          }), a.ready.target.classList.contains("preNativeFadeIn") ? $(a.ready.target).trigger("webkitAnimationEnd") : a.addClass(a.ready.target, "preNativeFadeIn")) : x()\n        }\n',
          ],
          [
            '      p && p.removeView();\n      p = null;\n      $("#commandDiv").off();\n      d.popEventBranch();\n      a()\n    }\n  }\n',
            '      p && p.removeView();\n      p = null;\n      $("#commandDiv").off();\n      if(LR.accepts(h))LR.destroy();else d.popEventBranch();\n      a()\n    }\n  }\n',
          ],
        ]
      : [
          [
            "\t<% var questState = (model.questModel.cleared) ? 'clear' : 'new' %>\n\t<%     questState = (mission1 && mission2 && mission3) ? 'comp' : questState %>\n\n\t<% var bgQuestStyle     = 'background: url(/magica/resource/image_web/event/branch/' + model.eventId + '/bg_quest_' + model.branchCharaId + '.png) left top no-repeat;' %>\n\t<% var questHeaderStyle = 'background: url(/magica/resource/image_web/event/branch/' + model.eventId + '/quest_header_' + model.branchCharaId + '.png) left top no-repeat; background-size: 166px auto;' %>\n\n\t<div class='questDetailBg' style='<%= bgQuestStyle %>'></div>\n\n",
            "\t<% var questState = (model.questModel.cleared) ? 'clear' : 'new' %>\n\t<%     questState = (mission1 && mission2 && mission3) ? 'comp' : questState %>\n\n\t<% var bgQuestStyle     = model.cnLocalMap ? '' : 'background: url(/magica/resource/image_web/event/branch/' + model.eventId + '/bg_quest_' + model.branchCharaId + '.png) left top no-repeat;' %>\n\t<% var questHeaderStyle = model.cnLocalMap ? '' : 'background: url(/magica/resource/image_web/event/branch/' + model.eventId + '/quest_header_' + model.branchCharaId + '.png) left top no-repeat; background-size: 166px auto;' %>\n\n\t<div class='questDetailBg' style='<%= bgQuestStyle %>'></div>\n\n",
          ],
        ];

  const crlf = text.includes('\r\n');
  const applied = new Array<boolean>(changes.length).fill(false);
  for (let i = 0; i < changes.length; i++) {
    if (crlf) {
      changes[i][0] = changes[i][0].replace(/\n/g, '\r\n');
      changes[i][1] = changes[i][1].replace(/\n/g, '\r\n');
    }
    const [before, after] = changes[i];
    const oldAt = text.indexOf(before);
    const fixedAt = text.indexOf(after);
    if (oldAt >= 0 && fixedAt < 0 && oldAt === text.lastIndexOf(before)) applied[i] = false;
    else if (fixedAt >= 0 && oldAt < 0 && fixedAt === text.lastIndexOf(after)) applied[i] = true;
    else return text;
  }

  let result = text;
  for (let i = 0; i < changes.length; i++) {
    if (!applied[i]) result = result.split(changes[i][0]).join(changes[i][1]);
  }

  if (relPath === 'js/event/branch/EventBranchTop.js') {
    let anchor = '      H();\n      if(!LR.accepts(h))';
    let add =
      '      // A saved/remembered part-2 point can disappear when the historical clock\n      // is rewound. Do not select a missing chart or carry its point into part 1.\n      if(h.eventId===1032&&!v&&m!==1){m=1;u=null;}\n';
    if (result.includes('\r\n')) {
      anchor = anchor.replace(/\n/g, '\r\n');
      add = add.replace(/\n/g, '\r\n');
    }
    const at = result.indexOf(anchor);
    if (at >= 0 && at === result.lastIndexOf(anchor) && !result.includes(add)) {
      const id = sha256Hex(Buffer.from(result, 'utf8'));
      if (
        id === '4d623cf22076be22ee1e5461761484212db627209e99f1d3896cb9318d18890b' ||
        id === 'd214aac034a77da2999917bf2a060ac5b1d68ed4e17d0344bad200d3357be094'
      ) {
        result = result.slice(0, at) + add + result.slice(at);
      }
    }
  }
  return result;
}

export function lostRecordBranch(relPath: string, text: string): string {
  const old = lostRecordBranchBase(relPath, text);
  if (!old || !handlesLostRecordBranch(relPath)) return old;
  const changes: ReadonlyArray<readonly [string, string]> = relPath.endsWith('.js')
    ? [
        [
          "\n            if(p){p.removeView();p=null;}r=false;a.removeClass(a.doc.querySelector('#questDetail'),'open');\n",
          "\n            if(p){p.removeView();p=null;}r=false;a.removeClass(a.doc.querySelector('#questDetail'),'open');if(LR.accepts(h))a.removeClass(a.doc.querySelector('.chartCautionText'),'show');\n",
        ],
        [
          "      else d.changeBg(\"web_black.jpg\");\n      a.setStyle(J + K + (LR.accepts(h)?LR.css:''));\n",
          "      else d.changeBg([1049,1083].includes(+h.eventId)?\"web_ev_1049_23011.ExportJson\":\"web_black.jpg\");\n      a.setStyle(J + K + (LR.accepts(h)?([1049,1083].includes(+h.eventId)?LR.recordCss:LR.css):''));\n",
        ],
        [
          '          b.cnLocalMap=LR.accepts(h);\n',
          "          b.cnLocalMap=LR.accepts(h);\n          if(b.cnLocalMap&&[1049,1083].includes(+h.eventId)){\n            var type=k.point.cnArchiveCharaId?'剧情':k.point.cnNodeLabel.indexOf('自由')===0?'自由':'挑战';\n            b.recordTypeTitle=type;\n          }\n",
        ],
      ]
    : [
        [
          "\t<% var bgQuestStyle     = model.cnLocalMap ? '' : 'background: url(/magica/resource/image_web/event/branch/' + model.eventId + '/bg_quest_' + model.branchCharaId + '.png) left top no-repeat;' %>\n",
          "\t<% var bgQuestStyle     = model.cnLocalMap && !((model.recordTypeTitle || model.eventId===1058) && model.branchCharaId) ? '' : 'background: url(/magica/resource/image_web/event/branch/' + model.eventId + '/bg_quest_' + model.branchCharaId + '.png) left top no-repeat;' %>\n",
        ],
        [
          '\t\t<%= model.pointModel.point.title %>\n',
          '\t\t<%= model.recordTypeTitle || model.pointModel.point.title %>\n',
        ],
      ];
  const crlf = old.includes('\r\n');
  let out = old;
  for (const [rawFrom, rawTo] of changes) {
    const from = crlf ? rawFrom.replace(/\n/g, '\r\n') : rawFrom;
    const to = crlf ? rawTo.replace(/\n/g, '\r\n') : rawTo;
    const i = out.indexOf(from);
    if (i < 0 || i !== out.lastIndexOf(from) || out.includes(to)) return old;
    out = out.slice(0, i) + to + out.slice(i + from.length);
  }
  return relPath.endsWith('.js') ? summerParts(out, crlf ? '\r\n' : '\n') : out;
}

export function arenaMissionResultScript(script: string): string {
  const marker = 'cnOfflineArenaMissionHistoryV1';
  const before =
    '      a.historyArray = this.model.nowCleared ? ["MainQuest", "EventArenaMissionTop"] : ["EventArenaMissionTop", "EventArenaMissionStage"];';
  if (script.includes(marker) || !occursOnce(script, before)) return script;
  const nl = script.includes('\r\n') ? '\r\n' : '\n';
  const after =
    `      // ${marker}${nl}` +
    `      if (this.model.eventModel && this.model.eventModel.eventId === 1006 && this.model.eventModel.cnOfflineArenaMission === true) {${nl}` +
    `        a.historyArr = this.model.nowCleared ? ["MyPage", "EventArenaMissionTop"] : ["MyPage", "EventArenaMissionTop", "EventArenaMissionStage/" + this.model.playedStageModel.stageId];${nl}` +
    `      } else {${nl}${before}${nl}      }`;
  const projected = script.split(before).join(after);
  // Restore only the original local result and its existing exit, never a playable match.
  if (sha256Hex(Buffer.from(script, 'utf8')) !== 'c9754b9c9e8fc4daf1715db5eefce991401e6ff3c1011b9cce888f3a03309371') {
    return projected;
  }
  const stage = '      this.model.playedStageModel = a.eventArenaMissionStage;';
  const header = 'this.model.oldUserEventArenaMission = a.userEventArenaMission;';
  const exit =
    'this.backLink = this.model.nowCleared ? "#/EventArenaMissionTop" : "#/EventArenaMissionStage/" + this.model.playedStageModel.stageId';
  if (!projected.includes(stage) || !projected.includes(header) || !projected.includes(exit)) return projected;
  return projected
    .split(stage)
    .join(
      `      var cnLast = h.getPageJson().cnOfflineMissionResult, cnPlayed = this.model.userQuestBattleResultList;${nl}` +
        `      if (!this.model.eventModel || this.model.eventModel.eventId !== 1006 || this.model.eventModel.cnOfflineArenaMission !== true ||${nl}` +
        `          !cnLast || !cnPlayed || cnPlayed.length !== 1 || cnLast.id !== cnPlayed[0].id) cnLast = null;${nl}` +
        '      this.model.playedStageModel = cnLast ? cnLast.beforeStage : a.eventArenaMissionStage;'
    )
    .split(header)
    .join('this.model.oldUserEventArenaMission = cnLast ? cnLast.beforeHeader : a.userEventArenaMission;')
    .split(exit)
    .join(
      `${exit};${nl}` +
        `      if (cnLast && cnLast.route === "home") {${nl}` +
        `        a.historyArr = ["MyPage"];${nl}` +
        `        this.backLink = "#/MyPage";${nl}` +
        `      } else if (cnLast && cnLast.route === "event") {${nl}` +
        `        a.historyArr = ["MyPage", "EventArenaMissionTop"];${nl}` +
        `        this.backLink = "#/EventArenaMissionTop";${nl}` +
        '      }'
    );
}

export function arenaMissionStageScript(script: string): string {
  const marker = 'cnOfflineArenaMissionStageHistoryV1';
  const before =
    '      a.eventArenaMissionStage && a.userEventArenaMission ? (a.setStyle(q + r), m = g.getPageJson(), e = new t) : location.href = "#/EventArenaMissionTop"';
  if (script.includes(marker) || !occursOnce(script, before)) return script;
  const nl = script.includes('\r\n') ? '\r\n' : '\n';
  const after =
    `      // ${marker}${nl}` +
    `      var cnArenaPage = g.getPageJson();${nl}` +
    `      if (!(a.eventArenaMissionStage && a.userEventArenaMission) && f.findWhere(cnArenaPage && cnArenaPage.eventList || [], {eventType: "ARENAMISSION", eventId: 1006, cnOfflineArenaMission: true})) {${nl}` +
    `        a.historyArr = ["MyPage", "EventArenaMissionTop"];${nl}` +
    `      }${nl}${before}`;
  return script.split(before).join(after);
}

export function museumPeriodHelpScript(script: string): string {
  const marker = 'function cnMuseumPeriodHelp(';
  const head = 'var g,k,a,q,n,D=l.View.extend';
  const call = 'b.eventFirstNavi(';
  if (script.includes(marker) || !occursOnce(script, head) || countOccurrences(script, call) !== 2) return script;
  return script
    .split(call)
    .join('cnMuseumPeriodHelp(')
    .split(head)
    .join(
      `function cnMuseumPeriodHelp(images,id,type,callback,detail,dir){\n var master=g&&g.eventMaster;\n if(!master||!master.museumPeriodKey)return b.eventFirstNavi.apply(b,arguments);\n var count=Number(master.cnOfflineMuseumStageCount),done=false;\n if(!(count>0&&Math.floor(count)===count))count=a&&a.difficultyList?a.difficultyList.length:0;\n var content=(count>0?"本期共 <span class='c_pink'>"+count+"</span> 个关卡。<br>":"")+\n "仅等级40以上的魔法少女可以参战。<br>战斗后的HP与MP会继承；战斗不能的魔法少女暂时退出。";\n if(!master.parameterMap||String(master.parameterMap.CURE_COUNT)!=='0')content+="<br>全员回复每期可使用1次：恢复HP，MP保持不变。";\n return new b.PopupClass({title:'战斗博物馆',content:content,closeBtnText:'确定',popupType:'typeC'},null,null,function(){if(done)return;done=true;if(typeof callback==='function')callback();});\n}${head}`
    );
}

export function handlesManualModeTime(relPath: string): boolean {
  return (
    relPath === 'js/event/arenaranking/view/EventArenaRankingView.js' ||
    relPath === 'js/event/arenaranking/view/EventArenaConfirmView.js'
  );
}

export function manualModeTimeScript(relPath: string, script: string): string {
  if (!handlesManualModeTime(relPath)) return script;
  if (relPath.endsWith('EventArenaConfirmView.js')) {
    return script
      .split('Date.parse(new Date)/1E3|0')
      .join('Math.floor(Date.parse(new Date)/1E3)')
      .split('a.eventArenaRanking.tarmEnd/1E3|0')
      .join('Math.floor(a.eventArenaRanking.tarmEnd/1E3)');
  }
  return script
    .split('Date.parse(this.model.userArenaBattleMatch.expiredAt)/1E3|0')
    .join('Math.floor(Date.parse(this.model.userArenaBattleMatch.expiredAt)/1E3)')
    .split('Date.parse(this.model.currentTime)/1E3|0')
    .join('Math.floor(Date.parse(this.model.currentTime)/1E3)')
    .split('Date.parse(new Date)/1E3|0')
    .join('Math.floor(Date.parse(new Date)/1E3)')
    .split('Date.parse(this.model.userArenaBattleMatch.expiredAt)/\r\n1E3|0')
    .join('Math.floor(Date.parse(this.model.userArenaBattleMatch.expiredAt)/1E3)')
    .split('Date.parse(this.model.userArenaBattleMatch.expiredAt)/\n1E3|0')
    .join('Math.floor(Date.parse(this.model.userArenaBattleMatch.expiredAt)/1E3)')
    .split('Date.parse(this.model.userArenaBattleMatch.matchedAt)/1E3|0')
    .join('Math.floor(Date.parse(this.model.userArenaBattleMatch.matchedAt)/1E3)')
    .split('this.accessServerTime=b|0')
    .join('this.accessServerTime=Math.floor(b)');
}

export function handlesGroupBattle(relPath: string): boolean {
  return (
    relPath === 'js/view/user/GlobalMenuView.js' ||
    relPath === 'js/regularEvent/groupBattle/RegularEventGroupBattleTop.js' ||
    relPath === 'js/regularEvent/groupBattle/view/RankingPageView.js' ||
    (relPath.startsWith('template/regularEvent/groupBattle/') && relPath.endsWith('.html'))
  );
}

function resumePageContract(text: string): string {
  return text
    .split(
      'awakeSuspend:function(a){var b=this,d=function(a){a=window.isLocal?JSON.parse(a):a;b.suspendRefresh(a.currentTime)};a="/magica/api/page/ResumeBackground?timeStamp\\x3d"+(new Date).getTime();window.isLocal?require(["text!/magica/json/page/ResumeBackground.json"],function(a){d(a)}):k.ajaxSimpleGet(a,"",d)},suspendRefresh:function(b){var c=Date.parse(b)/1E3;a.acpTimeCure&&clearInterval(a.acpTimeCure);this.autoCureSet(c);switch(a.location){case "EventRaidTop":case "ArenaTop":case "ArenaFreeRank":case "ArenaRanking":a.pageObj.awakeSuspend(c);\nbreak;case "PatrolTop":case "EventAprilFoolTop":a.pageObj.awakeSuspend(b)}"PatrolTop"!=a.location&&k.getPageJson().userPatrolList&&""!=q&&(clearInterval(q),this.addPatrolBadge(b))},'
    )
    .join(
      'awakeSuspend:function(resumeInput){var resumePage=a.pageObj,resumeLocation=a.location,b=this,d=function(a){a=window.isLocal?JSON.parse(a):a;b.suspendRefresh(a.currentTime,resumePage,resumeLocation)};resumeInput="/magica/api/page/ResumeBackground?timeStamp\\x3d"+(new Date).getTime();window.isLocal?require(["text!/magica/json/page/ResumeBackground.json"],function(a){d(a)}):k.ajaxSimpleGet(resumeInput,"",d)},suspendRefresh:function(b,resumePage,resumeLocation){if(arguments.length<2){resumePage=a.pageObj;resumeLocation=a.location;}var resumeMatches=resumePage===a.pageObj&&resumeLocation===a.location&&resumePage&&typeof resumePage.awakeSuspend==="function";var c=Date.parse(b)/1E3;a.acpTimeCure&&clearInterval(a.acpTimeCure);this.autoCureSet(c);switch(a.location){case "EventRaidTop":case "ArenaTop":case "ArenaFreeRank":case "ArenaRanking":resumeMatches&&resumePage.awakeSuspend(c);\nbreak;case "PatrolTop":case "EventAprilFoolTop":resumeMatches&&resumePage.awakeSuspend(b)}"PatrolTop"!=a.location&&k.getPageJson().userPatrolList&&""!=q&&(clearInterval(q),this.addPatrolBadge(b))},'
    )
    .split(
      'awakeSuspend:function(a){var b=this,d=function(a){a=window.isLocal?JSON.parse(a):a;b.suspendRefresh(a.currentTime)};a="/magica/api/page/ResumeBackground?timeStamp\\x3d"+(new Date).getTime();window.isLocal?require(["text!/magica/json/page/ResumeBackground.json"],function(a){d(a)}):k.ajaxSimpleGet(a,"",d)},suspendRefresh:function(b){var c=Date.parse(b)/1E3;a.acpTimeCure&&clearInterval(a.acpTimeCure);this.autoCureSet(c);switch(a.location){case "EventRaidTop":case "ArenaTop":case "ArenaFreeRank":case "ArenaRanking":a.pageObj.awakeSuspend(c);\r\nbreak;case "PatrolTop":case "EventAprilFoolTop":a.pageObj.awakeSuspend(b)}"PatrolTop"!=a.location&&k.getPageJson().userPatrolList&&""!=q&&(clearInterval(q),this.addPatrolBadge(b))},'
    )
    .join(
      'awakeSuspend:function(resumeInput){var resumePage=a.pageObj,resumeLocation=a.location,b=this,d=function(a){a=window.isLocal?JSON.parse(a):a;b.suspendRefresh(a.currentTime,resumePage,resumeLocation)};resumeInput="/magica/api/page/ResumeBackground?timeStamp\\x3d"+(new Date).getTime();window.isLocal?require(["text!/magica/json/page/ResumeBackground.json"],function(a){d(a)}):k.ajaxSimpleGet(resumeInput,"",d)},suspendRefresh:function(b,resumePage,resumeLocation){if(arguments.length<2){resumePage=a.pageObj;resumeLocation=a.location;}var resumeMatches=resumePage===a.pageObj&&resumeLocation===a.location&&resumePage&&typeof resumePage.awakeSuspend==="function";var c=Date.parse(b)/1E3;a.acpTimeCure&&clearInterval(a.acpTimeCure);this.autoCureSet(c);switch(a.location){case "EventRaidTop":case "ArenaTop":case "ArenaFreeRank":case "ArenaRanking":resumeMatches&&resumePage.awakeSuspend(c);\r\nbreak;case "PatrolTop":case "EventAprilFoolTop":resumeMatches&&resumePage.awakeSuspend(b)}"PatrolTop"!=a.location&&k.getPageJson().userPatrolList&&""!=q&&(clearInterval(q),this.addPatrolBadge(b))},'
    );
}

function apMenuClockScript(script: string): string {
  const before = [
    'this.currentTime=b?b:Date.parse(k.getPageJson().currentTime)/1E3;',
    'var d=Date.parse(c.checkedAt)/1E3+60*c.checkPeriod,',
    'e.checkedAt=l;e.point=b+c.point;',
    'c.checkedAt=g;c.point=b.point+b.periodicPoint;',
  ];
  const after = [
    'this.currentTime=window.__MAGIA_OFFLINE_DOCUMENT__?Date.now()/1E3:(b?b:Date.parse(k.getPageJson().currentTime)/1E3);',
    'var d=(window.__MAGIA_OFFLINE_DOCUMENT__?Date.parse(String(c.checkedAt).replace(/\\//g,"-").replace(" ","T")+"Z"):Date.parse(c.checkedAt))/1E3+60*c.checkPeriod,',
    'e.checkedAt=window.__MAGIA_OFFLINE_DOCUMENT__?new Date(1E3*(d-60*c.checkPeriod)).toISOString().slice(0,19).replace(/-/g,"/").replace("T"," "):l;e.point=b+c.point;',
    'c.checkedAt=window.__MAGIA_OFFLINE_DOCUMENT__?new Date(1E3*h.currentTime).toISOString().slice(0,19).replace(/-/g,"/").replace("T"," "):g;c.point=b.point+b.periodicPoint;',
  ];
  for (const m of before) if (!occursOnce(script, m)) return script;
  let out = script;
  for (let i = 0; i < before.length; i++) out = out.split(before[i]).join(after[i]);
  return out;
}

function witchBadgeHitboxScript(script: string): string {
  if (script.includes('CN_WITCH_BADGE_HITBOX_V1')) return script;
  const before = 'v[this.eventType]&&(this.el.dataset.href=v[this.eventType]);return this},locationCheck:function(b){b.preventDefault();';
  if (!occursOnce(script, before)) return script;
  const after =
    'v[this.eventType]&&(this.el.dataset.href=v[this.eventType]);/*CN_WITCH_BADGE_HITBOX_V1*/if(typeof window!=="undefined"&&window.__MAGIA_OFFLINE_DOCUMENT__===true&&this.eventType==="WITCH"&&[1210,1214,1219].indexOf(Number(this.model.get("eventId")))>=0){this.el.style.clipPath=this.el.style.webkitClipPath="polygon(1.5625% 36.1842105263%,99.21875% 36.1842105263%,99.21875% 90.1315789474%,70.3125% 90.1315789474%,70.3125% 98.6842105263%,55.46875% 98.6842105263%,55.46875% 90.1315789474%,1.5625% 90.1315789474%)";}return this},locationCheck:function(b){b.preventDefault();';
  return script.split(before).join(after);
}

function christmasRerunHomeBadge(js: string): string {
  const site = 'v[this.eventType]&&(this.el.dataset.href=v[this.eventType]);';
  if (js.includes('CN_1117_BADGE_SLOT') || !occursOnce(js, site)) return js;
  return js
    .split(site)
    .join(
      `${site}/*CN_1117_BADGE_SLOT*/if(this.eventType==="DAILYTOWER"&&this.model.get("eventId")===1117){this.el.style.right="390px";this.el.style.top="-webkit-calc(100% - 320px)";}`
    );
}

function diaryRerunBadgeWindow(original: string, js: string): string {
  const site = 'd=null,d=b.eventList.filter(function(a,b){if("TOWER"==a.eventType||"DAILYTOWER"==a.eventType';
  if (js.includes('cnDiaryBadgeTime') || !occursOnce(js, site)) return js;
  if (original.length !== 29643 && original.length !== 28533) return js;
  const hex = sha256Hex(Buffer.from(original, 'utf8'));
  if (
    hex !== 'ce060736e18448449c641b9ed88ad06354068d5875461780484f4de12bb01533' &&
    hex !== 'e6094bf6c032f3a89f3ceae67a71e114b633b0b1c990559fee24ac0c5c0b04db'
  ) {
    return js;
  }
  const gate =
    'cnDiaryBadgeTime=b.currentTime,d=null,d=b.eventList.filter(function(a,b){' +
    "if(a.eventId===1035&&a.eventType==='TOWER'&&!a.cnOfflineForced&&!a.cnOfflineOriginalPeriod&&a.startAt==='2018/09/10 15:10:00'" +
    "&&a.endAt==='2018/09/18 14:59:59'&&a.closeAt==='2018/09/25 15:00:00'" +
    "&&typeof cnDiaryBadgeTime==='string'&&/^2018\\x2f09\\x2f(?:1[89]|2[0-5]) (?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]$/.test(cnDiaryBadgeTime)" +
    '&&cnDiaryBadgeTime>a.endAt&&cnDiaryBadgeTime<=a.closeAt)return false;' +
    'if("TOWER"==a.eventType||"DAILYTOWER"==a.eventType';
  return js.split(site).join(gate);
}

function ordinaryAccomplishBadge(js: string): string {
  const site = 'v[this.eventType]&&(this.el.dataset.href=v[this.eventType]);';
  if (js.includes('CN_ORDINARY_ACCOMPLISH_BADGE') || !js.includes('ACCOMPLISH:"#/RegularEventAccomplishTop"') || !occursOnce(js, site)) {
    return js;
  }
  const add =
    '/*CN_ORDINARY_ACCOMPLISH_BADGE*/if(this.model.get("eventType")==="ACCOMPLISH"&&!this.model.get("regularEventType")&&[1019,1027,1042,1085,1106].indexOf(this.model.get("eventId"))!==-1){this.el.dataset.href="#/EventAccomplishTop";this.el.setAttribute("aria-label",(this.model.get("name")||"活动"));}';
  return js.split(site).join(site + add);
}

export function groupBattle(relPath: string, text: string): string {
  if (relPath === 'js/view/user/GlobalMenuView.js') {
    return diaryRerunBadgeWindow(
      text,
      christmasRerunHomeBadge(ordinaryAccomplishBadge(witchBadgeHitboxScript(apMenuClockScript(resumePageContract(text)))))
    )
      .split('c=b>d?c+" open":c+" close"')
      .join('c=b>=d?c+" open":c+" close"')
      .split('d<g&&d>f||d<l&&d>h?')
      .join('d<g&&d>=f||d<l&&d>=h?')
      .split('d>g&&(c.endAtText=')
      .join('d>=g&&(c.endAtText=')
      .split('b<f&&b>l?')
      .join('b<f&&b>=l?')
      .split('b<h&&b>e?')
      .join('b<h&&b>=e?');
  }
  if (relPath === 'js/regularEvent/groupBattle/RegularEventGroupBattleTop.js') {
    let out = text;
    const list = 'return a.challenge.groupId==b&&!a.receivedAt';
    const badge = 'return a.challenge.groupId==c';
    if (
      countOccurrences(out, list) === 1 &&
      countOccurrences(out, badge) === 1 &&
      sha256Hex(Buffer.from(out, 'utf8')) === 'ce05778ca01d8b87ead55681587b9d890fea245a13a1b819386bc0374f67520c'
    ) {
      out = out
        .split(list)
        .join('return a&&a.challenge&&a.challenge.groupId==b&&!a.receivedAt')
        .split(badge)
        .join('return a&&a.challenge&&a.challenge.groupId==c');
    }
    return out
      .split('b>g?v="close"')
      .join('b>=g?v="close"')
      .split('this.dailyIndex=1')
      .join('this.dailyIndex=5')
      .split('a.doc.getElementById("logDay").innerText=this.dailyIndex')
      .join(
        'a.doc.getElementById("logDay").innerText=this.model.cnOfflinePermanent&&this.model.logDateList?this.model.logDateList[this.dailyIndex]:this.dailyIndex'
      );
  }
  if (relPath === 'js/regularEvent/groupBattle/view/RankingPageView.js') {
    return text.split('排行榜统计中').join('暂无本地记录');
  }
  if (relPath.endsWith('RegularEventGroupBattleBoss.html')) {
    return text
      .split('<span class="gbFontGold">后半</span><span class="gbFontWhite">　团体战</span>')
      .join('<span class="gbFontGold">离线</span><span class="gbFontWhite">　心魔战</span>')
      .split('团体排名')
      .join('本地小组')
      .split('个人排名')
      .join('本地成员')
      .split('报酬一览')
      .join('原活动报酬表');
  }
  if (relPath.endsWith('RegularEventGroupBattleRanking.html')) {
    return text
      .split('<span>总计</span>')
      .join('<span>本地总计</span>')
      .split('<span>每日</span>')
      .join('<span>近五日</span>')
      .split('自己的排名')
      .join('本地记录')
      .split('报酬一览')
      .join('原活动报酬表');
  }
  if (relPath.endsWith('RegularEventGroupBattleUser.html')) {
    return text.split('小组成员').join('本地小组成员');
  }
  if (relPath.endsWith('RegularEventGroupCommon.html')) {
    return text
      .split('日战绩')
      .join('日战绩（近五日）')
      .split('id="RewardPartsTemp">')
      .join(
        'id="RewardPartsTemp"><div style="font-size:18px;color:#8b5d31;text-align:center;">原活动报酬参考；本地战斗勋章随结算发放，赛季排名报酬尚未接入。</div>'
      );
  }
  return text;
}

export function sumoMainScript(script: string): string {
  if (script.includes('CampaignSumoCharaSelect.html')) {
    if (script.includes('MagiaOfflineSumoUI.wrapSelect')) return script;
    if (!/function\s*\(\s*g\s*,\s*m\s*,\s*b\s*,\s*n\s*,\s*k\s*,\s*p\s*,\s*q\s*,\s*r\s*\)/.test(script)) return script;
    const matches = [...script.matchAll(/return\s*\{\s*needModelIdObj\s*:/g)];
    if (matches.length !== 1) return script;
    const m = matches[0];
    return (
      script.slice(0, m.index!) +
      'if(window.MagiaOfflineSumoUI){window.MagiaOfflineSumoUI.wrapSelect(t);}return{needModelIdObj:' +
      script.slice(m.index! + m[0].length)
    );
  }
  if (script.includes('MagiaOfflineSumoUI.wrap')) return script;
  if (!/function\s*\(\s*m\s*,\s*n\s*,\s*a\s*,\s*p\s*,\s*d\s*,\s*q\s*,\s*r\s*,\s*t\s*\)/.test(script)) return script;
  const matches = [...script.matchAll(/return\s*\{\s*needModelIdObj\s*:/g)];
  if (matches.length !== 1) return script;
  const m = matches[0];
  return (
    script.slice(0, m.index!) +
    'if(window.MagiaOfflineSumoUI){window.MagiaOfflineSumoUI.wrap(u,a,JSON.parse(t));}return{needModelIdObj:' +
    script.slice(m.index! + m[0].length)
  );
}

export function backboneCommonCompat(script: string): string {
  let out = script;
  // 1. playerInputScript
  out = out
    .split('a.nativeKeyBoard=function(b,c,d,e,g){')
    .join(
      "a.nativeKeyBoard=function(b,c,d,e,g){if(b==='changeName'&&window.__MAGIA_OFFLINE_DOCUMENT__&&window.__MAGIACN_PLAYER__){window.__MAGIACN_PLAYER__.input(a.doc.getElementById(b),e?a.doc.getElementById(e):null);return;}"
    )
    .split('title:f.title,content:f.errorTxt')
    .join('title:window.MagiaOfflinePlayerInput.errorTitle(f.title),content:window.MagiaOfflinePlayerInput.errorText(f.errorTxt)');

  // 2. consentRulesScript
  const consentMarker =
    'a.consentRulesFunctions=function(b){return{setTime:function(a){localStorage.setItem("checkConsentRulesTime",a.currentTime)},isConsentRules:function(b){b=b.currentTime;';
  if (occursOnce(out, consentMarker)) {
    out = out
      .split(consentMarker)
      .join(
        'a.consentRulesFunctions=function(b){var offlineConsentWallTime=a.getClientTime;return{setTime:function(a){localStorage.setItem("checkConsentRulesTime",window.__MAGIA_OFFLINE_DOCUMENT__?offlineConsentWallTime():a.currentTime)},isConsentRules:function(b){b=window.__MAGIA_OFFLINE_DOCUMENT__?offlineConsentWallTime():b.currentTime;'
      );
  }

  // 3. shopInventoryScript
  const shopStart = 'a.responseSetStorage=function(b){';
  const shopEnd = ';a.refreshStorage=';
  const begin = out.indexOf(shopStart);
  const finish = begin >= 0 ? out.indexOf(shopEnd, begin) : -1;
  if (begin >= 0 && begin === out.lastIndexOf(shopStart) && finish > begin) {
    const body = out.slice(begin, finish);
    const anchor = 'b.itemId?f={itemId:b.itemId}:b.statusId?';
    if (occursOnce(body, anchor)) {
      out =
        out.slice(0, begin) +
        body.split(anchor).join('b.itemId?f={itemId:b.itemId}:b.shopItemId?f={shopItemId:b.shopItemId}:b.statusId?') +
        out.slice(finish);
    }
  }

  // 4. apNotificationScript
  const apMarker =
    'a.getApRemainTime=function(a,c,d){c=c.point-a.point;return 0>=c?0:a.checkPeriod*c*60+Date.parse(a.checkedAt)/1E3-Date.parse(d)/1E3};';
  if (occursOnce(out, apMarker)) {
    out = out
      .split(apMarker)
      .join(
        'a.getApRemainTime=function(a,c,d){c=c.point-a.point;if(window.__MAGIA_OFFLINE_DOCUMENT__){if(0>=c)return 0;var w=Date.parse(String(a.checkedAt).replace(/\\//g,"-").replace(" ","T")+"Z");return Math.max(0,Math.ceil((w+a.checkPeriod*c*60000-Date.now())/1000));}return 0>=c?0:a.checkPeriod*c*60+Date.parse(a.checkedAt)/1E3-Date.parse(d)/1E3};'
      );
  }

  return out;
}

export function limitedMissionMemoriaScript(script: string): string {
  const marker = 'b=b.toJSON();if("LIMITED_PIECE_QUEST"===';
  if (!occursOnce(script, marker)) return script;
  const guarded = script.split(marker).join('b=b.toJSON();if(b.challenge&&"LIMITED_PIECE_QUEST"===');
  if (sha256Hex(Buffer.from(script, 'utf8')) !== '5dfe3c5d2ffedd82a287ed18ea34a10e2f4541f220cb76617104e4ff7919d4d3') {
    return guarded;
  }
  return guarded
    .split('d.memoriaEventSet();h.each(b.toJSON(),function(b)')
    .join('d.memoriaEventSet();var cnHomeRows;h.each(b.toJSON(),function(b)')
    .split('h.each(k.toJSON(),function(c){e==c.id')
    .join(
      'h.each("MyPage"===l.location&&l.storage.userCharaList.length>1?(cnHomeRows||(cnHomeRows=k.toJSON())):k.toJSON(),function(c){e==c.id'
    );
}

export function limitedMissionJumpScript(script: string): string {
  const marker = 'c=function(a){var b=Date.parse(new Date);a=Date.parse(a.endAt);return b>a?!1:!0}';
  if (!occursOnce(script, marker)) return script;
  return script
    .split(marker)
    .join(marker.replace('Date.parse(new Date)', 'Date.parse(window.__MAGIA_OFFLINE_DOCUMENT__?f.getPageJson().currentTime:new Date)'));
}

export function helpLicenses(html: string): string {
  if (html.includes('id="offlineLicenseBtn"')) return html;
  const marker = '<div class="helpSubWrap contactWrap none">';
  const button =
    '<div id="offlineLicenseBtn" role="button" class="btn b_white TE" ' +
    'style="display:block;margin:16px auto;width:320px;font-size:20px;" ' +
    'onclick="window.CNOfflineHost.openLicenses();return false;"><span class="b_screen"></span>开源许可与源码</div>';
  return html.split(marker).join(marker + button);
}

export function supportSelectHtml(html: string): string {
  return html.split("model.card.cardName !== 'Not Set'").join("['Not Set','未设置'].indexOf(model.card.cardName) === -1");
}

export function towerTopScript(script: string): string {
  const marker = '/*CN_OFFLINE_TOWER_VISIBLE_V1*/';
  if (script.includes(marker)) return script;
  const matches = [...script.matchAll(/u\.selectQuestType\(t\);\s*b\.scrollRefresh\(\);/g)];
  if (matches.length !== 1) return script;
  const m = matches[0];
  return (
    script.slice(0, m.index!) +
    `u.selectQuestType(t);${marker}l.setWebView(!0);b.scrollRefresh();` +
    script.slice(m.index! + m[0].length)
  );
}

export function mainQuestPage(script: string): string {
  const toggle = 'f[2]||a.addClassId("partToggleWrap","none");';
  const season = 'a.addClassId("QuestMap","season"+this.partNo);';
  const remembered =
    'localStorage.getItem("MainQuestSelectPart")?this.partNo=JSON.parse(localStorage.getItem("MainQuestSelectPart")).selectPart|0:' +
    '(this.partNo=1,localStorage.setItem("MainQuestSelectPart",JSON.stringify({selectPart:1})));';
  const choose =
    'if(!f[this.partNo]){var visible=f[1]?1:f[2]?2:0;' +
    "if(!visible){if(this.questMode==='HARD'){this.questMode=a.mainQuestMode='NORMAL';this.createView();}" +
    'else a.ready.hide();return;}' +
    "this.partNo=visible;localStorage.setItem('MainQuestSelectPart',JSON.stringify({selectPart:visible}));}";
  return script
    .split(remembered)
    .join("try{this.partNo=+JSON.parse(localStorage.getItem('MainQuestSelectPart')||'{}').selectPart;}catch(ignore){this.partNo=0;}")
    .split(season)
    .join('')
    .split('var f={},l=this;h.each(k.userChapterList,')
    .join(
      'var f={},l=this,bySection=Object.create(null);h.each(k.userQuestBattleList,function(row){var id=row.questBattle.sectionId;(bySection[id]||(bySection[id]=[])).push(row);});h.each(k.userChapterList,'
    )
    .split('h.each(k.userQuestBattleList,function(b){if(c.section.sectionId')
    .join('h.each(bySection[c.section.sectionId],function(b){if(c.section.sectionId')
    .split(toggle)
    .join(choose + season + toggle);
}

export function materialQuestEntry(script: string): string {
  const start = 'var e=this.parentView.modelSend(d);';
  return script
    .split('js/quest/puellaHistoria/CreateModel".split(" "),function(k,g,a,p,l,q,h,m)')
    .join('js/quest/puellaHistoria/CreateModel js/quest/scene0/Utility".split(" "),function(k,g,a,p,l,q,h,m,scene)')
    .split(start)
    .join(
      `${start}if(e.section.viewParameterMap&&e.section.viewParameterMap.SCENE0_CHALLENGEBATTLE_NUM){var page=p.getPageJson();a.inputOverwriteApInfo({campaignList:page.campaignList,sectionModel:e,questBattleModel:this.model});this.model.battleNo=this.model.questBattle.sectionIndex;a.questSupportModel=null;scene.startQuest({questBattleModel:this.model,sectionModel:e,userQuestAdventureList:page.userQuestAdventureList});return;}`
    );
}

export function scene0TopScript(script: string): string {
  const marker = '/*CN_OFFLINE_SCENE0_MOVIE_V1*/';
  if (script.includes(marker)) return script;
  const signature = 'l=function(a){var f=a.callback,d=a.isCanCancel;b.preNativeFadeIn(function(){';
  const boundary = '},500)},u=function(){var a=function(){';
  if (!occursOnce(script, signature) || !occursOnce(script, boundary)) return script;
  const head = 'var u="/resource/movie/other/op_movie3.usm";';
  const fail =
    '.fail(function(){b.ready.target.className="";b.androidKeyStop=!1;b.androidKeyForceStop=!1;c.setWebView(!0);c.changeBg(e.bgName);c.startBgm(e.bgmName);b.ready.hide();new b.PopupClass({';
  if (script.includes(head)) {
    if (!occursOnce(script, head) || !occursOnce(script, fail) || !script.includes('movieNeedPack')) return script;
    return script
      .split(head)
      .join(`var u="/magica/resource/movie/other/op_movie3.usm";${marker}`)
      .split(fail)
      .join(
        '.fail(function(){b.ready.target.className="";b.androidKeyStop=!1;b.androidKeyForceStop=!1;c.setWebView(!0);f?f():(c.changeBg(e.bgName),c.startBgm(e.bgmName),b.ready.hide());new b.PopupClass({'
      );
  }
  const original =
    'd?c.playMovie("resource/movie/other/op_movie3.usm"):c.playMovieNoSkip("resource/movie/other/op_movie3.usm");localStorage.setItem("watchScene0OP","true");window.isBrowser&&nativeCallback()';
  if (script.includes('$.ajax') || !occursOnce(script, original)) return script;
  const wrapper =
    `},500)},__cnScene0OriginalMovie=l,l=function(a){${marker}` +
    '$.ajax({url:"/magica/resource/movie/other/op_movie3.usm",type:"HEAD",timeout:5000,global:false})' +
    '.done(function(){__cnScene0OriginalMovie(a)})' +
    '.fail(function(){b.ready.target.className="";b.androidKeyStop=!1;b.androidKeyForceStop=!1;c.setWebView(!0);' +
    'a.callback?a.callback():(c.changeBg(e.bgName),c.startBgm(e.bgmName),b.ready.hide());' +
    'new b.PopupClass({popupId:"movieNeedPack",title:"需要追加数据",content:"播放此影片需要安装追加数据包「movie2.zip」。",closeBtnText:"确定"})})},u=function(){var a=function(){';
  return script.split(boundary).join(wrapper);
}

export function scene0QuestList(html: string): string {
  if (!html.includes('class="scene0QuestListSec <%= model.status %>"') || !html.includes('class="noClearSec"')) {
    return html;
  }
  return html
    .split('ストーリー開放')
    .join('剧情开放')
    .split('消費×<%= model.needItemNum %>')
    .join('消耗×<%= model.needItemNum %>');
}

export function deckFormationScript(original: Buffer): Buffer {
  const deckHash = sha256Hex(original);
  if (
    deckHash !== '1ffe7c5f85655604f7d5cf604e37e528aaaf304688e13cc619ce30a85aed324d' &&
    deckHash !== '12d70db1edac442de0e8c097bad50ef1ce142eb9d487a2631726c45bf790999f'
  ) {
    return original;
  }
  let s = original.toString('utf8');
  for (const id of ['f.selectModel.userCardId', 'c.userCardId', 'g["userCardId"+h]', '\nc.userCardId']) {
    s = s
      .split(`a.doc.querySelector(".userCardId"+${id})`)
      .join(`a.doc.getElementsByClassName("userCardId"+${id}).item(0)`);
  }
  const begin = 'var M=C.Model.extend()';
  const api = 'return{needModelIdObj:';
  const click = 'nextPageFunc:function(b){b.preventDefault();';
  const render = 'this.$el.html(this.template(a));return this},createDom:';
  if (!s.includes('cnDazeFirstFormation:1') && s.includes(begin) && s.includes(api) && s.includes(click) && s.includes(render)) {
    const init = 'init:function(){if("TU560"==K)';
    if (countOccurrences(s, init) === 1) {
      s = s
        .split(init)
        .join(
          'init:function(){if(window.__MAGIA_OFFLINE_DOCUMENT__===true&&d===\'quest\'&&location.hash===\'#/DeckFormation/quest\'&&!a.questBattleModel&&!a.prevPageObj&&!a.tutorialId&&!K){location.replace(\'#/TopPage\');return;}if("TU560"==K)'
        );
    }
    s = s
      .split(begin)
      .join(
        `function cnDazeFirst(m){if(!window.__MAGIA_OFFLINE_DOCUMENT__||!m||m.offlineDazeSupportPreview!==true||!m.questBattle)return false;var q=m.questBattle;return m.eventId===1008&&q.eventId===1008&&q.sectionId===500811&&q.questBattleId===5008111||m.eventId===1109&&q.eventId===1109&&(q.sectionId===510911&&q.questBattleId===5109111||q.sectionId===510912&&q.questBattleId===5109121);}function cnDazeDeck(){return d==='quest'&&cnDazeFirst(a.questBattleModel);}${begin}`
      )
      .split(api)
      .join('return{cnDazeFirstFormation:1,needModelIdObj:')
      .split(click)
      .join(
        `${click}if(d==='quest'&&cnDazeFirst(a.questBattleModel)){if(!a.isScrolled())new a.PopupClass({title:'本关尚未开放战斗',content:'可以查看和调整本档队伍。当前没有此关完整的战斗与结算数据，未消耗 AP。',closeBtnText:'返回编队',popupType:'typeC'});return;}`
      )
      .split(render)
      .join(
        "this.$el.html(this.template(a));if(cnDazeDeck()){this.$('#nextPageBtn').text('出击未开放');this.$('#nextPageBtnLoop').text('出击未开放');}return this},createDom:"
      );
  }
  return Buffer.from(s, 'utf8');
}

export function supportSelectScriptFull(rawScript: string): string {
  const inputHash = sha256Hex(Buffer.from(rawScript, 'utf8'));
  let script = rawScript;

  if (inputHash === '8843507fd44ee890ca2a2b07f1fe8ddc4e0ec96c310b33689207847461210554') {
    // dazeFirstSupportScript
    const wrapper = 'supportDecide:function(a){';
    const hook = 'var dz=b.questBattleModel;';
    if (!script.includes('function cnDazeFirst(') && script.includes(wrapper + hook)) {
      script = script
        .split(wrapper + hook)
        .join(
          `${wrapper}function cnDazeFirst(m){if(!window.__MAGIA_OFFLINE_DOCUMENT__||!m||m.offlineDazeSupportPreview!==true||!m.questBattle)return false;var q=m.questBattle;return m.eventId===1008&&q.eventId===1008&&q.sectionId===500811&&q.questBattleId===5008111||m.eventId===1109&&q.eventId===1109&&(q.sectionId===510911&&q.questBattleId===5109111||q.sectionId===510912&&q.questBattleId===5109121);}${hook}if(cnDazeFirst(dz)){a.preventDefault();D.popupTimerStop(a);var v=this,chosen=this.model.toJSON(),tab=b.doc.querySelector('#tabArea .current');if(!tab||!chosen||chosen.tapBlock||b.detailView||b.isScrolled()||b.tutorialId||v.cnDazeLoading)return;var att=tab.dataset.att;v.cnDazeLoading=true;function here(){return b.questBattleModel===dz&&location.hash==='#/SupportSelect'&&v.el&&document.documentElement.contains(v.el);}function unavailable(){v.cnDazeLoading=false;if(here())new b.PopupClass({title:'本档助战',content:'当前编队页面不匹配。未消耗 AP。',closeBtnText:'返回名单'});}require(['DeckFormation'],function(page){if(!page||page.cnDazeFirstFormation!==1){unavailable();return;}v.cnDazeLoading=false;if(!here()||b.detailView||b.isScrolled())return;m.startSe(1002);b.questSupportModel=chosen;b.questSupportModel.supportTabAtt=att;location.href='#/DeckFormation/quest';},unavailable);return;}`
        );
    }
    // ownSupportDateScript
    const first = 'k.each(c,function(a){f.tapBlock=!1;';
    const last = '&&g.appendChild(b.render().el)})}});';
    if (!script.includes('var cnOwnDates=') && occursOnce(script, first) && occursOnce(script, last) && script.indexOf(last) > script.indexOf(first)) {
      script = script
        .split(first)
        .join(
          'var cnOwnDates=window.__MAGIA_OFFLINE_DOCUMENT__&&a.userDeck&&a.userDeck.cnOfflineOwnOpensAt,cnAll=window.__MAGIA_OFFLINE_DOCUMENT__&&a.userDeck&&a.userDeck.cnOfflineAllSlots;k.each(c,function(a){f.tapBlock=!1;'
        )
        .split(last)
        .join(
          "&&function(){if(cnAll&&a.tapBlock)return;var el=b.render().el;if(cnAll&&(cnAll[a.userCardId]||cnAll[a.id])&&a.filterAtt!=='ALL')el.classList.add('ALL');var stamp=a.tapBlock&&cnOwnDates&&cnOwnDates[a.filterAtt];if(stamp&&typeof stamp==='string'&&/^\\d{4}\\/\\d{2}\\/\\d{2} \\d{2}:\\d{2}:\\d{2}$/.test(stamp)){var nm=el.querySelector('.charaName'),dt=el.querySelector('.lastLogin');if(nm)nm.textContent='所选卡尚未开放';if(dt)dt.textContent='开放：'+stamp.slice(0,16);}g.appendChild(el);}()})}});"
        );
    }
  }

  // soloSupportSelectScript
  const full104 = inputHash === '9ff7e5484666cb37b9c528f4b5b9b81bc49081c0152fd301ff45ee4c44f210da';
  if (
    full104 ||
    inputHash === '8843507fd44ee890ca2a2b07f1fe8ddc4e0ec96c310b33689207847461210554' ||
    inputHash === 'f5f93a1f1782e3e17a9fc9bd507fe0364d25bd6e916c426858d8169171aa3863'
  ) {
    const fetchAnchor = 'fetch:function(a){C=a||null;a={};';
    const readyAnchor = 'e=q.getPageJson();e.supportUserList&&';
    if (!script.includes('/*CN_EXTERNAL_SOLO*/') && occursOnce(script, fetchAnchor) && occursOnce(script, readyAnchor)) {
      if (full104) {
        script = script
          .split(fetchAnchor)
          .join(
            `${fetchAnchor}if(window.__MAGIA_OFFLINE_DOCUMENT__===true&&b.questBattleModel&&b.questBattleModel.questBattle)a._offlineSupportQuestId=b.questBattleModel.questBattle.questBattleId;`
          );
      }
      const auto =
        "/*CN_EXTERNAL_SOLO*/if(window.__MAGIA_OFFLINE_DOCUMENT__===true&&location.hash==='#/SupportSelect'&&!C&&!b.tutorialId" +
        '&&p===b.questBattleModel&&p&&p.questBattle&&!p.offlineDazeSupportPreview&&!p.previewOnly&&!p.questBattle.previewOnly' +
        '&&Number.isInteger(p.questBattle.questBattleId)&&p.questBattle.questBattleId>0&&(p.questBattleId==null||p.questBattleId===p.questBattle.questBattleId)' +
        '&&e&&e.cnSoloSupportPreferred===true&&e.cnSoloQuestBattleId===p.questBattle.questBattleId){' +
        'b.questSupportModel=null;b.questHelperId=null;' +
        "if(Array.isArray(b.historyArr)&&b.historyArr[b.historyArr.length-1]==='SupportSelect')b.historyArr.pop();" +
        "location.replace('#/DeckFormation/quest');return;}";
      script = script.split(readyAnchor).join(`e=q.getPageJson();${auto}e.supportUserList&&`);
    }
  }

  // supportSelectScript + supportQuestTitleScript
  script = script.split('b==a.id&&(d[c]=a)').join('b==a.id&&(d[c]=$.extend({},a))');
  const render = 'this.model.toJSON().filterAtt&&b.addClass(this.el,';
  const sort = 'return b.value2<a.value2?-1:b.value2>a.value2?1:';
  if (!script.includes('cnOfflinePinSelf') && occursOnce(script, render) && occursOnce(script, sort)) {
    script = script
      .split(render)
      .join(`this.el.cnOfflinePinSelf=!!(window.__MAGIA_OFFLINE_DOCUMENT__&&this.model.get('userId')==='save-support:self');${render}`)
      .split(sort)
      .join(`if(!!a.dom.cnOfflinePinSelf!==!!b.dom.cnOfflinePinSelf)return a.dom.cnOfflinePinSelf?-1:1;${sort}`);
  }
  const titleAnchor = 'b.doc.querySelector("#SuppotSelect").appendChild(a.render().el);U();';
  if (!script.includes('CN_OFFLINE_SUPPORT_TITLE_FIT_V1') && occursOnce(script, titleAnchor)) {
    const fit =
      '(function(root){/*CN_OFFLINE_SUPPORT_TITLE_FIT_V1*/\n  var t=root.querySelector(\'.questTitle\');\n  if(!t)return;\n  var ps=t.querySelectorAll(\'p\'),bases=[],changed=false;\n  for(var i=0;i<ps.length;i++)bases.push(parseFloat(window.getComputedStyle(ps[i]).fontSize));\n  function fits(){var h=0;for(var j=0;j<ps.length;j++){h+=ps[j].offsetHeight;if(ps[j].scrollWidth>t.clientWidth||ps[j].scrollWidth>ps[j].clientWidth)return false;}return h<=t.clientHeight;}\n  function size(r){for(var j=0;j<ps.length;j++)ps[j].style.fontSize=(bases[j]*r)+\'px\';}\n  function fit(){if(!root.ownerDocument.documentElement.contains(root)||!t.clientWidth)return;if(changed)size(1);if(!changed&&fits())return;changed=true;t.style.whiteSpace=\'normal\';t.style.webkitFlexFlow=\'column nowrap\';t.style.flexFlow=\'column nowrap\';t.style.boxSizing=\'border-box\';t.style.padding=\'0 8px\';for(var j=0;j<ps.length;j++){var s=ps[j].style;s.flex=\'0 0 auto\';s.webkitFlex=\'0 0 auto\';s.width=\'100%\';s.maxWidth=\'100%\';s.whiteSpace=\'normal\';s.wordWrap=\'break-word\';s.margin=\'0\';}if(fits())return;var lo=0,hi=1;for(var n=0;n<12;n++){var mid=(lo+hi)/2;size(mid);if(fits())lo=mid;else hi=mid;}size(lo);}\n  fit();if(root.ownerDocument.fonts&&root.ownerDocument.fonts.ready)root.ownerDocument.fonts.ready.then(fit);\n})(a.el);\n';
    script = script.split(titleAnchor).join(titleAnchor.replace(';U();', `;${fit}U();`));
  }
  return script;
}

export function myPageScript(script: string): string {
  const marker = '/*CN_OFFLINE_HOME_LIVE2D_FALLBACK_V1*/';
  if (script.includes(marker)) return script;
  const voice = 'c.live2dList[c.live2dIndex].voicePrefixNo';
  const legacy =
    'c.live2dIndex+=1;c.live2dList[c.live2dIndex]||(c.live2dIndex=0);this.live2dId=b=c.live2dList[c.live2dIndex].live2dId;';
  const select =
    'c.live2dIndex=p.findIndex(c.live2dList,{live2dId:b});this.live2dId=b=c.live2dList[c.live2dIndex].live2dId;';
  if (
    countOccurrences(script, voice) !== 2 &&
    !script.includes('((c.live2dList[c.live2dIndex]||c.live2dList[0]||{}).voicePrefixNo||"00")')
  ) {
    return script;
  }
  let out = script;
  if (
    out.includes('loginBonusStory:function(){var advanceInFlight=false;') &&
    sha256Hex(Buffer.from(out, 'utf8')) === '7eed8e3301ddd6532f4339f4925cae42e66d892ff55e353c60a577ac946f2444'
  ) {
    out = out
      .split('var m,q,f,c,g,u,r=null')
      .join(
        'var cnHomeLoginOwner=null;\nfunction cnClaimLogin(owner) {\n if(window.isBrowser || !window.__MAGIA_OFFLINE_DOCUMENT__ || !a.loginBonusCampaignList || a.loginBonusCampaignList[0].offlineLoginAdvance!==1) return null;\n var doc=a.doc, page=doc.getElementById("MyPage"), released=false, hidden=false, priorBack=a.androidKeyStop;\n function current(){var h=window.location.hash;return !released && owner===f && page && doc.getElementById("MyPage")===page && a.location==="MyPage" && (!h || /^#\\/MyPage(?:[\\/?]|$)/.test(h));}\n if(cnHomeLoginOwner)cnHomeLoginOwner.finish(true);\n function guard(e){if(!current())return;for(var n=e.target;n&&n!==doc;n=n.parentNode){if(n.id==="popupArea")return;}if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();}\n function finish(abandon){if(released)return;released=true;doc.removeEventListener("touchend",guard,true);doc.removeEventListener("click",guard,true);if(token.unbindFade)token.unbindFade();if(cnHomeLoginOwner===token)cnHomeLoginOwner=null;if(abandon){a.androidKeyStop=priorBack;if(hidden)e.setWebView(true);}}\n var token={current:current,hide:function(){hidden=true;},finish:finish};\n if(current()){doc.addEventListener("touchend",guard,true);doc.addEventListener("click",guard,true);cnHomeLoginOwner=token;}\n return token;\n}\nvar m,q,f,c,g,u,r=null'
      )
      .split('loginBonusStory:function(){var advanceInFlight=false;')
      .join(
        'loginBonusStory:function(){var owner=cnClaimLogin(this);function owns(){return !owner||owner.current();}if(!owns())return;var advanceInFlight=false;function cnLoginReg(params,ready){var url=a.linkList.userQuestAdventureRegist;if(!owner)return l.ajaxPost(url,params,ready);var delivered=false;function sent(evt,xhr,opts){if(opts.url!==url || opts.data!==JSON.stringify(params))return;xhr.always(function(){if(!delivered && owns())owner.finish(true);});}$(a.doc).on("ajaxSend",sent);try{l.ajaxPost(url,params,function(reply){delivered=true;ready(reply);});}finally{$(a.doc).off("ajaxSend",sent);}}'
      )
      .split('var c=function(){$("#commandDiv").on("nativeCallback",function(c,k){if(advanceInFlight)return;')
      .join('var c=function(){if(!owns())return;$("#commandDiv").on("nativeCallback",function(c,k){if(!owns()||advanceInFlight)return;')
      .split('advanceInFlight=false;if(reply&&reply.resultCode')
      .join('advanceInFlight=false;if(!owns())return;if(reply&&reply.resultCode')
      .split('function(d){"error"!==d.resultCode&&(a.responseSetStorage(d),e.startStory(String(b[0]))')
      .join('function(d){owns()&&"error"!==d.resultCode&&(a.responseSetStorage(d),e.startStory(String(b[0]))')
      .split('else if($("#commandDiv").off(),e.startBgm(a.bgm)')
      .join('else if((owner&&owner.finish(false)),$("#commandDiv").off(),e.startBgm(a.bgm)')
      .split('removeCommand:function(){cnHomeVoiceEpoch++;e.stopVoice();')
      .join('removeCommand:function(){if(cnHomeLoginOwner)cnHomeLoginOwner.finish(true);cnHomeVoiceEpoch++;e.stopVoice();')
      .split('l.ajaxPost(a.linkList.userQuestAdventureRegist,{adventureId:next,offlinePreviousLoginSkip:from}')
      .join('cnLoginReg({adventureId:next,offlinePreviousLoginSkip:from}');
  }
  out = out
    .split(voice)
    .join('((c.live2dList[c.live2dIndex]||c.live2dList[0]||{}).voicePrefixNo||"00")')
    .split(legacy)
    .join(
      'c.live2dIndex=(c.live2dIndex|0)+1;c.live2dList[c.live2dIndex]||(c.live2dIndex=0);this.live2dId=b=(c.live2dList[c.live2dIndex]||c.live2dList[0]||{}).live2dId||c.live2dId||"00";'
    )
    .split(select)
    .join(
      'c.live2dIndex=p.findIndex(c.live2dList,{live2dId:b});0>c.live2dIndex&&(c.live2dIndex=0);this.live2dId=b=(c.live2dList[c.live2dIndex]||{}).live2dId||b||c.live2dId||"00";'
    );
  return marker + out;
}

export function questResultTemplate(html: string): string {
  let out = html
    .split("model.card.cardName !== '未設定'")
    .join("['未設定','未设置'].indexOf(model.card.cardName) < 0");
  const itemBox = '<div id="missionItemList">';
  if (countOccurrences(out, itemBox) === 1) {
    out = out
      .split(itemBox)
      .join('<div id="missionItemList"<% if(!missionReward && (!master || !master.length)){ %> class="alreadyGet" style="display:none"<% } %>>');
  }
  return out;
}

export function questResultScript(script: string): string {
  let out = script;
  const gate = 'd.userQuestResult.helpUserId||(b=!0);';
  const cap = 'var cnFollowCap=window.__MAGIA_OFFLINE_DOCUMENT__&&r.getPageJson&&r.getPageJson()&&r.getPageJson().offlineResultFollow;';
  if (!out.includes('cnLocalSupportId') && occursOnce(out, gate)) {
    out = out
      .split(gate)
      .join(
        `${gate}${cap}var cnLocalSupportId=d.userQuestResult.helpUserId;if(window.__MAGIA_OFFLINE_DOCUMENT__&&(cnFollowCap&&cnFollowCap.mode==='fixed'&&cnFollowCap.userId===cnLocalSupportId||cnLocalSupportId==='save-support:self'||typeof cnLocalSupportId==='string'&&cnLocalSupportId.indexOf('save-support:peer:')===0))b=!0;`
      );
  }
  const follow = 'r.ajaxPost(a.linkList.sendFollow,';
  const start = 'var H=function(b){b.preventDefault();';
  if (!out.includes('cnResultFollowPost') && occursOnce(out, start) && occursOnce(out, follow) && out.indexOf(follow) > out.indexOf(start)) {
    const submit =
      `function cnResultFollowPost(url,args,ok){${cap}` +
      "if(!cnFollowCap||cnFollowCap.mode!=='archive'||cnFollowCap.userId!==args.friendUserId){r.ajaxPost(url,args,ok);return;}" +
      "var btn=a.doc.getElementById('followDecide'),holder=btn&&btn.parentNode,view=d;if(!btn||!holder)return;" +
      "function live(){return d===view&&a.doc.getElementById('followDecide')===btn&&holder.contains(btn)&&!$(btn).closest('.close').length;}" +
      "function reject(){if(!live())return;var note=holder.querySelector('.followMessageWrap');if(note)note.textContent='关注未完成。可以重试，或点「否」继续结算。';btn.addEventListener(a.cgti,H);}" +
      "$.ajax({url:url,type:'POST',contentType:'application/JSON',dataType:'json',data:JSON.stringify(args),timeout:12000," +
      "success:function(reply){if(!live())return;if(reply&&reply.resultCode==='success'&&Array.isArray(reply.userFollowList)&&reply.userFollowList.some(function(row){return row.followUserId===args.friendUserId;}))ok(reply);else reject();},error:reject});}";
    out = out.split(follow).join('cnResultFollowPost(a.linkList.sendFollow,').split(start).join(submit + start);
  }
  const missionLoop = 'if(b)for(var c=1;4>c;c++)this.missionArr.push(this.userQuestBattle["missionMaster"+c]),';
  const rewardHead = 'missionRewardHandler:function(){this.totalStarCnt=this.missionCount1+this.missionCount2;';
  const seAnchor = 'setTimeout(function(){h.startSe(1602)},1E3);';
  if (!out.includes('cnQuestResultNoMission') && occursOnce(out, missionLoop) && occursOnce(out, rewardHead)) {
    out = out
      .split(missionLoop)
      .join(
        'var cnQuestResultNoMission=window.__MAGIA_OFFLINE_DOCUMENT__&&!this.missionReward&&[1,2,3].every(function(i){var mc=this.userQuestBattle["mission"+i],mm=this.userQuestBattle["missionMaster"+i];return(!mc||"NONE"===mc)&&(!mm||!mm.description);},this);if(b&&!cnQuestResultNoMission)for(var c=1;4>c;c++)this.missionArr.push(this.userQuestBattle["missionMaster"+c]),'
      )
      .split(rewardHead)
      .join(
        `${rewardHead}if(window.__MAGIA_OFFLINE_DOCUMENT__&&!this.missionReward&&0===this.missionArr.length){a.addClass(a.doc.getElementById("missionItemList"),"alreadyGet");return;}`
      );
    if (occursOnce(out, seAnchor)) {
      out = out.split(seAnchor).join(`(!window.__MAGIA_OFFLINE_DOCUMENT__||0<this.missionArr.length)&&${seAnchor}`);
    }
  }
  return out.split('this.missionClear.push("已通关")').join('this.missionClear.push("CLEAR")');
}

export function witchMapScript(script: string): string {
  const anchor = 'c["missionStatus"+k]&&"CLEARED"==c["missionStatus"+k]&&(b[a]="已通关")';
  if (
    !script.includes('questClearList:function()') ||
    !script.includes('var b=["NO_CLEAR","NO_CLEAR","NO_CLEAR"]') ||
    !occursOnce(script, anchor)
  ) {
    return script;
  }
  return script.split(anchor).join(anchor.replace('已通关', 'CLEAR'));
}

export function puellaHistoriaLastBattleModelScript(script: string): string {
  const statusAnchor = 'var b="NEW";a.cleared&&(b="已通关");return b';
  const missionAnchor = 'a["missionStatus"+d]&&"CLEARED"==a["missionStatus"+d]&&(b[c]="已通关")';
  let out = script;
  if (occursOnce(out, statusAnchor)) {
    out = out.split(statusAnchor).join(statusAnchor.replace('已通关', 'CLEAR'));
  }
  if (occursOnce(out, missionAnchor)) {
    out = out.split(missionAnchor).join(missionAnchor.replace('已通关', 'CLEAR'));
  }
  return out;
}

export function gachaTopScript(script: string): string {
  return script
    .split('this.gachaScheduleList=c;if(b.gachaDisp)')
    .join(
      "this.gachaScheduleList=c;if(window.__MAGIA_OFFLINE_DOCUMENT__&&!c.length){b.setGlobalView();b.ready.hide();new b.PopupClass({title:'暂无可用卡池',content:'所选日期暂无已接入的卡池。请返回本地游玩设置选择其他日期。',closeBtnText:'返回首页',popupType:'typeC'},null,null,function(){location.href='#/TopPage';});return;}if(b.gachaDisp)"
    );
}

export function gachaTopStyle(css: string): string {
  const marker = '/*CN_OFFLINE_FULLFRAME_GACHA_CENTER_V2*/';
  if (css.includes(marker) || !css.includes('#gachaPickUpWrap') || !css.includes('#gachaTitleWrap')) return css;
  const types = [
    'SPECIAL',
    'STARTDASH',
    'STARTDASH_MEMORIA',
    'SELECTABLE_PICKUP',
    'SELECTABLE_SPECIAL',
    'SELECTABLE_TUTORIAL',
    'SELECTABLE_MEMORIA_PICKUP',
  ];
  let extra = `\n${marker}`;
  for (const type of types) {
    const p = `#GachaTop #gachaWrap.${type}`;
    extra += `${p} #gachaPickUpWrap{width:100%;left:0;right:auto;}`;
    extra += `${p} #gachaPickUpWrap img{position:relative;display:block;left:50%;right:auto;-webkit-transform:translateX(-50%);transform:translateX(-50%);}`;
    if (type === 'SPECIAL' || type === 'STARTDASH' || type === 'STARTDASH_MEMORIA') {
      extra += `${p} #gachaTitleWrap img{left:50%;right:auto;-webkit-transform:translateX(-50%);transform:translateX(-50%);}`;
    }
    if (type.startsWith('SELECTABLE')) {
      extra += `${p} #gachaLargeTitleWrap{width:100%;left:0;right:auto;}`;
      extra += `${p} #gachaLargeTitleWrap img{position:relative;left:50%;right:auto;-webkit-transform:translateX(-50%);transform:translateX(-50%);}`;
    }
  }
  return css + extra;
}

export function gachaResultScript(script: string): string {
  const anchor = '!a||a.gachaKindId!==b.playedGachaKindId';
  const replacement = '!a||!1===a.enable||a.gachaKindId!==b.playedGachaKindId';
  if (
    script.includes(replacement) ||
    !occursOnce(script, anchor) ||
    !script.includes('b.doc.querySelector("#onceMore").style.display="block"')
  ) {
    return script;
  }
  return script.split(anchor).join(replacement);
}

export function gachaProbabilityScript(script: string): string {
  const anchor = 'n=function(f){var h,';
  if (script.includes('__magiaGachaNameProjection') || !occursOnce(script, anchor)) return script;
  const names =
    '/*__magiaGachaNameProjection*/' +
    "if(typeof window.__MAGIACN_TRANSLATE__==='function'){" +
    "var cnName=function(o){if(!o||typeof o.displayName!=='string')return;" +
    "var p,k;if(o.type==='CARD'&&typeof o.cardId==='number'){p={cardId:o.cardId,cardName:o.displayName};k='cardName';}" +
    "else if(o.type==='PIECE'&&typeof o.pieceId==='number'){p={pieceId:o.pieceId,pieceName:o.displayName};k='pieceName';}" +
    "else return;window.__MAGIACN_TRANSLATE__(p,'gachaProbability');" +
    "if(typeof p[k]==='string'&&p[k].length)o.displayName=p[k];};" +
    '(f.gachaDrawList||[]).forEach(cnName);' +
    '(f.gachaProbabilityList||[]).forEach(function(t){' +
    '(t.cardProbabilityList||[]).concat(t.pieceProbabilityList||[]).forEach(function(r){cnName(r.gachaResult);});});}' +
    'var h,';
  return script.split(anchor).join(`n=function(f){${names}`);
}

export function recoveryTopScript(script: string): string {
  let out = script;
  // nativeResumeHydration
  const hMarker = '/*CN_OFFLINE_NATIVE_RESUME_HYDRATION_V2*/';
  const hHead = '$("#commandDiv").on("saveDataCallback",function(c,d){$("#commandDiv").off();';
  const hTail = '}),b.checkQuestStored())';
  if (!out.includes(hMarker) && occursOnce(out, hHead) && occursOnce(out, hTail)) {
    out = out
      .split(hHead)
      .join(
        'function(){var cnResumeModels=null,cnResumeId=e&&e.gameUser&&e.gameUser.userQuestBattleResultId;$("#commandDiv").on("saveDataCallback",function(c,d){$("#commandDiv").off();/*CN_OFFLINE_NATIVE_RESUME_HYDRATION_V2*/if(window.__MAGIA_OFFLINE_DOCUMENT__&&d&&d.offlineResumeHydration===true){if(!cnResumeModels||!cnResumeModels.userQuestBattleResultList||cnResumeModels.userQuestBattleResultList[0].id!==d.userQuestBattleResultList[0].id)throw Error("offline_resume_state_mismatch");d=cnResumeModels;cnResumeModels=null;}'
      )
      .split(hTail)
      .join(
        '});if(window.__MAGIA_OFFLINE_DOCUMENT__&&cnResumeId){var cnResumeComplete=function(event,xhr,settings){if(!settings||settings.url!=="/magica/api/quest/native/resume/check")return;$(document).off("ajaxComplete.cnNativeResumeHydration",cnResumeComplete);if(xhr.status!==200){b.setWebView(true);a.ready.hide();a.forceTapBlock({isBlock:false});}};$(document).on("ajaxComplete.cnNativeResumeHydration",cnResumeComplete);g.ajaxPost("/magica/api/quest/native/resume/check",{userQuestBattleResultId:cnResumeId,offlineResumeModels:true},function(reply){cnResumeModels=reply;b.setWebView(false);b.checkQuestStored();});}else{b.checkQuestStored();}})()'
      );
  }
  return out;
}

function tutorialPreparationFormationScript(script: string): string {
  const marker = '/*CN_OFFLINE_TUTORIAL_PREPARATION_V1*/';
  const anchor = 'a.responseSetStorage(response);var section=a.storage.userSectionList.findWhere({sectionId:row.questBattle.sectionId})';
  if (script.includes(marker) || !script.includes('t.offlineRestartQuest=function(response)') || !occursOnce(script, anchor)) {
    return script;
  }
  return script
    .split(anchor)
    .join(
      `a.responseSetStorage(response);${marker}if(response.offlineTutorialPreparation===true){require(['js/util/TutorialUtil.js'],function(tutorial){a.tutorialUtil=tutorial;a.tutorialId=tutorial.getResumeId();tutorial.tutorialResume();});return;}var section=a.storage.userSectionList.findWhere({sectionId:row.questBattle.sectionId})`
    );
}

function ordinaryArenaPreparationFormationScript(script: string): string {
  const marker = '/*CN_OFFLINE_ARENA_PREPARATION_V1*/';
  const anchor = 'prm=response.offlineRecoveryStartParams;if(!row||!prm||prm.questBattleId!==row.questBattleId';
  if (script.includes(marker) || !occursOnce(script, anchor)) return script;
  return script
    .split(anchor)
    .join(
      `prm=response.offlineRecoveryStartParams;${marker}if(response.offlineArenaPreparation===true){var arenaRow=response.userArenaBattleResultList&&response.userArenaBattleResultList[0];if(!row||!arenaRow||!prm||row.battleType!=='ARENA'||arenaRow.userQuestBattleResultId!==row.id||arenaRow.arenaBattleType!==prm.arenaBattleType||arenaRow.opponentUserId!==prm.opponentUserId||['FREE_RANK','SIMULATE'].indexOf(prm.arenaBattleType)<0)throw Error('offline_recovery_state_mismatch');a.responseSetStorage(response);a.resumeData=null;a.androidKeyStop=true;a.acpTimeCure&&(clearInterval(a.acpTimeCure),a.acpTimeCure=null);a.globalMenuView&&a.globalMenuView.trigger('removeView');h.setWebView(false);$("#commandDiv").on('nativeCallback',function(event,data){$("#commandDiv").off();data&&data.webData&&a.responseSetStorage(data.webData);location.href='#/QuestBackground';});h.startArena({questId:row.id,replayId:row.replayId,resultUrl:'/magica/index.html#/ArenaResult',retireUrl:prm.arenaBattleType==='FREE_RANK'?'/magica/index.html#/ArenaFreeRank':'/magica/index.html#/ArenaSimulate',tips:{type:2}});return;}if(!row||!prm||prm.questBattleId!==row.questBattleId`
    );
}

function missionPreparationFormationScript(script: string): string {
  const hook = 'if(response.offlineArenaPreparation===true){';
  if (script.includes('if(response.offlineArenaMissionPreparation===true){') || !occursOnce(script, hook)) {
    return script;
  }
  return script
    .split(hook)
    .join(
      `if(response.offlineArenaMissionPreparation===true){var er=response.userEventArenaMissionBattleResultList&&response.userEventArenaMissionBattleResultList[0],ar=response.userArenaBattleResultList&&response.userArenaBattleResultList[0];if(!row||!er||!ar||!prm||row.battleType!=='ARENA_EVENT'||er.eventId!==1006||er.stageId!==Number(prm.stageId)||er.userQuestBattleResultId!==row.id||ar.userQuestBattleResultId!==row.id||ar.arenaBattleType!=='EVENT'||ar.opponentUserId!==prm.opponentUserId)throw Error('offline_recovery_state_mismatch');a.responseSetStorage(response);a.resumeData=null;a.androidKeyStop=true;a.acpTimeCure&&(clearInterval(a.acpTimeCure),a.acpTimeCure=null);a.globalMenuView&&a.globalMenuView.trigger('removeView');h.setWebView(false);$('#commandDiv').on('nativeCallback',function(event,data){$('#commandDiv').off();data&&data.webData&&a.responseSetStorage(data.webData);location.href='#/QuestBackground';});h.startArena({questId:row.id,replayId:row.replayId,resultUrl:'/magica/index.html#/EventArenaMissionResult',retireUrl:'/magica/index.html#/EventArenaMissionTop',tips:{type:2}});return;}${hook}`
    );
}

function arenaPreparationFormationScript(script: string): string {
  const out = missionPreparationFormationScript(ordinaryArenaPreparationFormationScript(script));
  const hook = 'if(response.offlineArenaMissionPreparation===true){';
  if (out.includes('if(response.offlineRankingPreparation===') || !occursOnce(out, hook)) return out;
  return out
    .split(hook)
    .join(
      `if(response.offlineRankingPreparation==='ORIGINAL_ARENA_RANKING'||response.offlineRankingPreparation==='LOCAL_ARENA_RANKING'){var ar=response.userArenaBattleResultList&&response.userArenaBattleResultList[0],local=response.offlineRankingPreparation==='LOCAL_ARENA_RANKING';if(!row||!ar||!prm||row.battleType!=='ARENA'||row.questBattleStatus!=='CREATED'||ar.userQuestBattleResultId!==row.id||ar.userId!==row.userId||ar.arenaBattleStatus!=='CREATED'||ar.arenaBattleType!=='RANKING'||prm.arenaBattleType!=='RANKING'||ar.opponentUserId!==prm.opponentUserId||ar.arenaBattleOpponentTeamType!==prm.arenaBattleOpponentTeamType||local!==(response.cnOfflineRanking===true)||local&&(!row.replayId||row.replayId!==ar.replayId))throw Error('offline_recovery_state_mismatch');a.responseSetStorage(response);a.resumeData=null;a.androidKeyStop=true;a.acpTimeCure&&(clearInterval(a.acpTimeCure),a.acpTimeCure=null);a.globalMenuView&&a.globalMenuView.trigger('removeView');h.setWebView(false);$('#commandDiv').on('nativeCallback',function(event,data){$('#commandDiv').off();data&&data.webData&&a.responseSetStorage(data.webData);location.href='#/QuestBackground';});h.startArena({questId:row.id,replayId:row.replayId,resultUrl:'/magica/index.html#/EventArenaRankingResult',retireUrl:'/magica/index.html#/EventArenaRankingTop',tips:{type:2}});return;}${hook}`
    );
}

export function recoveryFormationScript(script: string): string {
  let out = script;
  const hash = sha256Hex(Buffer.from(out, 'utf8'));
  const contextFormation =
    out.includes('I=function(c,__cnWalpurgisContext){') &&
    hash === '801492278beceec1594b78f556e5e4b2ca71a90afa6f950c718ba1865c8cc7d9'
      ? 1
      : out.includes('I=function(c,__cnWalpurgisContext){') &&
          hash === 'fcb11c07f724aae9417c7db1697f761a5fef61694b3867c1bdd5ce3256183f0f'
        ? 2
        : 0;
  if (contextFormation === 1) {
    const from = 'a.questSupportModel&&(a.questSupportModel.isNpc?l.npcHelpId=a.questSupportModel.npcHelpId:';
    out = out
      .split(from)
      .join('!("extermination"===c.deckCatType&&"EXTERMINATION"===a.questBattleModel.questType)&&' + from);
  }
  const marker = '/*CN_OFFLINE_PENDING_RECOVERY_V1*/';
  if (out.includes(marker)) return arenaPreparationFormationScript(tutorialPreparationFormationScript(out));
  const tail = ';return t});';
  if (!occursOnce(out, tail) || (contextFormation === 0 && !out.includes('I=function(c)')) || !out.includes('function G(c)')) {
    return out;
  }
  return arenaPreparationFormationScript(
    tutorialPreparationFormationScript(
      out
        .split(tail)
        .join(
          `;${marker}t.offlineRestartQuest=function(response){var row=response.userQuestBattleResultList[0],prm=response.offlineRecoveryStartParams;if(!row||!prm||prm.questBattleId!==row.questBattleId||prm.deckType!==row.deckType)throw Error('offline_recovery_state_mismatch');a.responseSetStorage(response);var section=a.storage.userSectionList.findWhere({sectionId:row.questBattle.sectionId}),progress=a.storage.userQuestBattleList.findWhere({questBattleId:row.questBattleId});if(!section||!progress)throw Error('offline_recovery_state_mismatch');section=section.toJSON();a.questBattleModel=JSON.parse(JSON.stringify(progress.toJSON()));a.questBattleModel.questBattle=row.questBattle;a.questBattleModel.questType=section.section.questType;a.questBattleModel.ap=row.questBattle.ap!==undefined?row.questBattle.ap:section.section.ap;a.questBattleModel.isLoop=false;a.resumeData=null;a.androidKeyStop=true;a.apiQuestPrm=JSON.parse(JSON.stringify(prm));a.questHelperId=prm.helperUserId||null;response.isLoop=false;$("#commandDiv").on("nativeCallback",function(event,data){$("#commandDiv").off();G(data);location.href="#/QuestBackground";});I(response);};return t});`
        )
    )
  );
}

export function profileLifecycleAndWarmScript(relPath: string, script: string): string {
  let out = script;
  if (relPath === 'js/view/user/MyProfilePopup.js') {
    if (!out.includes('cnProfilePending')) {
      const b0 = 'r.getBaseData(a.getNativeObj())})};window.isLocal?';
      const a0 =
        'r.getBaseData(a.getNativeObj())},function(cnError){if(cnProfilePending===cnRequest)cnProfilePending=null;throw cnError;})};window.isLocal?';
      const b1 = 'var n,p,q,l,m="",g=function(){var c=function(e){require(["text!template/user/MyProfilePopup.html"],function(d){n||(n=h.template(d));';
      const a1 =
        'var cnProfilePending=null,cnProfileGeneration=0;window.addEventListener("hashchange",function(){cnProfileGeneration++;cnProfilePending=null;});var n,p,q,l,m="",g=function(){if(cnProfilePending)return;var cnRequest={generation:++cnProfileGeneration,route:window.location.hash,responded:false};cnProfilePending=cnRequest;function cnCurrent(){return cnRequest.generation===cnProfileGeneration&&cnRequest.route===window.location.hash;}var c=function(e){if(!cnCurrent())return;cnRequest.responded=true;require(["text!template/user/MyProfilePopup.html"],function(d){if(!cnCurrent())return;cnProfilePending=null;n||(n=h.template(d));';
      const b2 = 'var u=function(d){var b="未上榜";';
      const a2 = 'var cnProfileRoot=a.doc.getElementById("myProfile"),u=function(d){if(!cnCurrent()||a.doc.getElementById("myProfile")!==cnProfileRoot)return;var b="未上榜";';
      const b3 = 'k.ajaxSimpleGet(a.linkList.followerProfile,a.storage.gameUser.toJSON().userId,c)},B=';
      const a3 =
        'k.ajaxSimpleGet(a.linkList.followerProfile,a.storage.gameUser.toJSON().userId,c,function(){if(cnProfilePending===cnRequest&&!cnRequest.responded)cnProfilePending=null;})},B=';
      if (occursOnce(out, b0) && occursOnce(out, b1) && occursOnce(out, b2) && occursOnce(out, b3)) {
        out = out.split(b0).join(a0).split(b1).join(a1).split(b2).join(a2).split(b3).join(a3);
      }
    }
  } else if (relPath === 'js/_common/ajaxControl.js') {
    const preHash = sha256Hex(Buffer.from(out, 'utf8'));
    const isP0Input =
      preHash === 'ee1ad154800c81a0fbd6b020fd0bec9f91fcb7ec09d3f0029cdf5e1a77468e9c' ||
      preHash === 'cd8031c31e67c6a8b1a5f4b7d83d6938edfdd952fc05b6dc254ee68192c2be86';

    // patrolHomeEntryScript
    if (out.includes('var collectionRecovery=') && !out.includes('cnPatrolHome') && preHash === 'ee1ad154800c81a0fbd6b020fd0bec9f91fcb7ec09d3f0029cdf5e1a77468e9c') {
      const state = 'var collectionRecovery="CharaCollection"===c.location';
      const errAnchor = 'a.error=function(a){\nif(collectionRecovery';
      out = out
        .split(state)
        .join(
          'var cnPatrolHome=null;\nif(window.__MAGIA_OFFLINE_DOCUMENT__===true && !d && c.location==="PatrolTop" && location.hash==="#/PatrolTop" && c.historyArr && c.historyArr[c.historyArr.length-2]==="MyPage"){\n var homeRoot=c.doc.getElementById("MyPage");\n if(homeRoot && c.prevPageObj && typeof window.require==="function" && window.require.defined && window.require.defined("MyPage") && c.prevPageObj===window.require("MyPage")){\n  var oldPatrol=c.storage.userPatrolList;\n  cnPatrolHome={root:homeRoot,home:c.prevPageObj,target:c.pageObj,json:p,pure:u,old:oldPatrol,rows:oldPatrol && oldPatrol.models && oldPatrol.models.slice()};\n }\n}\n' +
            state
        )
        .split(errAnchor)
        .join(
          'if(cnPatrolHome)cnPatrolHome.pending=p;\na.error=function(a){\nif(cnPatrolHome && p===cnPatrolHome.pending && a.status===503 && !(a.responseJSON && a.responseJSON.resultCode==="maintenance") && c.location==="PatrolTop" && location.hash==="#/PatrolTop" && c.pageObj===cnPatrolHome.target && c.prevPageObj===cnPatrolHome.home && c.doc.getElementById("MyPage")===cnPatrolHome.root && c.historyArr[c.historyArr.length-1]==="PatrolTop"){\n a.collectionEntryRecovered=true;\n c.pageObj=cnPatrolHome.home;c.prevPageObj=null;p=cnPatrolHome.json;u=cnPatrolHome.pure;\n if(cnPatrolHome.old && cnPatrolHome.rows && !c.storage.userPatrolList){cnPatrolHome.old.reset(cnPatrolHome.rows,{silent:true});c.storage.userPatrolList=cnPatrolHome.old;}\n c.historyArr.pop();c.location="MyPage";collectionHistory.navigate("MyPage",{replace:true});location.replace("#/MyPage");\n f("#MyPage .linkBtn").each(function(){this.linkBtnFlg=false;});c.loading.hide();c.ready.hide();c.tapBlock(false);c.androidKeyStop=false;c.androidKeyForceStop=false;\n new c.PopupClass({title:"巡逻暂未打开",popupId:"resultCodeError",content:"巡逻页面加载失败。已返回主页，可以重试或进入其他页面。",closeBtnText:"关闭"});return;\n}\nif(collectionRecovery'
        );
    }

    // freeRankExpiryScript
    const head = 'f(document).ajaxComplete(function(a,b){if(b.collectionEntryRecovered)return;';
    if (
      !out.includes('__cnArenaListLeaving') &&
      occursOnce(out, head) &&
      out.startsWith('define(["jquery","backbone","backboneCommon","command"],function(f,r,c,d){') &&
      out.includes('ajaxPost:function(a,b,c){')
    ) {
      out = out
        .split(head)
        .join(
          'f(document).ajaxComplete(function(a,b){if(b.collectionEntryRecovered)return;var req=arguments[2];' +
            "if(window.__MAGIA_OFFLINE_DOCUMENT__===true&&b.status===409&&req&&req.type==='POST'){" +
            'var expired=false;try{var url=new URL(req.url,location.href),link=new URL(c.linkList.arenaStart,location.href);' +
            "if(url.origin===link.origin&&url.pathname===link.pathname&&url.pathname==='/magica/api/arena/start'){" +
            'var response=b.responseJSON||JSON.parse(b.responseText),choice=JSON.parse(req.data);' +
            "expired=response.resultCode==='error'&&response.errorCode==='arena_match_expired'&&choice.arenaBattleType==='FREE_RANK'&&choice.arenaBattleOpponentTeamType==='A';}}catch(ignore){}" +
            "if(expired){if(location.hash.split('?')[0]==='#/ArenaFreeRank'&&!window.__cnArenaListLeaving){" +
            'window.__cnArenaListLeaving=true;c.tapBlock(false);c.loading.hide();' +
            "if(window.isBrowser)location.reload();else d.nativeReload('#/ArenaFreeRank');}return;}}"
        );
    }

    // p0ErrorScript
    if (isP0Input) {
      const reqAnchor = 'function w(a,b,e){';
      const compAnchor = 'if(b.collectionEntryRecovered)return;';
      if (occursOnce(out, reqAnchor) && occursOnce(out, compAnchor)) {
        let fn =
          'function cnP0RequestError(req,x){\n' +
          ' if(x.cnP0ErrorHandled)return true;\n' +
          ' if(window.__MAGIA_OFFLINE_DOCUMENT__!==true||!req||!x.responseJSON||x.responseJSON.resultCode!=="error"||(x.status!==409&&x.status!==503))return false;\n' +
          ' var u;try{u=new URL(req.url,location.href);}catch(e){return false;}if(u.origin!==location.origin)return false;\n' +
          ' var row=null,mission=false;\n' +
          ' if(req.type==="POST"){switch(u.pathname){\n' +
          ' case "/magica/api/userPiece/compose":row="记忆强化或界限突破";break;\n' +
          ' case "/magica/api/userPiece/sale":row="出售记忆";break;\n' +
          ' case "/magica/api/userCharaAtbEnhancementCell/open":row="属性强化";break;\n' +
          ' case "/magica/api/userCharaEnhancementCell/open":row="精神强化";break;\n' +
          ' case "/magica/api/patrol/end":case "/magica/api/patrol/endAll":row="巡逻领取";break;\n' +
          ' }}else if(req.type==="GET"&&u.pathname==="/magica/api/page/MissionTop"){row="任务列表";mission=true;}\n' +
          ' if(!row)return false;if(mission&&c.location!=="MissionTop")return false;\n' +
          ' x.cnP0ErrorHandled=true;\n' +
          ' var body=x.responseJSON,code=body.errorCode,raw=body.errorTxt,reported=typeof raw==="string"&&raw.trim()&&raw!==code;\n' +
          ' function plain(t){return String(t).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");}\n' +
          ' var title=typeof body.title==="string"&&body.title.trim()?plain(body.title):mission?"任务列表暂未打开":row+"：结果未确认";\n' +
          ' var msg=reported?plain(raw).replace(/&lt;br\\s*\\/?&gt;/gi,"<br>"):mission?"任务列表加载失败。":code==="persistence_failed"?"保存本次操作时出错。":x.status===503?"离线服务暂时未能返回操作结果。":"本次操作未能完成。";\n' +
          ' msg+="（"+x.status+"）<br>"+(mission?"请返回首页，再打开任务。":"请返回首页，重新进入页面核对存档，再决定是否重试。");\n' +
          ' d.setWebView();c.tapBlock(false);c.loading.hide();c.ready.hide();c.androidKeyStop=false;c.androidKeyForceStop=false;\n' +
          ' new c.PopupClass({title:title,popupId:"resultCodeError",content:msg,canClose:true,closeBtnText:"返回首页"},null,null,function(){\n' +
          '  if(window.isBrowser&&window.isDebug){location.href="#/TopPage";location.reload();}else d.nativeReload("#/TopPage");\n' +
          ' });return true;\n}\n';
        const unexpected =
          '{title:"意外错误",popupId:"resultCodeError",content:"发生意外错误。\\x3cbr /\\x3e非常抱歉给您带来不便。["+a+"]",decideBtnText:"返回首页",canClose:!1}';
        const popup = `new c.PopupClass(${unexpected},null,C)`;
        if (countOccurrences(out, popup) === 1) {
          fn +=
            'function cnUnconfirmedResult(req,x,p){\n' +
            ' if(window.__MAGIA_OFFLINE_DOCUMENT__!==true||!req||req.type!=="POST")return p;\n' +
            ' var b=x.responseJSON;if(!b||b.resultCode!=="error")return p;\n' +
            ' var timed=x.status===504&&b.errorCode==="offline_service_execution_timeout";\n' +
            ' if(!timed&&!(x.status===500&&b.errorCode==="offline_dispatch_failed"))return p;\n' +
            ' var u;try{u=new URL(req.url,location.href);}catch(e){return p;}if(u.origin!==location.origin)return p;\n' +
            ' var piece=u.pathname==="/magica/api/userPiece/compose";if(!piece&&u.pathname!=="/magica/api/patrol/end")return p;\n' +
            ' p.title=(piece?"记忆强化或界限突破":"巡逻领取")+"：结果未确认";\n' +
            ' p.content=(timed?"离线处理超时":"未收到完整的操作结果")+"（"+x.status+"），操作可能已保存。<br>请返回首页，核对"+(piece?"记忆和材料":"巡逻队伍和奖励")+"后再决定是否重试。";\n' +
            ' return p;\n}\n';
          out = out.split(popup).join(`new c.PopupClass(cnUnconfirmedResult(arguments[2],b,${unexpected}),null,C)`);
        }
        out = out
          .split(reqAnchor)
          .join(`${fn}${reqAnchor}if(cnP0RequestError(a,b))return;`)
          .split(compAnchor)
          .join(`${compAnchor}if(cnP0RequestError(arguments[2],b))return;`);
      }
    }

    // cnProfileComplete
    if (!out.includes('cnProfileComplete')) {
      const b0 =
        'ajaxSimpleGet:function(a,b,c){g=[];a=f.ajax({url:""!==b?a+"/"+b:a,type:"GET",error:function(a){w(this,a)},success:function(a){if(window.isLocal)try{a=JSON.parse(a)}catch(k){}n.interruptCheck(a,!1)||A(a,c)}});g.push(a)}';
      const a0 =
        'ajaxSimpleGet:function(a,b,c,cnProfileComplete){g=[];a=f.ajax({url:""!==b?a+"/"+b:a,type:"GET",error:function(a){w(this,a)},success:function(a){if(window.isLocal)try{a=JSON.parse(a)}catch(k){}n.interruptCheck(a,!1)||A(a,c)},complete:function(){if(typeof cnProfileComplete==="function")cnProfileComplete()}});g.push(a)}';
      if (occursOnce(out, b0)) out = out.split(b0).join(a0);
    }
  }

  // warmPageProjectionScript
  if (!out.includes('cnWarmProjectionV1')) {
    const before = 'b+("timeStamp\\x3d"+(new Date).getTime()):"POST"==e&&(""!==n&&(d.value=n),t=JSON.stringify(d))';
    const after =
      '(/*cnWarmProjectionV1*/"value\\x3d\\x26timeStamp\\x3d"+(new Date).getTime()):"POST"==e&&(""!==n?d.value=n:void 0===d.value&&(d.value=[]),t=JSON.stringify(d))';
    if (occursOnce(out, before)) out = out.split(before).join(after);
  }
  return out;
}
