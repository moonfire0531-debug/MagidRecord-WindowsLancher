/* SPDX-License-Identifier: GPL-3.0-only
 * Display-only exact tuple mapping, ES5 compatible with the Android Rhino VM.
 * Source evidence is pinned in data/native-display-names.json. No global TSV
 * substitutions: identical Japanese strings may mean different typed skills.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory();
  else root.MagiaNativeDisplayAliases=factory();
}(this,function(){
  'use strict';
  function identity(type,id,name){return JSON.stringify([type,id,name]);}
  function buildIndex(document){
    if(!document||document.schema!=='native-display-exact/v1'||!Array.isArray(document.entries))throw Error('invalid_display_alias_schema');
    var index=Object.create(null);
    document.entries.forEach(function(row){
      if(!row||['MEMORIA','EMOTION','EXTRA'].indexOf(row.displayType)<0||typeof row.memoriaId!=='number'||
          !isFinite(row.memoriaId)||Math.floor(row.memoriaId)!==row.memoriaId||Math.abs(row.memoriaId)>9007199254740991||
          typeof row.source!=='string'||!row.source||typeof row.target!=='string'||!row.target)throw Error('invalid_display_alias_entry');
      var key=identity(row.displayType,row.memoriaId,row.source);
      if(Object.prototype.hasOwnProperty.call(index,key))throw Error('duplicate_display_alias_identity');
      index[key]=row.target;
    });
    return index;
  }
  function copy(row){var out={};Object.keys(row).forEach(function(k){out[k]=row[k];});return out;}
  function applyNativeDisplayAliases(body,index){
    if(!body||!Array.isArray(body.memoriaList))return body;
    var changed=false,list=body.memoriaList.map(function(row){
      if(!row||typeof row.name!=='string')return row;
      var key=identity(row.displayType,row.memoriaId,row.name),target=index[key];
      if(target===undefined||target===row.name)return row;
      changed=true;var result=copy(row);result.name=target;return result;
    });
    if(!changed)return body;
    var result=copy(body);result.memoriaList=list;return result;
  }
  return {buildIndex:buildIndex,applyNativeDisplayAliases:applyNativeDisplayAliases};
}));
