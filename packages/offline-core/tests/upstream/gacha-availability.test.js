'use strict';
const A=require('node:assert/strict'),G=require('../src/gacha'),O=require('../src/ordinary-gacha');
const time='2026/10/15 12:00:00',now=Date.parse('2026-10-15T12:00:00Z');
const profile={state:{user:{tutorialId:'TU999'},gameUser:{startdashGachaExpiredAt:'2026/10/22 12:00:00',startdashMemoriaGachaExpiredAt:'2026/10/22 12:00:00'},userGachaKindList:[]}};
const kinds=[{beanKind:'DAILY',gachaKindId:11,type:'DAILY',needQuantity:8,enable:true},{beanKind:'RARE',gachaKindId:21,type:'DAILY',needQuantity:0,enable:true},{beanKind:'RARE10',gachaKindId:31,needQuantity:250,enable:true}];
const catalog={gacha:{schedule:{id:98}},ordinaryGacha:{activeScheduleIds:[1,2],pools:{
 1:{schedule:{id:1,gachaType:'RARE',startAt:'2023/08/23 00:00:00',endAt:'2024/07/31 14:59:59',gachaKindList:kinds},paidSingleKind:{beanKind:'RARE',gachaKindId:22,enable:true,needQuantity:25}},
 2:{schedule:{id:2,gachaType:'STARTDASH',gachaKindList:[{beanKind:'STARTDASH10',gachaKindId:41,enable:true,needQuantity:200}]}}
}}};
const list=at=>G.schedule(profile,catalog,now,at);
A.deepEqual(list('2019/12/27 12:00:00').map(x=>x.id),[2]);
A.deepEqual(list('2023/08/23 00:00:00').map(x=>x.id),[1,2]);
A.deepEqual(list('2024/07/31 14:59:59').map(x=>x.id),[1,2]);
A.deepEqual(list('2024/07/31 15:00:00').map(x=>x.id),[2]);
profile.state.userGachaKindList=[{gachaKindId:11,totalCount:1,recentGachaAt:time},{gachaKindId:21,totalCount:1,recentGachaAt:time},{gachaKindId:41,totalCount:1,recentGachaAt:time}];
const active=list('2024/06/08 12:00:00');
A.deepEqual(active[0].gachaKindList.map(x=>[x.beanKind,x.enable,x.needQuantity]),[['DAILY',false,8],['RARE',true,25],['RARE10',true,250]]);
A.equal(active[1].enable,false);A.equal(active[1].gachaKindList[0].enable,false);
catalog.ordinaryGacha.pools[2].schedule.startAt='2022/11/25 15:10:00';
A.deepEqual(list('2019/12/27 12:00:00'),[]);
A.equal(list('2022/11/25 15:10:00')[0].enable,false);
catalog.ordinaryGacha.activeScheduleIds=[1];
A.deepEqual(list('2019/12/27 12:00:00'),[]);
profile.state.user.tutorialId='TU520';A.equal(list('2019/12/27 12:00:00')[0].id,98);
console.log('GACHA_AVAILABILITY_PASS period boundaries; ordinary repeat options stay enabled; starter used state retained; empty era never revives tutorial');
