'use strict';
const fs=require('node:fs');
module.exports=function readCompact(file){
 const b=fs.readFileSync(file);
 if(b.subarray(0,8).toString()!=='MCATBIN1'||b.length!==20+b.readUInt32BE(16))throw Error('compact_header');
 const count=b.readUInt32BE(8),root=b.readUInt32BE(12),nodes=[];
 if(count>5000000||root>=count)throw Error('compact_count');
 let at=20;
 function u32(){const n=b.readUInt32BE(at);at+=4;return n;}
 function ref(id){if(id>=nodes.length)throw Error('compact_forward_reference');return nodes[id];}
 for(let i=0;i<count;i++){
  const kind=b[at++];let v,n;
  if(kind===0)v=null;else if(kind===1)v=false;else if(kind===2)v=true;
  else if(kind===3){v=b.readDoubleBE(at);at+=8;if(!Number.isFinite(v))throw Error('compact_number');}
  else if(kind===4){n=u32();v=b.toString('utf8',at,at+n);if(Buffer.byteLength(v)!==n)throw Error('compact_utf8');at+=n;}
  else if(kind===5){n=u32();v=[];while(n--)v.push(ref(u32()));Object.freeze(v);}
  else if(kind===6){n=u32();v={};for(let k=0;k<n;k++){const key=ref(u32()),value=ref(u32());if(typeof key!=='string'||key==='__proto__'||Object.hasOwn(v,key))throw Error('compact_key');v[key]=value;}if(n>16)at+=n*4;Object.freeze(v);}
  else throw Error('compact_kind');
  nodes.push(v);
 }
 if(at!==b.length)throw Error('compact_trailing');return nodes[root];
};
