/* SPDX-License-Identifier: GPL-3.0-only */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./support-gacha'));
 else root.MagiaOfflineObservedSupport=factory(root.MagiaOfflineSupportGacha);
}(this,function(support){
 'use strict';
 var OWN=Object.prototype.hasOwnProperty;
 function clone(v){return JSON.parse(JSON.stringify(v));}
 function precise(c,id){return !!(c.ordinaryGacha&&c.ordinaryGacha.pools[id]||c.selectableGacha&&c.selectableGacha.pools[id]);}
 function pool(c,id){return !precise(c,id)&&c.supportObservedGacha&&c.supportObservedGacha.pools[id];}
 function has(c,id){return !!pool(c,id);}
 function inPeriod(s,t){return s.enable!==false&&s.startAt<=t&&t<=s.endAt;}
 function schedules(c,t){var ps=c.supportObservedGacha&&c.supportObservedGacha.pools||{};return Object.keys(ps).filter(function(id){return !precise(c,id)&&inPeriod(ps[id].schedule,t);}).map(function(id){return clone(ps[id].schedule);});}
 function balanced(pool,count,random){
  var cfg=pool.localBalance,weights=cfg&&cfg.rarityPerThousand,names=['ITEM_1','ITEM_2','ITEM_3','PIECE_1','PIECE_2','PIECE_3','PIECE_4'],groups={},seen={},total=0;
  function check(ok,why){if(!ok)throw Error('balanced_support_'+why);}
  check(cfg&&cfg.policy==='ordinary-experience-support-balanced-v1'&&weights&&Object.keys(weights).sort().join(',')===names.join(','),'policy');
  names.forEach(function(name){var weight=weights[name];check(typeof weight==='number'&&isFinite(weight)&&Math.floor(weight)===weight&&weight>0&&weight<=1000,'weight');groups[name]={weight:weight,members:[]};total+=weight;});
  check(total===1000&&Array.isArray(pool.members)&&pool.members.length>0,'total');
  pool.members.forEach(function(r){var k=r&&r.type+':'+(r.type==='PIECE'?r.pieceId:r.itemId),name=r&&r.type+'_'+String(r.rarity).slice(-1);check(r&&(r.type==='PIECE'||r.type==='ITEM')&&/^RANK_[1-4]$/.test(r.rarity)&&groups[name]&&!seen[k],'member');seen[k]=true;groups[name].members.push(r);});
  names.forEach(function(name){check(groups[name].members.length>0,'empty_'+name);});
  function unit(){var u=random();if(typeof u!=='number'||!isFinite(u)||u<0||u>=1)throw Error('invalid_support_random');return u;}
  var results=[];
  for(var i=0;i<count;i++){
   var point=unit()*total,sum=0,chosen=groups[names[names.length-1]];
   for(var j=0;j<names.length;j++){var group=groups[names[j]];sum+=group.weight;if(point<sum){chosen=group;break;}}
   results.push(clone(chosen.members[Math.min(chosen.members.length-1,Math.floor(unit()*chosen.members.length))]));
  }
  return {results:results,effects:{direction1:1,direction2:1,direction3:1}};
 }
 function draw(saved,c,params,accountTime,contentTime,random,hydrate){
  var p=pool(c,params.gachaScheduleId);
  if(!p)throw Error('observed_support_schedule_missing');
  // Retry validation and guards occur in support.settle before this resolver.
  function resolver(count){
   if(typeof random!=='function')throw Error('support_sampler_not_connected');
   if(p.localBalance)return balanced(p,count,random);
   var results=[];
   for(var i=0;i<count;i++){
    var unit=random();if(typeof unit!=='number'||!isFinite(unit)||unit<0||unit>=1)throw Error('invalid_support_random');
    results.push(clone(p.members[Math.floor(unit*p.members.length)]));
   }
   return {results:results,effects:{direction1:1,direction2:1,direction3:1}};
  }
  return support.settle(saved,c,p,params,accountTime,contentTime,resolver,hydrate);
 }
 function projectGameUser(profile,accountTime){return support.projectGameUser(profile,accountTime);}
 function history(profile,existing,params,now){
  var n=params.page===undefined?1:params.page;
  if(typeof n==='string'&&/^[1-9][0-9]*$/.test(n))n=Number(n);
  if(typeof n!=='number'||n%1||n<1)throw Error('invalid_gacha_history_page');
  var rows=existing.concat(support.history(profile).filter(function(r){
   return now-new Date(r.createdAt.replace(/\//g,'-').replace(' ','T')+'Z').getTime()<10*86400000;
  }));
  rows.sort(function(a,b){return a.createdAt>b.createdAt?-1:a.createdAt<b.createdAt?1:a.id<b.id?-1:1;});
  return {gachaHistoryCount:rows.length,gachaHistoryList:rows.slice((n-1)*50,n*50)};
 }
 // The combined pager needs immutable references only; it owns the returned page.
 history.visitReceipts=function(profile,visit){((profile.supportGacha||{}).receipts||[]).forEach(visit);};
 return {has:has,schedules:schedules,draw:draw,projectGameUser:projectGameUser,history:history,result:support.result};
}));
