/* SPDX-License-Identifier: GPL-3.0-only
 * Offline-document transport. Install before jquery/RequireJS/base.js, and
 * only after the native host has attached its local-only resource interceptor.
 * APIs never fall through to the original XHR/fetch, including unknown routes.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaOfflineTransport=factory();
}(this,function(){
  'use strict';
  function validateHost(root){
    if(!root.CNOfflineHost||root.CNOfflineHost.active()!==true)throw Error('offline_native_host_not_ready');
    if(root.__MAGIACN_LOCAL_STATE__||root.__MAGIALOCAL_DECK_PILOT__)throw Error('online_overlay_already_installed');
    if(typeof root.XMLHttpRequest!=='function'||typeof root.URL!=='function'||!root.location||
       typeof root.setTimeout!=='function'||typeof root.clearTimeout!=='function')throw Error('offline_browser_environment_incomplete');
    new root.URL(root.location.href);
  }
  function install(root,options){
    if(root.__MAGIA_OFFLINE_TRANSPORT__)return root.__MAGIA_OFFLINE_TRANSPORT__;
    validateHost(root);
    if(!options||!options.session||typeof options.session.dispatch!=='function')throw Error('missing_offline_session');
    var NativeXHR=root.XMLHttpRequest, nativeFetch=root.fetch, stats={api:0,static:0,blocked:0};
    var origin=new root.URL(root.location.href).origin;
    var drawNonce=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),drawSequence=0,patrolGeneration=null;
    function route(url,method){
      var parsed;
      try{parsed=new root.URL(String(url),root.location.href);}catch(e){return {kind:'blocked',path:'invalid_url'};}
      if(!/^https?:$/.test(parsed.protocol)||parsed.username||parsed.password)return {kind:'blocked',path:parsed.pathname};
      // The original QuestUtil starts this non-/magica API after TU997.
      // Resolve only the exact same-origin friend search locally; never send it.
      if(parsed.origin===origin&&method==='POST'&&parsed.pathname==='/search/friend_search/_search')
        return {kind:'api',path:parsed.pathname,url:parsed.href};
      if(parsed.pathname.indexOf('/magica/api/')===0)return {kind:'api',path:parsed.pathname+parsed.search,url:parsed.href};
      if(parsed.origin===origin&&parsed.pathname.indexOf('/magica/')===0&&/^(GET|HEAD)$/.test(method))
        return {kind:'static',url:parsed.href,path:parsed.pathname};
      return {kind:'blocked',path:parsed.pathname};
    }
    function answer(info,method,body){
      if(info.kind==='api'){
        stats.api++;
        try{
          if(method==='POST'&&(info.path==='/magica/api/gacha/draw'||/^\/magica\/api\/campaign\/boxGacha\/(fullDraw|maxDraw|reset)$/.test(info.path))){
            var input=typeof body==='string'?JSON.parse(body):JSON.parse(JSON.stringify(body));
            if(input.gachaScheduleId!==98&&!input._offlineDrawId)input._offlineDrawId=drawNonce+'-'+(++drawSequence);
            body=typeof body==='string'?JSON.stringify(input):input;
          }
          if(method==='POST'&&/^\/magica\/api\/patrol\/(start|startAll|endAll)$/.test(info.path)){
            var patrolInput=typeof body==='string'?JSON.parse(body):JSON.parse(JSON.stringify(body));
            if(patrolInput._offlinePatrolFrom===undefined){
              if(patrolGeneration===null){
                var patrolRead=options.session.dispatch('GET','/magica/api/page/PatrolTop',{value:[]});
                if(patrolRead.status!==200)return patrolRead;
                patrolGeneration=patrolRead.body.offlinePatrolGeneration;
              }
              patrolInput._offlinePatrolFrom=patrolGeneration;
            }
            body=typeof body==='string'?JSON.stringify(patrolInput):patrolInput;
          }
          var reply=options.session.dispatch(method,info.path,body);
          if(reply.status===200&&typeof reply.body.offlinePatrolGeneration==='number')patrolGeneration=reply.body.offlinePatrolGeneration;
          return reply;
        }
        catch(e){return {status:500,body:{resultCode:'error',errorCode:'offline_dispatch_failed',title:'离线操作失败',errorTxt:'离线请求处理异常'}};}
      }
      stats.blocked++;
      return {status:403,body:{resultCode:'error',errorCode:'offline_network_blocked',title:'离线模式',errorTxt:'此请求没有本地处理路径'}};
    }
    function event(type){
      if(typeof root.Event==='function')return new root.Event(type);
      var e=root.document.createEvent('Event');e.initEvent(type,false,false);return e;
    }
    function XHR(){
      var xhr=new NativeXHR(),old={},info=null,method='',async=true,sent=false,generation=0,timer=null;
      var state=0,status=0,text='',responseURL='',result=null,type='',headers={};
      var fields=['readyState','status','statusText','responseText','response','responseURL','responseType'];
      ['open','send','abort','setRequestHeader','getResponseHeader','getAllResponseHeaders','overrideMimeType'].forEach(function(k){old[k]=xhr[k];});
      function notify(kind){xhr.dispatchEvent(event(kind));}
      function clear(){if(timer!==null)root.clearTimeout(timer);timer=null;}
      function isLocal(){return info&&info.kind!=='static';}
      function localFields(){
        var values={readyState:function(){return state;},status:function(){return status;},
          statusText:function(){return status===200?'OK':status?'Offline Error':'';},
          responseURL:function(){return responseURL;},
          responseText:function(){if(type!==''&&type!=='text')throw Error('InvalidStateError');return text;},
          response:function(){return type==='json'?result:text;},responseType:function(){return type;}};
        fields.forEach(function(k){var descriptor={configurable:true,enumerable:true,get:values[k]};
          if(k==='responseType')descriptor.set=function(v){
            if(sent)throw Error('InvalidStateError');
            if(['','text','json'].indexOf(String(v))<0)throw Error('offline_api_response_type_not_supported');
            type=String(v);
          };
          Object.defineProperty(xhr,k,descriptor);
        });
      }
      xhr.open=function(m,url,a){
        // Cancel an earlier native static request before exposing local fields.
        // Otherwise its late completion can overwrite/emit events for this API.
        if(info&&info.kind==='static'&&xhr.readyState!==0&&xhr.readyState!==4)old.abort.call(xhr);
        clear();generation++;sent=false;state=0;status=0;text='';result=null;type='';headers={};
        fields.forEach(function(k){if(Object.prototype.hasOwnProperty.call(xhr,k))delete xhr[k];});
        method=String(m).toUpperCase();async=a!==false;info=route(url,method);
        if(info.kind==='static')return old.open.apply(xhr,arguments);
        localFields();state=1;responseURL=info.url||String(url);notify('readystatechange');
      };
      xhr.setRequestHeader=function(name,value){
        if(!isLocal())return old.setRequestHeader.apply(xhr,arguments);
        if(state!==1||sent)throw Error('InvalidStateError');headers[String(name).toLowerCase()]=String(value);
      };
      xhr.getResponseHeader=function(name){
        if(!isLocal())return old.getResponseHeader.apply(xhr,arguments);
        if(state<2)return null;
        return String(name).toLowerCase()==='content-type'?'application/json; charset=utf-8':null;
      };
      xhr.getAllResponseHeaders=function(){
        if(!isLocal())return old.getAllResponseHeaders.apply(xhr,arguments);
        return state>=2?'content-type: application/json; charset=utf-8\r\n':'';
      };
      xhr.overrideMimeType=function(){if(!isLocal())return old.overrideMimeType.apply(xhr,arguments);};
      xhr.send=function(body){
        if(!info||sent)throw Error('InvalidStateError');
        if(info.kind==='static'){sent=true;stats.static++;return old.send.apply(xhr,arguments);}
        if(state!==1)throw Error('InvalidStateError');sent=true;
        var current=generation;
        function complete(){
          timer=null;if(current!==generation)return;
          var response=answer(info,method,body);status=response.status;result=response.body;text=JSON.stringify(result);
          for(var next=2;next<=4;next++){
            if(current!==generation)return;state=next;notify('readystatechange');
          }
          if(current!==generation)return;sent=false;notify('load');
          if(current===generation)notify('loadend');
        }
        notify('loadstart');
        if(current!==generation)return;
        if(async)timer=root.setTimeout(complete,0);else complete();
      };
      xhr.abort=function(){
        if(!isLocal()){clear();generation++;sent=false;return old.abort.apply(xhr,arguments);}
        var pending=sent;clear();generation++;sent=false;status=0;text='';result=null;
        if(pending){state=4;notify('readystatechange');notify('abort');notify('loadend');}
        state=0;
      };
      return xhr;
    }
    XHR.prototype=NativeXHR.prototype;
    ['UNSENT','OPENED','HEADERS_RECEIVED','LOADING','DONE'].forEach(function(k,i){XHR[k]=i;});
    root.XMLHttpRequest=XHR;
    if(typeof nativeFetch==='function')root.fetch=function(input,init){
      init=init||{};var isRequest=typeof input==='object'&&input!==null&&typeof input.url==='string';
      var method=String(init.method||(isRequest&&input.method)||'GET').toUpperCase();
      var info=route(isRequest?input.url:input,method),signal=init.signal||(isRequest&&input.signal);
      if(signal&&signal.aborted)return root.Promise.reject(Error('AbortError'));
      if(info.kind==='static'){stats.static++;return nativeFetch.apply(root,arguments);}
      var body=init.body;
      var read=body!==undefined||!isRequest?root.Promise.resolve(body):input.clone().text();
      return read.then(function(data){
        if(signal&&signal.aborted)throw Error('AbortError');
        var response=answer(info,method,data);
        return new root.Response(JSON.stringify(response.body),{status:response.status,headers:{'Content-Type':'application/json; charset=utf-8'}});
      });
    };
    if(root.navigator&&typeof root.navigator.sendBeacon==='function')
      root.navigator.sendBeacon=function(){stats.blocked++;return false;};
    ['WebSocket','EventSource'].forEach(function(k){if(root[k])root[k]=function(){stats.blocked++;throw Error('offline_network_blocked');};});
    var api={stats:function(){return {api:stats.api,static:stats.static,blocked:stats.blocked};}};
    root.__MAGIA_OFFLINE_TRANSPORT__=api;return api;
  }
  return {install:install,validateHost:validateHost};
}));
