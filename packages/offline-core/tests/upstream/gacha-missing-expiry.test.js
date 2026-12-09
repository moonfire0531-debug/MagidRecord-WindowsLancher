/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const A=require('node:assert/strict'),path=require('node:path');
const root=process.env.GACHA_SOURCE_ROOT||path.resolve(__dirname,'../..');
const O=require(root+'/offline/src/ordinary-gacha');
const copy=x=>JSON.parse(JSON.stringify(x));
const time='2026/10/18 13:00:00',era='2024/06/29 12:00:00';
const fields=['startdashGachaExpiredAt','startdashMemoriaGachaExpiredAt'];
const profile={state:{gameUser:{},userGachaKindList:[]}};
const c={ordinaryGacha:{activeScheduleIds:[1,2,3],pools:{
 1:{schedule:{id:1,gachaType:'RARE',gachaKindList:[{beanKind:'RARE10',gachaKindId:10,needQuantity:250,enable:true}]}},
 2:{schedule:{id:2,gachaType:'STARTDASH',gachaKindList:[{beanKind:'STARTDASH10',gachaKindId:20,needQuantity:200,enable:true}]}},
 3:{schedule:{id:3,gachaType:'STARTDASH_MEMORIA',gachaKindList:[{beanKind:'STARTDASH_MEMORIA10',gachaKindId:30,needQuantity:100,enable:true}]}}
}}};
const schedules=p=>O.schedules(p,c,time,era);
if(process.argv[2]==='baseline'){
 A.throws(()=>schedules(profile),/missing_startdash_expiry/);
 console.log('BASELINE_GACHA_MISSING_EXPIRY whole page throws missing_startdash_expiry');
}else{
 const before=copy(profile);A.deepEqual(schedules(profile).map(x=>x.id),[1]);A.deepEqual(profile,before);
 for(const value of [undefined,null]){
  const p=copy(profile);fields.forEach(f=>p.state.gameUser[f]=value);
  A.deepEqual(schedules(p).map(x=>x.id),[1]);
  for(const id of [2,3])A.throws(()=>O.draw({profile:p},c,{gachaScheduleId:id,gachaBeanKind:id===2?'STARTDASH10':'STARTDASH_MEMORIA10',_offlineDrawId:'missing-expiry-negative'},time,()=>0,x=>x,era),/startdash_not_available/);
 }
 for(let i=0;i<2;i++){
  const p=copy(profile);p.state.gameUser[fields[i]]='2026/10/19 13:00:00';
  A.deepEqual(schedules(p).map(x=>[x.id,x.enable]),[[1,true],[i+2,true]]);
  p.state.gameUser[fields[i]]=time;A.equal(schedules(p)[1].enable,false);
  p.state.gameUser[fields[i]]='2026/10/19 13:00:00';p.state.userGachaKindList=[{gachaKindId:(i+2)*10,totalCount:1}];A.equal(schedules(p)[1].enable,false);
 }
 const bad=copy(profile);bad.state.gameUser[fields[0]]=42;A.throws(()=>schedules(bad),/missing_startdash_expiry/);
 bad.state.gameUser[fields[0]]='corrupt';A.throws(()=>schedules(bad),/invalid_gacha_clock/);
 c.ordinaryGacha.pools[1].schedule.endAt='2024/06/01 00:00:00';A.deepEqual(schedules(profile),[]);
 console.log('GACHA_MISSING_EXPIRY_PASS absent/null omit only starter; unrelated pool stays; draw denied without entitlement; valid/expired/used preserved; malformed rejected; no save mutation');
}
