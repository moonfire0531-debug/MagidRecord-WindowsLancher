/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const bootstrap=require('../src/offline-bootstrap');
const page='/magica/api/page/EventAccomplishTop';
function read(eventId,options={}){
  const cap=eventId===1027?{eventId,schema:'accomplish-selection-page/v1',readOnly:true}:
    {eventId,schema:'historical-accomplish-native-display/v1',selectionOnly:true};
  const field=eventId===1027?'offlineAccomplishSelection':'offlineHistoricalAccomplish';
  const body={[field]:Object.assign(cap,options.cap),userSectionList:[
    {sectionId:1,section:{eventId,sectionId:1,charaName:'保澄 雫',title:'原题'}},
    {sectionId:2,section:{eventId,sectionId:2,message:''}},
    {sectionId:3,section:{eventId:eventId+1,sectionId:3,message:'other'}},
    {sectionId:4,section:{eventId,sectionId:5,message:'mismatch'}}
  ]};
  const root={URL,location:{href:'https://local.invalid/'},XMLHttpRequest:function(){},setTimeout,clearTimeout,
    CNOfflineHost:{active:()=>true,describe:()=>JSON.stringify({status:200,body:{profileId:'new'}}),
      dispatch:()=>JSON.stringify({status:options.status||200,body})}};
  const proxy=bootstrap.start(root,{profileId:'new'});
  // Like the CN client, localize the parsed object only after native JSON parsing.
  const parse=JSON.parse;
  try{
    JSON.parse=(text,revive)=>{
      const value=parse(text,revive);
      value.body.userSectionList[0].section.charaName='保澄雫';
      return value;
    };
    const result=proxy.dispatch(options.method||'GET',options.url||page);
    assert.equal(result.body.userSectionList[0].section.charaName,'保澄雫');
    return result.body[field].cnSelectionOriginals;
  }finally{JSON.parse=parse;}
}
test('offline selection retains source strings, including absent vs empty, before localization',()=>{
  for(const event of [1027,1042,1085,1106]){
    const originals=read(event,{url:page+'?value=userSectionList'});
    assert.deepEqual(originals,{1:{n:'保澄 雫',t:'原题'},2:{m:''}});
    assert.deepEqual(JSON.parse(JSON.stringify(originals)),originals);
  }
});
test('other routes, events, failed requests and non-selection responses are unchanged',()=>{
  assert.equal(read(1019),undefined);
  for(const options of [{url:page+'Extra'},{method:'POST'},{status:409},{cap:{selectionOnly:false}},{cap:{schema:'other'}}])
    assert.equal(read(1042,options),undefined);
  assert.equal(read(1027,{cap:{readOnly:false}}),undefined);
});
