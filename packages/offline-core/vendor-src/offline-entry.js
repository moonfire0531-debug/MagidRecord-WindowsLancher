/* SPDX-License-Identifier: GPL-3.0-only
 * This file is packaged as magia/offline/start.js, before the real frontend.
 */
(function(root){
 'use strict';
 function historicalDayControl(root){
  if(root.__MAGIA_OFFLINE_DOCUMENT__!==true||root.__MAGIA_OFFLINE_DAY_CONTROL__||!root.document||!root.setInterval)return;
  var doc=root.document,session=root.__MAGIA_OFFLINE_SESSION__,armed='',until=0,busy=false,retryAt=0,suppressClick=0,status='',statusUntil=0;
  if(!session||session.backend!=='application-service')return;
  var bridge=root.CNOfflineHost,hidden=false,statusDetail='';
  function view(){if(!/^#\/MyPage(?:\/|$)/.test(root.location.hash)||doc.hidden)return null;
   var host=doc.getElementById('MyPage');if(!host)return null;
   try{var C=root.require('backboneCommon'),ajax=root.require('ajaxControl'),b=root.require('backbone'),page=ajax.getPageJson();
    if(!C||C.location!=='MyPage'||C.g_popup_instance||!b.history||!page||!page.offlineHistoricalDay)return null;
    return {host:host,C:C,b:b,day:page.offlineHistoricalDay};
   }catch(ignore){return null;}
  }
  function reload(v){retryAt=Date.now()+15000;armed='';v.b.history.loadUrl();}
  function onTap(button,action){
   var touch=null;
   function stop(e){e.preventDefault();e.stopPropagation();}
   button.addEventListener('touchstart',function(e){stop(e);var t=e.touches.length===1&&e.touches[0];touch=t?[t.identifier,t.clientX,t.clientY]:null;},false);
   function within(t){return touch&&t&&t.identifier===touch[0]&&Math.abs(t.clientX-touch[1])<=12&&Math.abs(t.clientY-touch[2])<=12;}
   button.addEventListener('touchmove',function(e){stop(e);if(e.touches.length!==1||!within(e.touches[0]))touch=null;},false);
   button.addEventListener('touchcancel',function(e){stop(e);touch=null;},false);
   button.addEventListener('touchend',function(e){stop(e);var ok=!e.touches.length&&within(e.changedTouches[0]);touch=null;suppressClick=Date.now()+700;if(ok)action();},false);
   button.addEventListener('click',function(e){stop(e);if(!e.detail||Date.now()>=suppressClick)action();},false);
  }
  // The side campaign belongs to the original game. If it overlaps the
  // date control, move only our control, never the banner or its hit target.
  function positionDayBar(){
   if(!doc.querySelector)return;
   var bar=doc.getElementById('offlineHistoricalDayBar');
   if(!bar||!bar.getBoundingClientRect||!bar.offsetWidth)return;
   var side=doc.querySelector('#sideBigBtns .campaignBanner');
   var initialRight=132,initialTop=4,game=bar.parentNode.getBoundingClientRect(),width=bar.offsetWidth;
   var current=bar.getBoundingClientRect(),scale=current.width/width;
   if(!scale)return;
   var left=game.right-(initialRight+width)*scale,top=game.top+initialTop*scale;
   var sideRect=side&&side.getBoundingClientRect();
   if(sideRect&&sideRect.width&&sideRect.height&&sideRect.right>left&&sideRect.left<left+current.width&&sideRect.bottom>top&&sideRect.top<top+current.height){
    initialRight=Math.min(Math.max(0,game.width/scale-width),Math.ceil((game.right-sideRect.left)/scale)+6);
    initialTop=Math.max(52,Math.ceil((sideRect.bottom-game.top-current.height)/scale));
   }
   bar.style.right=initialRight+'px';bar.style.top=initialTop+'px';
  }
  function onCampaignImage(e){if(e.target&&e.target.parentElement&&e.target.parentElement.classList.contains('campaignBanner')){if(root.requestAnimationFrame)root.requestAnimationFrame(positionDayBar);else root.setTimeout(positionDayBar,0);}}
  function tick(){if(busy)return;var v=view();if(!v)return;
   var day=v.day,wall=Date.now(),el=doc.getElementById('offlineHistoricalDayControl');
   if(day.canRefresh&&wall>=day.nextCheckWall&&wall>=retryAt){reload(v);return;}
   // The preference belongs to this process, not to a document or a save.
   hidden=hidden||(typeof bridge.dayControlHidden==='function'&&bridge.dayControlHidden());
   function removeControl(){var bar=doc.getElementById('offlineHistoricalDayBar');if(bar&&bar.parentNode)bar.parentNode.removeChild(bar);}
   if(hidden){removeControl();return;}
   if(!el){var bar=doc.createElement('div'),close=doc.createElement('button');
    bar.id='offlineHistoricalDayBar';bar.setAttribute('role','group');bar.setAttribute('aria-label','历史日期');
    bar.style.cssText='position:absolute;right:132px;top:4px;z-index:95;display:inline-flex;align-items:center;height:28px;border-radius:14px;background:rgba(64,39,67,.88);box-shadow:inset 0 0 0 1px #e9c57a';
    var css='position:static;box-sizing:border-box;height:28px;min-width:0;margin:0;padding:0;border:0;border-radius:14px;background:transparent;color:#fff;opacity:1;font:600 13px/28px sans-serif;text-align:center;text-shadow:none;white-space:nowrap;touch-action:manipulation;-webkit-appearance:none;appearance:none';
    el=doc.createElement('button');el.id='offlineHistoricalDayControl';el.type='button';el.style.cssText=css;
    close.id='offlineHistoricalDayClose';close.type='button';close.style.cssText=css+';width:32px;border-radius:0 14px 14px 0;border-left:1px solid #bba6ab;font-size:19px';close.textContent='×';
    close.title='本次启动隐藏日期';close.setAttribute('aria-label',close.title);
    bar.appendChild(el);bar.appendChild(close);v.host.appendChild(bar);
    onTap(close,function(){hidden=true;armed='';if(typeof bridge.hideDayControl==='function')bridge.hideDayControl();removeControl();});
    onTap(el,function(){
     var now=Date.now();
     var current=view();if(!current||busy||!current.day.canAdvance)return;
     if(armed!==current.day.token||Date.now()>until){armed=current.day.token;until=Date.now()+6000;tick();return;}
     busy=true;el.disabled=true;var token=armed;armed='';
     try{var res=session.dispatch('POST','/magica/api/offline/historical-day/advance',{expected:token});
      if(!res||res.status!==200){status='未推进';statusDetail='日期未推进，请核对主页';}
      else if(res.body&&res.body.pickerSynced===false){status='已推进·核档';statusDetail='已推进，选档时核对日期';}
      else{status='已推进';statusDetail='已进入 '+res.body.date;}
      statusUntil=now+6500;
     }catch(error){status='请核对日期';statusDetail='请回主页核对日期';statusUntil=now+6500;}finally{busy=false;reload(current);}
    });
   }
   if(wall>until)armed='';el.disabled=!day.canAdvance;
   el.setAttribute('aria-label',day.date+(armed===day.token?' 确认推进一天':day.canAdvance?' 历史日期，推进一天':' 历史日期，当前不可推进')+(wall<statusUntil?' · '+statusDetail:''));
   el.style.width=day.canAdvance||wall<statusUntil?'72px':'48px';el.style.backgroundColor=armed===day.token?'#ffebad':'transparent';el.style.color=armed===day.token?'#492e32':'#fff';
   el.title=day.date+(wall<statusUntil?' · '+statusDetail:'')+' · 仅推进本档历史内容日期，不改变账户/付费时间';
   el.textContent=armed===day.token?'确认 +1':wall<statusUntil?status:day.date.slice(5)+(day.canAdvance?' +1':'');positionDayBar();
  }
  root.addEventListener('resize',positionDayBar,false);doc.addEventListener('load',onCampaignImage,true);doc.addEventListener('error',onCampaignImage,true);
  root.__MAGIA_OFFLINE_DAY_CONTROL__=true;root.setInterval(tick,3000);doc.addEventListener('visibilitychange',tick,false);root.addEventListener('hashchange',tick,false);tick();
 }
 function profileIdStyle(root){
  if(root.__MAGIA_OFFLINE_DOCUMENT__!==true)return;
  var doc=root.document,id='magia-offline-profile-id-style';
  if(!doc||!doc.head||doc.getElementById(id))return;
  var style=doc.createElement('style');style.id=id;
  // Keep the original 130px ID cell and copy button; reserve their hit areas.
  // Extra field classes keep this rule above later-loaded original page CSS.
  style.textContent='#myProfile #followerParamDetail .detailMainWrap .friendWrap .myprofUserId dt.colName{width:64px}' +
   '#myProfile #followerParamDetail .detailMainWrap .friendWrap .myprofUserId dd.colValue{font-size:14px;line-height:22px;white-space:nowrap}';
  doc.head.appendChild(style);
 }
 function shopRefreshGate(root){
  if(root.__MAGIA_OFFLINE_DOCUMENT__!==true||root.__MAGIA_OFFLINE_SHOP_REFRESH_GATE__)return;
  var doc=root.document,session=root.__MAGIA_OFFLINE_SESSION__,busyUntil=0;
  if(!doc||!doc.addEventListener||!root.setInterval||!session)return;
  function refresh(event){
   if(root.__MAGIA_OFFLINE_SESSION__!==session||!doc.getElementById('ShopTop')||!/^#\/ShopTop(?:\/|$)/.test(root.location.hash))return;
   var common,ajax,backbone;try{common=root.require('backboneCommon');ajax=root.require('ajaxControl');backbone=root.require('backbone');}catch(ignore){return;}
   if(!common||common.location!=='ShopTop'||!ajax||!backbone||!backbone.history)return;
   var page=ajax.getPageJson(),at=page&&page.offlineShopNextRefreshAt,wall=Date.now();
   if(typeof at!=='number'||wall<at||wall<busyUntil)return;
   var purchase=false,node=event&&event.target;
   while(node&&node!==doc){if(node.id==='purchaseDecide'){purchase=true;break;}node=node.parentNode;}
   if(common.g_popup_instance&&!purchase)return;
   if(event&&purchase){if(event.type!==common.cgti)return;event.preventDefault();event.stopImmediatePropagation();}
   // Run the original route lifecycle: its fetch replaces ajaxControl's page
   // snapshot and its remove handler releases the old ShopTop views/popups.
   // No purchase is submitted while replacing an expired stock token.
   busyUntil=wall+5000;backbone.history.loadUrl();
  }
  doc.addEventListener('click',refresh,true);doc.addEventListener('touchend',refresh,true);
  doc.addEventListener('visibilitychange',refresh,false);
  if(root.addEventListener)root.addEventListener('focus',refresh,false);
  root.setInterval(refresh,1000);root.__MAGIA_OFFLINE_SHOP_REFRESH_GATE__=true;
 }
 function eventBannerGate(root){
  if(root.__MAGIA_OFFLINE_DOCUMENT__!==true||root.__MAGIA_OFFLINE_EVENT_BANNER_GATE__)return;
  var doc=root.document,session=root.__MAGIA_OFFLINE_SESSION__,startX=0,startY=0,moved=false;
  if(!doc||!doc.addEventListener||!session)return;
  // Historical banners are independent of the per-profile ordinary-event
  // preference. Preserve their dates/artwork and explain an explicit opt-out
  // before the original banner handler navigates to a deliberately closed page.
  var ordinaryBanner=/^#\/Event(DailyTowerTop|TowerTop|BranchTop|TrainingTop|WitchTopPage|WalpurgisRaidTop|AprilFoolTop)(?:\/|$)/;
  function target(node){
   while(node&&node!==doc){
    if(node.getAttribute&&ordinaryBanner.test(node.getAttribute('data-href')||'')&&
       /(?:^|\s)(?:mypageBanner|campaignBanner|bannerLinkBtn)(?:\s|$)/.test(node.className||''))return node;
    node=node.parentNode;
   }
   return null;
  }
  function activate(event){
   var banner=target(event.target);if(!banner||root.__MAGIA_OFFLINE_SESSION__!==session)return;
   var common;try{common=root.require('backboneCommon');}catch(ignore){return;}
   if(!common||event.type!==common.cgti||common.isScrolled()||(event.type==='touchend'&&moved))return;
   var preference;try{preference=session.dispatch('GET','/magica/api/offline/activityOverride/get',{});}catch(ignore){}
   if(preference&&preference.status===200&&preference.body&&preference.body.ordinary&&preference.body.ordinary.selectionId==='none'){
    event.preventDefault();event.stopImmediatePropagation();
    var prompt,busy=false,route=banner.getAttribute('data-href');
    prompt=new common.PopupClass({title:'普通活动未激活',popupType:'typeC',
     content:'当前档案选择了“不激活任何普通活动”。<br>选择活动时段只更新日期，不会更改此设置。<br>是否将普通活动切换为“跟随档案时间”并进入？镜层与特殊战选择保持不变。',
     decideBtnText:'跟随日期并进入',closeBtnText:'保留不激活',decideBtnEvent:function(action){
      if(action)action.preventDefault();if(busy||common.isScrolled()||root.__MAGIA_OFFLINE_SESSION__!==session)return;busy=true;
      var saved;try{saved=session.dispatch('POST','/magica/api/offline/activityOverride/set',{axis:'ordinary',selectionId:'auto',expectedRevision:preference.body.revision});}catch(ignore){}
      prompt.remove();
      if(saved&&saved.status===200&&saved.body&&saved.body.ordinary&&saved.body.ordinary.selectionId==='auto'){root.location.href=route;return;}
      var error=saved&&saved.body&&saved.body.errorCode,message=error==='activity_override_pending_battle'?'有未结束战斗，请先继续或退出当前战斗，再选择普通活动。':error==='stale_activity_config'?'入口选择已更新，请重新点击横幅确认。':'入口设置未保存，请返回本地入口重试。';
      new common.PopupClass({title:'入口选择未完成',content:message,closeBtnText:'知道了'});
     }});
    return;
   }
   // Keep the existing Daily Tower availability check for non-opted-out entry.
   // Other restored event families retain their original route lifecycle.
   if(banner.getAttribute('data-href')!=='#/EventDailyTowerTop')return;
   var reply;try{reply=session.dispatch('POST','/magica/api/page/EventDailyTowerTop',{});}catch(ignore){return;}
   if(reply.status===200&&(reply.body.eventList||[]).some(function(e){return e.eventType==='DAILYTOWER'&&typeof e.eventId==='number';}))return;
   var error=reply.body&&reply.body.errorCode;
   if(['daily_tower_not_open','daily_tower_event_not_restored','offline_route_not_implemented'].indexOf(error)<0)return;
   event.preventDefault();event.stopImmediatePropagation();
   new common.PopupClass({title:'活动提示',content:'当前活动战斗数据尚未接入。<br>此处保留原活动横幅，活动战斗尚未开放。',closeBtnText:'知道了'});
  }
  doc.addEventListener('touchstart',function(event){var t=event.touches&&event.touches[0];moved=false;if(t){startX=t.clientX;startY=t.clientY;}},true);
  doc.addEventListener('touchmove',function(event){var t=event.touches&&event.touches[0];if(t&&(Math.abs(t.clientX-startX)>12||Math.abs(t.clientY-startY)>12))moved=true;},true);
  doc.addEventListener('touchend',activate,true);doc.addEventListener('click',activate,true);
  root.__MAGIA_OFFLINE_EVENT_BANNER_GATE__=true;
 }
 try{
  var selected=JSON.parse(root.CNOfflineHost.config());
  root.MagiaOfflineBootstrap.start(root,{profileId:selected.profileId,createNew:selected.createNew===true,
   catalog:root.MAGIA_OFFLINE_CATALOG});
  root.MagiaOfflinePlayerInput.install(root);
  profileIdStyle(root);
  historicalDayControl(root);
  eventBannerGate(root);
  shopRefreshGate(root);
 }catch(error){
  if(root.CNOfflineHost&&root.CNOfflineHost.reportFailure)root.CNOfflineHost.reportFailure(String(error&&error.message||error));
  throw error;
 }
}(this));
