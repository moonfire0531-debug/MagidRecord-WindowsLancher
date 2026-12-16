/* SPDX-License-Identifier: GPL-3.0-only. Browsing is draft-only; Java owns launch. */
(function(root){'use strict';
 var token=root.location.hash.slice(1),current=null,last=-1,catalog=null,draft='',requestId=0,viewYear=2024,viewMonth=6,kind='event',availability='all',nameLanguage='zh',selectedKey='',lastListKey='',filterFrom='2017/08',filterTo='2024/07';
 var uiScale=100,scaleEditing=false,shopDirectory=false,shopQuery='',calendarQuery='';
 var calendarViewLoaded=false,pendingCalendarView=null,calendarMemoryTimer=0;
 // UI-only, per-preset preferences at the private overlay origin. The host's
 // calendar input remains authoritative; browsing never changes save time.
 var calendarMemoryPrefix='magia.local.picker.view.v1.';
 function readCalendarView(preset){
  try{var raw=root.localStorage.getItem(calendarMemoryPrefix+preset);if(!raw||raw.length>4096)return null;
   var v=JSON.parse(raw),ym=/^20(17|18|19|20|21|22|23|24)\/(0[1-9]|1[0-2])$/;
   if(!v||v.version!==1||typeof v.draft!=='string'||typeof v.selectedKey!=='string'||v.selectedKey.length>256||
    !Number.isInteger(v.year)||!Number.isInteger(v.month)||v.month<1||v.month>12||
    (v.year+'/'+pad(v.month))<'2017/08'||(v.year+'/'+pad(v.month))>'2024/07'||
    !ym.test(v.from)||!ym.test(v.to)||v.from<'2017/08'||v.to>'2024/07'||v.from>v.to||
    ['all','event','gacha'].indexOf(v.kind)<0||['all','playable','unrestored'].indexOf(v.availability)<0||
    ['zh','ja'].indexOf(v.language)<0||typeof v.query!=='string'||v.query.length>256||
    typeof v.anchor!=='string'||v.anchor.length>256||!Number.isFinite(v.offset)||Math.abs(v.offset)>100000||
    !Number.isFinite(v.scroll)||v.scroll<0||v.scroll>10000000)return null;
   return v;
  }catch(ignored){return null;}
 }
 function rememberCalendarView(){
  if(shopDirectory||!current||!current.slots.some(function(row){return row.id===current.selectedPreset;})||!catalog||!calendarViewLoaded||pendingCalendarView||rotationPresetPending||!valid())return;
  var list=el('calendarLibrary'),rows=Array.prototype.slice.call(list.children),anchor=rows.find(function(n){return n.getAttribute('data-key')&&n.offsetTop-list.offsetTop+n.offsetHeight>list.scrollTop;});
  var v={version:1,draft:draft,selectedKey:selectedKey,year:viewYear,month:viewMonth,from:filterFrom,to:filterTo,
   kind:kind,availability:availability,language:nameLanguage,query:el('calendarSearch').value.slice(0,256),
   anchor:anchor?anchor.getAttribute('data-key'):'',offset:anchor?list.scrollTop-(anchor.offsetTop-list.offsetTop):0,scroll:list.scrollTop};
  try{root.localStorage.setItem(calendarMemoryPrefix+current.selectedPreset,JSON.stringify(v));}catch(ignored){}
 }
 function loadCalendarView(preset,input){
  toggleDirectory(false);shopQuery='';var v=readCalendarView(preset);draft=input;selectedKey='';viewYear=+draft.slice(0,4);viewMonth=+draft.slice(5,7);
  filterFrom='2017/08';filterTo='2024/07';kind='event';availability='all';nameLanguage='zh';el('calendarSearch').value='';lastListKey='';
  if(v){viewYear=v.year;viewMonth=v.month;filterFrom=v.from;filterTo=v.to;kind=v.kind;availability=v.availability==='unrestored'?'all':v.availability;nameLanguage=v.language;el('calendarSearch').value=v.query;
   if(v.draft===draft&&catalog.library.some(function(r){return r.key===v.selectedKey;}))selectedKey=v.selectedKey;
  }
  pendingCalendarView=v;calendarViewLoaded=true;
 }
 function restoreCalendarScroll(){
  var v=pendingCalendarView;if(!v)return;pendingCalendarView=null;
  var list=el('calendarLibrary'),row=Array.prototype.find.call(list.children,function(n){return n.getAttribute('data-key')===v.anchor;});
  list.scrollTop=Math.max(0,row?row.offsetTop-list.offsetTop+v.offset:v.scroll);
 }
 function paintCalendarFilters(){
  [['filterAll','all'],['filterEvent','event'],['filterGacha','gacha']].forEach(function(p){el(p[0]).setAttribute('aria-pressed',String(!shopDirectory&&kind===p[1]));});
  el('filterShop').setAttribute('aria-pressed',String(shopDirectory));
  [['availabilityAll','all'],['availabilityPlayable','playable']].forEach(function(p){el(p[0]).setAttribute('aria-pressed',String(!shopDirectory&&availability===p[1]));});
  el('rangeStartYear').value=filterFrom.slice(0,4);el('rangeStartMonth').value=filterFrom.slice(5,7);el('rangeEndYear').value=filterTo.slice(0,4);el('rangeEndMonth').value=filterTo.slice(5,7);
 }
 var first='2017/08/22',lastDay='2024/07/31',ids=['intro','profiles','newTitle','newDescription','partialTitle','progressDescription','fullTitle','fullDescription','note','enter','back'];
 function el(id){return root.document.getElementById(id);}function pad(v){return ('0'+v).slice(-2);}function day(y,m,d){return y+'/'+pad(m)+'/'+pad(d);}function clear(n){while(n.firstChild)n.removeChild(n.firstChild);}
 function stamp(s){return Date.parse(s.replace(/\//g,'-').replace(' ','T')+'Z');}
 function inDay(r,d){return (!r.startDate||d>=r.startDate)&&(!r.endDate?(r.precision!=='point'||d===r.startDate):d<=r.endDate);}
 function active(r){if(r.precision==='day'||r.precision==='point')return inDay(r,draft.slice(0,10));var at=stamp(draft);return (!r.startAt||at>=stamp(r.startAt))&&(!r.endAt||at<=stamp(r.endAt));}
 function valid(){var d=draft.slice(0,10);return /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(draft)&&d>=first&&d<=lastDay&&stamp(draft)<=stamp('2024/07/31 14:59:59')&&isFinite(stamp(draft));}
 function send(command,preset,action){if(command==='enter'||command==='back'||command==='selectPreset'||command==='calendarPreview')rememberCalendarView();if(!root.MagiaOverlayHost||typeof root.MagiaOverlayHost.send!=='function')return false;var payload={version:1,token:token,command:command,action:action||'',preset:preset||'',mode:'historical',time:draft,requestId:requestId,uiScale:uiScale};if(command==='selectPreset')payload.presetRequestId=rotationPresetRequest;root.MagiaOverlayHost.send(JSON.stringify(payload));return true;}
 function previewUiScale(value){
  if(typeof value!=='number'||value%1!==0||value<25||value>150)value=100;
  uiScale=value;
  el('uiScale').value=String(value);el('uiScale').setAttribute('aria-valuetext',value+'%');
  el('uiScaleReset').textContent=value+'%';
 }
 function applyUiScale(value){previewUiScale(value);root.document.documentElement.style.fontSize=(.75*uiScale/100)+'px';root.requestAnimationFrame(updateScrollbar);}
 // Scaling the rem-based title during a drag moves this range beneath the
 // pointer and feeds layout changes back into its value. Preview the number
 // while dragging; apply layout once the native range commits on release.
 el('soloQuestSupport').addEventListener('click',function(){if(current&&current.canClose&&!current.slotBusy&&!rotationPresetPending&&!this.disabled)send('setQuestSupport',current.selectedPreset,current.soloQuestSupport===true?'friend':'solo');});
 el('questSupportSource').addEventListener('click',function(){if(current&&current.canClose&&!current.slotBusy&&!rotationPresetPending&&!this.disabled)send('setQuestSupport',current.selectedPreset,current.ownQuestSupport===true?'friend':'own');});
 el('uiScale').addEventListener('input',function(){scaleEditing=true;previewUiScale(+this.value);});
 el('uiScale').addEventListener('change',function(){scaleEditing=false;applyUiScale(+this.value);send('setUiScale');});
 el('uiScaleReset').addEventListener('click',function(){scaleEditing=false;applyUiScale(100);send('setUiScale');});
 function selectable(r){var value=r.selectAt||((r.startDate||first)+' 16:00:00');if(value.slice(0,10)<first)value=first+' 16:00:00';if(value>'2024/07/31 14:59:59')value='2024/07/31 12:00:00';return value;}
 function choose(value,key){if(current&&current.starting)return;selectedKey=key||'';draft=value;viewYear=+draft.slice(0,4);viewMonth=+draft.slice(5,7);requestId++;render();if(selectedKey){var row=Array.prototype.find.call(el('calendarLibrary').children,function(n){return n.getAttribute('data-key')===selectedKey;});if(row){var box=el('calendarLibrary');box.scrollTop=Math.max(0,row.offsetTop-box.offsetTop-6);}}send('calendarPreview',current&&current.selectedPreset);}
 function overlaps(r){var end=r.endDate||(r.precision==='point'?r.startDate:lastDay);return (r.startDate||first).slice(0,7)<=filterTo&&end.slice(0,7)>=filterFrom;}
 function setRange(from,to){filterFrom=from<'2017/08'?'2017/08':from;filterTo=to>'2024/07'?'2024/07':to;el('rangeMessage').textContent='';render();}
 function filterMonth(){setRange(viewYear+'/'+pad(viewMonth),viewYear+'/'+pad(viewMonth));}
 function filterYear(y){setRange(y===2017?'2017/08':y+'/01',y===2024?'2024/07':y+'/12');}
 function choiceForRow(r){var value=selectable(r),lo=filterFrom+'/01';if(lo<first)lo=first;if(value.slice(0,10)<lo)value=lo+(r.precision==='second'?' 00:00:00':' 12:00:00');return value;}
 function simulation(r){return r.offlineSimulation===true&&(r.playabilityCategory==='LOCAL_RANKING_SIMULATION'||r.integrationStatus==='OFFLINE_LOCAL_RECONSTRUCTED_SIMULATION'&&r.playabilityCategory==='LOCAL_RECONSTRUCTED_SIMULATION'||r.integrationStatus==='OFFLINE_SIMULATED_FINITE_BOX'&&r.playabilityCategory==='FINITE_BOX_SIMULATION'||r.integrationStatus==='OFFLINE_SIMULATED_OBSERVED_SUBSET'&&r.playabilityCategory==='OBSERVED_SUBSET_SIMULATION'||r.integrationStatus==='OFFLINE_SIMULATED_DISPLAY_ROSTER'&&r.playabilityCategory==='DISPLAY_ROSTER_SIMULATION'||r.integrationStatus==='OFFLINE_SIMULATED_COMPLETE_ROSTER'&&r.playabilityCategory==='COMPLETE_ROSTER_SIMULATION');}
 function playable(r){return r.ready===true||r.integrationStatus==='PARTIAL_NATIVE'||r.integrationStatus==='PHOTO_PENDING_DEVICE';}

 // Per-profile axes are independent of each other and of the calendar draft.
 var rotationAxes=['ordinary','mirror','special','shop'],rotationDesired={},rotationFlight=null,rotationReadFlight=null,rotationRequestedPreset='',rotationPresetPending='',rotationPresetRequest=0,rotationOptionsKeys={},rotationConflictRetry=0;
 function rotationId(axis,id){if(axis==='shop')return typeof id==='string'&&(id==='auto'||/^shop:[1-9][0-9]*$/.test(id)&&Number.isSafeInteger(Number(id.slice(5))));return typeof id==='string'&&(axis==='ordinary'?/^(auto|none)$/.test(id):(id==='auto'||(axis==='mirror'?/^(arena:free|ranking:[0-9]+|arena-mission:[0-9]+)$/:/^(group:default|group:[0-9]+|museum:[0-9]+|museum-history:[A-Za-z0-9_.:-]+|extermination:[0-9]+)$/).test(id)));}
 function rotationSelectable(o,axis){return !!o&&(axis==='shop'?!o.disabled&&o.selectable!==false:!o.disabled||o.selectable===true);}
 function rotationState(value){
  var s=arguments.length?value:current&&current.activityOverride;
  if(!s||s.version!==2||typeof s.pending!=='boolean'||typeof s.profileExists!=='boolean'||typeof s.revision!=='number'||s.revision<0||s.revision>9007199254740991||s.revision%1!==0)return null;
  for(var a=0;a<rotationAxes.length;a++){
   var axis=rotationAxes[a],part=s[axis];if(!part||!rotationId(axis,part.selectionId)||!Array.isArray(part.options)||!part.options.length)return null;
   var seen=Object.create(null),found=false;
   for(var i=0;i<part.options.length;i++){var o=part.options[i];if(!o||!rotationId(axis,o.id)||typeof o.label!=='string'||typeof o.disabled!=='boolean'||(o.selectable!==undefined&&typeof o.selectable!=='boolean')||seen[o.id])return null;seen[o.id]=true;if(o.id===part.selectionId)found=true;}
   if(!found)return null;
   if(axis==='shop'&&(!rotationId(axis,part.resolvedSelectionId)||part.options.some(function(o){return typeof o.selectable!=='boolean'||typeof o.completionLabel!=='string'||typeof o.status!=='string'||(o.id==='auto'?o.implementedOfferCount!==null:!Number.isSafeInteger(o.implementedOfferCount)||o.implementedOfferCount<0)||o.completionPercent!==null;})))return null;
  }
  return s;
 }
 function rotationBusy(){return !!(rotationFlight||rotationReadFlight||rotationPresetPending||current&&(current.activityOverrideBusy||current.slotBusy));}
 function rotationReadProblem(){return !!(current&&current.activityOverrideError&&['stale_activity_config','activity_override_pending_battle','activity_override_entry_condition_not_met'].indexOf(current.activityOverrideErrorCode)<0);}
 function requestRotation(){
  if(!current||rotationBusy()||current.starting||!current.canClose||current.slots.some(function(row){return row.id===current.selectedPreset&&!!row.error;}))return false;
  rotationRequestedPreset=current.selectedPreset;
  rotationReadFlight={preset:current.selectedPreset,completion:current.activityOverrideCompletion||0};
  if(!sendRotation('activityOverrideGet')){rotationReadFlight=null;return false;}
  return true;
 }
 // Presentation order only: every original ID, gate and reason is retained.
 // Show one representative per family before any long historical family tail.
 function orderedRotationOptions(axis,options){
  if(axis==='ordinary'||axis==='shop')return options.slice();
  var representatives=Object.create(null),rows=options.map(function(o,index){
   var family=o.id==='auto'?'auto':axis==='mirror'?(o.id==='arena:free'?'arena':o.id.indexOf('arena-mission:')===0?'mission':'ranking'):
    o.id==='group:default'?'heart':o.id.indexOf('museum')===0?'museum':o.id.indexOf('extermination:')===0?'extermination':/特别篇|特別編/.test(o.label)?'special':'heart';
   var rank=(axis==='mirror'?['auto','arena','mission','ranking']:['auto','heart','museum','extermination','special']).indexOf(family);
   var key=String(o.disabled)+'|'+family,first=!representatives[key];representatives[key]=true;
   return {option:o,index:index,rank:rank,first:first};
  });
  rows.sort(function(a,b){return Number(a.option.disabled)-Number(b.option.disabled)||Number(b.first)-Number(a.first)||a.rank-b.rank||a.index-b.index;});
  return rows.map(function(r){return r.option;});
 }
 function sendRotation(command,axis,selectionId){
  if(!current||!root.MagiaOverlayHost||typeof root.MagiaOverlayHost.send!=='function')return false;
  var payload={version:1,token:token,command:command,preset:current.selectedPreset};
  if(command==='activityOverrideSet'){payload.axis=axis;payload.selectionId=selectionId;payload.expectedRevision=rotationState().revision;}
  root.MagiaOverlayHost.send(JSON.stringify(payload));return true;
 }
 function flushRotation(){
  var s=rotationState();if(!s||rotationBusy()||rotationReadProblem()||s.pending||current.starting||!current.canClose)return;
  for(var i=0;i<rotationAxes.length;i++){
   var axis=rotationAxes[i],id=rotationDesired[axis];if(id==null)continue;
   if(id===s[axis].selectionId){delete rotationDesired[axis];continue;}
   var option=s[axis].options.find(function(o){return o.id===id;});if(!rotationSelectable(option,axis)){delete rotationDesired[axis];continue;}
   rotationFlight={axis:axis,id:id,completion:current.activityOverrideCompletion||0};
   if(!sendRotation('activityOverrideSet',axis,id)){rotationFlight=null;delete rotationDesired[axis];}
   break;
  }
 }
  function compactStatusMessage(message){
   return String(message||'').replace(/^本地资源已就绪(?:，直接复用，无需重新下载。)?\s*/, '')
    .replace(/入口选择已保存；(?:尚未创建正式存档，游玩日期及新人期限保持不变。|游玩日期保持不变。)/g,'').trim();
  }
  // The host may append the same recovery diagnostic to both status channels.
  // Remove only that exact suffix, never a different download or management error.
  function pickerStatus(s){
   var message=compactStatusMessage(s.message),row=s.slots.find(function(r){return r.id===s.selectedPreset;});
   if(!row.error)return message;
   if(s.activityOverrideErrorCode==='save_slot_recovery_required'&&row.recoveryMessage&&message.endsWith(row.recoveryMessage))message=message.slice(0,-row.recoveryMessage.length).trim();
   var advice=row.diagnostic?(row.canRecover?'可在选档中诊断导出或恢复备份。':'无可用备份，可在选档中诊断导出。'):'请另选存档。';
   return (message?message+' ':'')+'此档已停用。'+advice;
  }
  function refreshToolbarMessages(){
   var status=el('status'),lock=el('rotationLockReason');
   status.hidden=!status.textContent;
   el('toolbarMessages').hidden=status.hidden&&lock.hidden;
  }
  function renderRotation(){
  var s=rotationState(),busy=rotationBusy(),failed=!!(current&&current.activityOverrideError),broken=!!(current&&current.slots.some(function(row){return row.id===current.selectedPreset&&!!row.error;}));
  rotationAxes.forEach(function(axis){
   var node=el(axis+'Entry'),status=el(axis+'Status');
   if(!s||rotationPresetPending||broken){
    clear(node);var placeholder=root.document.createElement('option');placeholder.value='';placeholder.textContent=busy||broken?{ordinary:'普通活动',mirror:'镜层',special:'特殊战',shop:'商店'}[axis]:failed?'入口资料读取失败 · 请重试':'入口资料尚未加载';node.appendChild(placeholder);delete rotationOptionsKeys[axis];
    node.disabled=true;status.textContent=busy?'正在读取当前档案的入口选项':broken?'当前档案含异常存档片段，入口已停用；请选择其他档案，或诊断导出、恢复备份':failed?'入口资料读取失败，请重试':'入口资料尚未加载';node.title=status.textContent;return;
   }
   var part=s[axis],options=orderedRotationOptions(axis,part.options),key=JSON.stringify(options.map(function(o){return [o.id,o.label,o.disabled,o.selectable,o.reason||'',o.completionLabel||'',o.status||'',o.implementedOfferCount,o.completionPercent];}));
   if(key!==rotationOptionsKeys[axis]){clear(node);options.forEach(function(o){var option=root.document.createElement('option');option.value=o.id;option.textContent=o.label+(axis==='shop'&&o.completionLabel?' · '+o.completionLabel:'')+(o.disabled&&typeof o.reason==='string'?'（'+o.reason+'）':'');option.disabled=!rotationSelectable(o,axis);if(typeof o.reason==='string')option.title=o.reason;node.appendChild(option);});rotationOptionsKeys[axis]=key;}
   node.value=rotationDesired[axis]==null?part.selectionId:rotationDesired[axis];
   var selected=part.options.find(function(o){return o.id===part.selectionId;});
   node.disabled=busy||rotationReadProblem()||s.pending||current.starting||!current.canClose;
   status.textContent=rotationDesired[axis]!=null?'正在保存入口选择':rotationReadProblem()?'入口资料读取失败，请重试':s.pending?'有未结算战斗，结束后可切换入口':selected.disabled?(rotationSelectable(selected,axis)?'已选择常驻；解锁后生效：':'未生效：')+(selected.reason||'请先满足该入口的解锁条件'):part.selectionId==='auto'?'跟随档案时间':'已选择：'+selected.label+'；档案日期不变';
   if(axis==='shop'){
    var displayed=part.options.find(function(o){return o.id===node.value;})||selected;
    var shopState=rotationDesired[axis]!=null?'正在保存商店选择':rotationReadProblem()?'商店资料读取失败，请重试':s.pending?'有未结算战斗，结束后可切换商店':selected.disabled?'未生效：'+(selected.reason||'缺少可用兑换数据'):part.selectionId==='auto'?'跟随档案日期':'仅额外开放此店；活动及档案日期不变';
    status.textContent='商店：'+displayed.label+' · '+displayed.completionLabel+'；'+shopState;
   }
   node.title=status.textContent;
  });
  var lockReason=el('rotationLockReason');lockReason.hidden=broken||!(s&&s.pending);
  lockReason.textContent=s&&s.pending?'有未结束战斗，暂时锁定入口。进入本地游玩后选择继续或退出战斗；入口选择已保留。':s&&!s.profileExists?'入口选择单独保存；正式存档和新人期限仍在首次进入游戏时创建、起算。':'';
  var retry=el('rotationRetry');retry.hidden=broken||!!s&&!failed;retry.disabled=broken||!current||busy||current.starting||!current.canClose;retry.textContent=busy?'正在读取…':'重试入口';
   refreshToolbarMessages();if(busy)el('enter').disabled=true;
  if(!s&&current&&!failed&&!current.starting&&current.canClose&&!busy&&rotationRequestedPreset!==current.selectedPreset&&requestRotation())renderRotation();
 }
 el('rotationRetry').addEventListener('click',function(){if(requestRotation())renderRotation();});
 rotationAxes.forEach(function(axis){el(axis+'Entry').addEventListener('change',function(){
  var s=rotationState(),id=this.value,option=s&&s[axis].options.find(function(o){return o.id===id;});
  if(!s||!rotationSelectable(option,axis)||rotationBusy()||rotationReadProblem()||s.pending||current.starting||!current.canClose){renderRotation();return;}
  rotationDesired[axis]=id;rotationConflictRetry=0;flushRotation();renderRotation();
 });});
 function displayName(r){var name=nameLanguage==='ja'?(r.nameJa||r.sourceTitle||r.name||r.nameZh||''):(r.nameZh||r.name||r.sourceTitle||r.nameJa||'');return name.replace(/(?:扭蛋)?展示名单模拟卡池(?:（[0-9]+）)?/g,'扭蛋').replace(/（展示リスト・シミュレーション(?: [0-9]+)?）/g,'').replace(/（离线模拟对战）|＠离线模拟/g,'');}
 function searchNames(r){return [r.nameZh,r.nameJa,r.name,r.sourceTitle,r.searchTerms].concat(Array.isArray(r.aliases)?r.aliases:[]).join(' ');}
 function visibleAvailability(r){return availability==='all'||(availability==='playable'?playable(r):!playable(r));}
 // The catalog keeps original master dates; only the browsing label is bounded.
 function range(r){var start=r.startDate&&r.startDate<first?first:r.startDate,end=r.endDate&&r.endDate>lastDay?lastDay:r.endDate,clipped=start!==r.startDate||end!==r.endDate,prefix=r.dateBasis==='BANNER_DISPLAY_WINDOW'?'入口开放期：':'';if(r.precision==='second'&&!clipped&&r.startAt&&r.endAt)return prefix+r.startAt.slice(0,16)+' — '+r.endAt.slice(0,16);return prefix+(start||'长期')+(end?' — '+end:'');}

 // Dedicated gameplay stays out of the ordinary activity browse/preview.
 // Nine original mirror/museum identities lack eventType; timeline-435 is the
 // archived alias of GROUPBATTLE 2001. Classify stable identities, not titles.
 // This presentation filter does not make missing historical modes playable.
 var dedicatedCalendarKeys={'timeline-335':'MIRROR_TOURNAMENT','timeline-339':'MIRROR_TOURNAMENT','timeline-342':'MIRROR_TOURNAMENT','timeline-345':'ARENARANKMATCH','timeline-346':'MIRROR_TOURNAMENT','timeline-348':'MIRROR_TOURNAMENT','timeline-580':'ACCOMPLISH','timeline-581':'ACCOMPLISH','timeline-582':'ACCOMPLISH','timeline-435':'GROUPBATTLE'};
 function ordinaryCalendarRow(r){
  if(r.kind!=='event')return true;
  return !dedicatedCalendarKeys[r.key]&&!({ARENARANKING:true,ARENAMISSION:true,GROUPBATTLE:true,ACCOMPLISH:true,EXTERMINATION:true}[r.eventType||r.regularEventType]);
 }
 function preview(){var accounts=catalog.library.filter(function(r){return r.accountRelative&&active(r);});el('accountPools').textContent=accounts.length?'另有 '+accounts.length+' 个新手专属卡池，按账号期限和次数开放，不计入同期历史卡池。':'';['event','gacha'].forEach(function(k){var list=el(k==='event'?'calendarEvents':'calendarGacha');clear(list);var rows=catalog.library.filter(function(r){return r.kind===k&&ordinaryCalendarRow(r)&&!r.accountRelative&&active(r)&&visibleAvailability(r);}).sort(function(a,b){return Number(b.ready)-Number(a.ready);});el(k==='event'?'eventCount':'gachaCount').textContent='· '+rows.length+' 项';rows.forEach(function(r){var li=root.document.createElement('li');li.textContent=displayName(r);var s=root.document.createElement('small');s.textContent=range(r);li.appendChild(s);appendActivitySupport(li,r);list.appendChild(li);});if(!rows.length){var li=root.document.createElement('li');li.textContent='该日期暂无符合筛选的条目。';list.appendChild(li);}});}
 // Capability labels belong only to the local selector, never native game pages.
  function sourceReliabilityDetail(value){
   if(!value||typeof value!=='object'||Array.isArray(value))return null;
   var source=value.sourceBacked===undefined?[]:value.sourceBacked,simulation=value.simulated===undefined?[]:value.simulated;
   function valid(items){return Array.isArray(items)&&items.every(function(item){return typeof item==='string'&&item.trim().length>0;});}
   if(!valid(source)||!valid(simulation))return null;
   var status=source.length?(simulation.length?'mixed':'source_backed'):(simulation.length?'reasonable_simulation':null);
   if(!status||value.status!==status)return null;
   var detail=[{'source_backed':'来源：已据原始资料核实','reasonable_simulation':'来源：合理模拟','mixed':'来源：原始资料与合理模拟混合'}[status]];
   if(source.length)detail.push('已核实：'+source.map(function(s){return s.trim();}).join('、'));
   if(simulation.length)detail.push('合理模拟：'+simulation.map(function(s){return s.trim();}).join('、'));
   return detail;
  }
 function gachaSupport(r){
  var state=r.integrationStatus==='CHOICE_TICKET_REQUIRED'&&!playable(r)?'blocked':!playable(r)?'missing':r.offlineSimulation===true?'partial':'entry';
  var text=state==='blocked'?'需要专用扭蛋券 · 获取途径待接入':state==='missing'?'暂缺抽卡数据':state==='partial'?'部分还原 · 本地模拟':'抽卡入口已接入';
  if(state==='missing'&&r.integrationStatus==='DRAW_COUNT_UNCONFIRMED')text='开放期已核 · 抽数待核';
  if(state==='entry'&&r.integrationStatus==='VERIFIED_CHOICE_TICKET')text='自选★4 · 需本期专用券';
  var detail=[text];
  if(state!=='missing'){
   if(Number.isSafeInteger(r.rosterCount)&&r.rosterCount>0)detail.push('已接入名单 '+r.rosterCount+' 项');
   detail.push(r.completeBoxContents===true?'原始抽箱内容已齐':r.completeRewardMembership===true?'原始奖励名单已齐':r.completeOfficialRoster===true?'原始名单已齐':r.completeOfficialRoster===false?'名单仅部分核实':'名单完整度待核实');
   detail.push(r.officialSamplingWeights===false?'官方抽取权重未还原':r.officialProbabilitiesRecovered===false?'官方概率未还原':r.officialProbabilitiesRecovered===true?'官方概率已还原':'官方概率还原情况待核实');
   var provenance=sourceReliabilityDetail(r.sourceReliability);if(provenance)detail=detail.concat(provenance);else detail.push('规则完整度待核实');
  }
  if(typeof r.entryNote==='string'&&r.entryNote.trim())detail.push(r.entryNote.trim());
  return {state:state,text:text,detail:detail.join(' · ')};
 }
 function activitySupport(r){
  if(r.kind==='gacha')return gachaSupport(r);
  if(r.kind!=='event')return null;
  var s=r.offlineSupport||{},state=s.state||(r.eventType==='LOGIN_STORY'&&r.ready?'story':r.integrationStatus==='LOCAL_MINIGAME_READY'&&r.ready?'minigame':r.integrationStatus==='PHOTO_PENDING_DEVICE'?'photo':r.integrationStatus==='PARTIAL_NATIVE'?'partial':r.ready?'entry':'missing');
  var text={story:'剧情已接入',minigame:'小游戏已接入',photo:'摄影玩法已接入',partial:'部分玩法已接入',entry:'入口已接入',missing:'暂缺对应玩法数据'}[state]||'暂缺对应玩法数据';
  var detail=[text];
  if(s.questCount>0){
   [['battleDataCount','战斗数据'],['dropConfigCount','掉落配置'],['settlementDataCount','结算配置']].forEach(function(p){var n=s[p[0]];if(Number.isSafeInteger(n)&&n>=0&&n<=s.questCount)detail.push(p[1]+' '+n+'/'+s.questCount);});
  }
  if(r.key==='timeline-450'&&typeof s.nanoha1096FirstNote==='string')detail.push(s.nanoha1096FirstNote);
  if(r.eventType==='DAILYTOWER'&&typeof s.ticketDropModelNote==='string')detail.push(s.ticketDropModelNote);
  if(r.eventType==='TRAINING'&&typeof s.trainingDropModelNote==='string')detail.push(s.trainingDropModelNote);
  if(state==='partial')detail.push('其余内容待补全');
  return {state:state,text:text,detail:detail.join(' · ')};
 }
 function appendActivitySupport(node,r){var value=activitySupport(r);if(!value)return;var badge=root.document.createElement('small');badge.className='row-support';badge.setAttribute('data-support',value.state);var bubble=root.document.createElement('span');bubble.className='support-bubble';bubble.textContent=value.text;badge.appendChild(bubble);if(value.detail!==value.text){var detail=root.document.createElement('span');detail.className='support-detail';detail.textContent=value.detail.slice(value.text.length);badge.appendChild(detail);}node.appendChild(badge);}
 function toggleDirectory(on){
  var input=el('calendarSearch');
  if(shopDirectory!==on){if(on){calendarQuery=input.value;input.value=shopQuery;}else{shopQuery=input.value;input.value=calendarQuery;}shopDirectory=on;}
  input.placeholder=on?'搜索商店名称或编号':'搜索活动名或卡池名';input.setAttribute('aria-label',on?'搜索商店':'搜索活动或卡池');
 }
 function shopLibrary(list,q,scroll){
  var s=rotationState(),part=s&&s.shop,all=part?part.options.filter(function(o){return o.id!=='auto';}):[],
   rows=all.filter(function(o){return (o.label+' '+o.id).toLowerCase().indexOf(q)>=0;});
  el('librarySummary').textContent=!part?(rotationReadProblem()?'商店目录读取失败，可点「重试入口」。':'正在读取商店目录…'):
   '商店 '+rows.length+(q?' / '+all.length:'')+' 家 · 可兑换 '+rows.filter(function(o){return rotationSelectable(o,'shop');}).length+' 家；浏览不改变档案日期';
  rows.forEach(function(o){
   var card=root.document.createElement('div'),badge=root.document.createElement('span'),name=root.document.createElement('strong'),info=root.document.createElement('small'),usable=rotationSelectable(o,'shop');
   card.className='calendar-row shop-record';card.setAttribute('role','listitem');card.setAttribute('data-key',o.id);card.setAttribute('data-playability',usable?'partial':'unrestored');
   badge.className='row-kind';badge.textContent=!usable?'未还原 · 仅收录':o.status==='PARTIAL'?'部分还原 · 可兑换':'已接入兑换 · 完整度待核';
   name.textContent=o.label;info.textContent='编号 '+o.id.slice(5)+' · '+o.completionLabel;
   card.appendChild(badge);card.appendChild(name);card.appendChild(info);
   if(usable){var b=root.document.createElement('button'),select=el('shopEntry'),chosen=part.selectionId===o.id;
    b.type='button';b.textContent=chosen?'已选择':'选择此商店';b.setAttribute('aria-label',b.textContent+'：'+o.label);b.disabled=chosen||select.disabled;
    b.addEventListener('click',function(){if(!shopDirectory||select.disabled||!current||rotationBusy())return;select.value=o.id;if(select.value===o.id)select.dispatchEvent(new root.Event('change'));});card.appendChild(b);}
   list.appendChild(card);
  });
  if(part&&!rows.length){var p=root.document.createElement('p');p.textContent='没有匹配的商店。';list.appendChild(p);}
  list.scrollTop=scroll;root.requestAnimationFrame(updateScrollbar);
 }
 function library(){var list=el('calendarLibrary'),query=el('calendarSearch').value.trim().toLowerCase(),listKey=query+'|'+shopDirectory+'|'+kind+'|'+availability+'|'+filterFrom+'|'+filterTo,savedScroll=listKey===lastListKey?list.scrollTop:0;lastListKey=listKey;clear(list);list.setAttribute('aria-label',shopDirectory?'商店目录':'已收录活动与卡池列表');if(shopDirectory){shopLibrary(list,query,savedScroll);return;}var rows=catalog.library.filter(function(r){return (kind==='all'||r.kind===kind)&&ordinaryCalendarRow(r)&&visibleAvailability(r)&&overlaps(r)&&(!query||(searchNames(r)+' '+range(r)).toLowerCase().indexOf(query)>=0);});
 el('librarySummary').textContent=(filterFrom==='2017/08'&&filterTo==='2024/07'?'全部年份':filterFrom+' — '+filterTo)+(query?' · 搜索结果':'')+' · '+(availability==='playable'?'可选择':availability==='unrestored'?'其他':'全部')+' '+rows.length+' 项；点击选择对应时间';
 rows.forEach(function(r){var b=root.document.createElement('button');b.className='calendar-row';b.setAttribute('role','listitem');b.setAttribute('data-key',r.key);b.setAttribute('data-playability',simulation(r)&&playable(r)?'simulation':r.ready?'ready':playable(r)?'partial':'unrestored');b.setAttribute('data-active',String(active(r)));b.setAttribute('data-selected',String(r.key===selectedKey));b.setAttribute('aria-pressed',String(r.key===selectedKey));var a=root.document.createElement('span');a.className='row-kind';a.textContent=(r.categoryLabel?r.categoryLabel:r.accountRelative?'新手专属卡池':r.eventType==='LOGIN_STORY'?'登录剧情':r.kind==='event'?'活动':'卡池');var t=root.document.createElement('span');t.className='row-action';t.textContent=r.key===selectedKey?'✓ 已选择':playable(r)?'选此时段 ›':'仅查看时段 ›';var strong=root.document.createElement('strong');strong.textContent=displayName(r);var small=root.document.createElement('small');small.textContent=range(r);b.appendChild(a);b.appendChild(t);b.appendChild(strong);b.appendChild(small);appendActivitySupport(b,r);b.disabled=!!(current&&current.starting);b.addEventListener('click',function(){choose(choiceForRow(r),r.key);});list.appendChild(b);});if(!rows.length){var p=root.document.createElement('p');p.textContent='没有符合当前状态的条目，可切换状态、年份或关键词。';list.appendChild(p);}list.scrollTop=savedScroll;root.requestAnimationFrame(function(){restoreCalendarScroll();updateScrollbar();rememberCalendarView();});}
 function month(){el('monthHeading').textContent=viewYear+' 年 '+viewMonth+' 月 ▾';el('prevMonth').disabled=viewYear===2017&&viewMonth===8||current&&current.starting;el('nextMonth').disabled=viewYear===2024&&viewMonth===7||current&&current.starting;var days=el('days');clear(days);var offset=(new Date(Date.UTC(viewYear,viewMonth-1,1)).getUTCDay()+6)%7,n=new Date(Date.UTC(viewYear,viewMonth,0)).getUTCDate();for(var i=0;i<offset;i++)days.appendChild(root.document.createElement('span'));
 for(var d=1;d<=n;d++)(function(d){var value=day(viewYear,viewMonth,d),b=root.document.createElement('button'),rows=catalog.library.filter(function(r){return visibleAvailability(r)&&inDay(r,value);});b.textContent=d;b.setAttribute('data-date',value);b.setAttribute('aria-label',value+'，已收录 '+rows.length+' 项');b.setAttribute('data-selected',String(value===draft.slice(0,10)));b.disabled=value<first||value>lastDay||current&&current.starting;if(rows.length)b.className='has-content';b.addEventListener('click',function(){choose(value+(value===lastDay?' 12:00:00':' 16:00:00'));});days.appendChild(b);})(d);
 clear(el('years'));for(var y=2017;y<=2024;y++)(function(y){var b=root.document.createElement('button');b.textContent=y;b.setAttribute('aria-pressed',String(filterFrom.slice(0,4)===String(y)&&filterTo.slice(0,4)===String(y)));b.addEventListener('click',function(){viewYear=y;viewMonth=Math.max(y===2017?8:1,Math.min(y===2024?7:12,viewMonth));filterYear(y);});el('years').appendChild(b);})(y);
 clear(el('months'));for(var m=1;m<=12;m++)(function(m){var b=root.document.createElement('button');b.textContent=m+' 月';b.disabled=viewYear===2017&&m<8||viewYear===2024&&m>7;b.setAttribute('aria-pressed',String(filterFrom===viewYear+'/'+pad(m)&&filterTo===filterFrom));b.addEventListener('click',function(){viewMonth=m;filterMonth();});el('months').appendChild(b);})(m);}
 function render(){if(!catalog)return;paintCalendarFilters();renderRotation();[['nameLanguageZh','zh'],['nameLanguageJa','ja']].forEach(function(pair){el(pair[0]).setAttribute('aria-pressed',String(nameLanguage===pair[1]));el(pair[0]).disabled=!!(current&&current.starting);});el('allYears').setAttribute('aria-pressed',String(filterFrom==='2017/08'&&filterTo==='2024/07'));el('rangeLabel').textContent='列表期间：'+filterFrom+' — '+filterTo;month();preview();library();el('selectedDay').textContent=draft.slice(0,10).replace(/\//g,'.');el('selectedTime').textContent=draft.slice(11);var selected=catalog.library.find(function(r){return r.key===selectedKey;});el('selectedActivity').textContent=selected?'✓ 已选择：'+displayName(selected):'按日期预览同期活动与卡池';el('launchDate').textContent='将进入 '+draft.slice(0,16).replace(/\//g,'.');el('calendarScope').textContent='';el('calendarScope').hidden=true;el('enter').disabled=!current||!current.canEnter||current.starting||rotationBusy()||!valid();}
 function validSlots(s){
  if(!Array.isArray(s.slots)||typeof s.slotBusy!=='boolean'||typeof s.canManage!=='boolean'||typeof s.slotMessage!=='string')return false;
  var seen=Object.create(null),found=false;
  for(var i=0;i<s.slots.length;i++){var row=s.slots[i];if(!row||typeof row.id!=='string'||!/^(new|progress|full|s[0-9a-f]{11})$/.test(row.id)||seen[row.id]||typeof row.label!=='string'||typeof row.builtin!=='boolean')return false;
   if(row.error!==null&&typeof row.error!=='string')return false;if(row.error===null&&(!Number.isSafeInteger(row.revision)||row.revision<0||['new','progress','full'].indexOf(row.template)<0||typeof row.hasBackup!=='boolean'))return false;
   seen[row.id]=true;if(row.id===s.selectedPreset)found=true;
  }return found;
 }
 var ambiguousNamedLabels=Object.create(null);
 function updateNamedLabels(rows){ambiguousNamedLabels=Object.create(null);rows.forEach(function(row){if(!row.builtin)ambiguousNamedLabels[row.label]=(ambiguousNamedLabels[row.label]||0)+1;});}
 function slotIdentity(row){return !row.builtin&&ambiguousNamedLabels[row.label]>1?' ['+row.id+']':'';}
 function slotName(row){return row.label===row.id?({new:'新号',progress:'100级进度',full:'全解锁'}[row.id]||row.label):row.label;}
 function selectSlot(id){
  if(!current||!current.canClose||current.starting||current.slotBusy||rotationPresetPending)return;
  if(id!==current.selectedPreset){rememberCalendarView();rotationPresetPending=id;rotationPresetRequest++;rotationDesired={};rotationFlight=null;rotationReadFlight=null;if(!send('selectPreset',id))rotationPresetPending='';}
  el('profileDetails').open=false;renderRotation();
 }
 var slotsRenderKey='',deleteSelection=Object.create(null),deleteMode=false;
 function deletableSlot(row){return !row.builtin&&/^s[0-9a-f]{11}$/.test(row.id)&&Number.isSafeInteger(row.revision)&&row.revision>=0&&(!row.error||row.diagnostic);}
 function fitProfilePanel(){
  if(!el('profileDetails').open)return;
  var panel=el('profilePanel'),viewport=root.visualViewport,bottom=viewport?viewport.offsetTop+viewport.height:root.innerHeight;
  panel.style.maxHeight=Math.max(0,bottom-panel.getBoundingClientRect().top-8)+'px';
 }
  function renderDeleteSelection(){
   var busy=!current||!current.canManage||current.starting||rotationBusy(),count=0;
   if(!current)return;
   current.slots.forEach(function(row){if(deleteSelection[row.id]!==undefined)count++;});
   el('deleteProfile').disabled=busy||!current.slots.some(deletableSlot);
   el('deleteProfile').setAttribute('aria-pressed',String(deleteMode));
   el('confirmDeleteProfiles').hidden=!deleteMode;el('cancelDeleteProfiles').hidden=!deleteMode;
   el('confirmDeleteProfiles').textContent='确认删除（'+count+'）';el('confirmDeleteProfiles').disabled=busy||count===0;
   el('namedSlots').classList.toggle('delete-mode',deleteMode);
   Array.prototype.forEach.call(el('namedSlots').querySelectorAll('button[data-slot-id]'),function(button){
    var row=current.slots.find(function(r){return r.id===button.dataset.slotId;}),marked=deleteSelection[row.id]!==undefined;
    button.classList.toggle('marked-for-delete',deleteMode&&marked);
    button.disabled=deleteMode?(busy||!deletableSlot(row)):!current.canClose;
    button.setAttribute('aria-pressed',String(deleteMode?marked:row.id===current.selectedPreset));
    button.setAttribute('aria-label',(deleteMode?'选择删除：':'选择档案：')+slotName(row)+slotIdentity(row));
   });
  }
  function cancelDeleteMode(){deleteMode=false;deleteSelection=Object.create(null);renderDeleteSelection();}
  function clickSlot(id){
   if(!deleteMode){selectSlot(id);return;}
   if(!current||!current.canManage||current.starting||rotationBusy())return;
   var row=current.slots.find(function(r){return r.id===id;});if(!row||!deletableSlot(row))return;
   if(deleteSelection[id]!==undefined)delete deleteSelection[id];else deleteSelection[id]=row.revision;
   renderDeleteSelection();
  }
  el('profileDetails').addEventListener('toggle',function(){if(!this.open)cancelDeleteMode();root.requestAnimationFrame(fitProfilePanel);});
  root.addEventListener('resize',function(){root.requestAnimationFrame(fitProfilePanel);});
  if(root.visualViewport)root.visualViewport.addEventListener('resize',function(){root.requestAnimationFrame(fitProfilePanel);});
  el('deleteProfile').addEventListener('click',function(){
   if(!current||!current.canManage||current.starting||rotationBusy())return;
   deleteMode=true;renderDeleteSelection();
  });
  el('cancelDeleteProfiles').addEventListener('click',cancelDeleteMode);
  el('confirmDeleteProfiles').addEventListener('click',function(){
   if(!deleteMode||!current||!current.canManage||current.starting||rotationBusy())return;
   var selections=current.slots.filter(function(row){return deletableSlot(row)&&deleteSelection[row.id]===row.revision;}).map(function(row){return {id:row.id,revision:deleteSelection[row.id]};});
   if(!selections.length||!root.MagiaOverlayHost||typeof root.MagiaOverlayHost.send!=='function')return;
   root.MagiaOverlayHost.send(JSON.stringify({version:1,token:token,command:'deleteProfiles',preset:current.selectedPreset,selections:selections}));
  });
 function renderSlots(){
  updateNamedLabels(current.slots);
  var selected=current.slots.find(function(row){return row.id===current.selectedPreset;}),named=current.slots.filter(function(row){return !row.builtin;}),busy=!current.canManage||current.starting||rotationBusy();
  el('profiles').textContent=current.text.profiles+' · '+slotName(selected)+slotIdentity(selected);el('selectedSlotLabel').textContent='管理当前档案：'+slotName(selected)+slotIdentity(selected);
  el('slotCount').textContent=named.length+' 个';el('emptySlots').hidden=named.length>0;el('slotMessage').textContent=selected.error&&current.activityOverrideErrorCode==='save_slot_recovery_required'&&current.slotMessage===selected.recoveryMessage?'':current.slotMessage||(selected.diagnostic&&current.activityOverrideErrorCode!=='save_slot_recovery_required'?selected.recoveryMessage||'':'');
  Object.keys(deleteSelection).forEach(function(id){if(!named.some(function(row){return row.id===id&&deletableSlot(row)&&row.revision===deleteSelection[id];}))delete deleteSelection[id];});
  var key=JSON.stringify([named,current.selectedPreset,current.canClose]);
  if(key!==slotsRenderKey){clear(el('namedSlots'));named.forEach(function(row){
   var card=root.document.createElement('div');card.className='named-slot';
   var button=root.document.createElement('button');button.type='button';button.className='profile';button.dataset.slotId=row.id;
   var title=root.document.createElement('strong');title.textContent=slotName(row);button.appendChild(title);
   var description=root.document.createElement('span');description.textContent=row.error?(row.diagnostic?'存档片段已保留 · 可诊断或恢复备份':'元数据异常 · 其他存档仍可使用'):({new:'新号模板',progress:'100级模板',full:'全解锁模板'}[row.template])+(row.hasBackup?' · 有清档备份':'');if(slotIdentity(row))description.textContent='['+row.id+'] · '+description.textContent;button.appendChild(description);
   button.disabled=!current.canClose;button.classList.toggle('selected',row.id===current.selectedPreset);button.setAttribute('aria-pressed',String(row.id===current.selectedPreset));button.addEventListener('click',function(){clickSlot(row.id);});card.appendChild(button);el('namedSlots').appendChild(card);
  });slotsRenderKey=key;}
  ['createNewProfile','createProgressProfile','createFullProfile','importProfile'].forEach(function(id){el(id).disabled=busy;});
  renderDeleteSelection();root.requestAnimationFrame(fitProfilePanel);
  el('storyStudio').disabled=busy||!current.canClose;el('editProfile').title='编辑：'+slotName(selected)+slotIdentity(selected);el('editProfile').disabled=busy||!!selected.error;el('forkProfile').disabled=busy||!!selected.error;el('renameProfile').disabled=busy||selected.builtin||!!selected.error;
  el('exportProfile').disabled=busy||!!selected.error&&!selected.diagnostic;el('exportProfile').textContent=selected.diagnostic?'诊断导出原始片段':'导出存档文件';
  el('clearGachaHistory').disabled=busy||!!selected.error;
  el('resetProfile').disabled=busy||!!selected.error;el('restoreProfile').disabled=busy||(selected.diagnostic?!selected.canRecover:!selected.hasBackup||!!selected.error);el('restoreProfile').textContent=selected.diagnostic?'恢复备份为独立档案':'还原清档备份';
 }
 // A native save switch may finish while a finger is down. Chromium can
 // deliver the later click to a replacement row or the other save's editor.
 var pickerPress=null,pickerSpace=null,pickerEpoch=0;
 function pickerAction(node){
  var control=node&&node.closest&&node.closest('#editProfile,#questSupportSource,#soloQuestSupport,#enter,#days [data-date],#calendarLibrary [data-key]');
  return control?(control.id||((control.hasAttribute('data-date')?'day:':'row:')+(control.getAttribute('data-date')||control.getAttribute('data-key')))):'';
 }
 function pickerOrigin(e){return {pointer:e.pointerId,action:pickerAction(e.target),epoch:pickerEpoch,preset:current&&current.selectedPreset,pending:!!rotationPresetPending};}
 function rejectMovedPickerAction(origin,e){
  if(!origin||!current)return;
  var action=pickerAction(e.target);
  if((origin.action||action)&&(origin.action!==action||origin.pending||rotationPresetPending||origin.epoch!==pickerEpoch||origin.preset!==current.selectedPreset)){
   e.preventDefault();e.stopImmediatePropagation();
  }
 }
 root.document.addEventListener('pointerdown',function(e){
  if(e.isPrimary!==false)pickerPress=pickerOrigin(e);
 },true);
 root.document.addEventListener('pointercancel',function(e){if(pickerPress&&pickerPress.pointer===e.pointerId)pickerPress=null;},true);
 root.document.addEventListener('click',function(e){
  if(!e.detail)return; // keyboard and accessibility activations have no pointer press
  var down=pickerPress;pickerPress=null;
  rejectMovedPickerAction(down,e);
 },true);
 // A focused button also activates on Space release, not Space press.
 root.document.addEventListener('keydown',function(e){if(!e.repeat&&(e.key===' '||e.key==='Spacebar'))pickerSpace=pickerOrigin(e);},true);
 root.document.addEventListener('keyup',function(e){
  if(e.key!==' '&&e.key!=='Spacebar')return;
  var down=pickerSpace;pickerSpace=null;rejectMovedPickerAction(down,e);
 },true);
 function apply(raw){var s;try{s=typeof raw==='string'?JSON.parse(raw):raw;}catch(e){return false;}if(!s||s.version!==1||s.token!==token||s.sequence<last||!validSlots(s)||!s.text||!s.palette)return false;if(typeof s.sequence!=='number'||s.sequence%1!==0||typeof s.canEnter!=='boolean'||typeof s.canClose!=='boolean'||typeof s.starting!=='boolean')return false;for(var i=0;i<ids.length;i++)if(typeof s.text[ids[i]]!=='string')return false;if(typeof s.title!=='string'||typeof s.message!=='string')return false;
 // Reject obsolete profile snapshots until the requested profile arrives, or
 // the host explicitly rejects this exact click (e.g. launch already started).
 var presetRejected=rotationPresetPending&&s.presetRequestCompletion===rotationPresetRequest&&s.presetRequestTarget===rotationPresetPending&&s.presetRequestAccepted===false;
 if(rotationPresetPending&&s.selectedPreset!==rotationPresetPending&&!presetRejected)return false;
 if(presetRejected)rotationPresetPending='';
 if(Number.isSafeInteger(s.presetRequestCompletion)&&s.presetRequestCompletion>rotationPresetRequest)rotationPresetRequest=s.presetRequestCompletion;
 var switched=current&&current.selectedPreset!==s.selectedPreset;
   if(switched){pickerEpoch++;deleteMode=false;deleteSelection=Object.create(null);if(s.slots.some(function(row){return row.id===current.selectedPreset;}))rememberCalendarView();requestId=0;el('calendarMessage').textContent='';calendarViewLoaded=false;pendingCalendarView=null;draft='';selectedKey='';rotationRequestedPreset='';rotationDesired={};rotationFlight=null;rotationReadFlight=null;rotationConflictRetry=0;}
 if(rotationPresetPending===s.selectedPreset)rotationPresetPending='';
 if(rotationReadFlight&&!s.activityOverrideBusy&&((s.activityOverrideCompletion||0)>rotationReadFlight.completion||rotationState(s.activityOverride)&&!s.activityOverrideError))rotationReadFlight=null;
 if(rotationFlight&&!s.activityOverrideBusy&&(s.activityOverrideCompletion||0)>rotationFlight.completion){
  var retryConflict=s.activityOverrideErrorCode==='stale_activity_config'&&rotationConflictRetry<1;
  if(retryConflict)rotationConflictRetry++;
  else if(rotationDesired[rotationFlight.axis]===rotationFlight.id)delete rotationDesired[rotationFlight.axis];
  rotationFlight=null;
  // A single revision refresh retains intent; pending/other errors never loop.
  if(s.activityOverrideError&&!retryConflict)rotationDesired={};
 }
 try{for(var n=root.localStorage.length-1;n>=0;n--){var cacheKey=root.localStorage.key(n);if(cacheKey&&cacheKey.indexOf(calendarMemoryPrefix)===0){var cacheId=cacheKey.slice(calendarMemoryPrefix.length);if(/^s[0-9a-f]{11}$/.test(cacheId)&&!s.slots.some(function(row){return row.id===cacheId;}))root.localStorage.removeItem(cacheKey);}}}catch(ignored){}
 el('questSupportSource').textContent=s.ownQuestSupport===true?'已使用我的助战':'使用我的助战';
 el('soloQuestSupport').textContent=s.soloQuestSupport===true?'已设为无支援':'不使用支援';el('soloQuestSupport').disabled=!s.canClose||!!s.slotBusy||!!rotationPresetPending;el('soloQuestSupport').setAttribute('aria-pressed',String(s.soloQuestSupport===true));
 el('questSupportSource').setAttribute('aria-pressed',String(s.ownQuestSupport===true));el('questSupportSource').disabled=!s.canClose||!!s.slotBusy||!!rotationPresetPending;
 current=s;last=s.sequence;flushRotation();if(!scaleEditing)applyUiScale(s.uiScale==null?uiScale:s.uiScale);
 ['newChoice','progressChoice','fullChoice'].forEach(function(id,i){var selected=s.selectedPreset===['new','progress','full'][i],node=el(id);node.classList.toggle('selected',selected);node.setAttribute('aria-pressed',String(selected));node.disabled=!s.canClose;});el('title').textContent=s.title;el('status').textContent=pickerStatus(s);ids.forEach(function(id){el(id).textContent=s.text[id]||'';});renderSlots();
['panel','text','accent','border'].forEach(function(k){var v=s.palette[k];if(typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v))root.document.documentElement.style.setProperty('--'+k,v);});el('back').disabled=!s.canClose;
 if(s.calendar&&s.calendar.browser&&Array.isArray(s.calendar.browser.library)){catalog=s.calendar.browser;if(!calendarViewLoaded)loadCalendarView(s.selectedPreset,s.calendar.input);if((s.calendar.requestId||0)>=requestId)el('calendarMessage').textContent=s.calendar.message;render();}else{el('enter').disabled=true;el('calendarMessage').textContent='历史日历资料尚未加载';}el('dialog').setAttribute('aria-busy',s.starting||s.slotBusy?'true':'false');el('calendarBody').inert=!!s.slotBusy;el('calendarBody').classList.toggle('slot-busy',!!s.slotBusy);refreshToolbarMessages();el('dialog').hidden=false;return true;}

 function updateScrollbar(){var list=el('calendarLibrary'),track=el('libraryScrollTrack'),thumb=el('libraryScrollThumb'),max=Math.max(0,list.scrollHeight-list.clientHeight),h=track.clientHeight,size=Math.min(h,Math.max(28,h*list.clientHeight/Math.max(1,list.scrollHeight))),top=max?(h-size)*list.scrollTop/max:0;thumb.style.height=size+'px';thumb.style.transform='translateY('+top+'px)';track.setAttribute('aria-valuenow',String(max?Math.round(list.scrollTop/max*100):0));track.setAttribute('aria-disabled',String(!max));}
 el('calendarLibrary').addEventListener('scroll',function(){updateScrollbar();root.clearTimeout(calendarMemoryTimer);calendarMemoryTimer=root.setTimeout(rememberCalendarView,80);},{passive:true});root.addEventListener('pagehide',rememberCalendarView);root.addEventListener('resize',function(){root.requestAnimationFrame(updateScrollbar);});
 var dragOffset=0,dragging=false;function drag(e){if(!dragging)return;var list=el('calendarLibrary'),track=el('libraryScrollTrack'),thumb=el('libraryScrollThumb'),r=track.getBoundingClientRect(),max=Math.max(0,list.scrollHeight-list.clientHeight),span=track.clientHeight-thumb.offsetHeight;list.scrollTop=span>0?Math.max(0,Math.min(span,e.clientY-r.top-dragOffset))/span*max:0;updateScrollbar();}
 el('libraryScrollTrack').addEventListener('pointerdown',function(e){if(current&&current.starting)return;e.preventDefault();var thumb=el('libraryScrollThumb'),r=thumb.getBoundingClientRect();dragOffset=e.target===thumb?e.clientY-r.top:r.height/2;dragging=true;this.setPointerCapture(e.pointerId);drag(e);});el('libraryScrollTrack').addEventListener('pointermove',drag);['pointerup','pointercancel'].forEach(function(k){el('libraryScrollTrack').addEventListener(k,function(){dragging=false;});});el('libraryScrollTrack').addEventListener('keydown',function(e){var list=el('calendarLibrary'),moves={ArrowDown:40,ArrowUp:-40,PageDown:list.clientHeight,PageUp:-list.clientHeight};if(e.key in moves){e.preventDefault();list.scrollTop+=moves[e.key];}if(e.key==='End'){e.preventDefault();list.scrollTop=list.scrollHeight;}if(e.key==='Home'){e.preventDefault();list.scrollTop=0;}});
 [['newChoice','new'],['progressChoice','progress'],['fullChoice','full']].forEach(function(pair){el(pair[0]).addEventListener('click',function(){selectSlot(pair[1]);});});
 el('filterShop').addEventListener('click',function(){if(!current||current.starting)return;rememberCalendarView();toggleDirectory(true);render();});
 [['availabilityPlayable','playable'],['availabilityAll','all']].forEach(function(pair){el(pair[0]).addEventListener('click',function(){if(current&&current.starting)return;toggleDirectory(false);availability=pair[1];['availabilityPlayable','availabilityAll'].forEach(function(id){el(id).setAttribute('aria-pressed',String(id===pair[0]));});render();});});
 [['nameLanguageZh','zh'],['nameLanguageJa','ja']].forEach(function(pair){el(pair[0]).addEventListener('click',function(){if(current&&current.starting)return;nameLanguage=pair[1];render();});});
 el('storyStudio').addEventListener('click',function(){if(current&&current.canClose&&!current.slotBusy&&!current.starting&&!rotationBusy()&&!this.disabled)send('storyStudio',current.selectedPreset);});
 [['importProfile','import'],['exportProfile','export'],['editProfile','edit'],['clearGachaHistory','clearGachaHistory'],['resetProfile','reset'],['restoreProfile','restore'],['forkProfile','fork'],['renameProfile','rename'],['createNewProfile','createNew'],['createProgressProfile','createProgress'],['createFullProfile','createFull']].forEach(function(pair){el(pair[0]).addEventListener('click',function(){if(current&&current.canManage&&!current.starting&&!rotationBusy())send('manageProfile',current.selectedPreset,pair[1]);});});
 root.MagiaOfflineOverlay={apply:apply};el('enter').addEventListener('click',function(){if(current&&current.canEnter&&!current.starting&&!rotationBusy()&&valid()){el('enter').disabled=true;send('enter',current.selectedPreset);}});el('back').addEventListener('click',function(){if(current&&current.canClose)send('back');});root.document.addEventListener('keydown',function(e){if(e.key==='Escape'&&current&&current.canClose){e.preventDefault();send('back');}});
 el('monthHeading').addEventListener('click',function(){el('monthPicker').hidden=!el('monthPicker').hidden;});el('prevMonth').addEventListener('click',function(){if(--viewMonth===0){viewMonth=12;viewYear--;}filterMonth();});el('nextMonth').addEventListener('click',function(){if(++viewMonth===13){viewMonth=1;viewYear++;}filterMonth();});el('recommended').addEventListener('click',function(){choose(catalog.defaultAt);});el('calendarSearch').addEventListener('input',library);[['filterAll','all'],['filterEvent','event'],['filterGacha','gacha']].forEach(function(pair){el(pair[0]).addEventListener('click',function(){toggleDirectory(false);kind=pair[1];paintCalendarFilters();['filterAll','filterEvent','filterGacha'].forEach(function(id){el(id).setAttribute('aria-pressed',String(id===pair[0]));});library();});});el('allYears').addEventListener('click',function(){setRange('2017/08','2024/07');});el('allMonths').addEventListener('click',function(){filterYear(viewYear);});
 ['rangeStartYear','rangeEndYear','rangeStartMonth','rangeEndMonth'].forEach(function(id){var isYear=id.indexOf('Year')>=0;for(var n=isYear?2017:1;n<=(isYear?2024:12);n++){var option=root.document.createElement('option');option.value=isYear?n:pad(n);option.textContent=n+(isYear?' 年':' 月');el(id).appendChild(option);}});
 el('rangeStartYear').value='2017';el('rangeStartMonth').value='08';el('rangeEndYear').value='2024';el('rangeEndMonth').value='07';
 el('applyRange').addEventListener('click',function(){var from=el('rangeStartYear').value+'/'+el('rangeStartMonth').value,to=el('rangeEndYear').value+'/'+el('rangeEndMonth').value;if(from>to||to<'2017/08'||from>'2024/07'){el('rangeMessage').textContent='请按先后顺序选择日服运营期间内的年月。';return;}if(from<'2017/08')from='2017/08';if(to>'2024/07')to='2024/07';viewYear=+from.slice(0,4);viewMonth=+from.slice(5,7);setRange(from,to);});send('ready');
})(window);

