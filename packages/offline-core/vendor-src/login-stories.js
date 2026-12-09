/* SPDX-License-Identifier: GPL-3.0-only
 * Original MyPage login-story protocol: dated unread queue -> regist -> native
 * playback -> optional skip. This is not a reward generator or a quest unlock.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./content-clock'));
  else root.MagiaOfflineLoginStories=factory(root.MagiaOfflineContentClock);
}(this,function(clock){
  'use strict';
  function clone(v) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (v && v.formatVersion === 1 && v.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(v);
    return JSON.parse(JSON.stringify(v));
  }
  function families(c){return c.loginStories&&c.loginStories.formatVersion===1?c.loginStories.campaigns:[];}
  function rows(p){
    var list=p.state.userQuestAdventureList||[],seen={};
    list.forEach(function(r){
      if(r.userId!==p.state.gameUser.userId)throw Error('foreign_story_progress');
      if(r.adventureId){if(seen[r.adventureId])throw Error('duplicate_story_record');seen[r.adventureId]=true;}
    });
    return list;
  }
  function read(list,id){var base=id.split('_')[0];return list.some(function(r){return r.adventureId===id||r.adventureId===base;});}
  function selected(f,p){
    if(f.selectionMode!=='archive-selection')return false;
    if(!p.contentClock)return false;
    var chosen=clock.validate(p.contentClock);
    return chosen.mode==='historical'&&clock.format(chosen.anchor).slice(0,10)===f.selectionDate;
  }
  function eligible(f,p,at){return f.selectionMode==='archive-selection'?selected(f,p):active(f,at);}
  function count(f,at){if(f.selectionMode==='archive-selection')return f.storyIds.length;if(f.releaseMode==='all')return at>=clock.parse(f.startAt)?f.storyIds.length:0;return Math.max(0,Math.min(f.storyIds.length,Math.floor((at-clock.parse(f.startAt))/86400000)+1));}
  function active(f,at){return clock.inPeriod(f,at);}
  function metadata(p,c,wall){
    var list=rows(p),at=clock.time(p,wall),out={campaignList:[],loginBonusCampaignList:[]};
    families(c).forEach(function(f){
      if(!eligible(f,p,at))return;
      if(f.selectionMode==='archive-selection'){
        // Exact original archive identity and sequence. The selected calendar
        // anchor is a persistent playback choice, not a fabricated old period.
        var archive={id:f.campaignId,campaignType:'LOGIN_BONUS',title:f.title,shortTitle:f.title,archive:true,priority:1,parameterMap:[]};
        out.campaignList.push(clone(archive));
        var unread=f.storyIds.filter(function(id){return !read(list,id);});
        if(unread.length)out.loginBonusCampaignList.push({campaignId:f.campaignId,campaign:archive,storyIds:unread.join(',')});
        return;
      }
      var variants=(f.phases||[]).filter(function(q){return clock.inPeriod(q.campaign,at);});
      var q=clone(variants[0]||f.template),available=f.storyIds.slice(0,count(f,at));
      // Some early daily metadata predates the surviving capture. Use the
      // original final/archive identity rather than inventing a daily ID.
      if(!variants.length){q.campaign.startAt=f.startAt;q.campaign.endAt=f.endAt;}
      q.campaign.title=f.title;q.campaign.shortTitle=f.title;
      q.campaign.archive=at>=clock.parse(f.archiveAt);
      out.campaignList.push(clone(q.campaign));
      var pending=available.filter(function(id){return !read(list,id);});
      if(pending.length){q.storyIds=pending.join(',');out.loginBonusCampaignList.push(q);}
    });
    out.loginBonusCampaignList.forEach(function(q){q.offlineLoginAdvance=1;});
    return out;
  }
  function archiveVisible(c,id,at){
    var f=families(c).filter(function(x){return x.campaignId===id;})[0];
    return !f||f.selectionMode==='archive-selection'||at>=clock.parse(f.archiveAt);
  }
  function register(saved,c,params,skipped,wall,owned){
    var f=families(c).filter(function(x){return x.storyIds.indexOf(params.adventureId)>=0;})[0];
    if(!f)return null;
    var p=owned===true?saved.profile:clone(saved.profile),list=rows(p),at=clock.time(p,wall),id=params.adventureId;
    var existing=list.filter(function(r){return r.adventureId===id;})[0];
    if(!read(list,id)&&(!eligible(f,p,at)||f.storyIds.indexOf(id)>=count(f,at)))throw Error('login_story_not_available');
    if(skipped&&!read(list,id))throw Error('login_story_not_registered');
    if(existing&&existing.skipped===skipped)return {profile:p,changed:false,body:{resultCode:'success',userQuestAdventureList:[clone(existing)]}};
    if(!existing){existing={userId:p.state.gameUser.userId,adventureId:id,createdAt:clock.format(wall)};list.push(existing);}
    existing.skipped=skipped;p.state.userQuestAdventureList=list;
    return {profile:p,changed:true,body:{resultCode:'success',userQuestAdventureList:[clone(existing)]}};
  }
  function advance(saved,c,params,wall){
    var prev=params.offlinePreviousLoginSkip,next=params.adventureId;
    function reject(){throw Error('invalid_login_story_transition');}
    if(saved.profile.battleSession||saved.profile.scene0Session||typeof prev!=='string'||typeof next!=='string'||prev===next||Object.keys(params).some(function(k){return k!=='adventureId'&&k!=='offlinePreviousLoginSkip'&&k!=='timeStamp';}))return reject();
    var fs=families(c).filter(function(f){return f.storyIds.indexOf(prev)>=0&&f.storyIds.indexOf(next)>=0;});
    if(fs.length!==1)return reject();var f=fs[0],at=clock.time(saved.profile,wall),i=f.storyIds.indexOf(prev),j=f.storyIds.indexOf(next);
    if(!eligible(f,saved.profile,at)||j<=i||j>=count(f,at))return reject();
    var list=rows(saved.profile),a=null,b=null;list.forEach(function(r){if(r.adventureId===prev)a=r;else if(r.adventureId===next)b=r;});
    if(!a||f.storyIds.slice(i+1,j).some(function(k){return !read(list,k);}))return reject();
    if(b){
      if(a.skipped!==true||b.skipped!==false)return reject();
      return {profile:saved.profile,changed:false,body:{resultCode:'success',userQuestAdventureList:[clone(a),clone(b)]}};
    }
    if(read(list,next))return reject();
    var first=register(saved,c,{adventureId:prev},true,wall,true);
    var second=register({profile:first.profile},c,{adventureId:next},false,wall,true);
    return {profile:second.profile,changed:true,body:{resultCode:'success',userQuestAdventureList:first.body.userQuestAdventureList.concat(second.body.userQuestAdventureList)}};
  }
  return {advance:advance,metadata:metadata,archiveVisible:archiveVisible,register:register};
}));
