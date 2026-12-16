/* SPDX-License-Identifier: GPL-3.0-only
 * Historical content clock, independent of the device clock and receipt time.
 * Values use the game's existing civil-time representation (no OS timezone edit).
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineContentClock=factory();
}(this,function(){
  'use strict';
  function integer(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n;}
  function format(ms){return new Date(ms).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');}
  function parse(s){
    if(typeof s!=='string'||!/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/.test(s))throw Error('invalid_content_time');
    var n=Date.parse(s.replace(/\//g,'-').replace(' ','T')+'Z');
    if(!isFinite(n)||format(n)!==s)throw Error('invalid_content_time');return n;
  }
  function validate(c){
    if(!c||c.version!==1||['system','historical'].indexOf(c.mode)<0||!integer(c.selectedAt)||c.selectedAt<0)throw Error('invalid_content_clock');
    if(c.mode==='historical'&&(!integer(c.anchor)||c.anchor<parse('2000/01/01 00:00:00')||c.anchor>=parse('2100/01/01 00:00:00')))throw Error('invalid_content_clock');
    return {version:1,mode:c.mode,selectedAt:c.selectedAt,anchor:c.mode==='historical'?c.anchor:0};
  }
  function time(profile,wall){
    if(!integer(wall)||wall<0)throw Error('invalid_wall_clock');
    if(!profile.contentClock)return wall;
    var c=validate(profile.contentClock);return c.mode==='historical'?c.anchor+Math.max(0,wall-c.selectedAt):wall;
  }
  function projectUser(user,profile,wall){
    var contentAt=time(profile,wall),shift=contentAt-wall;
    var out=JSON.parse(JSON.stringify(user));
    // The original draw button and menu compare freeGachaAt to currentTime.
    // Quotas remain on account time; only this final response uses content time.
    // Include the response timestamp: immediately after a free draw, profile
    // still denotes the request's pre-commit snapshot, but user is the delta.
    var accountUser=profile.state&&profile.state.gameUser||{},used=profile.supportGacha&&profile.supportGacha.lastFreeDay;
    if(used)parse(used+' 00:00:00');
    [accountUser.freeGachaAt,user.freeGachaAt].forEach(function(at){
      if(at){parse(at);at=at.slice(0,10);if(!used||used<at)used=at;}
    });
    if(used||Object.prototype.hasOwnProperty.call(user,'freeGachaAt')||Object.prototype.hasOwnProperty.call(accountUser,'freeGachaAt'))
      out.freeGachaAt=used&&used>=format(wall).slice(0,10)?format(contentAt).slice(0,10)+' 00:00:00':null;
    // Account-relative seven-day offers do not reset when changing the event era.
    ['startdashGachaExpiredAt','startdashMemoriaGachaExpiredAt','startdashCampaignExpiredAt'].forEach(function(k){if(shift&&out[k])out[k]=format(parse(out[k])+shift);});
    return out;
  }
  // Aniplex 000001266.000016356, event section: 2018 Diary rerun opens at 16:00.
  // Keep the archived 15:10 header and mission contract intact for in-flight fights.
  function towerStartAt(row){
    return row.eventId===1035&&(row.eventType==='TOWER'||row.id===1901035)&&
      row.startAt==='2018/09/10 15:10:00'&&row.endAt==='2018/09/18 14:59:59'?
      '2018/09/10 16:00:00':row.startAt;
  }
  function inPeriod(row,at){return (!row.startAt||at>=parse(row.startAt))&&(!row.endAt||at<=parse(row.endAt));}
  function preview(calendar,at){
    if(!calendar||calendar.formatVersion!==1)throw Error('missing_content_calendar');
    return {time:format(at),gacha:calendar.gacha.filter(function(r){return inPeriod(r,at);}),events:calendar.events.filter(function(r){return inPeriod(r,at);})};
  }
  // This boundary is only the next content-calendar evaluation. Different
  // quests, shops and account quotas continue to have their own clocks.
  function dayPanel(profile,wall,slot,loginCalendar){
    var cl=profile.contentClock;
    if(!cl||cl.mode!=='historical'||!profile.state.user||profile.state.user.tutorialId!=='TU997')return null;
    var at=time(profile,wall),date=format(at).slice(0,10),edge=parse(date+' 00:00:00')+86400000;
    var opening=parse('2017/08/25 16:00:00');if(at<opening&&opening<edge)edge=opening;
    var firstLamp=parse('2023/10/03 17:00:00');if(at<firstLamp&&firstLamp<edge)edge=firstLamp;
    // Wake an already-visible historical home at a documented mid-day start.
    if(loginCalendar&&loginCalendar.policy==='bound-jp-historical-login-v1')loginCalendar.campaigns.forEach(function(e){
      var start=parse(e.startAt);if(at<start&&start<edge)edge=start;
    });
    var blocked=!!(profile.battleSession||profile.scene0Session||profile.nativePrologue&&profile.nativePrologue.phase==='opening');
    return {date:date,canRefresh:!blocked,canAdvance:!blocked&&at+86400000<=parse('2024/07/31 14:59:59'),
      token:[slot,cl.selectedAt,cl.anchor,date].join('|'),nextCheckWall:Math.max(wall,cl.selectedAt)+edge-at};
  }
  return {towerStartAt:towerStartAt,dayPanel:dayPanel,validate:validate,time:time,format:format,parse:parse,projectUser:projectUser,inPeriod:inPeriod,preview:preview};
}));
