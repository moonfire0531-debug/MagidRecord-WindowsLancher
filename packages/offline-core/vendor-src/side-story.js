/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.MagiaOfflineSideStory=factory();
}(this,function(){
 'use strict';
 function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
 function check(v,e){if(!v)throw Error(e);}
 function enabled(c){return !!c.sideStory;}
 function project(profile,c,ownedProjection,findQuest){
  if(!enabled(c)||profile.state.user.tutorialId!=='TU997')return profile;
  check(c.sideStory.policy==='indexed-side-story-v1','invalid_side_story_policy');
  var p=ownedProjection===true?profile:clone(profile),s=p.state,owner=s.gameUser.userId,stamp=s.gameUser.createdAt;
  // A projection does not change any existing ID or cleared flag. Index each
  // JSON progress list once, retaining duplicate rows and strict ID types.
  // Build lazily at the first original lookup: a locked chapter must not start
  // validating a list it previously never touched. Non-data rows keep filter's
  // original getter/inherited-key behavior. No index survives this projection.
  var indices=Object.create(null);
  function typed(id){var t=typeof id;return t==='string'||t==='number'&&id===id?t+':'+String(id):null;}
  function wanted(list){
   var out=Object.create(null),defs=c.sideStory.chapters,ids=c.sideStory.questIds,fields=list==='userChapterList'?['mainChapterId','previousChapterId','chapterId']:['firstSectionId'];
   function add(id){var k=typed(id);if(k!==null)out[k]=true;}
   if(list==='userQuestBattleList'){
    if(!Array.isArray(ids))return null;
    for(var i=0;i<ids.length;i++){var d=Object.getOwnPropertyDescriptor(ids,String(i));if(!d||!Object.prototype.hasOwnProperty.call(d,'value'))return null;add(d.value);}
   }else{
    if(!defs||Object.getPrototypeOf(defs)!==Object.prototype)return null;
    var keys=Object.keys(defs);
    for(var n=0;n<keys.length;n++){
     var entry=Object.getOwnPropertyDescriptor(defs,keys[n]);if(!entry||!Object.prototype.hasOwnProperty.call(entry,'value'))return null;
     var rule=entry.value;if(!rule||Object.getPrototypeOf(rule)!==Object.prototype)return null;
     for(var j=0;j<fields.length;j++){var field=Object.getOwnPropertyDescriptor(rule,fields[j]);if(field&&!Object.prototype.hasOwnProperty.call(field,'value'))return null;if(field)add(field.value);}
    }
   }
   return out;
  }
  function indexed(list,key){
   if(Object.prototype.hasOwnProperty.call(indices,list))return indices[list];
   var rows=s[list],map=Object.create(null),targets=wanted(list),usable=!!targets&&Array.isArray(rows)&&Object.getPrototypeOf(rows)===Array.prototype&&!Object.prototype.hasOwnProperty.call(rows,'filter'),i,d,r,k;
   for(i=0;usable&&i<rows.length;i++){
    d=Object.getOwnPropertyDescriptor(rows,String(i));
    if(!d){if(i in rows)usable=false;continue;}
    if(!Object.prototype.hasOwnProperty.call(d,'value')){usable=false;break;}
    r=d.value;
    if(!r||typeof r!=='object'||Object.getPrototypeOf(r)!==Object.prototype){usable=false;break;}
    d=Object.getOwnPropertyDescriptor(r,key);
    if(!d||!Object.prototype.hasOwnProperty.call(d,'value')||(k=typed(d.value))===null){usable=false;break;}
    // Retain only declared side-story IDs, not an array for every unrelated
    // completed quest in a large account. Unknown future lookups still scan.
    if(targets[k])(map[k]||(map[k]=[])).push(r);
   }
   indices[list]=usable?{rows:map,targets:targets}:null;return indices[list];
  }
  function held(list,key,id){
   var rows;
   if(findQuest&&list==='userQuestBattleList')rows=findQuest(s[list],id);
   else{
    var index=indexed(list,key),k=typed(id);
    rows=index&&k!==null&&index.targets[k]?(index.rows[k]||[]):s[list].filter(function(x){return x[key]===id;});
   }
   check(rows.length<=1&&(!rows.length||rows[0].userId===owner),'invalid_side_story_owner');return rows[0];
  }
  function insert(list,key,row){
   s[list].push(row);var index=indices[list],k=typed(row[key]);
   if(index&&k!==null&&index.targets[k])(index.rows[k]||(index.rows[k]=[])).push(row);
  }
  function cleared(id){var r=held('userChapterList','chapterId',id);return r&&r.cleared===true;}
  Object.keys(c.sideStory.chapters).forEach(function(k){
   var rule=c.sideStory.chapters[k];
   if(!cleared(rule.mainChapterId)||(rule.previousChapterId&&!cleared(rule.previousChapterId)))return;
   if(!held('userChapterList','chapterId',rule.chapterId))insert('userChapterList','chapterId',{userId:owner,chapterId:rule.chapterId,cleared:false,createdAt:stamp});
   if(!held('userSectionList','sectionId',rule.firstSectionId))insert('userSectionList','sectionId',{userId:owner,sectionId:rule.firstSectionId,canPlay:true,cleared:false,createdAt:stamp});
   c.sideStory.questIds.forEach(function(id){
    var q=c.tables.questBattle[String(id)];
    if(q.sectionId!==rule.firstSectionId||held('userQuestBattleList','questBattleId',id))return;
    var row={userId:owner,questBattleId:id,cleared:false,clearCount:0,rewardDone:false,maxDamage:0,createdAt:stamp};
    for(var i=1;i<=3;i++)row['missionStatus'+i]=!q['mission'+i]||q['mission'+i]==='NONE'?'NONE':'NON_CLEAR';
    insert('userQuestBattleList','questBattleId',row);
   });
  });
  return p;
 }
 return {enabled:enabled,project:project};
}));
