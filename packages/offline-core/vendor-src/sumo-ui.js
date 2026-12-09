/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory;else root.MagiaOfflineSumoUI=factory(root);}(this,function(root){
 'use strict';var sequence=0;
 function request(action,input){var session=root.__MAGIA_OFFLINE_SESSION__;if(!root.__MAGIA_OFFLINE_DOCUMENT__||!session)throw Error('offline_sumo_host_required');var data=input||{};data._offlineProfileId=session.profileId;var r=session.dispatch(action==='state'?'GET':'POST','/magica/api/offline/sumo/'+action,data);if(r.status!==200||r.body.resultCode!=='success')throw Error(r.body.errorCode||'sumo_save_failed');return r.body.offlineSumo;}
 function roster(model,spec){var rows=model.charaList.filter(function(c){return spec.characterIds.indexOf(c.charaId)>=0;});if(rows.length!==spec.characterIds.length)throw Error('sumo_period_roster_missing');return rows;}
 function wrapSelect(View){
  if(!root.__MAGIA_OFFLINE_DOCUMENT__)return View;
  var p=View.prototype;if(p._offlineSumoSelectWrapped)return View;p._offlineSumoSelectWrapped=true;var render=p.render;
  p.render=function(){var spec=request('state').period;this.charaJson.charaList=roster(this.charaJson,spec);return render.apply(this,arguments);};return View;
 }
 function problem(view,error){if(root.console)root.console.warn('sumo persistence: '+error.message);}
 function wrap(View,common,model){
  if(!root.__MAGIA_OFFLINE_DOCUMENT__)return View;
  var p=View.prototype;if(p._offlineSumoWrapped)return View;p._offlineSumoWrapped=true;
  var original={};['initialize','setupEnemy','render','battleInit','battleFinish','retryBtn'].forEach(function(k){original[k]=p[k];});
  function character(id){return model.charaList.filter(function(c){return c.charaId===id;})[0];}
  p.initialize=function(){
   var s=request('state'),last=s.receipts[s.receipts.length-1];this._sumoPeriod=s.period;
   if(common.sumoPlayerModel&&s.period.characterIds.indexOf(common.sumoPlayerModel.charaId)<0)common.sumoPlayerModel=null;
   if(!common.sumoPlayerModel)common.sumoPlayerModel=character(s.active?s.active.playerId:last?last.playerId:model.charaList[0].charaId);
   this._sumoResume=s.active&&s.active.playerId===common.sumoPlayerModel.charaId?s.active:null;
   common.sumoCount=this._sumoResume?this._sumoResume.round-1:s.lastRound;
   return original.initialize.apply(this,arguments);
  };
  p.setupEnemy=function(){this.charaJson.charaList=roster(this.charaJson,this._sumoPeriod);if(this._sumoResume){this.sumoEnemyModel=character(this._sumoResume.enemyId);return;}return original.setupEnemy.apply(this,arguments);};
  p.render=function(){
   var self=this,template=this.template;this.template=function(data){if(self._sumoResume){data.charaChangeFlag=self._sumoResume.transformed;self.charaChangeFlag=data.charaChangeFlag;}return template(data);};
   try{return original.render.apply(this,arguments);}finally{this.template=template;}
  };
  p.battleInit=function(){
   if(this.initFlag)return original.battleInit.apply(this,arguments);
   try{
    var s=request('state');if(s.period.key!==this._sumoPeriod.key)throw Error('sumo_period_mismatch');
    if(this._sumoResume&&s.active&&this._sumoResume.id===s.active.id)this._sumoActive=s.active;
    else{var input={requestId:'sumo-'+Date.now().toString(36)+'-'+(++sequence),generation:s.generation,_offlinePeriodKey:this._sumoPeriod.key,playerId:common.sumoPlayerModel.charaId,enemyId:this.sumoEnemyModel.charaId,transformed:!!this.charaChangeFlag};this._sumoActive=request('start',input).active;}
    common.sumoCount=this._sumoActive.round-1;this.resultStartFlag=false;this.finishFlag=true;
    return original.battleInit.apply(this,arguments);
   }catch(e){problem(this,e);return;}
  };
  p.battleFinish=function(result){
   if(!this.finishFlag&&this._sumoActive){
    this._sumoPending={id:this._sumoActive.id,_offlinePeriodKey:this._sumoPeriod.key,result:result,playerTaps:this.playerTouchCnt||0,enemyTaps:this.enemyTouchCnt||0};
    try{request('result',this._sumoPending);this._sumoPending=null;}catch(e){problem(this,e);}
   }
   return original.battleFinish.apply(this,arguments);
  };
  p.retryBtn=function(){
   if(this._sumoPending){try{request('result',this._sumoPending);this._sumoPending=null;}catch(e){problem(this,e);return;}}
   this._sumoResume=null;this._sumoActive=null;return original.retryBtn.apply(this,arguments);
  };
  return View;
 }
 return {wrap:wrap,wrapSelect:wrapSelect};
}));
