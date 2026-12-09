/* SPDX-License-Identifier: GPL-3.0-only */
// The five pressure points use permanent clear counts AND independently reversible occupations.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.MagiaMirrorFinale=factory();}(this,function(){
 'use strict';
 var B=1033050, S=103305;
 function owned(list,key,id,uid){var rows=(list||[]).filter(function(r){return r&&r[key]===id;});if(rows.length!==1||rows[0].userId!==uid)throw Error('mirror_fifth_missing_owned_'+key);return rows[0];}
 function context(st,c,allowClosed){
  var uid=st.gameUser.userId,sec=owned(st.userSectionList,'sectionId',S,uid),ss=c.tables.section[S];
  if(!ss||ss.secret!=='eP5wU'||sec.canPlay!==true||(!allowClosed&&sec.cleared!==false)||st.gameUser.isWhcmClear!==true)throw Error('mirror_fifth_not_available');
  // Old saves may retain the mirror-win flag without its optional read-history row.
  var qs=[];for(var i=1;i<=6;i++)qs.push(owned(st.userQuestBattleList,'questBattleId',B+i,uid));return qs;
 }
 function occupied(row){if(row.genericValue==='CONQUERED'){if(row.cleared!==true||!(row.clearCount>0))throw Error('mirror_fifth_bad_occupation');return true;}return false;}
 function all(q){return q.slice(0,4).every(occupied);}
 function accessible(q,i){return i===6?occupied(q[4])&&all(q):!occupied(q[4])&&!occupied(q[i-1])&&(i<5||all(q));}
 function admit(p,c,args,special){
  var i=args.questBattleId-B,q=context(p.state,c,false);
  if(typeof args.questBattleId!=='number'||Math.floor(i)!==i||i<1||i>6||(i!==6)!==special||!accessible(q,i))throw Error('mirror_fifth_stage_locked');
  if(i<6&&args.deckType!==100+i||i===6&&!(args.deckType>=11&&args.deckType<20))throw Error('mirror_fifth_wrong_deck');
  var uid=p.state.gameUser.userId,deck=owned(p.state.userDeckList,'deckType',args.deckType,uid);
  if(i<6){var taken={};for(var j=0;j<5;j++)if(j!==i-1&&occupied(q[j])){
    var held=owned(p.state.userDeckList,'deckType',101+j,uid);for(var k=1;k<=5;k++)if(held['userCardId'+k])taken[held['userCardId'+k]]=true;
   }for(var n=1;n<=5;n++)if(deck['userCardId'+n]&&taken[deck['userCardId'+n]])throw Error('mirror_fifth_occupied_member');}
 }
 function win(st,c,id,response,hydrate){var q=context(st,c,false),i=id-B;if(i===6)return;
  q[i-1].genericValue='CONQUERED';for(var j=0;j<4;j++)if(!occupied(q[j]))q[j].genericValue='CANPLAY';
  if(!occupied(q[4]))q[4].genericValue=all(q)?'CANPLAY':'LOCK';
  response.userQuestBattleList=q.slice(0,5).map(function(r){return hydrate(c,'questBattle',r);});
 }
 function release(p,c,params,hydrate){
  if(p.battleSession||p.scene0Session||p.state.gameUser.userQuestBattleResultId||Object.keys(params).length!==1)throw Error('mirror_fifth_release_context');
  var q=context(p.state,c,false),i=params.questBattleId-B,arm=q[i-1],center=q[4];
  if(Math.floor(i)!==i||i<1||i>4||occupied(center)||!arm.cleared||!(arm.clearCount>0))throw Error('mirror_fifth_not_occupied');
  var changed=occupied(arm);if(!changed&&arm.genericValue!=='CANPLAY')throw Error('mirror_fifth_not_occupied');
  if(changed){arm.genericValue='CANPLAY';center.genericValue='LOCK';}
  return {changed:changed,body:{resultCode:'success',userQuestBattleList:hydrate('userQuestBattleList',[arm,center],c)}};
 }
 function story(p,c,params,skipped,stamp){
  var name=params.adventureId,match=/^103305-(\d+)(?:_eP5wU)?$/.exec(name);if(!match)return null;
  var code=Number(match[1]);if(code<4||code>19)return null;
  var st=p.state,h=st.userQuestAdventureList,uid=st.gameUser.userId,rows=h.filter(function(r){return r.adventureId===name;});
  if(rows.length>1||rows.length&&rows[0].userId!==uid)throw Error('mirror_fifth_story_owner');
  var q=context(st,c,true),active=p.battleSession&&p.battleSession.record.questBattleId,permit=!!rows.length;
  if(code===12)permit=permit||all(q);else for(var j=0;j<6;j++){
   var id=B+j+1,m=c.tables.questBattle[id],bare='103305-'+code;
   if(m.startStory===bare)permit=permit||active===id||q[j].cleared;
   if(m.endStory===bare)permit=permit||q[j].cleared;
   if(j===5&&code>=15&&code<=18)permit=permit||active===id||q[j].cleared;
  }
  if(!permit)throw Error('mirror_fifth_story_locked');
  var row=rows[0],changed=!row||row.skipped!==skipped;
  if(!row){row={userId:uid,adventureId:name,skipped:skipped,createdAt:stamp};h.push(row);}else row.skipped=skipped;
  return {changed:changed,body:{resultCode:'success',userQuestAdventureList:[row]}};
 }
 return {story:story,admit:admit,win:win,release:release,context:context,accessible:accessible,all:all};
}));
