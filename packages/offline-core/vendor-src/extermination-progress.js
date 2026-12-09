/* SPDX-License-Identifier: GPL-3.0-only
 * Extermination's five-team cycle is separate from persistent first clears.
 * This reducer is internal: callers must validate ownership, native results,
 * idempotency and the content clock before committing a transaction.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./content-clock'));
  else root.MagiaOfflineExterminationProgress=factory(root.MagiaOfflineContentClock);
}(this,function(clock){
  'use strict';
  function clone(x){return JSON.parse(JSON.stringify(x));}
  function positive(x){return typeof x==='number'&&isFinite(x)&&Math.floor(x)===x&&x>0&&x<=9007199254740991;}
  function initial(eventId,difficultyId){
    if(!positive(eventId)||!positive(difficultyId))throw Error('invalid_extermination_identity');
    return {regularEventId:eventId,difficultyId:difficultyId,battle1Status:'CANPLAY',battle2Status:'CANPLAY',battle3Status:'CANPLAY',battle4Status:'CANPLAY',battle5Status:'LOCK',cleared:false};
  }
  function validate(s){
    if(!s||!positive(s.regularEventId)||!positive(s.difficultyId)||typeof s.cleared!=='boolean')throw Error('invalid_extermination_cycle');
    var all=true;
    for(var i=1;i<=4;i++){
      if(['CANPLAY','CONQUERED'].indexOf(s['battle'+i+'Status'])<0)throw Error('invalid_extermination_status');
      if(s['battle'+i+'Status']!=='CONQUERED')all=false;
    }
    if((!all&&s.battle5Status!=='LOCK')||(all&&['CANPLAY','CONQUERED'].indexOf(s.battle5Status)<0)||s.cleared!==(s.battle5Status==='CONQUERED'))throw Error('invalid_extermination_final_lock');
    return s;
  }
  function assertPlayable(s,index){
    validate(s);
    if(!positive(index)||index>5||s.cleared||s['battle'+index+'Status']!=='CANPLAY')throw Error('extermination_battle_locked_or_conquered');
  }
  function outcome(s,index,successful){
    assertPlayable(s,index);
    if(typeof successful!=='boolean')throw Error('invalid_extermination_outcome');
    var next=clone(s);if(!successful)return next;
    next['battle'+index+'Status']='CONQUERED';
    if(index===5)next.cleared=true;
    else if([1,2,3,4].every(function(i){return next['battle'+i+'Status']==='CONQUERED';}))next.battle5Status='CANPLAY';
    return validate(next);
  }
  function unconquer(s,index){
    validate(s);
    // Original UI allows releasing an occupied outer battle, relocking the
    // center. It never erases persistent quest clearCount or first rewards.
    if(!positive(index)||index>4||s.cleared||s['battle'+index+'Status']!=='CONQUERED')throw Error('invalid_extermination_unconquer');
    var next=clone(s);next['battle'+index+'Status']='CANPLAY';next.battle5Status='LOCK';return validate(next);
  }
  function difficulty(event,sections,at,id){
    if(!event||event.regularEventType!=='EXTERMINATION'||!clock.inPeriod(event,at))throw Error('extermination_not_in_period');
    var rows=event.regularEventExtermination.difficultyList,index=-1;
    for(var i=0;i<rows.length;i++)if(rows[i].difficultyId===id){if(index!==-1)throw Error('duplicate_extermination_difficulty');index=i;}
    if(index<0)throw Error('unknown_extermination_difficulty');
    var selected=rows[index];
    if(at<clock.parse(selected.openDate))throw Error('extermination_difficulty_not_open');
    if(index>0){
      var previous=sections.filter(function(x){return x.sectionId===rows[index-1].sectionId;});
      if(previous.length!==1||previous[0].cleared!==true)throw Error('extermination_previous_difficulty_required');
    }
    return clone(selected);
  }
  function entryEligible(cards){return cards.filter(function(x){return positive(x.cardId)&&x.cardId%10>=4;}).length>=5;}
  function encounter(catalog,qid,firstClear){
    if(typeof firstClear!=='boolean')throw Error('invalid_extermination_first_clear');
    var c=catalog.extermination;
    if(!c||c.policy!=='indexed-extermination-original-v1'||!positive(qid)||!Object.prototype.hasOwnProperty.call(c.encounters,String(qid)))throw Error('extermination_native_data_not_available');
    var e=clone(c.encounters[String(qid)]);
    if(firstClear)e.firstClearDrops.forEach(function(drop){
      var wave=e.native.waveList[drop.wave],matches=wave&&wave.enemyList.filter(function(x){return x.pos===drop.pos;});
      if(!matches||matches.length!==1)throw Error('invalid_extermination_drop_marker');
      matches[0].dropItemType=drop.type;
    });
    delete e.firstClearDrops;return e;
  }
  return {initial:initial,validate:validate,assertPlayable:assertPlayable,outcome:outcome,unconquer:unconquer,difficulty:difficulty,entryEligible:entryEligible,encounter:encounter};
}));
