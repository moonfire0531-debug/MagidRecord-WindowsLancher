/* SPDX-License-Identifier: GPL-3.0-only
 * Keep the installed Chinese editor interface; offline names belong to the
 * selected profile, not the online player_names_v1 overlay namespace.
 */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.MagiaOfflinePlayerInput=factory();
}(this,function(){
 'use strict';
 function chars(value){return String(value||'').match(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S]/g)||[];}
 function validate(value){
  if(typeof value!=='string'||value!==value.trim()||!chars(value).length||chars(value).length>8||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value))return false;
  try{encodeURIComponent(value);return true;}catch(e){return false;}
 }
 // Same IME lifecycle as the existing online localstate.js editor. Native
 // text filtering never sees or rejects a Chinese name before the API call.
 function input(element,counter){
  element.removeAttribute('readonly');element.removeAttribute('maxlength');
  element.setAttribute('inputmode','text');element.setAttribute('autocomplete','off');
  if(!element.__magiaPlayerInput){
   var composing=false;
   function count(){if(!composing)element.value=chars(element.value).slice(0,8).join('');if(counter)counter.textContent=String(chars(element.value).length);}
   element.addEventListener('compositionstart',function(){composing=true;});
   element.addEventListener('compositionend',function(){composing=false;count();});
   element.addEventListener('input',count);element.__magiaPlayerInput=count;
  }
  element.__magiaPlayerInput();element.focus();
 }
 function install(root){
  if(root.__MAGIA_OFFLINE_DOCUMENT__!==true||!root.__MAGIA_OFFLINE_SESSION__)throw Error('offline_player_session_required');
  if(root.__MAGIACN_PLAYER__)return root.__MAGIACN_PLAYER__;
  var session=root.__MAGIA_OFFLINE_SESSION__,owner='';
  function current(){
   if(root.__MAGIA_OFFLINE_SESSION__!==session)throw Error('offline_player_session_changed');
   var r=session.dispatch('GET','/magica/api/page/ConfigTop',{value:'user'});
   if(r.status!==200||!r.body.user)throw Error('offline_player_read_failed');
   return r.body.user;
  }
  var api={
   bind:function(user){if(user&&user.id!==undefined)owner=String(user.id);},
   get:function(id,fallback){try{var user=current();return String(user.id)===String(id)?user.loginName:fallback;}catch(e){return fallback;}},
   validate:validate,input:input,
   save:function(id,name){
    if(!owner||owner!==String(id)||!validate(name))return false;
    try{
     if(String(current().id)!==owner)return false;
     var r=session.dispatch('POST','/magica/api/user/changeName',{name:name});
     return r.status===200&&r.body.resultCode==='success'&&r.body.user&&String(r.body.user.id)===owner&&r.body.user.loginName===name;
    }catch(e){return false;}
   }
  };
  root.__MAGIACN_PLAYER__=api;return api;
 }
 function errorTitle(value){return value==='エラー'?'错误':value;}
 function errorText(value){return value==='使用禁止文字列が含まれています。'?'输入内容含有不支持的字符，请修改后重试。':value;}
 return {install:install,input:input,validate:validate,errorTitle:errorTitle,errorText:errorText};
}));
