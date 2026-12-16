/* SPDX-License-Identifier: GPL-3.0-only
 * Regular event 2039 only. MissionTop group 256; three independent chains
 * from the matching challenge definitions (not a rule for other hearts).
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./content-clock'));
  else root.MagiaOfflineGroupMissions=factory(root.MagiaOfflineContentClock);
}(this,function(clock){
  'use strict';
  var START='2024/07/16 15:10:00',END='2024/07/21 15:59:59',CLOSE='2024/07/29 14:59:59';
  var COIN='EVENT_GROUPBATTLE_2039_COIN',KEY='userLimitedChallengeList';
  var chains=[
    {first:203901,bean:'GROUP_BATTLE_BATTLE_COUNT',n:[1,3,6,9,12,15],before:'キモチ戦に',after:'回挑戦する',amount:70},
    {first:203907,bean:'GROUP_BATTLE_GP_GET',n:[25000,50000,75000,150000,250000,400000,500000,600000,800000,1000000,1150000,1250000,1350000,1500000],before:'累計GPを',after:'獲得する',amount:30},
    {first:203921,bean:'GROUP_BATTLE_MAX_DAMAGE',n:[50000,100000,150000,200000,250000,300000,400000,500000,750000,1000000,2500000,5000000],before:'1バトルで',after:'ダメージを与える',amount:30}
  ];
  function nat(n){return typeof n==='number'&&n>=0&&n<=9007199254740991&&n===Math.floor(n);}
  function owns(id){return nat(id)&&id>=203901&&id<=203932;}
  function copy(x){return JSON.parse(JSON.stringify(x));}
  function date(s){try{return clock.format(clock.parse(s))===s;}catch(e){return false;}}
  function check(ok){if(!ok)throw Error('invalid_heart_mission_ledger');}
  // A registered group can have three zero roots before joining, or no rows
  // after the last receipt. Never register it from a matching groupId alone.
  function view(p,c,now){
    var r=c.groupBattle,e=r&&r.event,scope=c.activityOverrideScope||{},s=p.state;
    if(!e||e.regularEventId!==2039||r.policy!=='indexed-group-battle-2039-local-v1'||
       !r.boss||r.boss.questBattleId!==4203901||!e.viewParameterMap||e.viewParameterMap.CHALLENGE_GROUP_ID!=='256'||
       !e.regularEventGroupBattle||e.regularEventGroupBattle.medalItemId!==COIN)return null;
    var item=c.tables&&c.tables.item&&c.tables.item[COIN],original=e.cnOfflineOriginalPeriod;
    if(!item||item.itemCode!==COIN)return null;
    if(e.cnOfflineForced===true){
      if(scope.specialSelectionId!=='group:2039'||scope.groupEventId!==2039||!original)return null;
    }else{
      if(scope.specialSelectionId&&scope.specialSelectionId!=='auto')return null;
      original=e;
    }
    var time=clock.format(clock.time(p,now));
    if(original.startAt!==START||original.endAt!==END||original.closeAt!==CLOSE||time<e.startAt||time>e.closeAt)return null;
    // Imported limited rows have their own provenance. Do not overlay, pay
    // again, or turn an unknown legacy clear into an entitlement.
    if((s[KEY]||[]).some(function(x){return x&&(owns(+x.challengeId)||x.challenge&&+x.challenge.groupId===256);}))return null;
    var uid=s.gameUser.userId,g=p.groupBattle&&p.groupBattle.eventId===2039?p.groupBattle:p.groupBattleStates&&p.groupBattleStates['2039'];
    if(g&&(g.formatVersion!==1||g.eventId!==2039||g.userId!==uid||!g.member||g.member.userId!==uid||
       g.member.regularEventId!==2039||g.member.groupId!=='offline-group-2039-'+uid))return null;
    return {time:time,uid:uid,g:g,item:item,start:e.startAt,end:e.endAt,close:e.closeAt};
  }
  function groups(p,c,now){
    var v=view(p,c,now);
    return v?[{id:256,regularEventId:2039,name:'キモチ戦特別編　幸福な魔女',shortName:'キモチ戦特別編＠幸福な魔女',
      sortKey:1,startAt:v.start,closeAt:v.close}]:[];
  }
  function definition(v,chain,i){
    var id=chain.first+i,n=chain.n[i],a=chain.amount;
    var d={id:id,groupId:256,bean:chain.bean,parameter:'2039',count:n,rewardCodes:'ITEM_'+COIN+'_'+a,
      startAt:v.start,endAt:v.close,displayName:chain.before+n+chain.after,pageLink:'#/RegularEventGroupBattleTop',sortKey:id-203890,
      rewardList:[{presentType:'ITEM',quantity:a,itemId:COIN,item:copy(v.item),originType:'OTHER',displayName:v.item.name,isNew:false}]};
    if(i)d.requiredChallengeId=id-1;
    return d;
  }
  // Only accepted, scored results carry an observation. No retroactive
  // derivation from remaining attempts, wallet, imported totals or star flags.
  function read(v){
    var a=v.g&&v.g.mission256;
    if(a===undefined||!v.g)return {version:1,owner:v.uid,battles:[],paid:{}};
    check(a&&a.version===1&&a.owner===v.uid&&Array.isArray(a.battles)&&a.paid&&typeof a.paid==='object'&&!Array.isArray(a.paid));
    var seen={},gp=0,damage=0,m=v.g.member;
    a.battles.forEach(function(b){
      check(b&&typeof b.id==='string'&&b.id&&!seen['#'+b.id]&&date(b.at)&&nat(b.gp)&&nat(b.damage));
      seen['#'+b.id]=true;gp+=b.gp;damage+=b.damage;
    });
    check(nat(gp)&&nat(damage)&&nat(m.totalBattleCount)&&nat(m.totalGp)&&nat(m.totalDamage)&&
      m.totalBattleCount>=a.battles.length&&m.totalGp>=gp&&m.totalDamage>=damage);
    Object.keys(a.paid).forEach(function(k){check(owns(+k)&&k===String(+k)&&date(a.paid[k]));});
    return a;
  }
  // Acknowledgements are permanent. Rewinding the content clock may hide
  // progress but must never replenish rewards. Unlock on clears, not claims.
  function project(v,a,includePaid){
    var score=[0,0,0],cleared={},out=[];
    a.battles.filter(function(b){return b.at<=v.time;}).sort(function(x,y){return x.at<y.at?-1:x.at>y.at?1:0;}).forEach(function(b){
      score[0]++;score[1]+=b.gp;score[2]=Math.max(score[2],b.damage);
      chains.forEach(function(t,j){
        for(var i=0;i<t.n.length&&score[j]>=t.n[i];i++)if(!cleared[t.first+i])cleared[t.first+i]=b.at;
      });
    });
    chains.forEach(function(t,j){
      for(var i=0;i<t.n.length;i++){
        var id=t.first+i,paid=a.paid[id],done=cleared[id];
        if(!paid||includePaid&&paid<=v.time&&done){
          var row={userId:v.uid,challengeId:id,challenge:definition(v,t,i),clearedCount:paid?0:score[j],count:0,update:false};
          if(done)row.clearedAt=done;
          if(paid)row.receivedAt=paid;
          out.push(row);
        }
        if(!done)break;
      }
    });
    return out;
  }
  function rows(p,c,now){
    var v=view(p,c,now);
    return v?project(v,read(v),false):[];
  }
  function begin(p,c,now){
    var a=p.battleSession;
    if(a.simulate||a.quest.questBattleId!==4203901)return;
    var v=view(p,c,now);
    if(v&&v.g&&v.time<=v.end)a.mission256Start=v.time;
  }
  function advance(p,c,now,a,gr,body){
    if(a.simulate||!a.mission256Start||gr.regularEventId!==2039||a.quest.questBattleId!==4203901)return;
    var v=view(p,c,now);
    if(!v||!v.g||v.time>v.end||!date(a.mission256Start)||v.time<a.mission256Start||a.mission256Start<v.start)return;
    check(gr.userId===v.uid&&gr.groupId===v.g.member.groupId&&gr.userQuestBattleResultId===a.id&&
      (gr.groupBattleStatus==='SUCCESSFUL'||gr.groupBattleStatus==='FAILED')&&nat(gr.gp)&&nat(gr.damage));
    var ledger=read(v),old={},delta=[];
    if(Object.keys(ledger.paid).length===32)return;
    check(!ledger.battles.some(function(b){return b.id===a.id;}));
    project(v,ledger,false).forEach(function(row){old[row.challengeId]=row;});
    ledger.battles.push({id:a.id,at:v.time,gp:gr.gp,damage:gr.damage});
    v.g.mission256=ledger;
    project(v,ledger,false).forEach(function(row){
      var prev=old[row.challengeId];
      if(!prev||!prev.clearedAt&&row.clearedAt){row.update=!!prev;delta.push(row);}
    });
    if(delta.length)body[KEY]=(body[KEY]||[]).concat(delta);
  }
  // The original top view merges the last battle result before a warm
  // mission refresh. Its old medal balance is not a receipt for later claims.
  // Send the current row, not the claim total: the player may have spent it.
  function paidWallet(p,c,now){
    var g=p.groupBattle;
    if(!g||g.eventId!==2039||!g.mission256)return null;
    var v=view(p,c,now);
    if(!v||v.g!==g||!Object.keys(read(v).paid).length)return null;
    var held=(p.state.userItemList||[]).filter(function(x){return x.itemId===COIN;}),row=held[0];
    if(held.length!==1||row.userId!==v.uid||!nat(row.quantity)||!nat(row.total))return null;
    return row;
  }
  function claim(p,c,now,id,all,hydrate){
    var v=view(p,c,now);
    if(!v)throw Error('limited_mission_not_in_period');
    if(!v.g||!v.g.mission256)throw Error('limited_mission_not_claimable');
    var a=read(v),available=project(v,a,true),body={resultCode:'success'};
    var chosen=available.filter(function(r){return (all||r.challengeId===id)&&!!r.clearedAt&&!r.receivedAt;});
    if(!chosen.length){
      var previous=all?a.lastBatch:[id];
      if(!Array.isArray(previous)||!previous.length)throw Error('limited_mission_not_claimable');
      body[KEY]=available.filter(function(r){return r.receivedAt&&previous.indexOf(r.challengeId)>=0;});
      if(body[KEY].length!==previous.length)throw Error('limited_mission_not_claimable');
      body[KEY].forEach(function(r){r.update=true;});
      return {profile:p,changed:false,body:body};
    }
    var items=p.state.userItemList.filter(function(x){return x.itemId===COIN;}),wallet=items[0];
    if(items.length!==1||wallet.userId!==v.uid||!nat(wallet.quantity)||!nat(wallet.total))throw Error('foreign_group_reward_inventory');
    var gain=0;
    chosen.forEach(function(row){gain+=row.challenge.rewardList[0].quantity;});
    check(nat(wallet.quantity+gain)&&nat(wallet.total+gain));
    wallet.quantity+=gain;wallet.total+=gain;
    if(all)a.lastBatch=chosen.map(function(r){return r.challengeId;});
    chosen.forEach(function(r){
      r.receivedAt=a.paid[r.challengeId]=v.time;r.clearedCount=0;r.update=true;
    });
    body[KEY]=chosen;body.userItemList=hydrate('userItemList',[wallet],c);
    return {profile:p,changed:true,body:body};
  }
  return {owns:owns,begin:begin,advance:advance,rows:rows,groups:groups,paidWallet:paidWallet,claim:claim};
}));
