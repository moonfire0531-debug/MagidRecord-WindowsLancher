/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),A=require('node:assert/strict'),ops=require('../src/piece-operations');
function fixture(){
 const owner='qa',row=(id,archive,pieceId)=>({id,userId:owner,pieceId,archive,protect:false});
 const p={formatVersion:1,state:{gameUser:{userId:owner,cardCapacity:4},userPieceList:[row('a',0,1),row('b',0,2)],userPieceArchiveList:[row('c',1,3)],userDeckList:[{userId:owner,userPieceId011:'b'}],userPieceSetList:[],userPieceStorageList:[{userId:owner,setNum:1,name:'first'}]},ordinaryGacha:Object.freeze({receipts:Object.freeze(['fixed'])}),supportGacha:Object.freeze({receipts:Object.freeze(['also fixed'])})};
 const cat={tables:{piece:{1:{pieceId:1,pieceType:'ABILITY',pieceKind:'NORMAL'},2:{pieceId:2,pieceType:'SKILL',pieceKind:'NORMAL'}}}};
 const copy=v=>({...v,state:structuredClone(v.state)}),apply=(op,params,base=p,fn=copy)=>ops.apply({profile:base,revision:3},cat,op,params,(_k,x)=>structuredClone(x),'2026/12/12 08:00:00',fn);
 return {p,apply};
}
for(const [op,params] of [['archive',{setNum:1,archiveUserPieceIdList:['a']}],['unarchive',{archiveUserPieceIdList:['c']}],['storage',{setNum:1,name:'new'}],['set',{setNum:1,name:'new',userPieceIdList:['a']}],['unequip',{userPieceId:'b'}]]){
 test('isolated '+op+' matches full copy; repeated operation does not write',()=>{
  const {p,apply}=fixture(),before=structuredClone(p);
  const x=apply(op,params),old=apply(op,params,p,null);A.equal(x.changed,true);A.deepEqual(x,old);A.deepEqual(p,before);
  A.equal(x.profile.ordinaryGacha,p.ordinaryGacha);A.equal(x.profile.supportGacha,p.supportGacha);A.notEqual(x.profile.state,p.state);A.equal(apply(op,params,x.profile).changed,false);
 });
}
test('bad second row, equipped memoria, storage wall, name and battle do not partly apply',()=>{
 const {p,apply}=fixture(),before=structuredClone(p);A.throws(()=>apply('archive',{setNum:1,archiveUserPieceIdList:['a','b']}),/piece_archive_equipped/);
 A.throws(()=>apply('archive',{setNum:1,archiveUserPieceIdList:['a','bad']}),/unknown_or_duplicate/);
 A.throws(()=>apply('storage',{setNum:1,name:''}),/invalid_piece_storage_name/);
 A.throws(()=>apply('set',{setNum:1,name:'new',userPieceIdList:['a','a']}),/duplicate_or_invalid/);A.deepEqual(p,before);
 p.state.gameUser.cardCapacity=2;A.throws(()=>apply('unarchive',{archiveUserPieceIdList:['c']}),/capacity_exceeded/);A.equal(p.state.userPieceArchiveList.length,1);
 p.battleSession={};for(const [op,params] of [['archive',{setNum:1,archiveUserPieceIdList:['a']}],['set',{setNum:1,name:'keep',userPieceIdList:[]}],['unequip',{userPieceId:'b'}]]) A.throws(()=>apply(op,params),/battle_in_progress/);
});
