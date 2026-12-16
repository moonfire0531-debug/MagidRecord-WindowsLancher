/* SPDX-License-Identifier: GPL-3.0-only
 * Called by the offline document before loading the original game frontend.
 * The native picker provides profileId; only an explicit new-profile action
 * may create the seed. Existing and unreadable saves are never reset.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./profiles'),require('./session'),require('./offline-transport'));
  else root.MagiaOfflineBootstrap=factory(root.MagiaOfflineProfiles,root.MagiaOfflineSession,root.MagiaOfflineTransport);
}(this,function(Profiles,Session,Transport){
  'use strict';
  function start(root,options){
    if(!options)throw Error('missing_offline_options');
    if(root.__MAGIA_OFFLINE_SESSION__){
      if(root.__MAGIA_OFFLINE_SESSION__.profileId!==options.profileId)throw Error('profile_switch_requires_cold_start');
      return root.__MAGIA_OFFLINE_SESSION__;
    }
    // Validate the host before creating/selecting a profile. A failed launch
    // must not silently change the saved selection or mix online transports.
    Transport.validateHost(root);
    // Android owns the only mutable session. A page is just a synchronous API
    // client; losing/recreating it neither loses the server nor creates a writer.
    if(typeof root.CNOfflineHost.dispatch==='function'&&typeof root.CNOfflineHost.describe==='function'){
      var meta=JSON.parse(root.CNOfflineHost.describe());
      if(meta.status!==200)throw Error(meta.body.errorCode||'offline_service_not_ready');
      if(meta.body.profileId!==options.profileId)throw Error('offline_service_profile_mismatch');
      var proxy={dispatch:function(method,url,body){
        var host=root.CNOfflineHost,raw=typeof body==='string'?body:JSON.stringify(body||{});
        if(method==='GET'&&(url==='/magica/api/page/PatrolTop'||url.indexOf('/magica/api/page/PatrolTop?')===0)&&
            typeof host.patrolPage==='function'&&typeof host.patrolPart==='function'&&typeof host.releasePatrol==='function'){
          var reply=JSON.parse(host.patrolPage(url,raw)),t=reply&&reply.status===200&&reply.body&&reply.body.cnPatrolTransfer;
          if(!t)return reply;
          try{
            var total=reply.body.count,buf=[],part;
            if(typeof t!=='string'||!(total>=1&&total===Math.floor(total)&&total<=16384))throw Error('invalid_patrol_transfer');
            for(var i=0;i<total;i++){part=host.patrolPart(t,i);if(typeof part!=='string'||!part.length)throw Error('incomplete_patrol_transfer');buf.push(part);}
            return JSON.parse(buf.join(''));
          }finally{host.releasePatrol(t);}
        }
        // On these read-only selection pages the CN JSON parser replaces master
        // names/titles/messages by ID, before the page can check its source.
        // Capture just the original fields in the reviver, before localization.
        // No profile writes, no changes to the localized response fields.
        if(method==='GET' && /^\/magica\/api\/page\/EventAccomplishTop(?:\?|$)/.test(url)){
          return JSON.parse(host.dispatch(method,url,raw),function(key,value){
            if(key!==''||!value||value.status!==200||!value.body)return value;
            var p=value.body,c=p.offlineHistoricalAccomplish||p.offlineAccomplishSelection;
            if(!c||!Array.isArray(p.userSectionList)||
               !(c.schema==='historical-accomplish-native-display/v1'&&c.selectionOnly===true&&[1042,1085,1106].indexOf(c.eventId)>=0||
                 c.schema==='accomplish-selection-page/v1'&&c.eventId===1027&&c.readOnly===true))return value;
            var originals={};
            p.userSectionList.forEach(function(row){
              var s=row&&row.section;
              if(!s||s.eventId!==c.eventId||s.sectionId!==row.sectionId||typeof s.sectionId!=='number')return;
              var fields=originals[s.sectionId]={};
              if(s.charaName!==undefined)fields.n=s.charaName;
              if(s.title!==undefined)fields.t=s.title;
              if(s.message!==undefined)fields.m=s.message;
            });
            c.cnSelectionOriginals=originals;
            return value;
          });
        }
        return JSON.parse(host.dispatch(method,url,raw));
      }};
      var connected={profileId:meta.body.profileId,kind:meta.body.kind,revision:meta.body.revision,
        dispatch:proxy.dispatch,transport:Transport.install(root,{session:proxy}),backend:'application-service'};
      root.__MAGIA_OFFLINE_DOCUMENT__=true;root.__MAGIA_OFFLINE_SESSION__=connected;return connected;
    }
    // Thin Android bundles intentionally contain no page-owned service. A
    // missing native service must stop before touching local profile storage.
    if(!Profiles||!Session)throw Error('offline_application_service_required');
    if(!root.CNLocalState)throw Error('offline_storage_bridge_missing');
    var catalog=options.catalog,id=options.profileId,store=Profiles.createStore(root.CNLocalState);
    if(!catalog||!catalog.tables)throw Error('missing_offline_catalog');
    var saved=store.load(id);
    if(!saved){
      if(options.createNew!==true)throw Error('offline_profile_not_found');
      var initial=Profiles.createInitial(catalog,id,options.now);
      store.save(id,initial,0);saved=store.load(id);
    }
    saved=Profiles.upgradeUi(store,id,options.now);
    store.select(id);
    var catalogs={};catalogs[id]=catalog;
    var session=Session.create({store:store,catalogs:catalogs,now:options.clock});
    var transport=Transport.install(root,{session:session});
    root.__MAGIA_OFFLINE_DOCUMENT__=true;
    // This is not window.isLocal: that old frontend switch requests static JSON
    // snapshots and bypasses normal mutable API semantics.
    var result={profileId:id,kind:saved.profile.kind,revision:saved.revision,transport:transport,
      dispatch:session.dispatch,store:store};
    root.__MAGIA_OFFLINE_SESSION__=result;return result;
  }
  return {start:start};
}));
