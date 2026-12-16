/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const F=require('./fixtures'),Profiles=require('../src/profiles'),Override=require('../src/activity-override');
const clock=()=>({version:1,mode:'historical',selectedAt:1794991365846,anchor:1722428886000});
function frame(extra={},parts=2) {
  const b=F.bridge(),store=Profiles.createStore(b),calls=[],write=b.set,read=b.get;
  const p={formatVersion:1,kind:'new',contentClock:clock(),state:{gameUser:{userId:'owner'}},...extra};
  const text=JSON.stringify(p),mid=Math.floor(text.length/2);
  const key='off3_new_head',config='off3_activity_new'+(p.localStorageEpoch?'_'+p.localStorageEpoch:'');
  b.data[key]=JSON.stringify({formatVersion:1,bank:'a',parts,bytes:Buffer.byteLength(text),revision:7});
  const leaves=parts===1?[text]:[text.slice(0,mid),text.slice(mid)];
  leaves.forEach((data,part)=>b.data['off3_new_a_'+part]=JSON.stringify({revision:7,part,data}));
  b.data.off3_selected='{"id":"new"}';
  b.get=k=>{calls.push(k);return read(k);};
  b.set=(k,v)=>{calls.push('set:'+k);return write(k,v);};
  const ctrl=Override.createControl(b,store,F.catalog(),'new',0,true);
  const check=(stage,c=clock(),apply=ctrl.apply)=>store.checkStableClock('new',c,apply,stage);
  return {b,store,check,calls,ctrl,key,config};
}
test('multipart claim: fresh pre-projection, disposable tail and fresh activity validation',()=>{
  const {b,store,check,calls,ctrl,key,config}=frame({localStorageEpoch:'k'});
  const state=JSON.stringify(b.data);
  store.withReadScope(()=>{
    assert.equal(store.selected(),'new');
    assert.equal(check('before'),true);
    const a=store.load('new');
    assert.ok(!Object.hasOwn(a.profile,'activityOverride'));
    ctrl.apply(a);
    a.profile.activityOverride.mirrorSelectionId='auto';
    a.profile.contentClock.anchor++;
    a.profile.state.gameUser.userId='other';a.profile.localStorageEpoch='other';
    const i=calls.length;
    assert.equal(check('after'),true);
    assert.deepEqual(calls.slice(i),[key,config]);
    assert.equal(check('after'),false);
    const back=store.load('new').profile;
    assert.equal(back.state.gameUser.userId,'owner');
    assert.deepEqual(back.contentClock,clock());assert.ok(!Object.hasOwn(back,'activityOverride'));
  });
  assert.equal(JSON.stringify(b.data),state);
  store.withReadScope(()=>{assert.equal(store.selected(),'new');assert.equal(check('after'),false);});
});
test('tail rejects live head revision change and missing namespace',()=>{
  for(const flag of ['stale','missing']){
    const {b,store,check,key}=frame();
    store.withReadScope(()=>{
      store.selected();assert.equal(check('before'),true);store.load('new');
      if(flag==='missing')delete b.data[key];
      else b.data[key]=b.data[key].replace('"revision":7','"revision":8');
      assert.throws(()=>check('after'),/stale_profile/);
    });
  }
});
test('tail re-reads activity config; damaged bytes and another owner fail',()=>{
  for(const [payload,rule] of [['{',SyntaxError],[JSON.stringify({version:2,profileId:'new',userId:'other',revision:1,epoch:''}),/invalid_activity_config_owner/],
    [JSON.stringify({version:2,profileId:'new',userId:'owner',revision:1,epoch:'',config:{}}),/invalid_activity_config/]]){
    const {b,store,check,config}=frame();
    store.withReadScope(()=>{
      store.selected();assert.equal(check('before'),true);store.load('new');
      b.data[config]=payload;assert.throws(()=>check('after'),rule);
    });
  }
});
test('no shortcut for other clocks, sessions, embedded selections or a single part',()=>{
  for(const extra of [{scene0Session:{}},{battleSession:{}},{historicalDayAdvance:{}},{contentClock:null}]){
    const {store,check}=frame(extra);
    store.withReadScope(()=>{store.selected();assert.equal(check('before'),false);assert.equal(check('after'),false);});
  }
  for(const extra of [{activityOverride:null},{eventBranchState:{}},{localStorageEpoch:3},{activityOverrideInitial:null}]){
    const {store,check}=frame(extra);
    store.withReadScope(()=>{store.selected();check('before',clock(),()=>{});store.load('new');assert.equal(check('after'),false);});
  }
  const t=frame({},1);
  t.store.withReadScope(()=>{t.store.selected();assert.equal(t.check('before'),false);});
  const {store,check}=frame();
  store.withReadScope(()=>{
    store.selected();assert.equal(check('before'),true);store.load('new');
    assert.equal(check('after',{...clock(),selectedAt:10}),false);
  });
});
test('a commit or failed bridge write drops the proof before retry',()=>{
  for(const failure of [false,true]){
    const {b,store,check,key}=frame();
    store.withReadScope(()=>{
      store.selected();check('before');
      const {profile,revision}=store.load('new');
      if(failure){b.fail(key);assert.throws(()=>store.save('new',profile,revision),/persistence_failed/);}
      else assert.equal(store.save('new',profile,revision),8);
      assert.equal(check('after'),false);
      assert.equal(store.load('new').revision,failure?7:8);
    });
  }
});

function partScope({parts=2,allow=true}={}){
  const vm=require('node:vm'),fs=require('node:fs');
  const {b,calls}=frame({},parts),attempts=[],parses=[];
  const native=value=>JSON.stringify(value);
  native.dataOnly=()=>allow;
  native.matches=(v,raw)=>{attempts.push(v.part);return JSON.stringify(v)===raw;};
  const realm={MagiaNativeProfileJSON:native};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/profiles'),'utf8'),realm);
  realm.count=raw=>{if(typeof raw==='string'&&raw.includes('"data"'))parses.push(raw);};
  vm.runInNewContext('const parse=JSON.parse;JSON.parse=function(s){count(s);return parse(s);};',realm);
  const store=realm.MagiaOfflineProfiles.createStore(b),reader=store.startupReader(),first=reader.load('new');
  const keys=Array.from({length:parts},(_,i)=>'off3_new_a_'+i);
  const reset=()=>{attempts.length=parses.length=calls.length=0;};
  reset();return {b,store,first,keys,attempts,parses,calls,reset,select:()=>reader.select('new')};
}
test('canonical multipart recheck: compare every freshly read envelope without reparsing or sharing a profile',()=>{
  const x=partScope();x.first.profile.state.gameUser.userId='mutated';
  x.select();
  assert.deepEqual(x.attempts,[0,1]);assert.equal(x.parses.length,0);
  assert.deepEqual(x.calls.filter(k=>x.keys.includes(k)),x.keys);
  assert.equal(x.store.load('new').profile.state.gameUser.userId,'owner');
  for(const option of [{parts:1},{allow:false}]){
    const y=partScope(option);y.select();assert.deepEqual(y.attempts,[]);
    assert.equal(y.parses.length,y.keys.length);
  }
});
test('canonical multipart recheck: changed wire or repartition uses the same read, including corruption after a good prefix',()=>{
  for(const kind of ['spacing','boundary','malformed','missing','revision','wrong-key','shorter','longer','text']){
    const x=partScope(),data=x.b.data,[a,b]=x.keys,aa=JSON.parse(data[a]),bb=JSON.parse(data[b]);
    switch(kind){
      case 'spacing':data[b]=' '+data[b]+'\n';break;
      case 'boundary':bb.data=aa.data.slice(-1)+bb.data;aa.data=aa.data.slice(0,-1);data[a]=JSON.stringify(aa);data[b]=JSON.stringify(bb);break;
      case 'malformed':data[b]='{';break;
      case 'missing':delete data[b];break;
      case 'revision':bb.revision++;data[b]=JSON.stringify(bb);break;
      case 'wrong-key':bb.part=0;data[b]=JSON.stringify(bb);break;
      case 'shorter':bb.data=bb.data.slice(1);data[b]=JSON.stringify(bb);break;
      case 'longer':bb.data+=' ';data[b]=JSON.stringify(bb);break;
      case 'text':bb.data=bb.data.slice(0,-1)+'!';data[b]=JSON.stringify(bb);break;
    }
    if(kind==='spacing'||kind==='boundary'){
      x.select();assert.equal(x.parses.length,kind==='spacing'?1:2);
    }else{
      assert.throws(x.select,kind==='shorter'||kind==='longer'?/profile_size_mismatch/:kind==='revision'||kind==='wrong-key'||kind==='missing'?/incomplete_profile/:/./);
      assert.ok(!x.calls.some(k=>k.startsWith('set:')));
    }
    assert.deepEqual(x.calls.filter(k=>x.keys.includes(k)),x.keys,kind);
  }
});
test('canonical multipart recheck: save still sees changed parts before writing',()=>{
  const x=partScope();
  x.store.withReadScope(()=>{
    const snap=x.store.load('new');
    x.reset();
    const tail=x.keys[1];x.b.data[tail]=JSON.stringify({...JSON.parse(x.b.data[tail]),data:'!'});
    assert.throws(()=>x.store.save('new',snap.profile,snap.revision),/profile_size_mismatch/);
    assert.deepEqual(x.attempts,[0,1]);assert.equal(x.parses.length,1);
    assert.deepEqual(x.calls.filter(k=>x.keys.includes(k)),x.keys);
    assert.ok(!x.calls.some(k=>k.startsWith('set:')));
  });
});

test('save: valid same-revision replacement does not authorize a write from a stale snapshot',()=>{
  for (const opts of [{},{parts:1},{allow:false}]) {
    const x=partScope(opts);
    x.store.withReadScope(()=>{
      const snap=x.store.load('new'),k=x.keys.at(-1),prev=x.b.data[k];
      x.reset();
      x.b.data[k]=prev.replace('owner','other');
      assert.notEqual(x.b.data[k],prev);assert.equal(x.b.data[k].length,prev.length);
      const durable=JSON.stringify(x.b.data);
      assert.throws(()=>x.store.save('new',snap.profile,snap.revision),/stale_profile/);
      assert.deepEqual(x.calls.filter(n=>x.keys.includes(n)),x.keys);
      assert.equal(x.calls.filter(n=>n.startsWith('set:')).length,0);
      assert.equal(JSON.stringify(x.b.data),durable);
      assert.equal(x.store.load('new').profile.state.gameUser.userId,'other');
    });
  }
});
test('save: read-scope claim proof is invalidated on a same-size balance change from the same owner',()=>{
  const {b,store,calls}=frame({state:{gameUser:{userId:'owner',riche:51234}}});
  store.withReadScope(()=>{
    assert.equal(store.selected(),'new');
    const snap=store.load('new');snap.profile.state.gameUser.riche-=200;
    const k='off3_new_a_1',prev=b.data[k];b.data[k]=prev.replace('51234','91234');
    assert.notEqual(prev,b.data[k]);calls.length=0;
    assert.throws(()=>store.save('new',snap.profile,snap.revision),/stale_profile/);
    assert.equal(calls.some(s=>s.startsWith('set:')),false);
    assert.equal(store.load('new').profile.state.gameUser.riche,91234);
  });
});
test('save: reject a live bank switch before writing the now-active side, even without a cached scope',()=>{
  for(const when of ['before','reread','outside']){
    const {b,store,calls,key}=frame();
    const go=()=>{
      const snap=store.load('new'),get=b.get;
      for(const i of [0,1])b.data['off3_new_b_'+i]=b.data['off3_new_a_'+i].replace('owner','other');
      function change(){b.data[key]=JSON.stringify({...JSON.parse(b.data[key]),bank:'b'});}
      calls.length=0;
      if(when==='before')change();
      else {let heads=0;b.get=k=>{if(k===key&&++heads===2)change();return get(k);};}
      assert.throws(()=>store.save('new',snap.profile,snap.revision),/stale_profile/);
      assert.equal(calls.some(s=>s.startsWith('set:')),false,when);
      assert.equal(store.load('new').profile.state.gameUser.userId,'other');
    };
    if(when==='outside')go();else store.withReadScope(go);
  }
});
test('save: a missing bank at the second head read leaves both banks untouched',()=>{
  const {b,store,calls,key}=frame(),snap=store.load('new'),get=b.get;
  let heads=0;calls.length=0;
  b.get=k=>{
    if(k===key&&++heads===2){delete b.data[key];delete b.data.off3_new_a_0;delete b.data.off3_new_a_1;}
    return get(k);
  };
  assert.throws(()=>store.save('new',snap.profile,snap.revision),/stale_profile/);
  assert.equal(calls.some(s=>s.startsWith('set:')),false);
});
test('save: equivalent live envelopes, including repartition, remain writable; loads are not shared',()=>{
  for(const mode of ['whitespace','repartition','alternateEscape','unchanged']){
    const x=partScope(),[a,b]=x.keys;
    x.store.withReadScope(()=>{
      const first=x.store.load('new'),next=x.store.load('new');
      const p=JSON.parse(x.b.data[a]),q=JSON.parse(x.b.data[b]);
      if(mode==='whitespace')x.b.data[b]+='\n';
      if(mode==='repartition'){
        q.data=p.data.slice(-2)+q.data;p.data=p.data.slice(0,-2);
        x.b.data[a]=JSON.stringify(p);x.b.data[b]=JSON.stringify(q);
      }
      if(mode==='alternateEscape')x.b.data[b]=x.b.data[b].replace('owner','\\u006fwner');
      first.profile.state.gameUser.riche=12345;
      assert.equal(next.profile.state.gameUser.riche,undefined);
      x.reset();assert.equal(x.store.save('new',first.profile,7),8);
      assert.deepEqual(x.calls.filter(k=>x.keys.includes(k)),x.keys);
      assert.equal(x.store.load('new').profile.state.gameUser.riche,12345);
    });
  }
});

// Exercise the compact, one-shot post-publication reader independently of
// the production codec. The VM stub packs a large string as two envelopes;
// compiled Java tests cover the actual shape codec and its receipt.
function committedParts(run){
  const vm=require('node:vm'),fs=require('node:fs');
  const {b,calls}=frame(), encoded=[],attempts=[],observed=[];
  let dataOnly=true,decodes=0;
  const native=v=>{if(v.part!==undefined)encoded.push(v.part);return JSON.stringify(v);};
  native.dataOnly=()=>dataOnly;
  native.matches=(v,w)=>{attempts.push(v.part);return JSON.stringify(v)===w;};
  native.profilePartBytes=(s,o,n,revision,part)=>Buffer.byteLength(JSON.stringify({revision,part,data:s.substr(o,n)}));
  native.preparePackedProfile=p=>{const packed=JSON.stringify(p);return {packed,receipt:true,rawBytes:Buffer.byteLength(packed)+100};};
  native.decodeProfileValue=s=>{decodes++;return JSON.parse(s);};
  const realm={MagiaNativeProfileJSON:native};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/profiles'),'utf8'),realm);
  const store=realm.MagiaOfflineProfiles.createStore(b);
  store.withReadScope(()=>{
    let v=store.load('new');
    v.profile.state.label='quote:" newline:\n \\ 界 🌱 '+ 'z'.repeat(540000);
    assert.equal(store.save('new',v.profile,v.revision),8);
    const head='off3_new_head',keys=['off3_new_b_0','off3_new_b_1'];
    assert.equal(JSON.parse(b.data[head]).parts,2);
    assert.deepEqual(encoded,[0,1]);
    const prior=b.get;
    let transform=(k,s)=>s;
    b.get=k=>{observed.push(k);return transform(k,prior(k));};
    attempts.length=encoded.length=observed.length=calls.length=0;
    run({store,b,head,keys,calls,observed,attempts,encoded,decodes:()=>decodes,
      setPlain:x=>{dataOnly=x;},change:f=>{transform=f;}});
  });
}
test('committed multipart: verify actual envelopes once without a second serialized copy',()=>{
  committedParts(({store,observed,head,keys,attempts,encoded,decodes})=>{
    assert.equal(store.selected(),'new');
    assert.deepEqual(observed,['off3_selected',head,...keys]);
    assert.deepEqual(attempts,[0,1]);assert.deepEqual(encoded,[]);assert.equal(decodes(),0);
    store.selected();assert.equal(decodes(),1); // exact proof was consumed
  });
});
test('committed multipart: mismatching transient read is parsed in place; no second get or stale proof',()=>{
  for(const mode of ['re-escape','re-split','invalid','missing','truncated','part-number']){
    committedParts(({store,b,head,keys,observed,calls,decodes,change})=>{
      let seen=false;
      const first=JSON.parse(b.data[keys[0]]),last=JSON.parse(b.data[keys[1]]);
      change((k,s)=>{
        if(mode==='re-split'&&k===keys[0])return JSON.stringify({...first,data:first.data.slice(0,-2)});
        if(seen||k!==keys[1])return s;
        seen=true;
        if(mode==='re-escape')return s.replace('zz','z\\u007a');
        if(mode==='re-split')return JSON.stringify({...last,data:first.data.slice(-2)+last.data});
        if(mode==='invalid')return s.slice(0,-1);
        if(mode==='missing')return null;
        if(mode==='part-number')return JSON.stringify({...last,part:0});
        return JSON.stringify({...last,data:last.data.slice(0,-1)});
      });
      if(mode.startsWith('re-')){assert.equal(store.selected(),'new');assert.equal(decodes(),1);}
      else assert.throws(()=>store.selected(),mode==='truncated'?/profile_size_mismatch/:mode==='invalid'?/JSON|expected|syntax/i:mode==='missing'?/unreadable_namespace/:/incomplete_profile/);
      assert.deepEqual(observed,['off3_selected',head,...keys]);
      assert.ok(!calls.some(k=>k.startsWith('set:')));assert.ok(seen);
      // A successful semantic fallback is cached in this same scope; a
      // failed transient read must validate the intact disk from scratch.
      const old=decodes();observed.length=0;change((k,s)=>s);assert.equal(store.selected(),'new');
      assert.equal(decodes(),mode.startsWith('re-')?old:old+1);
      assert.deepEqual(observed,['off3_selected',head,...(mode.startsWith('re-')?[]:keys)]);
    });
  }
});
test('committed multipart: non-plain domain retains the original serializer fallback',()=>{
  committedParts(({store,setPlain,attempts,encoded,decodes})=>{
    setPlain(false);assert.equal(store.selected(),'new');
    assert.deepEqual(attempts,[]);assert.deepEqual(encoded,[0,1]);assert.equal(decodes(),0);
  });
});

function claimView(shopSelectionId='auto'){
  const c=F.catalog();
  c.shopSelectorCoverage={shops:[{shopId:7365,name:'unavailable'}]};
  const p={contentClock:clock(),state:{gameUser:{userId:'fixture'}},activityOverride:{
    version:2,mirrorSelectionId:'auto',specialSelectionId:'auto',ordinarySelectionId:'auto',shopSelectionId}};
  return {p,c};
}
function countShopChoices(f){
  const selector=require('../src/shop-selector'),real=selector.choices;
  const hits=[];selector.choices=c=>{hits.push(c);return real(c);};
  try{f(hits);}finally{selector.choices=real;}
}
test('cold receipt routes: do not enumerate shop options, never publish a partial launcher index',()=>{
  countShopChoices(hits=>{
    for(const path of ['/magica/api/patrol/end','/magica/api/userPiece/compose']){
      const {p,c}=claimView(),start=hits.length;
      const original=JSON.stringify([p,c]);
      const view=Override.scope(c,p,123,path,{});
      assert.equal(hits.length,start);
      assert.equal(view.activityOverrideScope.shopSelectionId,'auto');
      const launched=Override.compile(c);
      assert.equal(hits.length,start+1);
      assert.deepEqual(launched.axes.shop.map(r=>r.id),['auto','shop:7365']);
      assert.equal(launched.byId.shop['shop:7365'].selectable,false);
      assert.equal(Override.compile(c),launched);
      assert.deepEqual(Override.scope(c,p,123,path,{}),view);
      assert.deepEqual(Override.choices(p,c,123).shop,launched.axes.shop);
      assert.equal(hits.length,start+1);
      assert.equal(JSON.stringify([p,c]),original);
    }
  });
});
test('manual shop, withdrawn choice, other routes and unknown selections retain checks',()=>{
  countShopChoices(hits=>{
    for(const path of ['/magica/api/patrol/end','/magica/api/userPiece/compose','/magica/api/patrol/endAll',
      '/magica/api/page/PatrolTop','/magica/api/page/ShopTop','/magica/api/shop/buy','/magica/api/userPiece/composeX']){
      const target=['/magica/api/patrol/end','/magica/api/userPiece/compose'].includes(path);
      const {p,c}=claimView(target?'shop:7365':'auto'),start=hits.length;
      const v=Override.scope(c,p,123,path,{}).activityOverrideScope;
      assert.equal(hits.length,start+1);
      if(target){assert.equal(v.shopSelectionUnavailable,true);assert.equal(v.shopId,undefined);}
      p.activityOverride.shopSelectionId='shop:0';
      assert.throws(()=>Override.scope(c,p,123,path,{}),/invalid_shop_selection/);
    }
    for(const axis of ['mirror','special']){
      const {p,c}=claimView();p.activityOverride[axis+'SelectionId']='not-a-catalog-id';
      assert.throws(()=>Override.scope(c,p,123,'/magica/api/userPiece/compose',{}),/unknown_activity_override/);
    }
  });
});

// Native codec stand-in: count physical envelope reads separately from full
// graph decodes. A failed read must not be retried against different bytes.
function claimCommit(options,run){
  const vm=require('node:vm'),fs=require('node:fs');
  const {b,key,config,calls}=frame(),native=v=>JSON.stringify(v);
  let decoded=0;
  native.dataOnly=()=>true;
  native.matches=(v,s)=>JSON.stringify(v)===s;
  native.profilePartBytes=(s,o,n,revision,part)=>Buffer.byteLength(JSON.stringify({revision,part,data:s.substr(o,n)}));
  native.preparePackedProfile=p=>{
    const packed=JSON.stringify(p);
    return {packed,receipt:options.receipt!==false,rawBytes:Buffer.byteLength(packed)+100};
  };
  native.decodeProfileValue=s=>{decoded++;return JSON.parse(s);};
  const realm={MagiaNativeProfileJSON:native};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/profiles'),'utf8'),realm);
  const store=realm.MagiaOfflineProfiles.createStore(b);
  const ctrl=Override.createControl(b,store,F.catalog(),'new',0,true);
  const tail=(c=clock())=>store.loadClaimClock?store.loadClaimClock('new',c,ctrl.apply):ctrl.apply(store.load('new'));
  const ctx={store,tail,b,calls,key,config,count:()=>decoded};
  store.withReadScope(()=>{
    assert.equal(store.selected(),'new');
    assert.equal(store.checkStableClock('new',clock(),ctrl.apply,'before',options.track!==false),true);
    const v=store.load('new'),p=v.profile;
    p.state.label='z'.repeat(options.small?50:540000);
    if(options.edit)options.edit(p);
    if(options.fail){
      b.fail(key);
      assert.throws(()=>store.save('new',p,v.revision),/persistence_failed/);
    }else assert.equal(store.save('new',p,v.revision),8);
    const header=JSON.parse(b.data[key]);
    ctx.keys=Array.from({length:header.parts},(_,i)=>'off3_new_'+header.bank+'_'+i);
    if(!options.skip)assert.equal(store.selected(),'new');
    assert.equal(store.checkStableClock('new',clock(),ctrl.apply,'after'),false);
    decoded=calls.length=0;
    if(!options.nextScope)run(ctx,p);
  });
  if(options.nextScope)store.withReadScope(()=>run(ctx));
}
test('claim commit: final clock comparison rereads every byte and config without a second graph',()=>{
  claimCommit({},({store,tail,key,keys,calls,config,count},p)=>{
    assert.equal(keys.length,2);
    p.state.gameUser.userId='mutated';p.contentClock.anchor++;
    assert.equal(tail(),true);
    assert.deepEqual(calls,[key,...keys,config]);
    assert.equal(count(),0);
    const plain=store.load('new');
    assert.equal(plain.profile.state.gameUser.userId,'owner');
    assert.equal(plain.profile.contentClock.anchor,clock().anchor);
    assert.equal(count(),1);
  });
});
test('claim commit: a later scope, ordinary request, skipped footer or failed commit has no proof',()=>{
  for(const options of [{nextScope:true},{track:false},{skip:true},{fail:true},{receipt:false},{small:true}]){
    claimCommit(options,({tail})=>assert.equal(tail().revision,options.fail?7:8));
  }
  claimCommit({},({tail,store})=>{
    assert.equal(store.selected(),'new');
    assert.equal(tail().revision,8);
  });
  claimCommit({},({tail})=>assert.equal(tail({...clock(),anchor:1}).revision,8));
});
test('claim commit: final serialized owner, pending, epoch, history and clock must be proven',()=>{
  claimCommit({edit:p=>p.activityOverrideInitial=null},({tail,count})=>{
    assert.throws(()=>tail(),/invalid_activity_draft/);assert.equal(count(),1);
  });
  for(const edit of [
    p=>p.state.gameUser.userId='other',p=>p.localStorageEpoch='newkey',p=>p.contentClock.selectedAt++,
    p=>p.eventBranchState={},p=>p.activityOverride=null,
    p=>p.battleSession={},p=>p.scene0Session={},p=>p.historicalDayAdvance={},
    p=>p.ordinaryGacha={receipts:[{historyDetailsCleared:true}]},
    p=>Object.defineProperty(p.contentClock,'anchor',{enumerable:false})
  ])claimCommit({edit},({tail,count})=>{
    const live=tail();assert.equal(live.revision,8);assert.equal(count(),1);
  });
});
test('claim commit: a transient change after selected uses exactly that read, including equivalent encodings',()=>{
  for(const mode of ['owner','clock','head','escape','split','missing','damaged']){
    claimCommit({},({b,tail,count,key,keys,calls,config})=>{
      const get=b.get,[first,last]=keys,one=JSON.parse(b.data[first]),two=JSON.parse(b.data[last]);
      const transient={};
      if(mode==='owner')transient[first]=b.data[first].replace('owner','other');
      if(mode==='clock')transient[first]=b.data[first].replace(String(clock().anchor),String(clock().anchor+1));
      if(mode==='head')transient[key]=' '+b.data[key];
      if(mode==='escape')transient[last]=b.data[last].replace('zz','z\\u007a');
      if(mode==='split'){
        two.data=one.data.slice(-11)+two.data;one.data=one.data.slice(0,-11);
        transient[first]=JSON.stringify(one);transient[last]=JSON.stringify(two);
      }
      if(mode==='missing')transient[last]=null;
      if(mode==='damaged')transient[last]='{';
      b.get=k=>{const original=get(k);if(!Object.hasOwn(transient,k))return original;
        const changed=transient[k];delete transient[k];return changed;};
      if(mode==='missing'||mode==='damaged'){
        assert.throws(()=>tail(),mode==='missing'?/unreadable_namespace/:/JSON|syntax|expected/i);
        assert.deepEqual(calls,[key,...keys]);assert.equal(tail().revision,8);
      }else{
        const live=tail();
        assert.deepEqual(calls,[key,...keys,config]);assert.equal(count(),1);
        assert.equal(live.profile.state.gameUser.userId,mode==='owner'?'other':'owner');
        assert.equal(live.profile.contentClock.anchor,clock().anchor+(mode==='clock'?1:0));
      }
    });
  }
});
test('claim commit: activity authority is checked after reading the final part; errors consume proof',()=>{
  claimCommit({},({b,key,keys,calls,config,tail,count})=>{
    b.data[config]=JSON.stringify({version:2,profileId:'new',userId:'other',revision:1,epoch:''});
    assert.throws(()=>tail(),/invalid_activity_config_owner/);
    assert.deepEqual(calls,[key,...keys,config]);
    delete b.data[config];assert.equal(tail().revision,8);assert.equal(count(),1);
  });
});


// Simple fake codec to isolate byte ownership from native codec tests.
// A cold worker may lend text to the first synchronous read, never a graph.
function coldSelected(parts=2,enabled=true,extra={}) {
  const vm=require('node:vm'),fs=require('node:fs');
  const {b,calls,key}=frame(extra,parts),attempts=[],inputs=[];
  const native=v=>JSON.stringify(v);
  native.dataOnly=()=>true;
  native.matches=(v,w)=>{attempts.push(v.part);return JSON.stringify(v)===w;};
  native.decodeProfileValue=s=>{inputs.push(s);return JSON.parse(s);};
  const realm={MagiaNativeProfileJSON:native};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/profiles'),'utf8'),realm);
  const header=JSON.parse(b.data[key]);header.encoding='json-shapes-v1';b.data[key]=JSON.stringify(header);
  const keys=Array.from({length:parts},(_,i)=>'off3_new_a_'+i);
  const store=realm.MagiaOfflineProfiles.createStore(b),start=store.startupReader();
  if(enabled)b.firstBank={ready:true};
  const initial=start.load('new');
  start.select('new');
  assert.equal(inputs.length,1);
  attempts.length=calls.length=0;
  return {b,store,key,keys,initial,inputs,calls,attempts};
}
test('cold bank: recheck every envelope, re-decode and consume exactly once',()=>{
  const {b,store,key,keys,initial,inputs,calls,attempts}=coldSelected();
  initial.profile.state.gameUser.userId='startup mutation';
  initial.profile.contentClock.anchor=0;
  store.withReadScope(()=>{
    assert.equal(store.selected(),'new');
    assert.deepEqual(calls,['off3_selected',key,...keys]);
    assert.deepEqual(attempts,[0,1]);
    assert.equal(inputs.length,2);assert.equal(inputs[0],inputs[1]);
    assert.ok(!Object.hasOwn(b.firstBank,'proof'));
    const a=store.load('new').profile;
    assert.equal(a.state.gameUser.userId,'owner');assert.equal(a.contentClock.anchor,clock().anchor);
    a.state.gameUser.userId='caller';
    assert.equal(store.load('new').profile.state.gameUser.userId,'owner');
  });
  attempts.length=0;
  store.load('new');assert.deepEqual(attempts,[]);
});
test('cold bank: changed last part with equal length and revision takes precedence',()=>{
  const {b,store,key,keys,calls,attempts}=coldSelected();
  const before=b.data[keys[1]],after=before.replace('owner','other');
  assert.notEqual(before,after);assert.equal(before.length,after.length);b.data[keys[1]]=after;
  assert.equal(store.load('new').profile.state.gameUser.userId,'other');
  assert.deepEqual(attempts,[0,1]);assert.deepEqual(calls,[key,...keys]);
});
test('cold bank: first part delta, moved boundary and noncanonical envelopes use the actual read',()=>{
  for(const mode of ['delta','repartition','space']){
    const {b,store,key,keys,calls,inputs}=coldSelected();
    const [a,c]=keys.map(k=>JSON.parse(b.data[k]));
    if(mode==='delta')a.data=a.data.replace('"new"','"bad"');
    if(mode==='repartition'){c.data=a.data.slice(-1)+c.data;a.data=a.data.slice(0,-1);}
    b.data[keys[0]]=JSON.stringify(a);b.data[keys[1]]=(mode==='space'?'  ':'')+JSON.stringify(c);
    if(mode==='delta')assert.throws(()=>store.load('new'),/invalid_profile_kind/);
    else assert.equal(store.load('new').profile.state.gameUser.userId,'owner');
    assert.deepEqual(calls,[key,...keys]);assert.equal(inputs[1],a.data+c.data);
    assert.ok(!Object.hasOwn(b.firstBank,'proof'));
  }
});
test('cold bank: do not stitch over a one-shot bad envelope, stale head or invalid history',()=>{
  for(const issue of ['missing','bad','truncated','length','history','moved','stale']){
    const {b,store,key,keys,calls,attempts}=coldSelected();
    const prior=b.get;let inject=true;
    b.get=k=>{
      let x=prior(k);
      if(k===key&&issue==='history')x=x.replace('json-shapes-v1','json-shapes-v1+gacha-history-details-cleared-v1');
      if(k===key&&issue==='length'){const h=JSON.parse(x);h.bytes++;x=JSON.stringify(h);}
      if(k===key&&issue==='moved')x=x.replace('"bank":"a"','"bank":"b"');
      if(k===keys[1]&&inject){
        inject=false;
        if(issue==='missing')return null;
        if(issue==='bad')return '{';
        if(issue==='stale')return x.replace('"revision":7','"revision":6');
        if(issue==='truncated'){const v=JSON.parse(x);v.data=v.data.slice(0,-1);return JSON.stringify(v);}
      }
      return x;
    };
    assert.throws(()=>store.load('new'));
    assert.ok(!Object.hasOwn(b.firstBank,'proof'));
    assert.equal(calls.filter(k=>k===keys[1]).length,issue==='moved'?0:1);
    b.get=prior;attempts.length=0;
    assert.equal(store.load('new').profile.state.gameUser.userId,'owner');assert.deepEqual(attempts,[]);
  }
});
test('cold bank: no opt-in or single part stays on the ordinary decoder',()=>{
  for(const [n,enabled] of [[1,true],[2,false]]){
    const {b,store,attempts,inputs}=coldSelected(n,enabled);
    assert.equal(store.load('new').profile.kind,'new');
    assert.deepEqual(attempts,[]);assert.equal(inputs.length,2);
    assert.ok(!b.firstBank||!Object.hasOwn(b.firstBank,'proof'));
  }
});
test('cold bank: immediate save still detects a concurrent same-size slot change before staging',()=>{
  const {b,store,key,keys,calls}=coldSelected();
  store.withReadScope(()=>{
    assert.equal(store.selected(),'new');
    const working=store.load('new');
    working.profile.state.gameUser.userId='writer';
    b.data[keys[1]]=b.data[keys[1]].replace('owner','other');
    const old=b.data[key];
    assert.throws(()=>store.save('new',working.profile,working.revision),/stale_profile/);
    assert.equal(b.data[key],old);
    assert.equal(calls.filter(x=>x.startsWith('set:')).length,0);
  });
});
test('cold bank: live head revalidated between selected and materialized load',()=>{
  const {b,store,key}=coldSelected();
  store.withReadScope(()=>{
    assert.equal(store.selected(),'new');
    const h=JSON.parse(b.data[key]);h.revision++;b.data[key]=JSON.stringify(h);
    assert.throws(()=>store.load('new'),/stale_profile/);
  });
});

// A real startup migration can publish a different bank between load and
// select. Even though a later read would check the new head, retaining the old
// payload through that read needlessly keeps both banks alive.
function changingLaunch(mode){
  const vm=require('node:vm'),fs=require('node:fs'),{b,key}=frame();
  const codec=JSON.stringify.bind(JSON);
  codec.dataOnly=()=>true;
  codec.matches=(row,raw)=>JSON.stringify(row)===raw;
  codec.decodeProfileValue=text=>JSON.parse(text);
  const realm={MagiaNativeProfileJSON:codec};
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/profiles'),'utf8'),realm);
  b.firstBank={ready:true};
  const store=realm.MagiaOfflineProfiles.createStore(b),reader=store.startupReader();
  const h=JSON.parse(b.data[key]);
  if(mode!=='plain'){h.encoding='json-shapes-v1';b.data[key]=JSON.stringify(h);}
  const before=reader.load('new');
  const a='off3_new_a_0',c='off3_new_a_1';
  if(mode==='changed')b.data[c]=b.data[c].replace('owner','other');
  if(mode==='moved'){
    const x=JSON.parse(b.data[a]),y=JSON.parse(b.data[c]);
    y.data=x.data.slice(-1)+y.data;x.data=x.data.slice(0,-1);
    b.data[a]=JSON.stringify(x);b.data[c]=JSON.stringify(y);
  }
  if(mode==='switched'){
    h.revision++;h.bank='b';b.data[key]=JSON.stringify(h);
    [a,c].forEach((k,i)=>{
      const row=JSON.parse(b.data[k]);row.revision=h.revision;
      b.data['off3_new_b_'+i]=JSON.stringify(row);
    });
  }
  if(mode==='failed'){
    b.fail('off3_selected');assert.throws(()=>reader.select('new'),/persistence_failed/);
  }else reader.select('new');
  assert.equal(Object.hasOwn(b.firstBank,'proof'),mode==='same');
  before.profile.state.gameUser.userId='mutable startup';
  const now=store.load('new');
  assert.equal(now.revision,h.revision);
  assert.equal(now.profile.state.gameUser.userId,mode==='changed'?'other':'owner');
  assert.ok(!Object.hasOwn(b.firstBank,'proof'));
}
for(const action of ['same','switched','changed','moved','plain','failed']){
  test('cold bank eligibility at selection: '+action,()=>changingLaunch(action));
}
function infoFixture(extra,parts,enabled) {
  const x=coldSelected(parts,enabled,extra);
  const ctrl=Override.createControl(x.b,x.store,F.catalog(),'new',0,true);
  x.describe=()=>x.store.describe('new',ctrl.apply);
  return x;
}
function infoConfig(epoch='',userId='owner'){
  return JSON.stringify({version:2,profileId:'new',epoch,userId,revision:1,
    config:{version:2,mirrorSelectionId:'arena:free',specialSelectionId:'group:default'}});
}
test('cold info: only return verified scalars after the final part and live activity read',()=>{
  const {b,calls,inputs,attempts,key,keys,describe,initial,store}=infoFixture({localStorageEpoch:'k'});
  const ns='off3_activity_new_k';
  b.data[ns]=infoConfig('k');
  initial.profile.state.gameUser.userId='other';initial.profile.localStorageEpoch='other';
  initial.profile.kind='halfway';initial.revision++;
  const snapshot=JSON.stringify(b.data);
  assert.deepEqual({...describe()},{profileId:'new',kind:'new',revision:7});
  assert.deepEqual(calls,[key,...keys,ns]);assert.deepEqual(attempts,[0,1]);
  assert.equal(inputs.length,1);assert.ok(!Object.hasOwn(b.firstBank,'proof'));
  assert.equal(JSON.stringify(b.data),snapshot);
  assert.equal(store.load('new').profile.contentClock.anchor,clock().anchor);
  assert.equal(inputs.length,2);
  assert.equal(describe().kind,'new');assert.equal(inputs.length,3);
});
test('cold info: config errors on the final live read are not masked or reusable',()=>{
  for(const [value,reason] of [[infoConfig('k','other'),/invalid_activity_config_owner/],
    [infoConfig('wrong'),/invalid_activity_config_owner/],
    [infoConfig('k').replace('"revision":1','"revision":0'),/invalid_activity_config_owner/],
    [infoConfig('k').replace('arena:free','arena:missing'),/unknown_activity_override/]]){
    const {b,calls,inputs,key,keys,describe}=infoFixture({localStorageEpoch:'k'});
    const get=b.get,ns='off3_activity_new_k';
    b.get=k=>{const v=get(k);if(k===keys[1])b.data[ns]=value;return v;};
    assert.throws(describe,reason);
    assert.deepEqual(calls,[key,...keys,ns]);assert.equal(inputs.length,1);
    b.get=get;delete b.data[ns];
    assert.equal(describe().revision,7);assert.equal(inputs.length,2);
  }
});
test('cold info: embedded selections, pending data and non-eligible banks still decode',()=>{
  for(const extra of [{battleSession:{}},{scene0Session:{}},{eventBranchState:{x:{pending:true}}},
    {activityOverride:{version:1,selectionId:'off'}},{historicalDayAdvance:{}},
    {state:{gameUser:{}}},{localStorageEpoch:1}]){
    const x=infoFixture(extra);
    assert.equal(x.describe().kind,'new');assert.equal(x.inputs.length,2);
  }
  const bad=infoFixture({activityOverrideInitial:{}});
  assert.throws(bad.describe,/invalid_activity/);assert.equal(bad.inputs.length,2);
  for(const x of [infoFixture({},1),infoFixture({},2,false)]){
    assert.equal(x.describe().kind,'new');assert.equal(x.inputs.length,2);
  }
  const plain=frame();plain.b.firstBank={ready:true};
  const start=plain.store.startupReader();start.load('new');start.select('new');
  assert.equal(plain.store.describe('new',plain.ctrl.apply).revision,7);
  assert.ok(!Object.hasOwn(plain.b.firstBank,'proof'));
});
test('cold info: changed bytes, alternate splits and same-length replacements force live decoding',()=>{
  for(const mode of ['owner','kind','split','spaces','escape','epoch','head']){
    const {b,calls,keys,key,describe,inputs}=infoFixture({localStorageEpoch:'k'});
    const [a,z]=keys.map(k=>JSON.parse(b.data[k]));
    b.data.off3_activity_new_k=infoConfig('k');
    if(mode==='owner')z.data=z.data.replace('owner','other');
    if(mode==='kind')a.data=a.data.replace('"new"','"bad"');
    if(mode==='epoch')z.data=z.data.replace('"k"','"z"');
    if(mode==='split'){z.data=a.data.slice(-1)+z.data;a.data=a.data.slice(0,-1);}
    if(mode==='head')b.data[key]=JSON.stringify({...JSON.parse(b.data[key]),extra:1});
    b.data[keys[0]]=JSON.stringify(a);
    b.data[keys[1]]=(mode==='spaces'?' ':'')+JSON.stringify(z);
    if(mode==='escape')b.data[keys[1]]=b.data[keys[1]].replace('owner','\\u006fwner');
    if(mode==='owner')assert.throws(describe,/invalid_activity_config_owner/);
    else if(mode==='kind')assert.throws(describe,/invalid_profile_kind/);
    else assert.equal(describe().kind,'new');
    if(mode==='epoch')assert.equal(calls.at(-1),'off3_activity_new_z');
    assert.equal(inputs.length,2,mode);assert.equal(inputs[1],a.data+z.data);
    assert.deepEqual(calls.slice(0,3),[key,...keys]);assert.ok(!Object.hasOwn(b.firstBank,'proof'));
  }
});
test('cold info: one-shot loss, corruption or history mismatch cannot use startup metadata',()=>{
  for(const mode of ['loss','bad','size','stale','history']){
    const {b,calls,keys,key,describe,inputs}=infoFixture(),get=b.get;
    b.get=k=>{
      const raw=get(k);
      if(k===key&&mode==='history')return raw.replace('json-shapes-v1','json-shapes-v1+gacha-history-details-cleared-v1');
      if(k!==keys[1])return raw;
      if(mode==='loss')return null;
      if(mode==='bad')return '{';
      if(mode==='stale')return raw.replace('"revision":7','"revision":8');
      if(mode==='size'){const v=JSON.parse(raw);v.data=v.data.slice(1);return JSON.stringify(v);}
      return raw;
    };
    assert.throws(describe);assert.ok(!Object.hasOwn(b.firstBank,'proof'));
    assert.equal(calls.filter(k=>k===keys[1]).length,1);
    b.get=get;const n=inputs.length;
    assert.equal(describe().revision,7);assert.equal(inputs.length,n+1);
  }
});
