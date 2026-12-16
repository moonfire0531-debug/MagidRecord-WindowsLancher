/* SPDX-License-Identifier: GPL-3.0-only
 * Offline card experience and currency rules. Reimplemented from held client
 * CardUtil formula evidence, not a guessed linear stat interpolation.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MagiaOfflineGrowth = factory();
}(this, function () {
  'use strict';
  var EXP = [0,110,250,430,660,950,1310,1750,2280,2910,3640,4470,5400,6430,7560,8790,
    10120,11550,13080,14710,16440,18270,20200,22230,24360,26590,28920,31350,33880,
    36510,39240,42070,45000,48030,51160,54390,57720,61150,64680,68310,72040,75870,
    79800,83830,87960,92190,96520,100950,105480,110110,114840,119670,124600,129630,
    134760,139990,145320,150750,156280,161910,167640,173470,179400,185430,191560,
    197790,204120,210550,217080,223710,230440,237270,244200,251230,258360,265590,
    272920,280350,287880,295510,303240,311070,319000,327030,335160,343390,351720,
    360150,368680,377310,386040,394870,403800,412830,421960,431190,440520,449950,459480,469110];
  var MAX = [0,40,50,60,80,100], CURVE = [0,200,220,240,260,300];
  var TYPES = {BALANCE:[1,1,1],ATTACK:[1.03,0.97,0.98],DEFENSE:[0.98,1.05,0.97],
    HP:[0.97,0.98,1.04],ATKDEF:[1.02,1.01,0.99],ATKHP:[1.01,0.99,1.02],DEFHP:[0.99,1.02,1.01]};
  function integer(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && Math.abs(n) <= 9007199254740991; }
  // User-approved local balance (2026-11-12), not recovered official odds.
  // Keep the original client outcome enums; no extra UI or save migration.
  function composeOutcome(random) {
    if (random === undefined) random = Math.random;
    if (typeof random !== 'function') throw Error('invalid_compose_random');
    var value = random();
    if (typeof value !== 'number' || !isFinite(value) || value < 0 || value >= 1)
      throw Error('invalid_compose_random');
    var type = value < 0.75 ? 1 : value < 0.95 ? 2 : 3;
    return {successType:type,composeEffect:[1,1.5,2][type-1]};
  }
  function rankOf(rank) { if (!/^RANK_[1-5]$/.test(rank)) throw Error('invalid_card_rank'); return Number(rank.slice(-1)); }
  function maxLevel(rank) { return MAX[rankOf(rank)]; }
  function stats(card, level) {
    var rank = rankOf(card.rank), growth = TYPES[card.growthType];
    if (!integer(level) || level < 1 || level > MAX[rank] || !growth) throw Error('invalid_stat_input');
    var coefficient = Math.floor((level - 1) * CURVE[rank] / (MAX[rank] - 1)) / 100;
    var result = {};
    ['attack','defense','hp'].forEach(function (key, index) {
      if (!integer(card[key]) || card[key] <= 0) throw Error('invalid_card_definition');
      result[key] = Math.floor(card[key] + card[key] * coefficient * growth[index]);
    });
    return result;
  }
  function gainExperience(userCard, card, gained) {
    var level=userCard.level, cap=maxLevel(card.rank), remainder=userCard.experience;
    if (userCard.cardId!==card.cardId || userCard.enabled!==true || !integer(level) || level<1 || level>cap ||
        !integer(remainder) || remainder<0 || (level<cap && remainder>=EXP[level]-EXP[level-1]) ||
        !integer(gained) || gained<0) throw Error('invalid_battle_experience');
    var total=EXP[level-1]+remainder+gained;
    if (!integer(total)) throw Error('experience_overflow');
    while (level<cap && total>=EXP[level]) level++;
    return {level:level,experience:level===cap?0:total-EXP[level-1],stats:stats(card,level)};
  }
  function plan(userCard, card, useItem, effect) {
    if (!userCard || userCard.enabled !== true || userCard.cardId !== card.cardId) throw Error('invalid_owned_card');
    var rank = rankOf(card.rank), cap = MAX[rank], level = userCard.level, experience = userCard.experience;
    if (!integer(level) || level < 1 || level > cap || !integer(experience) || experience < 0 ||
        (level < cap && experience >= EXP[level] - EXP[level-1])) throw Error('invalid_card_experience');
    if (level === cap) throw Error('already_max_level');
    if (!useItem || typeof useItem !== 'object' || Array.isArray(useItem) || !Object.keys(useItem).length) throw Error('invalid_compose_items');
    if ([1,1.5,2].indexOf(effect) < 0) throw Error('invalid_compose_effect');
    var gained = 0, cost = 0, items = {};
    Object.keys(useItem).forEach(function (id) {
      var match = /^COMPOSE_ITEM_(FIRE|WATER|TIMBER|LIGHT|DARK|ALL)(?:_(P|PP))?$/.exec(id), count = useItem[id];
      if (!match || !integer(count) || count <= 0) throw Error('invalid_compose_items');
      var size = match[2] === 'PP' ? 2 : match[2] === 'P' ? 1 : 0;
      var bonus = match[1] === card.attributeId || match[1] === 'ALL' ? 1.5 : 1;
      gained += [100,500,2500][size] * bonus * count;
      cost += ([5,50,400][size] + (level-1) * (size+1)) * rank * count;
      items[id] = count;
    });
    gained = Math.floor(gained * effect);
    var total = EXP[level-1] + experience + gained;
    if (!integer(total) || !integer(cost)) throw Error('compose_overflow');
    while (level < cap && total >= EXP[level]) level++;
    return {level:level,experience:level === cap ? 0 : total - EXP[level-1],stats:stats(card,level),
      cost:cost,gained:gained,items:items,composeEffect:effect};
  }
  function customization(card, definition) {
    if (!card || card.enabled!==true || card.cardId!==definition.cardId) throw Error('invalid_owned_card');
    var custom=definition.cardCustomize, bonus={ATTACK:0,DEFENSE:0,HP:0,ACCEL:0,BLAST:0,CHARGE:0}, slots=[];
    for(var i=1;i<=6;i++) {
      var flag=card['customized'+i];
      if(flag!==undefined && typeof flag!=='boolean')throw Error('invalid_customized_flag');
      var gift=custom && custom['giftId'+i];
      if(gift===undefined){if(flag)throw Error('customized_empty_slot');continue;}
      var code=custom['bonusCode'+i], value=custom['bonusNum'+i], count=custom['giftNum'+i];
      if(!integer(gift)||gift<=0||!integer(count)||count<=0||
          !Object.prototype.hasOwnProperty.call(bonus,code)||!integer(value)||value<0||value%10!==0)
        throw Error('invalid_customize_definition');
      slots.push({target:i,giftId:gift,quantity:count});
      if(flag)bonus[code]+=value;
    }
    return {bonus:bonus,slots:slots};
  }
  function customizePlan(card, definition, targets) {
    var data=customization(card,definition), seen={}, gifts={};
    if(!Array.isArray(targets)||!targets.length||targets.length>6)throw Error('invalid_customize_targets');
    targets.forEach(function(target){
      if(!integer(target)||target<1||target>6||seen[target])throw Error('invalid_customize_targets');
      seen[target]=true;
      var slot=data.slots.filter(function(s){return s.target===target;})[0];
      if(!slot)throw Error('customize_slot_unavailable');
      if(card['customized'+target])throw Error('customize_already_set');
      gifts[slot.giftId]=(gifts[slot.giftId]||0)+slot.quantity;
    });
    return {targets:targets.slice(),gifts:gifts,forceDelta:targets.length*200};
  }
  function evolvePlan(card, definition, chara, catalog) {
    var rules=catalog.battle && catalog.battle.awakening, data=customization(card,definition);
    if(!rules||rules.policy!=='indexed-customize-evolve-v1')throw Error('evolution_catalog_not_available');
    if(card.level!==maxLevel(definition.rank))throw Error('evolution_requires_max_level');
    if(!data.slots.length||data.slots.some(function(s){return !card['customized'+s.target];}))throw Error('evolution_materials_not_set');
    var chain=[chara.defaultCardId];
    for(var i=1;i<=5;i++)if(chara['evolutionCardId'+i])chain.push(chara['evolutionCardId'+i]);
    var at=chain.indexOf(card.cardId), next=chain[at+1];
    if(at<0)throw Error('invalid_character_card_chain');
    if(!next)throw Error('already_max_rarity');
    var master=catalog.tables.card[String(next)], blueprint=catalog.battle.players[String(next)];
    if(rules.nextCard[String(card.cardId)]!==next||!master||!blueprint)throw Error('evolution_data_not_available');
    if(master.charaNo!==definition.charaNo||rankOf(master.rank)!==rankOf(definition.rank)+1)throw Error('invalid_evolution_definition');
    var cost=rules.evolveCost[definition.rank];
    if(!integer(cost)||cost<=0)throw Error('invalid_evolution_cost');
    var result=stats(master,1);
    return {cardId:next,cost:cost,stats:result,giftIds:data.slots.map(function(s){return s.giftId;}),
      forceDelta:result.attack+result.defense+result.hp-card.attack-card.defense-card.hp-data.slots.length*200};
  }
  function limitBreakPlan(card, definition, chara, catalog, byItem) {
    var rules=catalog.battle && catalog.battle.limitBreak;
    if(!rules || rules.policy!=='indexed-limit-break-v1')throw Error('limit_break_catalog_not_available');
    if(!card || card.enabled!==true || card.cardId!==definition.cardId ||
        !chara || chara.charaId!==definition.charaNo || chara.userCardId!==card.id)throw Error('invalid_owned_card');
    if(!integer(card.revision)||card.revision<0||card.revision>3)throw Error('invalid_card_revision');
    if(card.revision===3)throw Error('already_max_revision');
    if(typeof byItem!=='boolean')throw Error('invalid_limit_break_mode');
    var cm=catalog.tables.chara[String(chara.charaId)];
    var first=cm && catalog.tables.card[String(cm.defaultCardId)];
    if(!first||first.charaNo!==chara.charaId)throw Error('missing_default_card_definition');
    rankOf(first.rank);
    var gems=rules.gemsByDefaultRank[first.rank], cost=rules.costByRevision[card.revision];
    if(!integer(gems)||gems<=0||!integer(cost)||cost<=0||rules.forcePerRevision!==500)
      throw Error('invalid_limit_break_rules');
    if(!integer(chara.lbItemNum)||chara.lbItemNum<0)throw Error('invalid_destiny_gems');
    if(!byItem && chara.lbItemNum<gems)throw Error('insufficient_destiny_gems');
    return {revision:card.revision+1,cost:cost,gems:byItem?0:gems,item:byItem?'LIMIT_BREAK_ALL':null,
      forceDelta:rules.forcePerRevision};
  }
  function episodeLevel(points, thresholds) {
    if(!integer(points)||points<0||!Array.isArray(thresholds)||thresholds.length!==5)throw Error('invalid_episode_points');
    var level=0;thresholds.forEach(function(p,i){if(!integer(p)||p<0||(i&&p<=thresholds[i-1]))throw Error('invalid_episode_thresholds');if(points>=p)level=i+1;});
    return level;
  }
  function episodePlan(card, definition, chara, useItem) {
    if(!card||card.enabled!==true||card.cardId!==definition.cardId||!chara||
        chara.charaId!==definition.charaNo||chara.userCardId!==card.id)throw Error('invalid_owned_card');
    // CardUtil's episode tab uses the album, not card EXP materials. The held
    // endpoint observations all use normal success; request multipliers have
    // no authority over this outcome.
    var level=episodeLevel(chara.bondsTotalPt,[0,1000,4000,14000,64000]);
    if(level===5)throw Error('already_max_episode');
    if(!useItem||typeof useItem!=='object'||Array.isArray(useItem)||
        Object.keys(useItem).length!==1||!Object.prototype.hasOwnProperty.call(useItem,'EPISODE_COMPOSE_PP'))throw Error('invalid_episode_items');
    var count=useItem.EPISODE_COMPOSE_PP,rank=rankOf(definition.rank);
    if(!integer(count)||count<=0)throw Error('invalid_episode_items');
    // Match the original selector: only enough albums to reach the cap can be
    // consumed. The final album's unused experience is discarded.
    if(count>Math.ceil((64000-chara.bondsTotalPt)/2500))throw Error('excess_episode_items');
    var points=Math.min(64000,chara.bondsTotalPt+2500*count);
    var freeStones=0;
    [14000,64000].forEach(function(threshold){if(chara.bondsTotalPt<threshold&&points>=threshold)freeStones+=5;});
    return {bondsTotalPt:points,cost:(400+(level-1)*12)*rank*count,
      count:count,composeEffect:1,freeStones:freeStones};
  }
  function magiaPlan(card,definition,chara,catalog) {
    var rules=catalog.battle&&catalog.battle.magiaGrowth;
    if(!rules||rules.policy!=='indexed-magia-growth-v1')throw Error('magia_growth_catalog_not_available');
    if(chara&&rules.unavailableCharacters&&rules.unavailableCharacters[String(chara.charaId)])throw Error('magia_materials_not_available');
    if(!card||card.enabled!==true||card.cardId!==definition.cardId||!chara||chara.charaId!==definition.charaNo||chara.userCardId!==card.id)throw Error('invalid_owned_card');
    var level=card.magiaLevel;
    if(!integer(level)||level<1||level>5)throw Error('invalid_magia_level');
    if(level===5)throw Error('already_max_magia');
    if(level>=episodeLevel(chara.bondsTotalPt,rules.episodeThresholds))throw Error('magia_episode_level_required');
    var master=catalog.tables.chara[String(chara.charaId)],prefix=['first','second','third','fourth'][level-1]+'MagiaGift',gifts={};
    if(!master)throw Error('missing_character_master');
    for(var i=1;i<=6;i++){
      var gid=master[prefix+'Id'+i],quantity=master[prefix+'Num'+i];if(gid===undefined&&quantity===undefined)continue;
      if(!integer(gid)||gid<=0||!integer(quantity)||quantity<=0)throw Error('invalid_magia_material_definition');
      gifts[gid]=(gifts[gid]||0)+quantity;
    }
    var cost=rules.costByLevel[String(level)];
    if(!Object.keys(gifts).length||!integer(cost)||cost<=0||rules.forcePerLevel!==300)throw Error('invalid_magia_growth_rule');
    return {magiaLevel:level+1,cost:cost,gifts:gifts,forceDelta:300};
  }
  // Original MemoriaUtil rank curves, in integer percent. Decimal JS
  // multiplication is one point low in 24 archived stat fields; integer
  // percent agrees with all 1,348 held userPiece/compose observations.
  var PIECE_CURVES = [
    [100,100,105,111,116,122,127,133,138,144,150,155,160,165,170,175,180,185,190,195,200,205,210,215,220,225,230,235,240,245,250],
    [100,100,103,107,110,114,117,121,125,128,132,135,139,142,146,150,155,160,165,170,175,180,185,190,195,200,205,210,215,220,225,230,235,240,245,250],
    [100,100,102,105,107,110,113,115,118,121,123,126,128,131,134,136,139,142,144,147,150,155,160,165,170,175,180,185,190,195,200,205,210,215,220,225,230,235,240,245,250],
    [100,100,101,103,105,106,108,110,112,113,115,117,118,120,122,124,125,127,129,131,132,134,136,137,139,141,143,144,146,148,150,155,160,165,170,175,180,185,190,195,200,205,210,215,220,225,230,235,240,245,250]
  ];
  var PIECE_EXP = [0,100,210,330,460,600,760,950,1180,1460,1800,2210,2690,3240,3860,4550,5310,6140,7040,8010,9050,10160,11340,12590,13910,15300,16760,18290,19890,21560,23300,25110,26990,28940,30960,33050,35210,37440,39740,42110,44550,47060,49640,52290,55010,57800,60660,63590,66590,69660];
  function pieceMaxLevel(rank, lbCount) {
    if (!/^RANK_[1-4]$/.test(rank) || !integer(lbCount) || lbCount<0 || lbCount>4)
      throw Error('invalid_piece_growth_state');
    return [10,15,20,30][Number(rank.slice(-1))-1]+lbCount*5;
  }
  function pieceStats(master, level, lbCount) {
    var cap=pieceMaxLevel(master.rank,lbCount);
    if(!integer(level)||level<1||level>cap)throw Error('invalid_piece_level');
    var rate=PIECE_CURVES[Number(master.rank.slice(-1))-1][level],result={};
    ['attack','defense','hp'].forEach(function(key){
      if(!integer(master[key])||master[key]<0||!integer(master[key]*rate))throw Error('invalid_piece_stat_master');
      result[key]=Math.floor(master[key]*rate/100);
    });
    return result;
  }
  function pieceState(piece, master) {
    if(!piece||!master||piece.pieceId!==master.pieceId)throw Error('invalid_owned_piece');
    var stats=pieceStats(master,piece.level,piece.lbCount),cap=pieceMaxLevel(master.rank,piece.lbCount);
    if(!integer(piece.experience)||piece.experience<0 ||
        (piece.level===cap ? piece.experience!==0 : piece.experience>=PIECE_EXP[piece.level]-PIECE_EXP[piece.level-1]))
      throw Error('invalid_piece_experience');
    ['attack','defense','hp'].forEach(function(key){if(piece[key]!==stats[key])throw Error('unverified_piece_stats');});
    return {stats:stats,skillId:piece.lbCount===4?master.skillId2:master.skillId,
      skill:piece.lbCount===4?master.pieceSkill2:master.pieceSkill};
  }
  function pieceExperience(level, remainder) {
    if(!integer(level)||level<1||level>50||!integer(remainder)||remainder<0)throw Error('invalid_piece_experience');
    var total=PIECE_EXP[level-1]+remainder;if(!integer(total))throw Error('piece_experience_overflow');return total;
  }
  function pieceGain(piece,master,gained,lbCount) {
    pieceState(piece,master);
    if(!integer(gained)||gained<0||!integer(lbCount)||lbCount<piece.lbCount)throw Error('invalid_piece_gain');
    var cap=pieceMaxLevel(master.rank,lbCount),level=piece.level,total=pieceExperience(level,piece.experience)+gained;
    if(!integer(total))throw Error('piece_experience_overflow');
    while(level<cap&&total>=PIECE_EXP[level])level++;
    return {level:level,experience:level===cap?0:total-PIECE_EXP[level-1],lbCount:lbCount,stats:pieceStats(master,level,lbCount)};
  }
  function pieceAnimationStatus(piece,master) {
    pieceState(piece,master);var cap=pieceMaxLevel(master.rank,piece.lbCount);
    return {rarity:Number(master.rank.slice(-1)),lbCount:piece.lbCount,level:piece.level,limitLevel:cap,
      gainedExp:piece.experience,limitExp:piece.level===cap?0:PIECE_EXP[piece.level]-PIECE_EXP[piece.level-1],
      hp:piece.hp,atk:piece.attack,def:piece.defense};
  }
  // Older mobile editors added a UUIDv4 card and used the character number
  // (not miniCharaNo) for its initial command visual, without adding the
  // base stats to totalForces. Do not recalculate arbitrary imported totals.
  function editorForceGap(p,c) {
    if(!p||p.kind!=='new'||!p.provenance||p.provenance.sourceKind!=='JP_gameUser_create'||
       p.battleSession||p.scene0Session||!c||!c.tables||!c.tables.card||!c.tables.chara)return 0;
    var s=p.state,owner=s.gameUser&&s.gameUser.userId,holder=s.userTotalForces;
    var chars=s.userCharaList,cards=s.userCardList;
    if(typeof owner!=='string'||!owner||!holder||holder.userId!==owner||
       !integer(holder.totalForces)||holder.totalForces<=0||!Array.isArray(chars)||!Array.isArray(cards)||
       chars.length<2||cards.length!==chars.length||
       !Array.isArray(s.userCharaEnhancementCellList)||s.userCharaEnhancementCellList.length||
       !Array.isArray(s.userCharaAtbEnhancementCellList)||s.userCharaAtbEnhancementCellList.length)return 0;
    function editorRow(ch) {
      return ch&&ch.commandVisualType==='CHARA'&&ch.commandVisualId===ch.charaId&&
        typeof ch.userCardId==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(ch.userCardId);
    }
    if(!chars.some(editorRow))return 0;
    var byId=Object.create(null),seen=Object.create(null),total=0,omitted=0,i,j;
    for(i=0;i<cards.length;i++){
      var card=cards[i];
      if(!card||card.userId!==owner||card.enabled!==true||typeof card.id!=='string'||!card.id||byId[card.id])return 0;
      byId[card.id]=card;
    }
    for(i=0;i<chars.length;i++){
      var ch=chars[i];
      if(!ch||ch.userId!==owner||!integer(ch.charaId)||seen[ch.charaId]||typeof ch.userCardId!=='string'||
         ch.offlineSpiritStats||ch.addendHp||ch.addendAttack||ch.addendDefense||ch.addendAccelBonus||
         ch.addendBlastBonus||ch.addendChargeBonus||ch.emotionSkillIds||
         !Array.isArray(ch.emotionSkillList)||ch.emotionSkillList.length)return 0;
      seen[ch.charaId]=true;
      var row=byId[ch.userCardId],def=row&&c.tables.card[row.cardId],master=c.tables.chara[ch.charaId];
      if(!master||!def||def.charaNo!==ch.charaId||master.defaultCardId!==row.cardId||
         !integer(row.revision)||row.revision<0||row.revision>3||
         !integer(row.magiaLevel)||row.magiaLevel<1||row.magiaLevel>5)return 0;
      var base;
      try{base=stats(def,row.level);customization(row,def);}catch(e){return 0;}
      if(base.attack!==row.attack||base.hp!==row.hp||base.defense!==row.defense)return 0;
      var amount=base.attack+base.defense+base.hp;
      total+=amount+500*row.revision+300*(row.magiaLevel-1);
      for(j=1;j<=6;j++)if(row['customized'+j]===true)total+=200;
      if(editorRow(ch)){
        if(!integer(def.miniCharaNo)||ch.commandVisualId===def.miniCharaNo||
           typeof row.createdAt!=='string'||!row.createdAt||row.createdAt!==ch.createdAt||
           row.displayCardId!==row.cardId||row.experience!==0||row.revision!==0||row.magiaLevel!==1)return 0;
        omitted+=amount;
      }
    }
    return integer(total)&&omitted>0&&total-holder.totalForces===omitted ? omitted : 0;
  }
  return {editorForceGap:editorForceGap,composeOutcome:composeOutcome,maxLevel:maxLevel,stats:stats,plan:plan,integer:integer,gainExperience:gainExperience,episodeLevel:episodeLevel,episodePlan:episodePlan,magiaPlan:magiaPlan,
    pieceMaxLevel:pieceMaxLevel,pieceStats:pieceStats,pieceState:pieceState,pieceExperience:pieceExperience,pieceGain:pieceGain,pieceAnimationStatus:pieceAnimationStatus,
    customization:customization,customizePlan:customizePlan,evolvePlan:evolvePlan,limitBreakPlan:limitBreakPlan};
}));
