/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNOfflineMemoriaImages.java.
 * Viewport virtualization for memoria thumbnails so large collections render smoothly.
 */
import { occursOnce } from '../hash';

const TARGETS = new Set<string>([
  'js/_common/backboneCommon.js',
  'js/_common/commonEvent.js',
  'js/view/memoria/UserMemoriaListPartsView.js',
]);

const ORIGINAL =
  'function(){var nativeSendObj={},imgArr=common.doc.querySelectorAll("[data-nativeimgkey]")||[],bgArr=common.doc.querySelectorAll("[data-nativebgkey]")||[];return _.each(imgArr,function(elm){var key=elm.dataset.nativeimgkey;common.imgData[key]||""===key||(nativeSendObj[key]=elm.dataset.src)}),_.each(bgArr,function(elm){var key=elm.dataset.nativebgkey;common.imgData[key]||""===key||(nativeSendObj[key]=elm.dataset.src)}),nativeSendObj}';

const COMPACT_ORIGINAL =
  'function(){var b={},c=a.doc.querySelectorAll("[data-nativeimgkey]")||[],d=a.doc.querySelectorAll("[data-nativebgkey]")||[];q.each(c,function(c){var d=c.dataset.nativeimgkey;a.imgData[d]||""===d||(b[d]=c.dataset.src)});q.each(d,function(c){var d=c.dataset.nativebgkey;a.imgData[d]||""===d||(b[d]=c.dataset.src)});return b}';

const FACTORY = `(function (C, N, original) {
    'use strict';
    var marker = 'CN_MEMORIA_IMAGE_WINDOW_V1';
    var doc = C.doc, entries = [], owned = {}, cache = {}, pending = {}, failed = {};
    var timer = null, pendingCount = 0, batchSize = 8;
    var stats = {marker: marker, batches: 0, requested: 0, maxPending: 0,
        active: 0, retained: 0, released: 0, nodes: 0};
    function each(items, fn) { for (var i = 0; i < items.length; i++) fn(items[i]); }
    function iconOf(node) {
        for (var p = node.parentNode; p && p !== doc; p = p.parentNode) {
            if (p.classList && p.classList.contains('userMemoriaIcon')) return p;
        }
        return null;
    }
    function connected(node) { return doc.documentElement.contains(node); }
    function schedule(delay) {
        if (timer === null) timer = setTimeout(function () { timer = null; refresh(); }, delay);
    }
    function discover() {
        var nodes = doc.querySelectorAll('img[data-nativeimgkey]');
        each(nodes, function (node) {
            var key = node.getAttribute('data-nativeimgkey');
            var path = node.getAttribute('data-src');
            if (!/^memoria_[0-9]+_s$/.test(key || '') || !iconOf(node) ||
                !/^resource\\/image_native\\/memoria\\/memoria_[0-9]+_s\\.png$/.test(path || '')) return;
            node.removeAttribute('data-nativeimgkey');
            node.setAttribute('data-cn-memoria-key', key);
            var entry = {node: node, icon: iconOf(node), key: key, path: path, active: false};
            entries.push(entry);
            owned[key] = true;
            if (C.imgData[key]) cache[key] = C.imgData[key];
            delete C.imgData[key];
        });
    }
    function inViewport(entry, clips) {
        if (!connected(entry.node)) return false;
        var r = entry.icon.getBoundingClientRect();
        if (!r.width || !r.height) return false;
        var left = 0, top = 0, right = window.innerWidth, bottom = window.innerHeight;
        for (var p = entry.icon.parentNode; p && p !== doc.documentElement; p = p.parentNode) {
            if (!p.getBoundingClientRect) continue;
            var clip = null;
            for (var j = 0; j < clips.length; j++) if (clips[j].node === p) { clip = clips[j]; break; }
            if (!clip) {
                var s = window.getComputedStyle(p);
                clip = {node: p, x: /hidden|scroll|auto|clip/.test(s.overflowX),
                    y: /hidden|scroll|auto|clip/.test(s.overflowY), rect: p.getBoundingClientRect(),
                    hidden: s.visibility === 'hidden' || s.display === 'none'};
                clips.push(clip);
            }
            if (clip.hidden) return false;
            if (clip.x) { left = Math.max(left, clip.rect.left); right = Math.min(right, clip.rect.right); }
            if (clip.y) { top = Math.max(top, clip.rect.top); bottom = Math.min(bottom, clip.rect.bottom); }
        }
        return r.right > left && r.left < right && r.bottom > top && r.top < bottom;
    }
    function apply(entry, data) {
        if (!entry.active || !data) return;
        if (!entry.node.getAttribute('src')) entry.node.setAttribute('src',
            data.indexOf('/image_native/') >= 0 ? data : 'data:image/png;base64,' + data);
    }
    function refresh() {
        discover();
        var live = [], demand = {}, clips = [], active = 0;
        each(entries, function (entry) {
            if (!connected(entry.node)) { entry.node.removeAttribute('src'); return; }
            live.push(entry);
            entry.active = inViewport(entry, clips);
            if (entry.active) { demand[entry.key] = entry.path; active++; }
            else if (entry.node.hasAttribute('src')) { entry.node.removeAttribute('src'); stats.released++; }
        });
        entries = live;
        if (!entries.length) { pending = {}; pendingCount = 0; failed = {}; }
        for (var key in cache) if (!demand[key]) delete cache[key];
        each(entries, function (entry) { apply(entry, cache[entry.key]); });
        stats.active = active; stats.nodes = entries.length; stats.retained = Object.keys(cache).length;
        if (pendingCount === 0) {
            var request = {}, count = 0;
            for (var k in demand) if (!cache[k] && !failed[k]) {
                request[k] = demand[k]; pending[k] = true; pendingCount++;
                if (++count === batchSize) break;
            }
            if (count) {
                stats.batches++; stats.requested += count; stats.maxPending = Math.max(stats.maxPending, pendingCount);
                N.getBaseData(request);
            }
        }
        if (entries.length) schedule(120);
    }
    function receive(response) {
        var pass = {}, demand = {}, clips = [];
        each(entries, function (entry) { entry.active = inViewport(entry, clips); if (entry.active) demand[entry.key] = true; });
        for (var key in response) {
            if (!owned[key]) { pass[key] = response[key]; continue; }
            if (pending[key]) { delete pending[key]; pendingCount--; }
            if (demand[key] && response[key]) cache[key] = response[key];
            else if (!response[key]) failed[key] = true;
            if (doc.querySelector('[data-nativeimgkey="' + key + '"]') ||
                doc.querySelector('[data-nativebgkey="' + key + '"]')) pass[key] = response[key];
            else delete C.imgData[key];
        }
        each(entries, function (entry) { apply(entry, cache[entry.key]); });
        if (timer !== null) { clearTimeout(timer); timer = null; }
        schedule(0);
        return pass;
    }
    C.__cnMemoriaImages = {enabled: false, receive: receive, refresh: refresh, stats: stats};
    return function () {
        if (C.__cnMemoriaImages.enabled) refresh();
        return original.apply(this, arguments);
    };
})`;

const WEB_FACTORY = `(function (C) {
    'use strict';
    if (C.__cnMemoriaWebImages) return C.__cnMemoriaWebImages;
    var doc = C.doc, entries = [], timer = null, loading = 0;
    var stats = {marker: 'CN_MEMORIA_WEB_WINDOW_V1', nodes: 0, active: 0,
        sources: 0, loading: 0, maxLoading: 0, requested: 0, released: 0};
    function schedule(delay) {
        if (timer === null) timer = setTimeout(function () { timer = null; refresh(); }, delay);
    }
    function connected(node) { return doc.documentElement.contains(node); }
    function iconOf(node) {
        for (var p = node.parentNode; p && p !== doc; p = p.parentNode)
            if (p.classList && p.classList.contains('userMemoriaIcon')) return p;
        return null;
    }
    function visible(e, clips) {
        if (!connected(e.node)) return false;
        var r = e.icon.getBoundingClientRect();
        if (!r.width || !r.height) return false;
        var l = 0, t = 0, right = window.innerWidth, bottom = window.innerHeight;
        for (var p = e.icon; p && p !== doc.documentElement; p = p.parentNode) {
            if (!p.getBoundingClientRect) continue;
            var clip = null;
            for (var j = 0; j < clips.length; j++) if (clips[j].node === p) { clip = clips[j]; break; }
            if (!clip) {
                var s = window.getComputedStyle(p);
                clip = {node: p, x: /hidden|scroll|auto|clip/.test(s.overflowX),
                    y: /hidden|scroll|auto|clip/.test(s.overflowY), rect: p.getBoundingClientRect(),
                    hidden: s.visibility === 'hidden' || s.display === 'none'};
                clips.push(clip);
            }
            if (clip.hidden) return false;
            if (clip.x) { l = Math.max(l, clip.rect.left); right = Math.min(right, clip.rect.right); }
            if (clip.y) { t = Math.max(t, clip.rect.top); bottom = Math.min(bottom, clip.rect.bottom); }
        }
        return r.right > l && r.left < right && r.bottom > t && r.top < bottom;
    }
    function release(e) {
        if (e.finish) {
            e.node.removeEventListener('load', e.finish);
            e.node.removeEventListener('error', e.finish);
            e.finish = null;
            loading--;
        }
        if (e.node.hasAttribute('src')) { e.node.removeAttribute('src'); stats.released++; }
    }
    function start(e) {
        if (e.failed || e.node.hasAttribute('src') || loading >= 8) return;
        var done = function (event) {
            if (e.finish !== done) return;
            e.node.removeEventListener('load', done);
            e.node.removeEventListener('error', done);
            e.finish = null;
            loading--;
            e.failed = event.type === 'error';
            if (!visible(e, [])) release(e);
            schedule(0);
        };
        e.finish = done;
        e.node.addEventListener('load', done);
        e.node.addEventListener('error', done);
        loading++;
        stats.maxLoading = Math.max(stats.maxLoading, loading);
        stats.requested++;
        e.node.setAttribute('src', e.path);
    }
    function refresh() {
        var found = doc.querySelectorAll('img[data-cn-memoria-web-src]'), i, e;
        for (i = 0; i < found.length; i++) {
            var node = found[i], path = node.getAttribute('data-cn-memoria-web-src'), icon = iconOf(node);
            if (!icon || !/^\\/magica\\/resource\\/image_web\\/memoria\\/memoria_[0-9]+_s\\.png$/.test(path || '')) continue;
            node.removeAttribute('data-cn-memoria-web-src');
            entries.push({node: node, icon: icon, path: path, active: false, failed: false, finish: null});
        }
        var live = [], clips = [], active = 0, sources = 0;
        for (i = 0; i < entries.length; i++) {
            e = entries[i];
            if (!connected(e.node)) { release(e); continue; }
            live.push(e);
            e.active = visible(e, clips);
            if (e.active) active++;
            else { release(e); e.failed = false; }
        }
        entries = live;
        for (i = 0; i < entries.length; i++) {
            e = entries[i];
            if (e.active) start(e);
            if (e.node.hasAttribute('src')) sources++;
        }
        stats.nodes = entries.length; stats.active = active; stats.sources = sources; stats.loading = loading;
        if (entries.length) schedule(120);
    }
    function defer(html) {
        html = html.replace(/(<img\\s+)src=(['"])(\\/magica\\/resource\\/image_web\\/memoria\\/memoria_[0-9]+_s\\.png)\\2/g,
            '$1data-cn-memoria-web-src=$2$3$2');
        schedule(0);
        return html;
    }
    return (C.__cnMemoriaWebImages = {defer: defer, stats: stats});
})`;

export function handlesMemoriaImages(relPath: string): boolean {
  return TARGETS.has(relPath);
}

export function applyMemoriaImages(relPath: string, text: string): string {
  if (!handlesMemoriaImages(relPath)) return text;
  if (relPath === 'js/view/memoria/UserMemoriaListPartsView.js') {
    const prefix =
      '"use strict";define(["underscore","backbone","backboneCommon","ajaxControl","js/memoria/MemoriaPopup","cardUtil","command"],function(_,Backbone,common,ajaxControl,popupSet,cardUtil,cmd){';
    const render = 'this.el.innerHTML=this.parentView.memoriaPartsTemplate({model:this.model.toJSON()})';
    if (text.includes('CN_MEMORIA_WEB_WINDOW_V1') || !text.startsWith(prefix) || !occursOnce(text, render)) {
      return text;
    }
    return text
      .split(prefix)
      .join(`${prefix}var cnMemoriaWeb=${WEB_FACTORY}(common);`)
      .split(render)
      .join('this.el.innerHTML=cnMemoriaWeb.defer(this.parentView.memoriaPartsTemplate({model:this.model.toJSON()}))');
  }
  if (
    text.includes('CN_MEMORIA_IMAGE_WINDOW_V1') ||
    text.includes('common.__cnMemoriaImages.receive(res)') ||
    text.includes('a.__cnMemoriaImages.receive(c)')
  ) {
    return text;
  }
  if (relPath === 'js/_common/backboneCommon.js') {
    let target = `common.getNativeObj=${ORIGINAL}`;
    if (occursOnce(text, target)) {
      return text.split(target).join(`common.getNativeObj=${FACTORY}(common,cmd,${ORIGINAL})`);
    }
    target = `a.getNativeObj=${COMPACT_ORIGINAL}`;
    if (!text.startsWith('define(["jquery","underscore","backbone"],function(l,q,x){') || !occursOnce(text, target)) {
      return text;
    }
    return text
      .split(target)
      .join(`a.getNativeObj=${FACTORY}(a,{getBaseData:function(r){return require("command").getBaseData(r);}},${COMPACT_ORIGINAL})`);
  }

  // commonEvent.js
  let target = '$.extend(common.imgData,res),setNativeImg()';
  let install = '$(document).on(common.cgti';
  let at = text.indexOf(install);
  if (at >= 0 && occursOnce(text, target)) {
    const updated =
      text.slice(0, at) + 'common.__cnMemoriaImages&&(common.__cnMemoriaImages.enabled=true),' + text.slice(at);
    return updated
      .split(target)
      .join('$.extend(common.imgData,common.__cnMemoriaImages?common.__cnMemoriaImages.receive(res):res),setNativeImg()');
  }

  target = '$.extend(a.imgData,c);g()';
  install = '$("#baseReceive").on("getBaseData",function(b,c){';
  if (
    !text.startsWith(
      'define(["underscore","backbone","backboneCommon","ajaxControl","command"],function(e,h,a,k,d){'
    ) ||
    !occursOnce(text, target) ||
    !occursOnce(text, install)
  ) {
    return text;
  }
  at = text.indexOf(install);
  const updated =
    text.slice(0, at) +
    '/*CN_MEMORIA_IMAGE_WINDOW_V1*/a.__cnMemoriaImages&&(a.__cnMemoriaImages.enabled=true);' +
    text.slice(at);
  return updated
    .split(target)
    .join('$.extend(a.imgData,a.__cnMemoriaImages?a.__cnMemoriaImages.receive(c):c);g()');
}
