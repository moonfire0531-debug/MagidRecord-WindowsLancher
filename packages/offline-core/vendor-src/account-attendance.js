/* SPDX-License-Identifier: GPL-3.0-only
 * Only this profile's actually visited account days, not historical calendar time,
 * launch count, ordinary reward slots, currency, or a guessed pre-import total. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./login-milestones'));
  else root.MagiaAccountAttendance=factory(root.MagiaLoginMilestones);
}(this,function(milestones){
  'use strict';
  function shallow(obj){var p={};Object.keys(obj).forEach(function(k){Object.defineProperty(p,k,{value:obj[k],writable:true,enumerable:true,configurable:true});});return p;}
  function dateOk(s){return typeof s==='string'&&/^\d{4}\/\d\d\/\d\d$/.test(s);}
  function prepare(p,c,wall){
    var state=p.state,u=state.user,gu=state.gameUser,old=p.localAccountAttendance;
    if(!c.missions||!c.missions.progress||c.missions.progress.policy!=='indexed-producers-m75'||
       !u||u.tutorialId!=='TU997'||!gu||typeof gu.userId!=='string'||!gu.userId||
       p.battleSession||p.scene0Session||p.nativePrologue&&p.nativePrologue.phase==='opening'||
       gu.userQuestBattleResultId||typeof wall!=='number'||!isFinite(wall)||wall<0)return null;
    var stamp=new Date(wall).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '),day=stamp.slice(0,10),
        epoch=p.localStorageEpoch||'',fresh=!old&&p.kind==='new'&&p.localAttendanceNewOwner===gu.userId;
    // Damaged or foreign evidence never resets the counter or opens a new reward path.
    if(Object.prototype.hasOwnProperty.call(p,'localAccountAttendance')&&(!old||old.version!==1||old.owner!==gu.userId||
       old.epoch!==epoch||!dateOk(old.lastDay)||!dateOk(old.firstDay)||old.firstDay>old.lastDay||
       typeof old.visits!=='number'||old.visits<1||old.visits>=9007199254740991||Math.floor(old.visits)!==old.visits))return null;
    if(old&&day<=old.lastDay)return null;
    var n=shallow(p),work=state,viewRows=null,update=null;
    n.localAccountAttendance={version:1,owner:gu.userId,epoch:epoch,firstDay:old?old.firstDay:day,lastDay:day,visits:old?old.visits+1:1};
    // Absence of a mission row isn't proof that an old/imported user never claimed it.
    // Count the initial observation locally; advance original rows only on a proven
    // later local visit. A genuinely new account is separately bound at its creation.
    if(fresh){
      work=shallow(state);
      if(work.userTotalChallengeList===undefined)work.userTotalChallengeList=[];
      var seed=milestones.initializeNewAccount(work,c,stamp);
      if(seed.changed){work.userTotalChallengeList=seed.rows;viewRows=seed.rows;}
      delete n.localAttendanceNewOwner;
    }
    // A stale new-account marker beside already-populated imported rows is
    // not proof of a second first-day credit. Preserve those rows as baseline.
    if(old||fresh&&viewRows!==null)update=milestones.advanceVisit(work,c,stamp);
    if(update&&update.changed||viewRows!==null){
      n.state=shallow(state);n.state.userTotalChallengeList=update&&update.changed?update.rows:viewRows;
      // As in the original, a first new-account home may still show 0; the
      // following MissionTop/refresh sees the committed day-one count.
      if(viewRows===null)viewRows=n.state.userTotalChallengeList;
    }
    return {profile:n,viewRows:viewRows,rowsChanged:n.state!==state};
  }
  return {prepare:prepare};
}));
