/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
// Independent host evidence reader. Android continues using CNCompactCatalog.
const fs=require('node:fs');
module.exports=function readCompactCatalog(file){
 const b=Buffer.isBuffer(file)?file:fs.readFileSync(file);
 if(b.length<20||b.subarray(0,8).toString()!=='MCATBIN1'||b.length!==20+b.readUInt32BE(16))throw Error('compact_header');
 const count=b.readUInt32BE(8),root=b.readUInt32BE(12),nodes=[],utf8=new TextDecoder('utf-8',{fatal:true});
 if(count>5000000||root>=count)throw Error('compact_count');
 let at=20;
 function take(n){if(!Number.isSafeInteger(n)||n<0||n>b.length-at)throw Error('compact_bounds');const start=at;at+=n;return start;}
 function u32(){return b.readUInt32BE(take(4));}
 function ref(id){if(id>=nodes.length)throw Error('compact_forward_reference');return nodes[id];}
 for(let i=0;i<count;i++){
  const kind=b[take(1)];let v,n;
  if(kind===0)v=null;else if(kind===1)v=false;else if(kind===2)v=true;
  else if(kind===3){v=b.readDoubleBE(take(8));if(!Number.isFinite(v))throw Error('compact_number');}
  else if(kind===4){n=u32();const start=take(n);v=utf8.decode(b.subarray(start,start+n));}
  else if(kind===5){n=u32();if(n>(b.length-at)/4)throw Error('compact_bounds');v=[];while(n--)v.push(ref(u32()));Object.freeze(v);}
  else if(kind===6){
   n=u32();if(n>(b.length-at)/(n>16?12:8))throw Error('compact_bounds');v={};const keys=[];
   for(let k=0;k<n;k++){const id=u32(),key=ref(id),value=ref(u32());keys.push(id);
    if(typeof key!=='string'||key==='__proto__'||Object.hasOwn(v,key))throw Error('compact_key');
    Object.defineProperty(v,key,{value,enumerable:true,writable:false,configurable:false});
   }
   if(n>16){let previous=-1;const seen=new Set();for(let k=0;k<n;k++){const index=u32();if(index>=n||seen.has(index)||keys[index]<=previous)throw Error('compact_index');seen.add(index);previous=keys[index];}}
   Object.freeze(v);
  }else throw Error('compact_kind');
  nodes.push(v);
 }
 if(at!==b.length)throw Error('compact_trailing');return nodes[root];
};
