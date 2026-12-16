/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MagiaOfflinePuellaPillar=factory();}(this,function(){
 'use strict';function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }function check(x,e){if(!x)throw Error(e);}function enabled(c){return !!c.puellaPillar;}
 function one(s,list,key,id){var rows=(s[list]||[]).filter(function(x){return x[key]===id;});check(rows.length<=1&&(!rows.length||rows[0].userId===s.gameUser.userId),'pillar_state_owner');return rows[0];}
 // Same owned-section + cleared/first-uncleared exposure as original CreateModel.
 // Watching six era epilogues is not the modern final-story watched prerequisite.
 function gate(profile,c){if(!enabled(c)||profile.state.user.tutorialId!=='TU997')return false;var s=profile.state,sections=(s.userSectionList||[]).filter(function(row){var m=c.tables.section[row.sectionId];return m&&m.viewParameterMap&&Number(m.viewParameterMap.PUELLAHISTORIA_NORMAL_NUM)===99;}).sort(function(a,b){return a.sectionId-b.sectionId;}),first=true,allowed=false;
  // The master fixes a quest to a single section. All rows with the
  // same strict quest ID therefore land in the same bucket, even duplicates.
  // Delay reading quests until the original first-section owner check passes.
  var buckets,ids=sections.map(function(row){return row.sectionId;});
  sections.forEach(function(section,index){
    one(s,'userSectionList','sectionId',section.sectionId);
    var master=c.tables.section[section.sectionId];
    if(!buckets){
      buckets=ids.map(function(){return [];});
      (s.userQuestBattleList||[]).forEach(function(row){
        var q=c.tables.questBattle[row.questBattleId],i=q?ids.indexOf(q.sectionId):-1;
        if(i>=0)buckets[i].push(row);
      });
    }
    var local={gameUser:s.gameUser,userQuestBattleList:buckets[index]};
    local.userQuestBattleList.sort(function(a,b){return a.questBattleId-b.questBattleId;}).forEach(function(row){
      one(local,'userQuestBattleList','questBattleId',row.questBattleId);
      if(row.cleared||first){
        if(!row.cleared)first=false;
        var q=c.tables.questBattle[row.questBattleId];
        if(Number(master.viewParameterMap.PUELLAHISTORIA_NORMAL_LAST_SECTION)===1&&q.startStory===c.puellaPillar.gateStory&&one(s,'userQuestAdventureList','adventureId',q.startStory))allowed=true;
      }
    });
  });return allowed;
 }
 function project(profile,c,owned){if(!gate(profile,c))return profile;var p=owned?profile:clone(profile),s=p.state,d=c.puellaPillar,stamp=s.gameUser.createdAt;check(d.policy==='indexed-puella-pillar-v1','pillar_policy');
  function insert(list,key,id,extra){if(one(s,list,key,id))return;var row={userId:s.gameUser.userId,createdAt:stamp,cleared:false};row[key]=id;Object.keys(extra||{}).forEach(function(k){row[k]=extra[k];});s[list].push(row);}
  function open(id){insert('userSectionList','sectionId',id,{canPlay:true});d.questIds.forEach(function(qid){var q=c.tables.questBattle[qid];if(q.sectionId!==id)return;var extra={clearCount:0,rewardDone:false,maxDamage:0};for(var i=1;i<=3;i++)extra['missionStatus'+i]=q['mission'+i]==='NONE'?'NONE':'NON_CLEAR';insert('userQuestBattleList','questBattleId',qid,extra);});}
  insert('userChapterList','chapterId',d.chapterId);open(104101);var first=one(s,'userSectionList','sectionId',104101);if(first.cleared&&d.questIds.filter(function(id){return c.tables.questBattle[id].sectionId===104101;}).every(function(id){var q=one(s,'userQuestBattleList','questBattleId',id);return q&&q.cleared;}))open(104102);return p;
 }
 function admit(profile,c,params){if(!enabled(c)||c.puellaPillar.questIds.indexOf(params.questBattleId)<0)return;check(gate(profile,c),'pillar_modern_story_locked');var s=profile.state,q=c.tables.questBattle[params.questBattleId],section=one(s,'userSectionList','sectionId',q.sectionId);check(section&&section.canPlay===true,'pillar_section_locked');c.battle.quests[params.questBattleId].prerequisites.forEach(function(id){var old=one(s,'userQuestBattleList','questBattleId',id);check(old&&old.cleared===true,'pillar_previous_quest_locked');});}
 function register(saved,c,params,skipped,stamp){if(!enabled(c)||params.adventureId!==c.puellaPillar.openingStory)return null;check(gate(saved.profile,c),'pillar_modern_story_locked');var p=clone(saved.profile),s=p.state,row=one(s,'userQuestAdventureList','adventureId',params.adventureId);if(row&&row.skipped===skipped)return{profile:p,changed:false,body:{resultCode:'success',userQuestAdventureList:[clone(row)]}};if(!row){row={userId:s.gameUser.userId,adventureId:params.adventureId,createdAt:stamp};s.userQuestAdventureList.push(row);}row.skipped=skipped;return{profile:p,changed:true,body:{resultCode:'success',userQuestAdventureList:[clone(row)]}};}
 return{enabled:enabled,gate:gate,project:project,admit:admit,register:register};
}));
