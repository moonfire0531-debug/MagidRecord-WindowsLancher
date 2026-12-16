/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const ops = require('../src/piece-operations');

function fixture() {
  const card = (id, archive) => ({id, userId:'me', archive, protect:false});
  const profile = {formatVersion:1, state:{gameUser:{userId:'me'}, userPieceList:[card('a',0)],
    userPieceArchiveList:[card('b',1)]}, ordinaryGacha:{receipts:['old']}, supportGacha:{receipts:['also old']}};
  let copies = 0;
  function copy(p) {
    copies++;
    return {...p,state:JSON.parse(JSON.stringify(p.state))};
  }
  const saved = {profile,revision:9};
  const apply = (op,params) => ops.apply(saved,{},op,params,(key,rows)=>rows,'',copy);
  return {saved, apply, copies:()=>copies};
}

for (const [op,initial,want] of [['protect',false,true],['unprotect',true,false]]) {
  test(op+' an archived card without changing the input or copying draw history',()=>{
    const f=fixture(), old=f.saved.profile;old.state.userPieceArchiveList[0].protect=initial;
    const r=f.apply(op,{userPieceId:'b'});
    assert.equal(f.copies(),1);assert.equal(r.changed,true);
    assert.equal(old.state.userPieceArchiveList[0].protect,initial);
    assert.equal(r.profile.state.userPieceArchiveList[0].protect,want);
    assert.equal(r.body.userPieceList[0].id,'b');assert.equal(r.profile.state.userPieceList.length,1);
    assert.equal(r.profile.ordinaryGacha,old.ordinaryGacha);assert.equal(r.profile.supportGacha,old.supportGacha);
    f.saved.profile=r.profile;
    assert.equal(f.apply(op,{userPieceId:'b'}).changed,false);
  });
}
test('batch errors do not leak a prior valid change; battle guard stays before copying',()=>{
  const f=fixture(), old=f.saved.profile;
  assert.throws(()=>f.apply('multipleProtect',{protectUserPieceIdList:['a','missing']}),/unknown_or_duplicate/);
  assert.equal(f.copies(),1);assert.equal(old.state.userPieceList[0].protect,false);
  assert.throws(()=>f.apply('multipleProtect',{protectUserPieceIdList:['b'],unprotectUserPieceIdList:['b']}),/duplicate_or_invalid/);
  assert.equal(old.state.userPieceArchiveList[0].protect,false);
  const r=f.apply('multipleProtect',{protectUserPieceIdList:['a','b']});assert.deepEqual(r.body.userPieceList.map(x=>x.id),['a','b']);
  old.battleSession={};const n=f.copies();
  assert.throws(()=>f.apply('protect',{userPieceId:'a'}),/battle_in_progress/);assert.equal(f.copies(),n);
});
