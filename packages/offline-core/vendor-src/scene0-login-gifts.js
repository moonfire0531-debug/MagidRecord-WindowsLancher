/* SPDX-License-Identifier: GPL-3.0-only
 * scene0 notice 3977: first login after 2023/10/03 17:00 grants 300 lamps.
 * Anime2 notices 101544434/118488415: one key per Sat/Sun in the dated window.
 * Daily scene0 film gifts and time-limited clear missions remain separate.
 * The existing inbox source receipt is permanent; inventory is not a receipt.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./content-clock'),require('./presents'));
  else root.MagiaOfflineScene0LoginGifts=factory(root.MagiaOfflineContentClock,root.MagiaOfflinePresents);
}(this,function(clock,presents){
  'use strict';
  var KEY='login:scene0:first-lamp:v1';
  var START=clock.parse('2023/10/03 17:00:00');
  var ITEM='SCENEZERO_PLAY_TICKET';
  var ANIME_START=clock.parse('2021/07/31 00:00:00');
  var ANIME_END=clock.parse('2021/09/27 00:00:00');
  // Notice 17 supersedes preview 4: twelve civil login dates, not eleven.
  var RELEASE_START=clock.parse('2017/08/25 16:00:00'),RELEASE_END=clock.parse('2017/09/06 00:00:00');
  var RELEASE_KEY='login:release-2017:date:v1:';
  // One installment per visited content day *per campaign*. A durable source
  // remains after receipt. Missing days are not filled, and a rewind cannot
  // create an installment older than this campaign's highest credited date.
  function eventDue(profile,catalog,stamp){
    var cfg=catalog.historicalEventLogin, due=[],day=stamp.slice(0,10);
    if(!cfg||cfg.policy!=='bound-jp-historical-login-v1')return due;
    var sources=profile.presentBox&&profile.presentBox.sources||[];
    cfg.campaigns.forEach(function(e){
      if(stamp<e.startAt||stamp>=e.endExclusive)return;
      var prefix='login:historical-event:v1:'+e.key+':',high='',count=0,seen={},invalid=false;
      sources.forEach(function(r){
        if(typeof r.key!=='string'||r.key.indexOf(prefix)!==0)return;
        var d=r.key.slice(prefix.length);
        if(!/^\d{4}\/\d\d\/\d\d$/.test(d)||seen[d]||d<e.startAt.slice(0,10)||d+' 00:00:00'>=e.endExclusive){invalid=true;return;}
        seen[d]=true;count++;if(d>high)high=d;
      });
      if(invalid||day<=high||count>=e.limit)return;
      // For a dated grant, a late first visit uses today's published row, not day one.
      var slot=e.mode==='dated'?e.dates.indexOf(day):count;
      if(slot>=0)due.push({key:prefix+day,label:e.label,ordinal:slot+1,rewards:e.days[e.mode==='daily'?0:slot]});
    });
    return due;
  }
  function prepare(profile,catalog,wall,copy){
    if(!catalog.presents||profile.battleSession||profile.scene0Session||
       profile.nativePrologue&&profile.nativePrologue.phase==='opening'||
       !profile.state.user||profile.state.user.tutorialId!=='TU997')
      return {changed:false};
    var at=clock.time(profile,wall),day=new Date(at).getUTCDay();
    var lamp=!!catalog.scene0Pages&&at>=START;
    var anime=at>=ANIME_START&&at<ANIME_END&&(day===0||day===6);
    var items=catalog.tables&&catalog.tables.item;
    var release=at>=RELEASE_START&&at<RELEASE_END&&items&&items.CAMPAIGN_RELEASE_MEDAL&&items.PRESENTED_MONEY, civil=clock.format(at).slice(0,10);
    if(release){
      // One visit to an eligible day is one installment. Rewinding cannot
      // collect a missed earlier day, including after the inbox items are claimed.
      var sources=profile.presentBox&&profile.presentBox.sources||[];
      release=!sources.some(function(r){return r.key.indexOf(RELEASE_KEY)===0&&r.key.slice(RELEASE_KEY.length)>=civil;});
    }
    var events=eventDue(profile,catalog,clock.format(at));
    if(!lamp&&!anime&&!release&&!events.length)return {changed:false};
    // Only presentBox changes. enqueue owns its inbox copy; retain the read-only
    // profile graph while the page and durable readback coexist on first login.
    var p={};Object.keys(profile).forEach(function(key){
      Object.defineProperty(p,key,{value:profile[key],writable:true,enumerable:true,configurable:true});
    });
    var changed=false;
    if(lamp)changed=presents.enqueue(p,catalog,[{type:'ITEM',id:ITEM,quantity:300}],
      {type:'LOGIN_BONUS',comment:'魔法少女小圆 scene0 首次登录奖励'},wall,KEY)||changed;
    // One durable source per civil date: retries, cold restart and rewinding
    // the content calendar never grant a previously credited day again.
    if(anime)changed=presents.enqueue(p,catalog,[{type:'ITEM',id:'CAMPAIGN_1225_KEY',quantity:1}],
      {type:'LOGIN_BONUS',comment:'TV动画2nd SEASON 放送纪念周末登录奖励'},wall,
      'login:anime2:weekend-key:v1:'+clock.format(at).slice(0,10))||changed;
    if(release)changed=presents.enqueue(p,catalog,[{type:'ITEM',id:'CAMPAIGN_RELEASE_MEDAL',quantity:1},{type:'ITEM',id:'PRESENTED_MONEY',quantity:10}],
      {type:'LOGIN_BONUS',comment:'上线纪念登录奖励'},wall,RELEASE_KEY+civil)||changed;
    events.forEach(function(e){
      changed=presents.enqueue(p,catalog,e.rewards,{type:'LOGIN_BONUS',comment:e.label+'登录奖励（第'+e.ordinal+'天）'},wall,e.key)||changed;
    });
    return changed?{changed:true,profile:p}:{changed:false};
  }
  return {prepare:prepare};
}));
