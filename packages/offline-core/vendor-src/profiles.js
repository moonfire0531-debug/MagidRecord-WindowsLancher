/* SPDX-License-Identifier: GPL-3.0-only
 * 2026-10-11: isolated offline profile storage for the CNLocalState bridge.
 * This module does not turn network-backed pages into offline pages.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MagiaOfflineProfiles = factory(root.MagiaNativeProfileJSON);
}(this, function (nativeJson) {
  'use strict';
  var MAX_BYTES = 512 * 1024, LEGACY_PARTS = 8, MAX_PARTS = 32;
  function clone(x) {
    // Whole profiles clone their data graph without a temporary multi-MB JSON.
    if (x && x.formatVersion === 1 && x.state && typeof MagiaNativeProfileJSON === 'function') return MagiaNativeProfileJSON.clone(x);
    return JSON.parse(JSON.stringify(x));
  }
  function bytes(s) {
    // Bound Rhino's URI/RegExp temporary allocations without changing UTF-8
    // counts, profile chunk boundaries, or the persisted bank/head protocol.
    s = '' + s; var total = 0, offset = 0;
    while (offset < s.length) {
      var end = Math.min(offset + 4096, s.length), last = s.charCodeAt(end - 1);
      if (end < s.length && last >= 0xD800 && last <= 0xDBFF) end--;
      total += encodeURIComponent(s.substring(offset, end)).replace(/%[A-F\d]{2}/gi, 'x').length;
      offset = end;
    }
    return total;
  }
  // Lossless storage representation, not a gameplay migration. Only used when
  // the original escaped JSON exceeds the existing eight-part bank. The core
  // must ship this reader before any writer publishes an encoded head.
  var PROFILE_ENCODING = 'json-shapes-v1';
  var CODEC_MAX_CHARS = 64 * 1024 * 1024, CODEC_MAX_DEPTH = 256;
  function storageJson(value) {
    // Rhino 1.7.15 predates well-formed JSON.stringify. Escape isolated UTF-16
    // surrogates before crossing the UTF-8 bridge; valid pairs are unchanged.
    return (typeof nativeJson === 'function' ? nativeJson(value) : JSON.stringify(value)).replace(/[\uD800-\uDFFF]/g,function(ch,i,s){
      var n=ch.charCodeAt(0),prev=s.charCodeAt(i-1),next=s.charCodeAt(i+1);
      if(n<=0xDBFF&&next>=0xDC00&&next<=0xDFFF || n>=0xDC00&&prev>=0xD800&&prev<=0xDBFF)return ch;
      return '\\u'+('0000'+n.toString(16)).slice(-4);
    });
  }
  function codecError() { throw Error('invalid_profile_encoding'); }
  function own(x,k) { return Object.prototype.hasOwnProperty.call(x,k); }
  function encodeProfile(raw, profile) {
    if (raw.length > CODEC_MAX_CHARS) throw Error('profile_encoding_limit');
    // Encode the already-normalized storage JSON, not the mutable source graph.
    // The mandatory strict round-trip check below save remains unchanged.
    if (typeof nativeJson === 'function' && typeof nativeJson.encodeProfile === 'function')
      return nativeJson.encodeProfile(raw, profile);
    // Normalize exactly once through the same JSON serialization contract as
    // legacy storage. Getters, toJSON, undefined and -0 must not be reevaluated.
    var value = arguments.length > 1 && typeof nativeJson === 'function' && nativeJson.dataOnly(profile) ? nativeJson.clone(profile) : JSON.parse(raw), counts = Object.create(null), order = [], strings = [], stringIds = Object.create(null);
    var shapes = [], shapeIds = Object.create(null);
    function count(x,depth) {
      if (depth > CODEC_MAX_DEPTH) throw Error('profile_encoding_limit');
      if (typeof x === 'string') { if (!own(counts,x)) { counts[x]=0; order.push(x); } counts[x]++; }
      else if (Array.isArray(x)) x.forEach(function(v){count(v,depth+1);});
      else if (x && typeof x === 'object') Object.keys(x).forEach(function(k){count(x[k],depth+1);});
    }
    count(value,0);
    order.forEach(function(s){
      var n=counts[s], length=storageJson(s).length;
      // An intentionally conservative estimate; never intern unique strings.
      if(n>1 && length*n>length+n*12+10){stringIds[s]=strings.length;strings.push(s);}
    });
    function node(x) {
      if(typeof x==='string' && own(stringIds,x)) return [-2,stringIds[x]];
      if(Array.isArray(x)){var a=[-1];x.forEach(function(v){a.push(node(v));});return a;}
      if(!x || typeof x!=='object')return x;
      var keys=Object.keys(x), sig=storageJson(keys);
      if(!own(shapeIds,sig)){shapeIds[sig]=shapes.length;shapes.push(keys);}
      var out=[shapeIds[sig]];keys.forEach(function(k){out.push(node(x[k]));});return out;
    }
    var root=node(value);
    // Only the encoded tree is needed now; drop the temporary parsed tree/maps.
    value=null;counts=null;order=null;stringIds=null;shapeIds=null;
    return storageJson({format:'MagiaProfileShapes',version:1,chars:raw.length,shapes:shapes,strings:strings,root:root});
  }
  function decodeProfile(raw, expectedRaw) {
    // Same json-shapes-v1 grammar and canonical text checks, without per-node
    // Rhino callbacks/descriptors. Native-less tools retain the original reader.
    if (typeof nativeJson === 'function' && typeof nativeJson.decodeProfile === 'function')
      return arguments.length>1 ? nativeJson.decodeProfile(raw,expectedRaw) : nativeJson.decodeProfile(raw);
    var p, expected=['format','version','chars','shapes','strings','root'];
    try { p=JSON.parse(raw); } catch(e) { codecError(); }
    // Encoded banks are writer-canonical JSON. Reject duplicate textual keys,
    // alternate number spellings and whitespace rather than accepting an
    // ambiguous tagged envelope. Legacy untagged JSON is deliberately exempt.
    if(storageJson(p)!==raw)codecError();
    if(!p || Array.isArray(p) || typeof p!=='object' || Object.keys(p).length!==expected.length ||
       !expected.every(function(k){return own(p,k);}) || p.format!=='MagiaProfileShapes' || p.version!==1 ||
       !Number.isInteger(p.chars) || p.chars<0 || p.chars>CODEC_MAX_CHARS || !Array.isArray(p.shapes) || !Array.isArray(p.strings))codecError();
    var shapeCosts=[], shapeSeen=Object.create(null), stringCosts=[], stringSeen=Object.create(null), remaining=p.chars;
    p.shapes.forEach(function(keys){
      if(!Array.isArray(keys))codecError();
      var seen=Object.create(null), cost=2+Math.max(0,keys.length-1);
      keys.forEach(function(k){if(typeof k!=='string'||own(seen,k))codecError();seen[k]=true;cost+=storageJson(k).length+1;});
      if(storageJson(Object.keys(seen))!==storageJson(keys))codecError();
      var sig=storageJson(keys);if(own(shapeSeen,sig))codecError();shapeSeen[sig]=true;shapeCosts.push(cost);
    });
    p.strings.forEach(function(s){
      if(typeof s!=='string'||own(stringSeen,s))codecError();stringSeen[s]=true;stringCosts.push(storageJson(s).length);
    });
    function consume(n){remaining-=n;if(remaining<0)codecError();}
    function node(x,depth) {
      if(depth>CODEC_MAX_DEPTH)codecError();
      if(!Array.isArray(x)){
        if(x!==null && typeof x!=='string' && typeof x!=='boolean' && (typeof x!=='number'||!isFinite(x)))codecError();
        consume(storageJson(x).length);return x;
      }
      if(!x.length || !Number.isInteger(x[0]))codecError();
      var tag=x[0], out, i;
      if(tag===-2){
        if(x.length!==2||!Number.isInteger(x[1])||x[1]<0||x[1]>=p.strings.length)codecError();
        consume(stringCosts[x[1]]);return p.strings[x[1]];
      }
      if(tag===-1){
        consume(2+Math.max(0,x.length-2));out=[];
        for(i=1;i<x.length;i++)out.push(node(x[i],depth+1));return out;
      }
      if(tag<0||tag>=p.shapes.length)codecError();
      var keys=p.shapes[tag];if(x.length!==keys.length+1)codecError();
      consume(shapeCosts[tag]);out={};
      // defineProperty consumes the descriptor synchronously; reuse one per
      // object instead of allocating four Rhino slots for every saved field.
      var descriptor={value:null,enumerable:true,writable:true,configurable:true};
      for(i=0;i<keys.length;i++){
        // Preserve every own key, including __proto__/constructor, as data.
        descriptor.value=node(x[i+1],depth+1);Object.defineProperty(out,keys[i],descriptor);
      }
      return out;
    }
    var expectedChars=p.chars, value=node(p.root,0);
    // Validation is finished. Release the encoded array tree before making the
    // full decoded JSON; keep exactly the same canonical/size checks.
    p=null;shapeCosts=null;shapeSeen=null;stringCosts=null;stringSeen=null;
    var decoded;
    if (arguments.length>1 && typeof nativeJson === 'function') {
      // Compare every serialized code unit against the original, without a
      // second multi-MB output buffer during the write round-trip check.
      if (!nativeJson.matches(value,expectedRaw)) codecError();
      decoded=expectedRaw;
    } else decoded=storageJson(value);
    if(remaining!==0 || decoded.length!==expectedChars)codecError();
    return {value:value,raw:decoded};
  }

  function idOf(id) { if (!/^[a-z][a-z0-9_-]{0,11}$/.test(id)) throw Error('invalid_profile_id'); return id; }
  function validate(profile) {
    if (!profile || profile.formatVersion !== 1 || !profile.state || typeof profile.state !== 'object' || Array.isArray(profile.state)) throw Error('invalid_profile');
    if (['new', 'imported-progress', 'halfway', 'full-unlock'].indexOf(profile.kind) < 0) throw Error('invalid_profile_kind');
  }
  // Reader capability is carried by the head, not by a new payload codec.
  var HISTORY_ENCODING = PROFILE_ENCODING + '+gacha-history-details-cleared-v1';
  function hasClearedHistory(profile) {
    var g = profile && own(profile,'ordinaryGacha') ? profile.ordinaryGacha : null;
    if (!g || typeof g !== 'object' || Array.isArray(g) || !own(g,'receipts') || !Array.isArray(g.receipts)) return false;
    return g.receipts.some(function(row){return row && typeof row === 'object' && !Array.isArray(row) && own(row,'historyDetailsCleared') && row.historyDetailsCleared === true;});
  }
  function checkHistoryEncoding(profile, encoding) {
    if (hasClearedHistory(profile) !== (encoding === HISTORY_ENCODING)) throw Error('gacha_history_reader_capability_mismatch');
  }
  function createStore(bridge) {
    // A dispatch owns one durable snapshot per profile between writes. Cache
    // the validated serialized bytes: load callers still get independent
    // mutable objects, and no snapshot survives a request or failed write.
    var readScope = null, committedReceipt = null, claimTail = null;
    function invalidateReads() { committedReceipt = claimTail = null; if (readScope) readScope = Object.create(null); }
    function withReadScope(fn) {
      if (readScope) return fn();
      readScope = Object.create(null);
      try { return fn(); } finally { readScope = null; committedReceipt = claimTail = null; }
    }
    // The Android service counts UTF-8 without URI/RegExp temporary objects.
    // Older/native-less bridges retain the identical existing implementation.
    function byteLength(raw) { return typeof bridge.utf8Bytes === 'function' ? bridge.utf8Bytes(raw) : bytes(raw); }
    function read(ns, captured) {
      return parseRead(ns, bridge.get(ns), captured);
    }
    function parseRead(ns, raw, captured) {
      if (captured) captured.raw = raw;
      if (raw === null || raw === undefined || raw === '') {
        var names = JSON.parse(bridge.list());
        if (!Array.isArray(names)) throw Error('invalid_namespace_list');
        if (names.indexOf(ns) >= 0) throw Error('unreadable_namespace');
        return null;
      }
      return JSON.parse(raw);
    }
    function put(ns, value, preparedRaw) {
      invalidateReads();
      var raw = typeof preparedRaw === 'string' ? preparedRaw : JSON.stringify(value);
      if (byteLength(raw) > MAX_BYTES) throw Error('bridge_size_limit');
      if (bridge.set(ns, raw) !== true) throw Error('persistence_failed');
      return raw;
    }
    function head(id) { return 'off3_' + idOf(id) + '_head'; }
    function part(id, bank, n) { return 'off3_' + idOf(id) + '_' + bank + '_' + n; }
    function requireEmptyBank(id) {
      var names=JSON.parse(bridge.list());
      if(!Array.isArray(names))throw Error('invalid_namespace_list');
      if(names.indexOf(head(id))>=0)throw Error('invalid_profile_head');
      for(var i=0;i<MAX_PARTS;i++)
        if(names.indexOf(part(id,'a',i))>=0||names.indexOf(part(id,'b',i))>=0)
          throw Error('profile_head_missing_parts_preserved');
    }
    // Only /info consumes this. Keep the scalar inputs of activity.apply,
    // never a reference to the profile given to startup migrations. Embedded
    // selections and encounters still require the complete live profile.
    function launchDescription(p) {
      if (!own(p,'kind') || !own(p,'state') || !own(p.state,'gameUser') ||
          !p.state.gameUser || !own(p.state.gameUser,'userId') || typeof p.state.gameUser.userId!=='string' ||
          'activityOverride' in p || 'activityOverrideInitial' in p || 'battleSession' in p ||
          'scene0Session' in p || 'eventBranchState' in p || 'historicalDayAdvance' in p ||
          ('localStorageEpoch' in p && typeof p.localStorageEpoch!=='string')) return null;
      return {kind:p.kind,userId:p.state.gameUser.userId,epoch:p.localStorageEpoch};
    }
    function readProfile(id, materialize, verified, startup, savingHead, tail, describing) {
      // A one-shot proof contains immutable serialized envelopes only. Consume
      // before reading: exceptions, another slot, and loads cannot reuse it.
      var receipt = tail || (!materialize && committedReceipt && committedReceipt.id === id ? committedReceipt : null);
      committedReceipt = claimTail = null;
      // Optional single-call native handoff. Take only immutable bank evidence,
      // never the graph handed to startup migrations. A mismatch falls back
      // on this exact read, without re-fetching even a damaged envelope.
      var cold=bridge.firstBank, seed=cold && cold.proof;
      if(seed)delete cold.proof;
      var captured = receipt ? {} : null, h = read(head(id), captured);
      var matchesCommit = receipt && captured.raw === receipt.head;
      if (!h) { if (readScope && readScope[id]) throw Error('stale_profile'); requireEmptyBank(id); return null; }
      if (h.formatVersion !== 1 || ['a','b'].indexOf(h.bank)<0 || !Number.isInteger(h.parts) || h.parts<1 || h.parts>MAX_PARTS || !Number.isInteger(h.revision) || h.revision<1) throw Error('invalid_profile_head');
      if (own(h,'encoding') && h.encoding !== PROFILE_ENCODING && h.encoding !== HISTORY_ENCODING) throw Error('invalid_profile_encoding');
      var cached = readScope && readScope[id], key = JSON.stringify(h);
      // save() chooses the inactive bank using its first head. If the live
      // pointer has moved, never stage bytes on what may now be the active side.
      if (savingHead && (JSON.stringify(savingHead) !== key || (verified && verified.head !== key))) throw Error('stale_profile');
      if (cached) {
        // A second writer must not mix revisions inside one response. Our own
        // writes invalidate first, so a successful commit is visible at once.
        if (cached.head !== key) throw Error('stale_profile');
        if (!materialize) return true;
        // selected() validates without handing its parsed value to a caller.
        // Transfer that unused value once; never share a returned mutable object.
        var owned = cached.unclaimed || (cached.raw === null ? nativeJson.decodeProfileValue(cached.storedRaw) : JSON.parse(cached.raw)); cached.unclaimed = null;
        return { revision:h.revision, profile:owned };
      }
      var raw = '', i, p;
      // A save rereads every live part. Keep the prior validated text as a
      // prefix witness instead of building a second packed bank beside it.
      if(!seed || verified || startup || receipt || savingHead || seed.id!==id ||
         !own(h,'encoding') || !valueReader())seed=null;
      var fromSeed=!!seed, witness=verified||seed;
      var description=describing && fromSeed && own(seed,'description') && seed.description;
      var prior = witness && witness.multiPart && witness.head === key &&
        typeof witness.storedRaw.startsWith === 'function' ? witness.storedRaw : null, offset = 0;
      // Keep only part lengths alongside a validated multipart snapshot.
      // A reread must still fetch each live envelope, once and in order.
      var canCompare = h.parts>1 && typeof nativeJson==='function' &&
        typeof nativeJson.dataOnly==='function' && typeof nativeJson.matches==='function';
      var sizes = canCompare && prior===null && (startup||readScope) ? [] : null;
      var lengths = canCompare && prior!==null && witness.partLengths;
      // After a changed head or a different live part, drop the old bank
      // immediately instead of retaining both payloads during decoding.
      witness=seed=null;
      if (lengths && lengths.length!==h.parts) lengths=null;
      var compact = matchesCommit && receipt.sizes && receipt.sizes.length === h.parts ? receipt : null, matchedChars = 0;
      for (i = 0; i < h.parts; i++) {
        var pn = part(id, h.bank, i);
        if (compact) {
          // One canonical packed string witnesses the commit. Compare each
          // actual on-disk envelope byte-for-byte, including escaping and keys.
          var got = bridge.get(pn), size = compact.sizes[i];
          // Compare the real envelope to the native serializer's output as it
          // streams. Keep observable hooks on the original serialization path.
          var expectedPart={revision:h.revision,part:i,data:compact.packed.substr(matchedChars,size)};
          var exact=typeof got==='string' && canCompare && nativeJson.dataOnly(expectedPart) ?
            nativeJson.matches(expectedPart,got) : got===nativeJson(expectedPart);
          expectedPart=null;
          if (exact) { matchedChars += size; continue; }
          // A changed/missing part must be parsed from THIS read. Do not hide
          // it by rereading the file. Restore the verified prefix only on mismatch.
          raw = compact.packed.slice(0,matchedChars); compact = null; matchesCommit = false;
          p = parseRead(pn, got, captured);
        } else if (lengths) {
          var live=bridge.get(pn), length=lengths[i];
          // The native matcher compares the canonical JSON as it streams.
          // On any difference, parse THIS read (including alternate escapes,
          // changed split points, missing or damaged parts), never read twice.
          if (typeof live==='string' && length<=prior.length-offset) {
            var envelope={revision:h.revision,part:i,data:prior.substr(offset,length)};
            if (nativeJson.dataOnly(envelope) && nativeJson.matches(envelope,live)) {
              offset+=length; live=envelope=null; continue;
            }
          }
          lengths=null;
          p=parseRead(pn,live,captured); live=envelope=null;
        } else {
          p = read(pn, captured);
          if (receipt && (!receipt.parts || captured.raw !== receipt.parts[i])) matchesCommit = false;
        }
        if (!p || p.revision !== h.revision || p.part !== i || typeof p.data !== 'string') throw Error('incomplete_profile');
        if (sizes) sizes.push(p.data.length);
        if (prior !== null) {
          if (prior.startsWith(p.data, offset)) { offset += p.data.length; continue; }
          raw = prior.slice(0, offset); prior = null;
        }
        raw += p.data;
      }
      if (compact && matchedChars === compact.packed.length) {
        // Only the first, exact selected() read can arm a second comparison.
        // This is not a cached load: the clock footer rereads the entire bank.
        if (!materialize && compact.clockView) claimTail = compact;
        return true;
      }
      if (prior !== null) {
        // Exact head and data imply the byte length already checked on load.
        // Truncation or any differing leaf still uses the original full checks.
        if (offset === prior.length) {
          // Only a byte-exact encoded recheck can return the startup token.
          // Valid but migrated, differently split or plain slots return true.
          if (!fromSeed) return !savingHead && lengths && own(h,'encoding') ? verified : true;
          // Every live part must have matched, including split points, key
          // order and escaping. No altered envelope can use startup scalars.
          if (lengths && description) {
            var view={kind:description.kind,state:{gameUser:{userId:description.userId}}};
            if (description.epoch!==undefined) view.localStorageEpoch=description.epoch;
            return {revision:h.revision,profile:view};
          }
          // Reconstruct fresh mutable values for the real consumer. Only the
          // assembled text and, on canonical matches, part lengths are reused.
          raw=prior; sizes=lengths||null;
        } else { raw=prior.slice(0, offset); prior=null; }
      }
      if (byteLength(raw) !== h.bytes) throw Error('profile_size_mismatch');
      // These exact persisted head/part strings have now all been read back.
      // Their canonical packed JSON was strictly checked against normalized data,
      // including wire domain fields; no caller graph is retained by the proof.
      if (matchesCommit && receipt.parts && h.parts === receipt.parts.length) return true;
      // Re-read every part and the head before a write, but do not rebuild a
      // second full object graph when these immutable bytes exactly match the
      // strictly validated snapshot of this same synchronous request.
      if (verified && verified.head === key && verified.storedRaw === raw) return true;
      var storedRaw = raw, value;
      if (own(h,'encoding')) {
        if (h.bytes>MAX_BYTES*MAX_PARTS) throw Error('invalid_profile_encoding');
        if(valueReader()){value=nativeJson.decodeProfileValue(raw);}
        else {var decoded=decodeProfile(raw); value=decoded.value; raw=decoded.raw;}
      } else value=JSON.parse(raw);
      validate(value);checkHistoryEncoding(value,h.encoding);
      // Matching snapshots returned above (including equivalent envelopes or
      // split points). A different, valid payload is not the snapshot that
      // this write was computed from, even with the same revision and size.
      if (savingHead && verified) throw Error('stale_profile');
      if(startup){startup.id=id;startup.head=key;startup.multiPart=h.parts>1;startup.storedRaw=storedRaw;startup.partLengths=sizes;
        startup.description=cold && cold.ready===true && sizes && own(h,'encoding') && valueReader() ? launchDescription(value) : null;
      }
      if (readScope) readScope[id] = { head:key, multiPart:h.parts>1, revision:h.revision, raw:own(h,'encoding') && valueReader() ? null : raw, storedRaw:storedRaw, partLengths:sizes, unclaimed:materialize ? null : value };
      return materialize ? { revision:h.revision, profile:value } : true;
    }
    // Only canonical packed snapshots use the value-only native reader. Each
    // call owns fresh mutable containers; the cache retains serialized bytes.
    function valueReader() { return typeof nativeJson === 'function' && typeof nativeJson.decodeProfileValue === 'function'; }
    function load(id) { return readProfile(id, true); }
    // Project on a separate shell; business code still owns a fresh mutable value.
    // The claim tail may use only an unmodified snapshot from this dispatch.
    function checkStableClock(id,clock,projectActivity,stage,trackCommit) {
      var hit=readScope&&readScope[id], p=hit&&(stage==='after'?hit.claimClock:hit.unclaimed), c=p&&p.contentClock;
      if(hit&&stage==='after')hit.claimClock=null;
      if(!hit||!hit.multiPart||!p||p.historicalDayAdvance||p.battleSession||p.scene0Session||
         !c||!clock||c.version!==clock.version||c.mode!==clock.mode||c.anchor!==clock.anchor||c.selectedAt!==clock.selectedAt)return false;
      readProfile(id,false); // Re-read the live head; a different revision must still fail.
      var view=Object.create(null);
      Object.keys(p).forEach(function(k){view[k]=p[k];});
      projectActivity({revision:hit.revision,profile:view}); // writes only top-level activityOverride
      // A successful no-write replay checks the live head AND fresh activity
      // namespace again. For a plain slot only the owner, epoch and clock are
      // needed by that check. Never retain a profile or a projected selection.
      // Any write drops this marker via invalidateReads; complex saves use load().
      if(stage==='before'&&!own(p,'activityOverride')&&!own(p,'activityOverrideInitial')&&
         !own(p,'eventBranchState')&&(!own(p,'localStorageEpoch')||typeof p.localStorageEpoch==='string')&&
         p.state&&p.state.gameUser&&typeof p.state.gameUser.userId==='string'){
        hit.trackCommit=trackCommit===true;
        hit.claimClock={state:{gameUser:{userId:p.state.gameUser.userId}},localStorageEpoch:p.localStorageEpoch,
          contentClock:{version:c.version,mode:c.mode,anchor:c.anchor,selectedAt:c.selectedAt}};
      }
      return true;
    }
    // preparePackedProfile verified a normalized graph. Check only serialized
    // fields, not inherited or hidden properties. Keep the detached scalars
    // from the preflight only if the FINAL graph proves all of them again.
    function sameClaimOwner(p,view) {
      function visible(o,k) {
        return !!o && typeof o==='object' && !Array.isArray(o) &&
          Object.prototype.propertyIsEnumerable.call(o,k);
      }
      function empty(k) {return !own(p,k)||(visible(p,k)&&!p[k]);}
      if(!view||!visible(p,'state')||!visible(p.state,'gameUser')||!visible(p.state.gameUser,'userId')||
          p.state.gameUser.userId!==view.state.gameUser.userId||!visible(p,'contentClock')||
          own(p,'activityOverride')||own(p,'activityOverrideInitial')||own(p,'eventBranchState')||
          !empty('historicalDayAdvance')||!empty('battleSession')||!empty('scene0Session'))return false;
      if(own(p,'localStorageEpoch')?(!visible(p,'localStorageEpoch')||p.localStorageEpoch!==view.localStorageEpoch):
          view.localStorageEpoch!==undefined)return false;
      return ['version','mode','anchor','selectedAt'].every(function(k){
        return visible(p.contentClock,k)&&p.contentClock[k]===view.contentClock[k];
      });
    }
    // Only the two claim POSTs use this read. On ANY mismatch materialize
    // the very same physical read, never retry it against a newer snapshot.
    function loadClaimClock(id,clock,projectActivity) {
      var proof=claimTail,c=proof&&proof.clockView.contentClock;
      claimTail=null;
      if(!proof||proof.id!==id||!clock||clock.version!==c.version||clock.mode!==c.mode||
          clock.anchor!==c.anchor||clock.selectedAt!==c.selectedAt)proof=null;
      var saved=readProfile(id,true,null,null,null,proof);
      if(saved!==true)return projectActivity(saved);
      projectActivity({revision:proof.revision,profile:proof.clockView});
      return true;
    }
    function describe(id,projectActivity) {
      // Execute the same live activity lookup and owner checks, even after
      // an exact match. The disposable view is never returned by load().
      var current=projectActivity(readProfile(id,true,null,null,null,null,true));
      return {profileId:id,kind:current.profile.kind,revision:current.revision};
    }
    function startupReader(){
      // Load the profile once. Selection checks the durable bytes against that
      // read using the same comparison as save(), not a second startup cache.
      var proof={};
      return {load:function(id){return readProfile(id,true,null,proof);},
        select:function(id){
          var checked=readProfile(id,false,proof.id===id?proof:null);
          if(!checked)throw Error('missing_profile');
          var matched=checked===proof;proof={};put('off3_selected',{id:id});
          var cold=bridge.firstBank;
          if(matched && cold && cold.ready===true && valueReader())cold.proof=checked;
        }};
    }
    function save(id, profile, expectedRevision) {
      // Re-check the old committed bank before every save, even if this request
      // already read it. Keep original corruption, CAS, and readback checks.
      var verified = readScope && readScope[id];
      invalidateReads();
      validate(profile); var ns = head(id), old = read(ns), revision = old ? old.revision : 0;
      // Never replace an unreadable old profile with a new seed.
      if (old) {
        if (!readProfile(id, false, verified, null, old)) throw Error('stale_profile');
      } else {
        requireEmptyBank(id);
        if (verified) throw Error('stale_profile');
      }
      var clockView=verified&&verified.trackCommit&&verified.claimClock;
      verified=null;
      if (expectedRevision !== revision) throw Error('stale_profile');
      var bank = old && old.bank === 'a' ? 'b' : 'a', raw, encoding = null, receiptEligible = false, historyEncoding = false;
      var prepared = typeof nativeJson === 'function' && typeof nativeJson.preparePackedProfile === 'function' ? nativeJson.preparePackedProfile(profile) : null;
      function split(serialized, limit) {
        var parts=[],offset=0;
        while(offset<serialized.length) {
          // Bound the escaped UTF-8 envelope, exactly as in legacy v1. Stop
          // at the selected finite limit before any bridge write or publication.
          var size=Math.min(MAX_BYTES,serialized.length-offset),p,encodedBytes;
          do {
            // Never split a valid surrogate pair across UTF-8 bridge writes.
            var last=serialized.charCodeAt(offset+size-1),next=serialized.charCodeAt(offset+size);
            if(last>=0xD800&&last<=0xDBFF&&next>=0xDC00&&next<=0xDFFF)size--;
            // Count the exact legacy envelope without allocating trial slices
            // and their escaped JSON. The native-less/observable toJSON path
            // retains the original operation and the same shrink formula.
            encodedBytes=typeof nativeJson === 'function' && typeof nativeJson.profilePartBytes === 'function' ?
              nativeJson.profilePartBytes(serialized,offset,size,revision+1,parts.length) : null;
            if(encodedBytes===null){
              p={revision:revision+1,part:parts.length,data:serialized.substr(offset,size)};
              encodedBytes=byteLength(JSON.stringify(p));
            } else p=null;
            if(encodedBytes<=MAX_BYTES)break;
            size=Math.min(size-1,Math.floor(size*(MAX_BYTES-64)/encodedBytes));
          } while(size>0);
          if(!size)throw Error('profile_chunk_error');
          // For a natively sized envelope retain only the size until it is
          // written; the packed string already owns all of the payload bytes.
          parts.push(p || size);offset+=size;
          if(parts.length>limit)return null;
        }
        return parts;
      }
      var parts;
      if(prepared){
        // Keep the native eight-part packing trigger and its strict proof. A
        // low-compressibility profile may instead use the bounded raw bank.
        // preparePackedProfile proved this is normalized, data-only JSON.
        historyEncoding=hasClearedHistory(profile);raw=prepared.packed;
        if(historyEncoding||byteLength(raw)<prepared.rawBytes)parts=split(raw,MAX_PARTS);
        if(parts){receiptEligible=prepared.receipt===true;encoding=historyEncoding?HISTORY_ENCODING:PROFILE_ENCODING;}
        if(!receiptEligible||historyEncoding||parts.length<2||!sameClaimOwner(profile,clockView))clockView=null;
        prepared=null;
        if(!parts&&!historyEncoding){raw=storageJson(profile);parts=split(raw,MAX_PARTS);}
      }else {
        clockView=null; // Legacy normalization can observe a different caller graph.
        raw=storageJson(profile);
        // Observable toJSON/getters are normalized only once. Decide the marker
        // from those stored bytes, not from another evaluation of caller data.
        historyEncoding=hasClearedHistory(typeof nativeJson === 'function' && typeof nativeJson.dataOnly === 'function' && nativeJson.dataOnly(profile) ? profile : JSON.parse(raw));
        parts=historyEncoding?null:split(raw,LEGACY_PARTS);
        if(!parts) {
          var packed=encodeProfile(raw, profile), packedParts;
          // Preserve the old raw/shape preference and bytes for every profile
          // that already fit. Larger banks use the same lossless representation.
          if(historyEncoding||byteLength(packed)<byteLength(raw))packedParts=split(packed,MAX_PARTS);
          if(packedParts){
            if(typeof nativeJson === 'function' && typeof nativeJson.profileReceipt === 'function') {
              receiptEligible=nativeJson.profileReceipt(packed,raw)===true;
            } else if(typeof nativeJson === 'function' && typeof nativeJson.verifyProfile === 'function') {
              if(nativeJson.verifyProfile(packed,raw)!==true)throw Error('profile_encoding_roundtrip_failed');
            } else if(decodeProfile(packed,raw).raw!==raw)throw Error('profile_encoding_roundtrip_failed');
            parts=packedParts;raw=packed;encoding=historyEncoding?HISTORY_ENCODING:PROFILE_ENCODING;
          } else if(!historyEncoding)parts=split(raw,MAX_PARTS);
        }
      }
      if(!parts)throw Error('profile_capacity_exceeded');
      var compactSizes=readScope && receiptEligible && typeof nativeJson === 'function' &&
        typeof nativeJson.dataOnly === 'function' && typeof nativeJson.matches === 'function' &&
        parts.every(function(x){return typeof x === 'number';}) &&
        nativeJson.dataOnly({revision:revision+1,part:0,data:''}) ? parts.slice() : null;
      var receiptParts = readScope && receiptEligible && !compactSizes ? [] : null, partOffset = 0;
      for (var i=0;i<parts.length;i++) {
        var one=typeof parts[i]==='number' ? {revision:revision+1,part:i,data:raw.substr(partOffset,parts[i])} : parts[i];
        partOffset+=one.data.length;
        // Plain storage envelopes use the existing bounded native serializer.
        // Observable toJSON/prototype behavior keeps the original JS path.
        var boundedPart=typeof nativeJson === 'function' && typeof nativeJson.dataOnly === 'function' &&
          typeof nativeJson.matches === 'function' && nativeJson.dataOnly(one);
        var key=part(id,bank,i),publishedPart=put(key,one,boundedPart?nativeJson(one):undefined);
        if(receiptParts)receiptParts.push(publishedPart);
        var readBack=bridge.get(key);
        // Identical bytes from this same physical read need no second JSON
        // graph. Noncanonical reads retain the existing semantic comparison.
        if(!boundedPart || readBack!==publishedPart) {
          var readPart=parseRead(key,readBack);
          if (boundedPart && nativeJson.dataOnly(readPart) ? !nativeJson.matches(readPart,publishedPart) :
              JSON.stringify(readPart)!==JSON.stringify(one)) throw Error('profile_write_readback_failed');
          readPart=null;
        }
        parts[i]=null;one=null;publishedPart=null;readBack=null;
      }
      if (JSON.stringify(read(ns))!==JSON.stringify(old)) throw Error('stale_profile');
      // Only this pointer publishes the new bank. A failed part/head write keeps
      // the previous committed bank readable. The caller owns the single writer.
      var nextHead={formatVersion:1,bank:bank,revision:revision+1,parts:parts.length,bytes:byteLength(raw)};
      if(encoding)nextHead.encoding=encoding;
      var publishedHead=put(ns,nextHead);
      if(compactSizes)committedReceipt={id:id,head:publishedHead,packed:raw,sizes:compactSizes,
        clockView:clockView,revision:revision+1};
      else if(receiptParts)committedReceipt={id:id,head:publishedHead,parts:receiptParts};
      return revision+1;
    }
    function replayOwner(id) {
      var saved=load(id);if(!saved||!saved.profile.state.gameUser||!saved.profile.state.gameUser.userId)throw Error('missing_replay_owner');
      return saved;
    }
    function replayNamespace(id,saved) { return 'off3_replay_'+idOf(id)+(saved.profile.localStorageEpoch?'_'+saved.profile.localStorageEpoch:''); }
    function loadReplays(id) {
      var saved=replayOwner(id),value=read(replayNamespace(id,saved)),uid=saved.profile.state.gameUser.userId;
      if(!value)return {formatVersion:1,revision:0,userId:uid,entries:[]};
      if(value.formatVersion!==1||!Number.isInteger(value.revision)||value.revision<1||value.userId!==uid||!Array.isArray(value.entries))throw Error('invalid_replay_library');
      return value;
    }
    function saveReplays(id,value,expectedProfileRevision,expectedReplayRevision) {
      var saved=replayOwner(id),old=loadReplays(id);
      if(saved.revision!==expectedProfileRevision)throw Error('stale_profile');
      if(old.revision!==expectedReplayRevision)throw Error('stale_replay_library');
      if(value.formatVersion!==1||value.userId!==saved.profile.state.gameUser.userId||!Array.isArray(value.entries))throw Error('invalid_replay_library');
      var next=clone(value);next.revision=old.revision+1;
      // Native replay bytes never inflate the frequently read eight-part save.
      // One existing atomic namespace per account; full/corrupt storage is an
      // error, never eviction of valid replays or a gameplay-state rewrite.
      var ns=replayNamespace(id,saved);put(ns,next);
      if(JSON.stringify(read(ns))!==JSON.stringify(next))throw Error('replay_write_readback_failed');
      return next.revision;
    }
    return {
      startupReader:startupReader, describe:describe, checkStableClock:checkStableClock, loadClaimClock:loadClaimClock, load:load, save:save, loadReplays:loadReplays, saveReplays:saveReplays, withReadScope:withReadScope,
      recordClientError:function(id,record,receivedAt,context){
        idOf(id);
        if(!record||record.schema!=='MagiaCNClientError/v2'||typeof record.message!=='string')throw Error('invalid_client_diagnostic');
        function text(value,limit){return typeof value==='string'?value.replace(/\?[^\s)#]*/g,'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').slice(0,limit):'';}
        var entry={schema:record.schema,receivedAt:receivedAt,message:text(record.message,512),
          route:text(record.route,192),file:text(record.file,512),stack:text(record.stack,3072)};
        ['time','line','column'].forEach(function(k){if(typeof record[k]==='number'&&isFinite(record[k]))entry[k]=record[k];});
        // A single bounded, local-only diagnostic namespace, never a gameplay
        // mutation. Existing frontend localStorage retains the complete error.
        if(context&&typeof context==='object'){
          var detail={schema:'MagiaOfflineClientContext/v1'};
          ['profileKind','contentTime','clockMode','mirrorSelectionId','specialSelectionId'].forEach(function(k){if(typeof context[k]==='string')detail[k]=text(context[k],96);});
          var missions=context.limitedMissions;
          if(missions&&Number.isInteger(missions.storedRows)&&missions.storedRows>=0&&Number.isInteger(missions.unresolvedCount)&&missions.unresolvedCount>=0&&Array.isArray(missions.unresolvedChallengeIds)){
            detail.limitedMissions={storedRows:missions.storedRows,unresolvedCount:missions.unresolvedCount,
              unresolvedChallengeIds:missions.unresolvedChallengeIds.slice(0,64).map(function(n){return Number.isSafeInteger(n)&&n>0?n:null;})};
          }
          entry.context=detail;
        }
        var ns='off3_diag_'+id;put(ns,entry);
        if(JSON.stringify(read(ns))!==JSON.stringify(entry))throw Error('diagnostic_write_readback_failed');
      },
      select:function (id) { if (!load(id)) throw Error('missing_profile'); put('off3_selected',{id:id}); },
      selected:function () { claimTail=null; try { var s=read('off3_selected'); if (!s) { committedReceipt=null; return null; } idOf(s.id); if (!readProfile(s.id,false)) throw Error('missing_selected_profile'); return s.id; } catch(error) { committedReceipt=null; throw error; } }
    };
  }
  // One contract for every account source, including already-created saves.
  // Missing acquisition times are local import/creation times, not recovered
  // donor history. Never replace a real date, display name or gameplay value.
  function ensureUiFields(profile, now) {
    validate(profile);
    var s=profile.state,g=s.gameUser,changed=false;
    if(!g||!s.user||typeof g.userId!=='string'||!g.userId)throw Error('missing_local_identity');
    function absent(value){return value===undefined||value===null||value==='';}
    function fill(row,key,value){if(absent(row[key])){row[key]=value;changed=true;}}
    var stamp=s.user.createdAt||g.createdAt;
    if(typeof stamp!=='string'||!/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp)){
      if(now===undefined)now=Date.now();
      if(typeof now!=='number'||!isFinite(now))throw Error('invalid_migration_time');
      stamp=new Date(now).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
    }
    // Replace only our derived display code; retain imported invitation codes.
    if(g.comment===undefined||g.comment===null){g.comment='';changed=true;}
    if(absent(g.inviteCode)||g.inviteCode==='LOCAL-'+g.userId){
      g.inviteCode='ChiisanaKyubey';changed=true;
    }
    ['userCardList','userCharaList','userPieceList','userPieceArchiveList'].forEach(function(key){
      if(s[key]===undefined)return;
      if(!Array.isArray(s[key]))throw Error('invalid_ui_collection_'+key);
      s[key].forEach(function(row){
        if(!row||typeof row!=='object'||Array.isArray(row))throw Error('invalid_ui_row_'+key);
        fill(row,'createdAt',stamp);
      });
    });
    // Heart formations never have a borrowed quest-helper slot. Older local
    // imports copied that quest-only field into decks 51-54; the original UI
    // then creates a phantom support card with no chara and crashes.
    (s.userDeckList||[]).forEach(function(deck){
      if([51,52,53,54].indexOf(deck.deckType)>=0&&deck.userId===g.userId&&
          Object.prototype.hasOwnProperty.call(deck,'questPositionHelper')){
        delete deck.questPositionHelper;changed=true;
      }
    });
    if(changed)profile.uiCompatibility={version:1,missingAcquisitionTime:'local-profile-creation-or-migration',fallbackTime:stamp};
    return changed;
  }
  // Default costumes are character acquisition entitlements. Older full
  // presets omitted some recorded masters and later-added default ownership.
  // Repair only these verified defaults for already-held characters, never a
  // leader/costume selection, paid outfit, history, or unrelated inventory.
  function upgradeDefaultCostumes(profile,catalog,now) {
    var policy=catalog&&catalog.homeCostumeCompletion;
    if(!policy)return false;
    if(policy.policy!=='source-bound-default-home-costumes-v1')throw Error('home_costume_policy');
    var s=profile.state,owner=s.gameUser.userId,held=s.userCharaList||[],owned=s.userLive2dList||[],add=[];
    held.forEach(function(ch){
      if(ch.userId!==owner||!Object.prototype.hasOwnProperty.call(policy.defaults,ch.charaId))return;
      var id=policy.defaults[ch.charaId],master=catalog.tables.live2d[ch.charaId+':'+id];
      if(id!=='00'||!master||master.charaId!==ch.charaId||master.live2dId!==id||master.defaultOpened!==true||!/^\d{2}$/.test(master.voicePrefixNo))throw Error('home_costume_missing_default_'+ch.charaId);
      if(owned.some(function(r){return r.userId===owner&&r.charaId===ch.charaId&&r.live2dId===id;}))return;
      add.push({userId:owner,charaId:ch.charaId,live2dId:id,createdAt:ch.createdAt||new Date(now===undefined?Date.now():now).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')});
    });
    if(!add.length)return false;
    s.userLive2dList=owned.concat(add);return true;
  }
  // Full-unlock is an independent preset entitlement, including home backgrounds.
  // Grant only existing BACKGROUND masters; never currency or growth items.
  function upgradeFullVoicedCostumes(p,c) {
    if(p.kind!=='full-unlock'||!fullAccess(p.state,c)||!c.verifiedCostumeBanks)return false;
    var s=p.state, owner=s.gameUser.userId, marker=p.fullVoicedCostumesV1;
    if(marker&&marker.owner===owner&&marker.version===1)return false;
    var owned={},held={},add=[],keys=[];
    (s.userLive2dList||[]).forEach(function(r){owned[r.charaId+':'+r.live2dId]=true;});
    (s.userCharaList||[]).forEach(function(r){if(r.userId===owner)held[r.charaId]=r;});
    Object.keys(c.verifiedCostumeBanks).forEach(function(k){
      var m=c.tables.live2d[k],ch=held[m.charaId];
      if(!ch||owned[k]||m.live2dId==='00'||m.voicePrefixNo!==c.verifiedCostumeBanks[k])return;
      keys.push(k);add.push({userId:owner,charaId:m.charaId,live2dId:m.live2dId,createdAt:ch.createdAt});
    });
    if(add.length)s.userLive2dList=s.userLive2dList.concat(add);
    p.fullVoicedCostumesV1={owner:owner,version:1,added:keys};
    return true;
  }
  function upgradeFullBackgrounds(profile,catalog,now) {
    if(profile.kind!=='full-unlock'||!fullAccess(profile.state,catalog))return false;
    var s=profile.state,owner=s.gameUser.userId,rows=s.userItemList||[],changed=false;
    Object.keys(catalog.tables.item||{}).sort().forEach(function(id){
      var master=catalog.tables.item[id];
      if(master.itemType!=='BACKGROUND'||typeof master.backgroundImage!=='string'||!master.backgroundImage)return;
      var found=rows.filter(function(r){return r.itemId===id;});
      if(found.length>1||found.length&&(found[0].userId!==owner||!Number.isSafeInteger(found[0].quantity)||found[0].quantity<0))throw Error('invalid_full_background_inventory');
      if(found.length){if(found[0].quantity===0){found[0].quantity=1;changed=true;}}
      else{rows.push({userId:owner,itemId:id,quantity:1,total:0,environmentId:'COMMON',createdAt:new Date(now===undefined?Date.now():now).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ')});changed=true;}
    });
    if(changed)s.userItemList=rows;return changed;
  }
  // An older editor created completed chapter rows without userId. Repair only
  // its exact row shape, using progress owned by this slot, never a foreign row.
  function repairEditorChapters(profile,c) {
    var s=profile.state, chapters=s.userChapterList, owner=s.gameUser&&s.gameUser.userId;
    if(!Array.isArray(chapters))return false;
    if(typeof owner!=='string'||!owner.trim()||!c||!c.tables||!c.battle||!c.battle.sectionRules)return false;
    var tables=c.tables, pending=[], targets=Object.create(null);
    if(!tables.chapter||!tables.section||!tables.questBattle)return false;
    function validStamp(stamp) {
      if(typeof stamp!=='string'||!/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d$/.test(stamp))return false;
      var iso=stamp.replace(/\//g,'-').replace(' ','T')+'.000Z',time=Date.parse(iso);
      return isFinite(time)&&new Date(time).toISOString()===iso;
    }
    function index(rows,key,allowMissing) {
      if(!Array.isArray(rows))return null;
      var map=Object.create(null);
      for(var i=0;i<rows.length;i++){
        var row=rows[i],id=row&&row[key];
        if(!Number.isSafeInteger(id)||id<=0||own(map,id))return null;
        if(!own(row,'userId')&&allowMissing){
          var m=tables.chapter[id],stamp=row.createdAt;
          if(!m||m.chapterId!==id||['MAIN','SUB'].indexOf(m.questType)<0||
             Object.keys(row).length!==3||typeof row.cleared!=='boolean'||!validStamp(stamp))return null;
          pending.push(row);targets[id]=[];
        }else if(!own(row,'userId')||row.userId!==owner)return null;
        map[id]=row;
      }
      return map;
    }
    var owned=index(chapters,'chapterId',true);
    if(!owned||!pending.length)return false;
    var sections=index(s.userSectionList,'sectionId',false),quests=index(s.userQuestBattleList,'questBattleId',false);
    if(!sections||!quests)return false;
    // Use the same completion rules as settlement; a branch may include
    // additional optional sections. Never infer completion from an empty set.
    var rules=c.battle.sectionRules;
    Object.keys(rules).forEach(function(k){
      var rule=rules[k],ch=rule.completedChapter;
      if(ch&&targets[ch.chapterId])targets[ch.chapterId].push(rule);
    });
    function confirmed(sid,id) {
      var sec=tables.section[sid],rule=rules[sid],ids=rule&&rule.requiredQuestIds;
      if(!sec||sec.genericId!==id||sec.questType!==tables.chapter[id].questType||
         !sections[sid]||sections[sid].cleared!==true)return false;
      if(!Array.isArray(ids)||!ids.length)return false;
      return ids.every(function(qid){
        var m=tables.questBattle[qid],held=quests[qid];
        return m&&m.sectionId===sid&&held&&held.cleared===true&&Number.isSafeInteger(held.clearCount)&&held.clearCount>0;
      });
    }
    // The old editor could cancel a completed chapter, a section, or one
    // battle without removing its ownerless chapter row. Only accept its
    // linear MAIN reset: a proved prefix, one exact edited section and
    // the same-stamp unplayed HARD entry. Never rebuild or mark progress.
    var resets=Object.create(null),bySection=Object.create(null);
    if(pending.some(function(r){return !r.cleared;})){
      Object.keys(quests).forEach(function(k){
        var m=tables.questBattle[k];
        if(m)(bySection[m.sectionId]||(bySection[m.sectionId]=[])).push(m);
      });
    }
    // A real bulk reset retains entire unplayed sections. It is not a
    // partial reset with an out-of-order victory or an isolated false flag.
    var bulk;
    function bulkReset(){
      if(bulk===undefined)bulk=pending.length>1&&chapters.every(function(ch){return ch.cleared===false;})&&
        s.userSectionList.every(function(sec){return sec.cleared===false;})&&
        s.userQuestBattleList.every(function(q){return q.cleared===false&&q.clearCount===0&&q.rewardDone===false;});
      return bulk;
    }
    function leads(from,to,first) {
      var group=targets[from],u=group&&group.length===1&&group[0].unlock;
      return u&&tables.chapter[from].partNo===tables.chapter[to].partNo&&
        Array.isArray(u.chapterIds)&&u.chapterIds.indexOf(+to)>=0&&
        Array.isArray(u.sectionIds)&&u.sectionIds.indexOf(first)>=0;
    }
    // Closing a chapter in one editor session creates the next NORMAL
    // entry. Its HARD row and chapter can be created on a later save.
    // Require both unlock edges, the actual immediately preceding editor
    // row, and its original stamp. A numeric chapter neighbour is not proof.
    function entryParent(row,first,stamp) {
      var index=chapters.indexOf(row),prev=index>0&&chapters[index-1],id=prev&&prev.chapterId;
      if(!prev||!targets[id]||prev.createdAt!==stamp||stamp>row.createdAt||
         !leads(id,row.chapterId,first))return null;
      var m=tables.chapter[id],end=targets[id][0],section=tables.section[end.sectionId];
      if(m.questType!=='MAIN'||m.chapterType!=='NORMAL'||!section||section.genericId!==id||
         section.questType!=='MAIN'||rules[end.sectionId]!==end||
         end.completedChapter.chapterId!==id)return null;
      return prev;
    }
    // The current editor can append one already-owned direct successor
    // before cancelling a battle in the old editor's chapter. It is not
    // evidence of progress: accept only the unplayed, completely empty row.
    function emptyOwnedTail(row,tail) {
      var id=tail.chapterId,m=tables.chapter[id];
      if(tail.userId!==owner||Object.keys(tail).length!==4||tail.cleared!==false||
         !validStamp(tail.createdAt)||tail.createdAt<row.createdAt||!m||
         m.chapterId!==id||m.questType!=='MAIN'||m.chapterType!=='NORMAL')return false;
      function belongs(k) {
        var sec=tables.section[k];
        return sec&&sec.questType==='MAIN'&&sec.genericId===id;
      }
      var unlock=targets[row.chapterId][0].unlock;
      return unlock&&Array.isArray(unlock.sectionIds)&&unlock.sectionIds.some(function(k){
        return belongs(k)&&tables.section[k].genericIndex===1&&leads(row.chapterId,id,k);
      })&&!Object.keys(sections).some(belongs)&&!Object.keys(bySection).some(belongs);
    }
    // With no remaining section in the later reset, require the original
    // slot's opening and a contiguous chain. No hole, unrelated chapter,
    // extra unproved owner or arbitrary date can stand in for a predecessor.
    function splitTail(from,to,first) {
      var count=pending.length,offset=chapters.indexOf(pending[0]),end=offset+count;
      if(count<2||pending[count-2]!==from||pending[count-1]!==to||
         (end!==chapters.length&&(end+1!==chapters.length||!emptyOwnedTail(to,chapters[end])))||
         entryParent(to,first,from.createdAt)!==from||
         profile.kind!=='new'||profile.formatVersion!==1||!owned[11]||
         owned[11].userId!==owner||owned[11].cleared!==true||
         ![101101,101102,101103].every(function(sid){return confirmed(sid,11);}))return false;
      return pending.every(function(ch,i){
        if(chapters[offset+i]!==ch||i<count-2&&!ch.cleared)return false;
        var id=ch.chapterId,entry=targets[id][0].completedChapter.requiredSectionIds[0];
        if(!i){
          var root=rules[101103]&&rules[101103].unlock;
          return root&&Array.isArray(root.chapterIds)&&root.chapterIds.indexOf(id)>=0&&
            Array.isArray(root.sectionIds)&&root.sectionIds.indexOf(entry)>=0;
        }
        var previous=pending[i-1];
        return previous.createdAt<=ch.createdAt&&leads(previous.chapterId,id,entry);
      });
    }
    function reverted(row,ids) {
      var id=row.chapterId,chapter=tables.chapter[id],stamp=row.createdAt,open=false,present=false;
      if(chapter.questType!=='MAIN'||chapter.chapterType!=='NORMAL'||
         (chapter.partNo!==1&&chapter.partNo!==2)||ids.length!==chapter.sectionCount)return false;
      function exact(m,sid,won,created) {
        var q=m&&quests[m.questBattleId],status=won?'CLEARED':'NON_CLEAR';
        return q&&m.sectionId===sid&&Object.keys(q).length===10&&q.createdAt===created&&
          q.cleared===won&&q.clearCount===(won?1:0)&&q.rewardDone===false&&q.maxDamage===0&&
          q.missionStatus1===status&&q.missionStatus2===status&&q.missionStatus3===status;
      }
      for(var i=0;i<ids.length;i++){
        var sid=ids[i],m=tables.section[sid],rule=rules[sid],sec=sections[sid],all=bySection[sid]||[];
        if(!m||m.genericId!==id||m.genericIndex!==i+1||m.questType!=='MAIN'||!rule||
           rule.sectionId!==sid||!Array.isArray(rule.requiredQuestIds)||!rule.requiredQuestIds.length)return false;
        if(!sec){
          if(all.length||present&&!open)return false;
          continue;
        }
        if(open&&!bulkReset()||(!present&&i!==0)||sec.canPlay!==true||
           Object.keys(sec).length!==5||typeof sec.cleared!=='boolean')return false;
        if(sec.createdAt!==stamp){
          var previous=entryParent(row,sid,sec.createdAt);
          if(i!==0||!previous||!previous.cleared)return false;
        }
        var normal=rule.requiredQuestIds,hard=all.filter(function(q){return q.questBattleType==='HARD';});
        if(all.length!==normal.length+1||hard.length!==1||hard[0].sectionIndex!==1||
           !exact(hard[0],sid,false,stamp))return false;
        var misses=0,resumed=false;
        for(var j=0;j<normal.length;j++){
          var key=normal[j],battle=tables.questBattle[key],held=quests[key];
          if(!battle||battle.questBattleId!==key||battle.questBattleType!=='NORMAL'||
             battle.sectionIndex!==j+1||!held||typeof held.cleared!=='boolean'||
             !exact(battle,sid,held.cleared,sec.createdAt))return false;
          if(!held.cleared){open=true;misses++;}
          else if(misses)resumed=true;
        }
        // quest.set(false) can undo one NORMAL without removing later
        // victories in that section. Require all other battles, the exact
        // unplayed HARD and a confirmed parent. Do not repair arbitrary gaps.
        if(resumed||sec.createdAt!==stamp&&misses&&misses!==normal.length){
          var parent=entryParent(row,ids[0],sections[ids[0]].createdAt);
          if(misses!==1||!parent||!parent.cleared||profile.kind!=='new'||profile.formatVersion!==1)return false;
        }
        if(sec.cleared===open)return false;
        present=true;
      }
      if(present&&!open)return false;
      resets[id]={observed:present,stamp:stamp,first:ids[0]};
      return true;
    }
    // Never use an empty row as the root of a repair. Follow the actual
    // unlock chain back to an observed reset, not numeric chapter adjacency.
    function linked(id) {
      var next=resets[id];
      if(next.observed)return true;
      if(next.visited)return false;
      next.visited=true;
      var ok=Object.keys(resets).some(function(k){
        var prev=resets[k];
        if(!leads(k,id,next.first))return false;
        if(prev.stamp===next.stamp)return linked(k);
        return prev.observed&&splitTail(owned[k],owned[id],next.first);
      });
      next.visited=false;
      return ok;
    }
    if(!pending.every(function(row){
      var id=row.chapterId,group=targets[id];
      if(group.length!==1)return false;
      var ids=group[0].completedChapter.requiredSectionIds;
      if(!Array.isArray(ids)||ids.indexOf(group[0].sectionId)<0)return false;
      if(!row.cleared)return reverted(row,ids);
      return ids.every(function(sid){return confirmed(sid,id);});
    }))return false;
    if(!Object.keys(resets).every(linked))return false;
    // All checks precede any mutation; reuse the normal revision-guarded save.
    pending.forEach(function(r){r.userId=owner;});
    return true;
  }
  function upgradeUi(store,id,now,catalog,saved) {
    if(!saved)saved=store.load(id);
    if(!saved)throw Error('missing_profile');
    var migrated=upgradeFullMemoria(saved.profile,catalog,now);
    var costumes=upgradeDefaultCostumes(saved.profile,catalog,now);
    var backgrounds=upgradeFullBackgrounds(saved.profile,catalog,now);
    var voiceCostumes=upgradeFullVoicedCostumes(saved.profile,catalog);
    if(ensureUiFields(saved.profile,now)||migrated||costumes||backgrounds||voiceCostumes){
      store.save(id,saved.profile,saved.revision);saved=store.load(id);
    }
    return saved;
  }
  function createNew(catalog, starterId, now) {
    var template = catalog && catalog.newAccount;
    if (!template || !template.provenance || template.provenance.sourceKind !== 'JP_gameUser_create') throw Error('missing_new_account_template');
    validate(template);
    if (starterId !== template.provenance.starterCharaId) throw Error('starter_not_in_template');
    return materializeTemplate(template,now);
  }
  function materializeTemplate(template,now) {
    if (now === undefined) now = Date.now();
    if (typeof now !== 'number' || !isFinite(now)) throw Error('invalid_creation_time');
    function materialize(value) {
      if (Array.isArray(value)) return value.map(materialize);
      if (value && typeof value === 'object') {
        var out = {}; Object.keys(value).forEach(function (key) { out[key] = materialize(value[key]); }); return out;
      }
      var match = typeof value === 'string' && /^__LOCAL_TIME_(-?\d+)__$/.exec(value);
      if (match) return new Date(now + Number(match[1])*1000).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
      return value;
    }
    var profile=materialize(template);
    // A preset supplies progression, never the donor's display identity.
    // This runs only on creation: loading an existing save retains its name.
    profile.state.user.loginName='小丘比';
    ensureUiFields(profile,now);
    return profile;
  }
  function createInitial(catalog,id,now) {
    if(id==='new'){
      // The retained template is the server's post-prologue gameUser/create
      // response. Keep its identity/masters internally, but do not expose a
      // gameUser to TopPage until the native opening has completed. Loading an
      // existing profile never passes here and never rewinds its tutorial.
      var initial=createNew(catalog,catalog.newAccount.provenance.starterCharaId,now);
      initial.nativePrologue={version:1,phase:'opening'};
      initial.state.user.tutorialId='OP000';
      // Only an account genuinely created here may seed its first LOGIN_DAYS row.
      initial.localAttendanceNewOwner=initial.state.gameUser.userId;
      return initial;
    }
    if(id==='full'){
      var full=catalog.fullUnlockAccount;
      if(!full||full.kind!=='full-unlock'||!full.provenance||full.provenance.sourceKind!=='local_full_unlock_v1'||!fullAccess(full.state,catalog))throw Error('missing_full_unlock_template');
      validate(full);var opened=materializeTemplate(full,now);upgradeFullBackgrounds(opened,catalog,now);upgradeFullVoicedCostumes(opened,catalog);return opened;
    }
    if(id!=='progress')throw Error('offline_preset_not_implemented');
    var template=catalog.progressAccount;
    if(!template||template.kind!=='imported-progress'||!template.provenance||
       template.provenance.sourceKind!=='sanitized_CN_progress_v1')throw Error('missing_progress_account_template');
    validate(template);return materializeTemplate(template,now);
  }
  // Called only before the cold process creates its service session. Never a gameplay route.
  function manage(store,catalog,id,operation,now) {
    if(['new','progress','full'].indexOf(id)<0||!operation||operation.profileId!==id||
       ['reset','restore'].indexOf(operation.action)<0||!/^[a-z0-9]{1,10}$/.test(operation.token||''))throw Error('invalid_profile_management');
    var saved=store.load(id),backupId='bak_'+id;
    if(!saved)throw Error('missing_profile');
    if(saved.profile.profileManagementToken===operation.token)return saved;
    if(saved.revision!==operation.expectedRevision)throw Error('stale_profile');
    function idle(p){if(p.battleSession||p.scene0Session||(p.state.gameUser&&p.state.gameUser.userQuestBattleResultId))throw Error('profile_battle_in_progress');}
    idle(saved.profile);
    var backup=store.load(backupId),next;
    if(operation.action==='reset'){
      next=createInitial(catalog,id,now);next.localStorageEpoch=operation.token;
      // Backup commits/readbacks first; a failed target publication leaves the original bank readable.
      store.save(backupId,clone(saved.profile),backup?backup.revision:0);
      if(JSON.stringify(store.load(backupId).profile)!==JSON.stringify(saved.profile))throw Error('profile_backup_readback_failed');
    }else{
      if(!backup||backup.revision!==operation.backupRevision)throw Error('missing_or_stale_profile_backup');
      idle(backup.profile);next=clone(backup.profile);
    }
    if((next.localStorageEpoch||'')!==(operation.storageEpoch||''))throw Error('profile_storage_epoch_mismatch');
    next.profileManagementToken=operation.token;
    store.save(id,next,saved.revision);var result=store.load(id);
    if(JSON.stringify(result.profile)!==JSON.stringify(next))throw Error('profile_reset_readback_failed');
    return result;
  }
  function fullAccess(state,catalog) {
    var marker=state&&state.fullUnlockAccess,rule=catalog&&catalog.fullUnlockPolicy;
    return !!(marker&&rule&&marker.policy==='independent-full-unlock-v1'&&rule.policy===marker.policy&&state.gameUser&&marker.userId===state.gameUser.userId);
  }
  // TU997 admits ordinary challenge/enhancement quests before the later
  // mainline 1011024 clear. Its old helper-only gate leaves these pages empty.
  // Admit this initial companion gate at tutorial completion without granting
  // a quest clear; retain later helper, story NPC and tutorial battle gates.
  function localSupportAccess(state,catalog,helper,contentTime) {
    if(!helper||!Array.isArray(helper.prerequisites))return false;
    // Use the same source-backed content date for listing and battle admission.
    // Absent openDate means no recorded date gate, not an unavailable helper.
    if(helper.web&&helper.web.blocked)return false;
    if(contentTime!==undefined){
      var cards=helper.web&&helper.web.userCardList||[],characters=helper.web&&helper.web.userCharaList||[],dates=[helper.availableAt];
      cards.forEach(function(card){if(card.id===helper.userCardId&&card.card)dates.push(card.card.openDate);});
      characters.forEach(function(chara){if(chara.userCardId===helper.userCardId&&chara.chara)dates.push(chara.chara.openDate);});
      if(dates.some(function(date){return !!date&&contentTime<date;}))return false;
    }
    if(fullAccess(state,catalog))return true;
    if(helper.prerequisites.every(function(id){
      var rows=(state.userQuestBattleList||[]).filter(function(q){return q.questBattleId===id;});
      return rows.length===1&&rows[0].cleared===true;
    }))return true;
    return !!(state.user&&state.user.tutorialId==='TU997'&&helper.prerequisites.length===1&&helper.prerequisites[0]===1011024);
  }
  // One-time full-preset repair. Owned/archive rows and later sales remain
  // authoritative; regular new/imported accounts receive no inventory grant.
  function upgradeFullMemoria(profile,catalog,now) {
    if(!catalog||profile.kind!=='full-unlock'||!fullAccess(profile.state,catalog)||
       !profile.provenance||profile.provenance.sourceKind!=='local_full_unlock_v1')return false;
    var seed=catalog.fullUnlockAccount,policy=seed&&seed.fullUnlockMemoria;
    if(!policy||policy.policy!=='indexed-full-memoria-v1'||policy.version!==9)return false;
    var previous=profile.fullUnlockMemoria;
    if(previous&&(previous.policy!==policy.policy||[1,2,3,4,5,6,7,8].indexOf(previous.version)<0||previous.userId!==profile.state.gameUser.userId))return false;
    if(profile.battleSession||profile.scene0Session||profile.state.gameUser.userQuestBattleResultId)return false;
    // Each saved version receives only newly admitted entries, never older
    // inventory that the player may already have sold or archived.
    if(JSON.stringify(policy.addedSinceV1)!=='[1144,1146,1158,1176,1260,1261,1283,1284,1286,1309,1311,1313,1359,1360,1361,1362,1363,1378,1413,1420,1455,1456,1457,1467,1468,1469,1476,1477,1478,1480,1490,1506,1525,1526,1527,1539,1590,1591,1594,1595,1612,1619,1624,1637,1666,1670,1675,1700,1710,1721,1725,1761,1768,1778,1779,1808,1812,1823,1851,1879,1880,1902,1906,1946,1949,1951,1970,1984,1991,1995,1996,2008,2038]'||JSON.stringify(policy.addedSinceV2)!=='[1144,1146,1158,1176,1260,1261,1283,1284,1286,1309,1311,1313,1359,1360,1361,1362,1363,1378,1413,1420,1455,1456,1457,1467,1468,1469,1476,1477,1478,1480,1490,1506,1525,1526,1527,1539,1590,1591,1594,1595,1612,1619,1624,1637,1666,1670,1675,1700,1710,1721,1725,1761,1768,1778,1779,1808,1812,1823,1851,1879,1880,1902,1906,1946,1949,1970,1984,1991,1995,1996,2008,2038]'||JSON.stringify(policy.addedSinceV3)!=='[1144,1146,1158,1176,1260,1261,1283,1284,1286,1309,1311,1313,1359,1360,1361,1362,1363,1378,1413,1420,1455,1456,1457,1467,1468,1469,1476,1477,1478,1480,1490,1506,1525,1526,1527,1539,1590,1591,1594,1595,1612,1619,1624,1637,1666,1670,1675,1700,1710,1721,1725,1761,1768,1778,1779,1812,1851,1879,1880,1902,1906,1946,1970,1984,1991,1995,1996]'||JSON.stringify(policy.addedSinceV4)!=='[1144,1146,1158,1176,1260,1283,1284,1286,1309,1359,1360,1361,1362,1363,1378,1413,1420,1455,1457,1467,1468,1469,1476,1477,1478,1480,1490,1506,1525,1526,1527,1539,1590,1591,1594,1595,1612,1619,1637,1666,1670,1700,1710,1721,1725,1761,1768,1778,1779,1812,1851,1880,1902,1906,1946,1970,1984,1991,1995,1996]'||JSON.stringify(policy.addedSinceV5)!=='[1144,1146,1176,1260,1283,1284,1286,1309,1359,1360,1361,1362,1363,1378,1413,1420,1455,1457,1467,1468,1469,1476,1477,1478,1480,1490,1506,1525,1526,1527,1539,1590,1591,1594,1595,1612,1619,1637,1666,1670,1700,1710,1721,1725,1761,1768,1778,1779,1812,1851,1880,1902,1906,1946,1970,1984,1991,1995,1996]'||JSON.stringify(policy.addedSinceV6)!=='[1144,1146,1176,1260,1283,1284,1286,1309,1359,1360,1361,1362,1363,1378,1413,1420,1455,1457,1467,1468,1469,1476,1477,1478,1480,1490,1506,1525,1526,1527,1539,1590,1591,1595,1619,1637,1666,1670,1700,1710,1721,1761,1768,1778,1779,1812,1851,1880,1902,1906,1946,1970,1984,1991,1995,1996]'||JSON.stringify(policy.addedSinceV7)!=='[1413,1506,1527,1539,1590,1591,1670,1700,1710,1721,1768,1778,1779,1851,1902,1906,1996]'||JSON.stringify(policy.addedSinceV8)!=='[1413,1506,1527,1539,1590,1670]')throw Error('invalid_full_memoria_delta');
    var delta=previous?policy['addedSinceV'+previous.version]:policy.addedSinceV1;
    var s=profile.state,owner=s.gameUser.userId,held=s.userPieceList,archive=s.userPieceArchiveList||[],ids={},definitions={};
    if(!Array.isArray(held)||!Array.isArray(archive))throw Error('invalid_full_memoria_inventory');
    held.concat(archive).forEach(function(row){if(!row||row.userId!==owner||ids[row.id])throw Error('invalid_full_memoria_owner_or_id');ids[row.id]=true;definitions[row.pieceId]=true;});
    var stamp=s.user.createdAt||s.gameUser.createdAt;
    if(typeof stamp!=='string'||!/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp))stamp=new Date(now===undefined?Date.now():now).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' ');
    var added=0;
    seed.state.userPieceList.forEach(function(row){
      if(previous&&delta.indexOf(row.pieceId)<0)return;
      if(definitions[row.pieceId])return;
      if(ids[row.id])throw Error('full_memoria_seed_id_collision');
      var next=clone(row);next.userId=owner;next.createdAt=stamp;held.push(next);ids[next.id]=true;definitions[next.pieceId]=true;added++;
    });
    s.gameUser.cardCapacity=Math.max(s.gameUser.cardCapacity,seed.state.gameUser.cardCapacity,held.length);
    profile.fullUnlockMemoria={policy:policy.policy,version:9,userId:owner,eligible:policy.eligible,added:(previous?previous.added||0:0)+added};
    return true;
  }
  function requireCompleteCatalog(catalog) {
    if (!catalog || catalog.complete !== true || !catalog.denominators || !catalog.denominators.characters || !catalog.denominators.quests) throw Error('full_catalog_not_verified');
    throw Error('full_unlock_generator_not_implemented');
  }
  return {repairEditorChapters:repairEditorChapters,manage:manage,fullAccess:fullAccess,localSupportAccess:localSupportAccess,upgradeFullMemoria:upgradeFullMemoria,createStore:createStore,createNew:createNew,createInitial:createInitial,ensureUiFields:ensureUiFields,upgradeUi:upgradeUi,requireCompleteCatalog:requireCompleteCatalog,bytes:bytes};
}));
