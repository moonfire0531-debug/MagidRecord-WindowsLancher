/* SPDX-License-Identifier: GPL-3.0-only */
/* Original heart-page contracts, with one explicitly local group per profile.
 * Keep historical master dates intact. Permanent access is an offline UI mode,
 * not a fabricated current public season or a change to the game clock.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./group-battle'));
  else root.MagiaOfflineGroupBattlePages=factory(root.MagiaOfflineGroupBattle);
}(this,function(core){
  'use strict';
  function clone(x){return JSON.parse(JSON.stringify(x));}
  function enabled(c){return !!(c.groupBattle&&(c.groupBattle.policy==='indexed-group-battle-2039-local-v1'||c.groupBattle.policy==='same-enemy-2036-local-v1'||core.isPeriod(c.groupBattle)));}
  function event(c){var e=clone(c.groupBattle.event);
    // Early archived periods predate recommendation metadata. The current
    // formation consumer always splits this field; an empty list grants no
    // recommendation bonus and leaves historical rates/masters unchanged.
    if(core.isPeriod(c.groupBattle)&&e.regularEventGroupBattle.recommendCharaAttributes===undefined)e.regularEventGroupBattle.recommendCharaAttributes='';
    e.cnOfflinePermanent=!c.activityTimeline;e.name=c.groupBattle.displayName||'心魔战特别篇 幸福的魔女';e.shortName='心魔战';if(core.isPeriod(c.groupBattle)&&c.groupBattle.construction.noBossPopupArt)e.cnOfflineTextBoss=true;if(e.regularEventCondition&&e.regularEventCondition.code==='MAIN'&&String(e.regularEventCondition.parameter)==='102101')e.regularEventCondition.description='通关主线剧情第2部序章';return e;}
  function metadata(p,c,now){
    if(!enabled(c))return {};
    var out={regularEventList:[event(c)]};if(c.groupBattle.difficultyList)out.difficultyList=clone(c.groupBattle.difficultyList);
    if(p.groupBattle)out.userRegularEventGroupBattle=clone(core.readProjection(p,c,now).groupBattle.member);
    return out;
  }
  function detail(p,c,params,now){
    p=core.readProjection(p,c,now);var out=core.detail(p,c,params,now),g=p.groupBattle,m=g.member,u=out.groupMemberList[0],b=out.boss;
    out.cnOfflinePermanent=!c.activityTimeline;out.boss.name=c.groupBattle.boss.nameZh||'幸福的魔女';
    // There are no remote members to give/receive likes in standalone play.
    // Project zero rather than advertising free MP from nonexistent players.
    out.userRegularEventGroupBattle.remainGoodCount=0;
    out.regularEventGroupBattleUserGroup={groupId:m.groupId,name:g.name||'我的离线小组',grade:m.grade,
      groupGrade:m.grade.charAt(0),totalDamage:m.totalDamage,subjugationCount:b.level-1,bossLevel:b.level,
      topUserId:m.userId,topUserName:u.loginName,topUserRank:u.level,topUserMaxDailyDamage:m.maxDailyDamage,
      topUserLeaderCardId:u.leaderCardId,topUserLeaderCardAttributeId:u.leaderCardAttributeId,
      personalRanking:1,ranking:1,localOnly:true};
    return out;
  }
  function day(ms,c){var t=c.groupBattle.event.regularEventGroupBattle.dayTerminationTime;return Math.floor((ms-(Math.floor(t/100)*60+t%100)*60000)/86400000);}
  function logs(p,c,params,now){
    p=core.readProjection(p,c,now);detail(p,c,params,now);
    if(params.userId!==p.state.gameUser.userId)throw Error('foreign_group_log');
    var out={resultCode:'success',cnOfflinePermanent:!c.activityTimeline,logList:{},logDateList:{}},today=day(now,c);
    for(var i=1;i<=5;i++){out.logList[i]=[];out.logDateList[i]=new Date((today-5+i)*86400000).toISOString().slice(0,10);}
    p.groupBattle.history.forEach(function(row){
      if(row.userId!==params.userId||row.groupId!==params.groupId)throw Error('foreign_group_history');
      var d=day(Date.parse((row.completedAt||row.createdAt).replace(/\//g,'-').replace(' ','T')+'Z'),c),index=d-today+5;
      if(index<1||index>5)return;
      var copy=clone(row);copy.bossName=c.groupBattle.boss.nameZh||'幸福的魔女';
      for(var n=1;n<=9;n++)if(copy['userCard'+n]){var card=copy['userCard'+n],master=c.tables.card[String(card.cardId)];
        if(!master)throw Error('missing_group_history_card');card.attributeId=master.attributeId;card.rank=master.rank;card.card=clone(master);}
      out.logList[index].push(copy);
    });return out;
  }
  function rankings(p,c,now){
    var params={groupId:p.groupBattle.member.groupId,userId:p.state.gameUser.userId},d=detail(p,c,params,now),m=d.groupMemberList[0],g=d.regularEventGroupBattleUserGroup;
    var out={resultCode:'success',cnOfflinePermanent:!c.activityTimeline,totalRankingList:[],dailyRankingList:{},myDailyDamage:{},groupRankingList:{}};
    function row(damage){return {ranking:1,userId:m.userId,groupId:params.groupId,leaderCardId:m.leaderCardId,leaderCardAttributeId:m.leaderCardAttributeId,
      level:m.level,loginName:m.loginName,damage:damage,totalDamage:damage,localOnly:true};}
    out.totalRankingList=[row(m.totalDamage)];out.myTotalDamage=clone(out.totalRankingList[0]);
    var history=logs(p,c,params,now);out.logDateList=history.logDateList;
    for(var i=1;i<=5;i++){var damage=0;history.logList[i].forEach(function(r){damage+=r.damage;});out.dailyRankingList[i]=[row(damage)];out.myDailyDamage[i]=[row(damage)];}
    out.groupRankingList[g.grade.charAt(0)]=[clone(g)];return out;
  }
  function page(p,c,now){
    var out=detail(p,c,{groupId:p.groupBattle.member.groupId},now),meta=metadata(p,c,now),r=rankings(p,c,now);
    Object.keys(meta).forEach(function(k){if(k!=='userRegularEventGroupBattle')out[k]=meta[k];});
    Object.keys(r).forEach(function(k){out[k]=r[k];});out.entryCriteria=true;out.dailyResult=null;return out;
  }
  function changeName(saved,c,params,now){
    if(saved.profile.battleSession)throw Error('battle_in_progress');
    var p=core.project(saved.profile,c,now);detail(p,c,params,now);
    var name=params.groupName,chars=typeof name==='string'?name.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S]/g):null;
    if(!chars||!chars.length||chars.length>10||name!==name.trim()||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069<>]/.test(name))throw Error('invalid_group_name');
    try{encodeURIComponent(name);}catch(e){throw Error('invalid_group_name');}
    var changed=p.groupBattle.name!==name;p.groupBattle.name=name;
    return {profile:p,changed:changed,body:{resultCode:'success',groupId:params.groupId,groupName:name}};
  }
  return {enabled:enabled,metadata:metadata,page:page,detail:detail,logs:logs,rankings:rankings,changeName:changeName};
}));
