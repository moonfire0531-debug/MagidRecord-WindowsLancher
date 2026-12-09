/* SPDX-License-Identifier: GPL-3.0-only
 * Two-stage lottery from archived published rarity and per-item rate tables.
 * Displayed decimal rates are relative weights within their rarity bucket;
 * they do not prove the server's hidden full-precision distribution.
 * This pure module never charges currency or mutates a player's inventory.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineGachaOdds=factory();
}(this,function(){
  'use strict';
  var OWN=Object.prototype.hasOwnProperty,MAX=9007199254740991;
  function check(ok,code){if(!ok)throw Error(code);}
  function integer(n){return typeof n==='number'&&isFinite(n)&&Math.floor(n)===n&&n>=0&&n<=MAX;}
  function clone(x){return JSON.parse(JSON.stringify(x));}
  function key(result){
    check(result&&(result.type==='CARD'||result.type==='PIECE'),'unsupported_lottery_reward');
    check(/^RANK_[1-5]$/.test(result.rarity),'invalid_lottery_rarity');
    var id=result.type==='CARD'?result.cardId:result.pieceId;
    check(integer(id)&&id>0,'invalid_lottery_reward_id');
    return result.type+':'+id;
  }
  function bucket(result){key(result);return result.type+'_'+result.rarity.slice(-1);}
  function weight(value){
    check(typeof value==='string'&&/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,9})?$/.test(value),'invalid_lottery_decimal');
    var parts=value.split('.'),n=Number(parts[0])*1000000000+Number(((parts[1]||'')+'000000000').slice(0,9));
    check(integer(n),'lottery_weight_overflow');return n;
  }
  function compile(table){
    check(table&&table.lotteryMap&&typeof table.lotteryMap==='object'&&!Array.isArray(table.lotteryMap),'missing_lottery_map');
    var groups={},seen={},total=0;
    Object.keys(table.lotteryMap).sort().forEach(function(k){
      var n=table.lotteryMap[k];check(/^(CARD|PIECE)_[1-5]$/.test(k)&&integer(n),'invalid_lottery_bucket');
      total+=n;check(integer(total),'lottery_weight_overflow');
      groups[k]={name:k,weight:n,total:0,items:[]};
    });
    check(total>0,'empty_lottery');
    ['cardProbabilityList','pieceProbabilityList'].forEach(function(name){
      var list=table[name];check(Array.isArray(list),'missing_lottery_item_list');
      list.forEach(function(row){
        var result=row.gachaResult,k=key(result),b=bucket(result),w=weight(row.probability);
        check((name==='cardProbabilityList')===(result.type==='CARD'),'lottery_list_type_mismatch');
        check(!OWN.call(seen,k),'duplicate_lottery_reward');seen[k]=true;
        // Guarantee tables legitimately retain zero-rate rows of other rarities.
        if(!w)return;
        check(OWN.call(groups,b)&&groups[b].weight>0,'positive_reward_in_zero_bucket');
        var g=groups[b];g.total+=w;check(integer(g.total),'lottery_weight_overflow');
        var clean=clone(result);delete clean.isNew;
        g.items.push({key:k,weight:w,result:clean});
      });
    });
    var out=[];
    Object.keys(groups).sort().forEach(function(k){var g=groups[k];if(!g.weight)return;
      check(g.total>0,'missing_positive_lottery_bucket_'+k);g.items.sort(function(a,b){return a.key<b.key?-1:a.key>b.key?1:0;});out.push(g);
    });
    return {formatVersion:1,total:total,groups:out,displayName:table.displayName||''};
  }
  function randomUnit(random){var n=random();check(typeof n==='number'&&isFinite(n)&&n>=0&&n<1,'invalid_lottery_random');return n;}
  function pick(items,total,u){
    var point=u*total,sum=0;
    for(var i=0;i<items.length;i++){sum+=items[i].weight;if(point<sum)return items[i];}
    // IEEE rounding can put the greatest representable unit value at total.
    return items[items.length-1];
  }
  function sample(compiled,random){
    check(compiled&&compiled.formatVersion===1&&compiled.groups.length>0,'invalid_compiled_lottery');
    check(typeof random==='function','missing_lottery_random');
    var group=pick(compiled.groups,compiled.total,randomUnit(random));
    return clone(pick(group.items,group.total,randomUnit(random)).result);
  }
  function batch(tables,rule,state,count,random){
    // The caller must supply an evidence-backed policy, not infer ten-draw
    // guarantee ordering or a pity threshold from names or one observation.
    var noPity=!!(rule&&rule.policy==='source-ten-slots-without-pity-v1');
    check(rule&&(rule.policy==='explicit-slot-guarantees-v1'||noPity),'missing_lottery_policy');
    check(integer(count)&&(count===1||count===10),'invalid_lottery_count');
    check(state&&integer(state.sinceTop),'invalid_lottery_pity');
    if(noPity)check(rule.pityAt===null&&rule.pityTable===null,'unexpected_lottery_pity');
    else check(integer(rule.pityAt)&&rule.pityAt>0&&state.sinceTop<rule.pityAt,'invalid_lottery_pity');
    check(Array.isArray(rule.tenSlots)&&rule.tenSlots.length===10,'invalid_lottery_slots');
    check(tables&&typeof tables==='object'&&!Array.isArray(tables),'missing_lottery_tables');
    var required=(noPity?[rule.singleTable]:[rule.singleTable,rule.pityTable]).concat(rule.tenSlots),compiled=Object.create(null);
    required.forEach(function(k){check(typeof k==='string'&&OWN.call(tables,k),'missing_lottery_table');if(!OWN.call(compiled,k))compiled[k]=compile(tables[k]);});
    if(!noPity)check(compiled[rule.pityTable].groups.every(function(g){return g.name==='CARD_4';}),'invalid_top_guarantee');
    var since=state.sinceTop,results=[],used=[];
    for(var i=0;i<count;i++){
      var id=!noPity&&since+1>=rule.pityAt?rule.pityTable:(count===1?rule.singleTable:rule.tenSlots[i]);
      var result=sample(compiled[id],random);results.push(result);used.push(id);
      since=noPity||result.type==='CARD'&&result.rarity==='RANK_4'?0:since+1;
    }
    return {results:results,tablesUsed:used,sinceTop:since};
  }
  return {compile:compile,sample:sample,batch:batch,weight:weight};
}));
