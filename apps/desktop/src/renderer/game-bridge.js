/* SPDX-License-Identifier: GPL-3.0-only */
/* Desktop Game WebView Bridge (runs inside #gameFrame before runtime.js & start.js)
 * Strictly aligned with reverse-engineered T1/T2/T3 specs (libmadomagi_native.so v1.8.2).
 */
(function (root) {
  'use strict';

  var parentStage =
    root.parent && root.parent !== root && root.parent.__MAGIA_STAGE_BRIDGE__
      ? root.parent.__MAGIA_STAGE_BRIDGE__
      : null;

  var commandLog = [];

  // Preserve console.log so base.js L1 (`window.isDebug||(window.console.log=function(){})`) does not silence logs
  if (root.console && typeof root.console.log === 'function') {
    var origConsoleLog = root.console.log.bind(root.console);
    try {
      Object.defineProperty(root.console, 'log', {
        get: function () {
          return origConsoleLog;
        },
        set: function () {},
        configurable: true,
      });
    } catch (_) {
      // ignore if non-configurable
    }
  }

  // Lock window.isBrowser = false and window.isDebug = false:
  // 1. base.js L130 `if (!window.isBrowser || window.isDebug)` stays true -> router boots normally.
  // 2. base.js L133 `"Win32"|"Win64"` cannot overwrite isBrowser to true.
  // 3. CharaEnhancementTree.js & backboneCommon.js will NOT trigger `isDebug && isBrowser` sync bypasses or #debugScrollOuter.
  // 4. Desktop UA keeps backboneCommon.cgti === "click" naturally.
  Object.defineProperty(root, 'isBrowser', {
    get: function () {
      return false;
    },
    set: function () {},
    configurable: true,
  });
  Object.defineProperty(root, 'isDebug', {
    get: function () {
      return false;
    },
    set: function () {},
    configurable: true,
  });

  root.g_sns = 'win-offline-user';
  root.app_ver = '1.8.2';

  // Bind CNOfflineHost synchronously to Electron's ipcRenderer.sendSync preload bridge in parent/top shell
  if (root.parent && root.parent !== root && root.parent.CNOfflineHost) {
    root.CNOfflineHost = root.parent.CNOfflineHost;
  } else if (root.top && root.top !== root && root.top.CNOfflineHost) {
    root.CNOfflineHost = root.top.CNOfflineHost;
  } else if (!root.CNOfflineHost) {
    console.warn('[GameBridge] CNOfflineHost unavailable at boot:', root.location && root.location.href, 'isTop=', root === root.top);
  }

  // Exact 8 jQuery DOM callback channels defined in base.js L128
  var CHANNEL_MAP = {
    nativeCallback: { selector: '#commandDiv', eventName: 'nativeCallback' },
    saveDataCallback: { selector: '#commandDiv', eventName: 'saveDataCallback' },
    purchaseCallback: { selector: '#commandDiv', eventName: 'purchaseCallback' },
    getBaseData: { selector: '#baseReceive', eventName: 'getBaseData' },
    configCallback: { selector: '#configCallback', eventName: 'configCallback' },
    androidBackKey: { selector: '#androidBackKey', eventName: 'androidBackKey' },
    questRetire: { selector: '#questRetire', eventName: 'questRetire' },
    suspendAwake: { selector: '#suspendAwake', eventName: 'suspendAwake' },
  };

  // 10 unregistered legacy codes + 2 noop stubs (must NOT emit nativeCallback)
  var IGNORED_CODES = {
    24: true,
    80: true,
    96: true,
    291: true,
    292: true,
    420: true,
    421: true,
    422: true,
    510: true,
    511: true,
    512: true,
    524: true,
  };

  function showToast(msg, isError) {
    if (parentStage && typeof parentStage.toast === 'function') {
      parentStage.toast(msg, isError);
    } else {
      console.log('[MagiaDesktop]', msg);
    }
  }

  /**
   * Dispatches a Native -> JS callback strictly distinguishing 0-arg vs 1-arg invocations.
   */
  function emitCallback(callbackName, hasArg, arg, delayMs) {
    var name = callbackName && typeof callbackName === 'string' ? callbackName.trim() : 'nativeCallback';
    if (!name) name = 'nativeCallback';
    // Ensure objects/arrays delivered from parent shell belong to this iframe's realm (for `instanceof Array` checks)
    var localArg = arg;
    if (hasArg && arg && typeof arg === 'object') {
      try {
        localArg = root.JSON.parse(JSON.stringify(arg));
      } catch (_) {
        localArg = arg;
      }
    }
    var fire = function () {
      var fn = root[name];
      if (typeof fn === 'function') {
        if (hasArg) fn(localArg);
        else fn();
        return;
      }
      var $ = root.jQuery || root.$;
      var ch = CHANNEL_MAP[name];
      if ($ && ch) {
        if (hasArg) $(ch.selector).trigger(ch.eventName, [localArg]);
        else $(ch.selector).trigger(ch.eventName);
      } else if ($) {
        if (hasArg) $('#commandDiv').trigger(name, [localArg]);
        else $('#commandDiv').trigger(name);
      }
    };
    if (delayMs === 0) {
      fire();
    } else {
      root.setTimeout(fire, typeof delayMs === 'number' ? delayMs : 8);
    }
  }

  function emitNoArg(callbackName, delayMs) {
    emitCallback(callbackName || 'nativeCallback', false, undefined, delayMs);
  }

  function emitWithArg(callbackName, arg, delayMs) {
    emitCallback(callbackName || 'nativeCallback', true, arg, delayMs);
  }

  // Direct DOM image binding for command 60 (DATA_GET_BASE64) using direct /magica/* URLs
  // + T1 6-prefix placeholder fallback, avoiding base64 bloat while keeping backboneCommon.imgData compatible.
  var resolvedImgUrls = Object.create(null);
  function applyResolvedBase64Dom() {
    var doc = root.document;
    if (!doc) return;
    var keys = Object.keys(resolvedImgUrls);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var url = resolvedImgUrls[k];
      var escaped = k.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      var imgNodes = doc.querySelectorAll('[data-nativeimgkey="' + escaped + '"]');
      for (var j = 0; j < imgNodes.length; j++) {
        imgNodes[j].dataset.nativeimgkey = '';
        imgNodes[j].src = url;
      }
      var bgNodes = doc.querySelectorAll('[data-nativebgkey="' + escaped + '"]');
      for (var m = 0; m < bgNodes.length; m++) {
        bgNodes[m].dataset.nativebgkey = '';
        bgNodes[m].style.backgroundImage = 'url("' + url + '")';
      }
    }
  }

  function formatSuspendAwakeStamp() {
    var d = new Date();
    var p = function (n) {
      return n < 10 ? '0' + n : String(n);
    };
    return (
      d.getFullYear() +
      '/' +
      p(d.getMonth() + 1) +
      '/' +
      p(d.getDate()) +
      ' ' +
      p(d.getHours()) +
      ':' +
      p(d.getMinutes()) +
      ':' +
      p(d.getSeconds())
    );
  }

  // Expose reverse callback receiver to parent shell (stage / media / emotion board)
  root.__MAGIA_GAME_BRIDGE__ = {
    emitCallback: emitCallback,
    emitNoArg: emitNoArg,
    emitWithArg: emitWithArg,
    triggerAndroidBackKey: function () {
      emitNoArg('androidBackKey', 0);
    },
    triggerQuestRetire: function () {
      emitNoArg('questRetire', 0);
    },
    triggerSuspendAwake: function () {
      emitWithArg('suspendAwake', formatSuspendAwakeStamp(), 0);
    },
    navigateHash: function (fragment) {
      if (typeof fragment === 'string' && fragment.length > 0) {
        root.location.hash = fragment.charAt(0) === '#' ? fragment : '#' + fragment;
      }
    },
    getCommandLog: function () {
      return commandLog.slice();
    },
  };

  function handleNativeCommand(rawCmd) {
    var text = String(rawCmd || '');
    var body = text.indexOf('game:') === 0 ? text.slice(5) : text;
    var comma = body.indexOf(',');
    var codeStr = (comma >= 0 ? body.slice(0, comma) : body).trim();
    var codeMatch = /^[+-]?\d+/.exec(codeStr);
    var codeNum = codeMatch ? parseInt(codeMatch[0], 10) : -1;
    var payloadRaw = comma >= 0 ? body.slice(comma + 1) : '';
    var payloadObj = null;
    if (payloadRaw) {
      try {
        payloadObj = JSON.parse(payloadRaw);
      } catch (_) {
        payloadObj = null;
      }
    }

    commandLog.push({ t: Date.now(), code: codeNum, codeStr: codeStr, payload: payloadRaw.slice(0, 240) });
    if (commandLog.length > 300) commandLog.shift();
    if (parentStage && typeof parentStage.logCommand === 'function') {
      parentStage.logCommand(text);
    }

    // Drop unregistered legacy codes & 4B RET stubs silently
    if (IGNORED_CODES[codeNum]) {
      return;
    }

    // ================= Bucket 0: DataCommand (1..97) =================
    if (codeNum === 1) {
      return;
    }
    if (codeNum === 2) {
      var cb2 = payloadObj && typeof payloadObj.callback === 'string' ? payloadObj.callback : 'nativeCallback';
      emitNoArg(cb2);
      return;
    }
    if (codeNum === 3) {
      emitNoArg('nativeCallback');
      return;
    }
    if (codeNum === 4) {
      var paths = Array.isArray(payloadObj) ? payloadObj : [];
      var exists = parentStage && typeof parentStage.assetExists === 'function' ? parentStage.assetExists(paths) : false;
      emitWithArg('nativeCallback', { isExist: Boolean(exists) });
      return;
    }
    if (codeNum === 5 || codeNum === 6 || codeNum === 7 || codeNum === 8) {
      if (parentStage && typeof parentStage.handleTouches === 'function') {
        parentStage.handleTouches(codeNum, Array.isArray(payloadObj) ? payloadObj : []);
      }
      return;
    }
    if (codeNum === 10 || codeNum === 11) {
      if (codeNum === 11) emitWithArg('purchaseCallback', { resultCode: 'cancel' });
      return;
    }
    if (codeNum === 12) {
      emitWithArg(payloadRaw.trim() || 'nativeCallback', { product_ids: [] });
      return;
    }
    if (codeNum === 20) {
      root.g_sns = 'win-offline-user';
      return;
    }
    if (codeNum === 21) {
      root.app_ver = '1.8.2';
      if (typeof root.appVersionGet === 'function') root.appVersionGet('1.8.2');
      return;
    }
    if (codeNum === 22) {
      var dlConf =
        parentStage && typeof parentStage.getDownloadConfig === 'function'
          ? parentStage.getDownloadConfig()
          : { voice: 1, movie: 1 };
      emitWithArg(payloadRaw.trim() || 'nativeCallback', {
        voice: dlConf && dlConf.voice ? 1 : 0,
        movie: dlConf && dlConf.movie ? 1 : 0,
      });
      return;
    }
    if (codeNum === 23) {
      // Exact native contract: bootCount MUST be integer; default callback is setDeviceInfo
      emitWithArg(payloadRaw.trim() || 'setDeviceInfo', {
        modelName: 'MAGIA-Windows',
        osVersion: 'Win11',
        bootCount: 1,
      });
      return;
    }
    if (codeNum === 25) {
      return;
    }
    if (codeNum === 26) {
      if (parentStage && typeof parentStage.setDownloadConfig === 'function' && payloadObj && typeof payloadObj === 'object') {
        parentStage.setDownloadConfig({ movie: Number(payloadObj.movie) ? 1 : 0 });
      }
      return;
    }
    if (codeNum === 27) {
      var cb27 = payloadRaw.trim() || 'nativeCallback';
      var storedStory =
        parentStage && typeof parentStage.getStorySaveData === 'function'
          ? parentStage.getStorySaveData()
          : null;
      if (storedStory && typeof storedStory === 'object' && storedStory.storyId) {
        emitWithArg(cb27, storedStory);
      } else {
        // No stored interrupted story -> MUST emit 0-arg callback (never null!)
        emitNoArg(cb27);
      }
      return;
    }
    if (codeNum === 30) {
      if (typeof root.fontDataGet === 'function') root.fontDataGet({});
      return;
    }
    if (codeNum === 40 || codeNum === 41) {
      emitNoArg('nativeCallback');
      return;
    }
    if (codeNum === 50) {
      if (parentStage && typeof parentStage.openExternalUrl === 'function') {
        parentStage.openExternalUrl(payloadRaw);
      }
      return;
    }
    if (codeNum === 60) {
      if (payloadObj && typeof payloadObj === 'object') {
        var mapped =
          parentStage && typeof parentStage.resolveBase64Paths === 'function'
            ? parentStage.resolveBase64Paths(payloadObj)
            : null;
        if (!mapped) {
          mapped = {};
          Object.keys(payloadObj).forEach(function (k) {
            mapped[k] = '/magica/' + String(payloadObj[k] || '').replace(/^\/+/, '');
          });
        }
        Object.keys(mapped).forEach(function (k) {
          resolvedImgUrls[k] = mapped[k];
        });
        root.setTimeout(applyResolvedBase64Dom, 8);
      }
      return;
    }
    if (codeNum === 62) {
      // Native setClipboard ALWAYS writes raw payload string without JSON unwrapping
      if (parentStage && typeof parentStage.clipboardSet === 'function') {
        parentStage.clipboardSet(payloadRaw);
      }
      return;
    }
    if (codeNum === 63) {
      // Native getClipboard returns bare string argument (NOT {text: val})
      var clipVal = parentStage && typeof parentStage.clipboardGet === 'function' ? parentStage.clipboardGet() : '';
      emitWithArg(payloadRaw.trim() || 'nativeCallback', String(clipVal || ''));
      return;
    }
    if (codeNum === 70) {
      emitWithArg(payloadRaw.trim() || 'nativeCallback', '');
      return;
    }
    if (codeNum === 71 || codeNum === 81 || codeNum === 82) {
      return;
    }
    if (codeNum === 90) {
      var cb90 = payloadObj && typeof payloadObj.callback === 'string' ? payloadObj.callback : 'nativeCallback';
      if (parentStage && typeof parentStage.openEditBox === 'function') {
        parentStage.openEditBox(payloadObj || {}, function (result) {
          if (result) emitWithArg(cb90, result, 0);
        });
      } else {
        emitWithArg(cb90, {
          resultCode: 'success',
          text: payloadObj && typeof payloadObj.text === 'string' ? payloadObj.text : '',
        });
      }
      return;
    }
    if (codeNum === 95) {
      emitWithArg('nativeCallback', { replayId: '' });
      return;
    }
    if (codeNum === 97) {
      emitWithArg(payloadRaw.trim() || 'nativeCallback', '3.0.0');
      return;
    }

    // ================= Bucket 1: SoundCommand (100..131) =================
    if (codeNum >= 100 && codeNum <= 131) {
      if (parentStage && typeof parentStage.audioCommand === 'function') {
        parentStage.audioCommand(codeNum, payloadRaw, {
          emitNoArg: emitNoArg,
          emitWithArg: emitWithArg,
        });
        return;
      }
      // Safe fallback before media-runtime is attached
      if (codeNum === 105) {
        emitWithArg(payloadRaw.trim() || 'nativeCallback', { bgm: 0.8 });
      } else if (codeNum === 115) {
        emitWithArg(payloadRaw.trim() || 'nativeCallback', { se: 0.8 });
      } else if (codeNum === 125) {
        emitWithArg(payloadRaw.trim() || 'nativeCallback', { vo: 1.0 });
      } else if (codeNum === 120) {
        emitNoArg('nativeCallback');
      }
      return;
    }

    // ================= Bucket 4 & 6: DisplayCommand (400..491, 600..631) =================
    if (codeNum === 400) {
      // Exact native truthiness: ONLY payloadRaw === "true" shows WebView; empty or anything else hides it
      var visible = payloadRaw === 'true';
      if (parentStage && typeof parentStage.setWebViewVisible === 'function') {
        parentStage.setWebViewVisible(visible);
      }
      return;
    }
    if (codeNum === 410) {
      if (parentStage && typeof parentStage.changeBg === 'function') {
        parentStage.changeBg(payloadObj);
      }
      return;
    }
    if (codeNum === 411) {
      if (parentStage && typeof parentStage.removeBg === 'function') {
        parentStage.removeBg();
      }
      return;
    }
    if (codeNum === 481 || codeNum === 482) {
      if (parentStage && typeof parentStage.stageL2dCommand === 'function') {
        parentStage.stageL2dCommand(codeNum, payloadObj, {
          emitNoArg: emitNoArg,
          emitWithArg: emitWithArg,
        });
      } else if (codeNum === 481) {
        var v481 = payloadObj && typeof payloadObj.voice === 'string' ? payloadObj.voice : '';
        emitWithArg('nativeCallback', v481);
      }
      return;
    }
    if (
      codeNum === 430 ||
      codeNum === 431 ||
      codeNum === 432 ||
      codeNum === 433 ||
      (codeNum >= 450 && codeNum <= 491) ||
      (codeNum >= 600 && codeNum <= 631)
    ) {
      if (parentStage && typeof parentStage.displayCommand === 'function') {
        parentStage.displayCommand(codeNum, payloadRaw, payloadObj, {
          emitNoArg: emitNoArg,
          emitWithArg: emitWithArg,
        });
      } else {
        // Native callback contracts for Display* when lightweight renderer is not mounted
        if (codeNum === 430 && payloadObj) emitNoArg('nativeCallback');
        else if (codeNum === 432) emitNoArg('nativeCallback');
        else if (codeNum === 460 && payloadObj && payloadObj.callback) emitNoArg(String(payloadObj.callback));
        else if (codeNum === 630) emitNoArg('nativeCallback');
      }
      return;
    }

    // ================= Bucket 5: NotificationCommand (500..523) =================
    if (codeNum === 500) {
      emitWithArg(payloadRaw.trim() || 'nativeCallback', { pnote: 0 });
      return;
    }
    if (codeNum === 520) {
      emitWithArg(payloadRaw.trim() || 'nativeCallback', { ap: 0 });
      return;
    }
    if (codeNum >= 501 && codeNum <= 523) {
      return;
    }

    // ================= Bucket 2, 3 & 10: SceneCommand =================
    if (codeNum === 203) {
      if (payloadObj && payloadObj.url) {
        var hashIdx = String(payloadObj.url).indexOf('#');
        if (hashIdx >= 0) root.location.hash = String(payloadObj.url).slice(hashIdx);
      }
      root.location.reload();
      return;
    }
    if (codeNum === 221) {
      emitNoArg('nativeCallback');
      return;
    }
    if (codeNum === 222) {
      emitWithArg(payloadRaw.trim() || 'nativeCallback', { deleteVoice: 0, deleteMovie: 0 });
      return;
    }
    if (codeNum === 223 || codeNum === 211 || codeNum === 201 || codeNum === 202) {
      return;
    }
    if (codeNum === 231 || codeNum === 232) {
      if (parentStage && typeof parentStage.pushGacha === 'function') {
        parentStage.pushGacha(codeNum, payloadObj, function () {
          emitWithArg('nativeCallback', 'GachaResult', 0);
        });
      } else {
        emitWithArg('nativeCallback', 'GachaResult');
      }
      return;
    }
    if (codeNum === 233) {
      if (parentStage && typeof parentStage.popGacha === 'function') {
        parentStage.popGacha();
      }
      return;
    }
    if (codeNum === 241 || codeNum === 251) {
      if (parentStage && typeof parentStage.pushGrowthScene === 'function') {
        parentStage.pushGrowthScene(codeNum, payloadObj, function () {
          emitNoArg('nativeCallback', 0);
        });
      } else {
        emitNoArg('nativeCallback');
      }
      return;
    }
    if (codeNum === 261 || codeNum === 262 || codeNum === 263 || codeNum === 264) {
      if (parentStage && typeof parentStage.storyCommand === 'function') {
        parentStage.storyCommand(codeNum, payloadObj || {}, {
          emitNoArg: emitNoArg,
          emitWithArg: emitWithArg,
        });
      } else if (codeNum === 263) {
        emitWithArg('nativeCallback', { alternativeIdList: [] });
      } else {
        emitNoArg('nativeCallback');
      }
      return;
    }
    if (codeNum === 271 || codeNum === 272 || codeNum === 275 || codeNum === 1005) {
      if (parentStage && typeof parentStage.battleCommand === 'function') {
        parentStage.battleCommand(codeNum, payloadRaw, payloadObj || {}, {
          emitNoArg: emitNoArg,
          emitWithArg: emitWithArg,
        });
      } else if (codeNum === 275) {
        emitNoArg('nativeCallback');
      }
      return;
    }
    if (codeNum === 280 || codeNum === 284) {
      emitWithArg('nativeCallback', { isSuccess: false, message: 'Desktop camera disabled' });
      return;
    }
    if (codeNum === 301 || codeNum === 302) {
      var cb301 = payloadObj && typeof payloadObj.callback === 'string' ? payloadObj.callback : 'nativeCallback';
      if (parentStage && typeof parentStage.topSceneCommand === 'function') {
        parentStage.topSceneCommand(codeNum, payloadObj, {
          emitNoArg: emitNoArg,
          callbackName: cb301,
        });
      } else if (codeNum === 301) {
        emitNoArg(cb301);
      }
      return;
    }
    if (codeNum === 311 || codeNum === 312) {
      if (parentStage && typeof parentStage.stageL2dCommand === 'function') {
        parentStage.stageL2dCommand(codeNum, payloadObj, {
          emitNoArg: emitNoArg,
          emitWithArg: emitWithArg,
        });
      }
      return;
    }
    if (codeNum === 321) {
      if (parentStage && typeof parentStage.battleCommand === 'function') {
        parentStage.battleCommand(321, payloadRaw, payloadObj, {
          emitNoArg: emitNoArg,
          emitWithArg: emitWithArg,
        });
      } else {
        // Fallback when battle stage is absent -> 0-arg callback on dynamic name (saveDataCallback)
        emitNoArg(payloadRaw.trim() || 'nativeCallback');
      }
      return;
    }
    if (codeNum === 331) {
      if (parentStage && typeof parentStage.storyCommand === 'function') {
        parentStage.storyCommand(331, payloadObj || {}, {
          emitNoArg: emitNoArg,
          emitWithArg: emitWithArg,
        });
      } else {
        var cb331 = payloadObj && typeof payloadObj.callback === 'string' ? payloadObj.callback : 'nativeCallback';
        emitWithArg(cb331, 'prologue');
      }
      return;
    }
    if (codeNum === 351 || codeNum === 352 || codeNum === 353 || codeNum === 361) {
      if (parentStage && typeof parentStage.movieCommand === 'function') {
        parentStage.movieCommand(codeNum, payloadRaw, function () {
          emitNoArg('nativeCallback', 0);
        });
      } else if (codeNum !== 352) {
        emitNoArg('nativeCallback');
      }
      return;
    }
    if (codeNum >= 1000 && codeNum <= 1004) {
      if (parentStage && typeof parentStage.emotionBoardCommand === 'function') {
        parentStage.emotionBoardCommand(codeNum, payloadObj, {
          emitNoArg: emitNoArg,
          emitWithArg: emitWithArg,
        });
      } else if (codeNum === 1000 || codeNum === 1003) {
        emitNoArg('nativeCallback');
      }
      return;
    }

    // ================= Unified Event Map Engine (40 commands / 9 SceneLayers / 8 Families) =================
    var isEventMapCode =
      (codeNum >= 341 && codeNum <= 345) ||
      (codeNum >= 363 && codeNum <= 369) ||
      (codeNum >= 371 && codeNum <= 373) ||
      (codeNum >= 381 && codeNum <= 386) ||
      (codeNum >= 391 && codeNum <= 398) ||
      (codeNum >= 1006 && codeNum <= 1009) ||
      (codeNum >= 1020 && codeNum <= 1026);
    if (isEventMapCode) {
      if (parentStage && typeof parentStage.eventMapCommand === 'function') {
        parentStage.eventMapCommand(codeNum, payloadRaw, payloadObj, {
          emitNoArg: emitNoArg,
          emitWithArg: emitWithArg,
        });
      } else {
        // Standalone fallback without shell host
        if (codeNum === 363) emitWithArg('nativeCallback', 'SCENE_PUSH_EVENT_RAID');
        else if (codeNum === 365) emitWithArg('nativeCallback', 'SCENE_SHOW_REWARD_EVENT_RAID');
        else if (codeNum === 366) emitWithArg('nativeCallback', 'SCENE_APP_BOSS_EVENT_RAID');
        else if (codeNum === 397) emitWithArg('nativeCallback', 'SCENE_APP_ENEMY_EVENT_RAID');
        else if (
          codeNum === 371 ||
          codeNum === 381 ||
          codeNum === 391 ||
          codeNum === 393 ||
          codeNum === 395 ||
          codeNum === 398 ||
          codeNum === 1008 ||
          codeNum === 1025
        ) {
          emitNoArg('nativeCallback');
        }
      }
      return;
    }
  }

  root.__MAGIA_COMMAND_LOG__ = commandLog;

  // Provide BOTH Android & WKWebView native bridge channels immediately at t=0
  // so base.js L131's very first synchronous getAppVersion()/getDeviceInfo() calls are NEVER dropped
  // before RequireJS finishes defining 'command' (fixes window.app_ver="" stall on #/TopPage).
  root.androidCommand = {
    jsCallback: function (msg) {
      handleNativeCommand(msg);
    },
  };
  if (!root.webkit) {
    root.webkit = {
      messageHandlers: {
        gameCommand: {
          postMessage: function (msg) {
            handleNativeCommand(msg);
          },
        },
      },
    };
  }

  // Also lock RequireJS command.sendCommand so nothing can overwrite it later
  var hookTimer = root.setInterval(function () {
    if (typeof root.require !== 'function') return;
    try {
      var cmd = root.require('command');
      if (cmd && cmd.sendCommand && !cmd.__magiaDesktopHooked) {
        Object.defineProperty(cmd, 'sendCommand', {
          get: function () {
            return handleNativeCommand;
          },
          set: function () {},
          configurable: true,
        });
        cmd.__magiaDesktopHooked = true;
        root.clearInterval(hookTimer);
      }
    } catch (_) {
      // Wait until RequireJS defines 'command'
    }
  }, 30);

  // Desktop mouse pointer & wheel adapter for native scene touch wrappers (DEFECT-04)
  // Covers Emotion Board (#touchWrap) and all activity maps (#mapWrap, #chartWrap, #nativeTouchWrap).
  var activeMousePointerId = null;
  var activeMouseWrapId = null;
  var activeMouseDownX = 0;
  var activeMouseDownY = 0;
  var activeMouseDragged = false;

  function toLogicalTouchPoint(e) {
    var doc = root.document;
    var rect = doc && doc.documentElement ? doc.documentElement.getBoundingClientRect() : null;
    var w = rect && rect.width > 0 ? rect.width : 1024;
    var h = rect && rect.height > 0 ? rect.height : 576;
    var x = ((e.clientX - (rect ? rect.left : 0)) * 1024) / w;
    var y = ((e.clientY - (rect ? rect.top : 0)) * 576) / h;
    return [{ identifier: 1, clientX: x, clientY: y }];
  }

  function closeEmotionDetailIfOpen() {
    var doc = root.document;
    if (!doc) return false;
    var pointData = doc.getElementById('pointData');
    if (pointData && pointData.classList.contains('show')) {
      var getListData = doc.getElementById('getListData');
      if (getListData && getListData.classList.contains('show')) {
        var moreDetail = doc.getElementById('moreDetail');
        if (moreDetail) moreDetail.click();
        return true;
      }
      pointData.classList.remove('show');
      pointData.classList.add('hide');
      var richeWrap = doc.getElementById('richeWrap');
      if (richeWrap) richeWrap.classList.remove('show');
      ['changeChara', 'scaleChangePlus', 'scaleChangeMinus', 'resetPosition'].forEach(function (id) {
        var el = doc.getElementById(id);
        if (el) el.classList.remove('hide');
      });
      return true;
    }
    return false;
  }

  function closeNativeMapDrawerIfOpen(wrapId) {
    var doc = root.document;
    if (!doc) return false;

    // 1. EventBranch (#chartWrap): close #questDetail.open and resume branch (372)
    if (wrapId === 'chartWrap') {
      var questDetail = doc.getElementById('questDetail');
      if (questDetail && (questDetail.classList.contains('open') || questDetail.classList.contains('show'))) {
        var closeBtn = questDetail.querySelector('.closeBtn, .btnClose, #detailClose');
        if (closeBtn && typeof closeBtn.click === 'function') {
          closeBtn.click();
        } else {
          questDetail.classList.remove('open');
          questDetail.classList.remove('show');
        }
        handleNativeCommand('372');
        return true;
      }
    }

    // 2. EventWitch / PuellaHistoria (#nativeTouchWrap): close #battleInfoSec.show
    if (wrapId === 'nativeTouchWrap' || wrapId === 'mapWrap') {
      var battleInfoSec = doc.getElementById('battleInfoSec');
      if (battleInfoSec && battleInfoSec.classList.contains('show')) {
        var bClose = battleInfoSec.querySelector('.closeBtn, .btnClose, #battleInfoClose');
        if (bClose && typeof bClose.click === 'function') {
          bClose.click();
        } else {
          battleInfoSec.classList.remove('show');
        }
        if (parentStage && typeof parentStage.isEventMapLayerActive === 'function' && parentStage.isEventMapLayerActive(14)) {
          handleNativeCommand('385,{"enable":true}');
        }
        return true;
      }
    }
    return false;
  }

  function isInteractiveHudElement(target, wrapEl) {
    if (!target || target === wrapEl) return false;
    if (typeof target.closest !== 'function') return false;
    return Boolean(
      target.closest(
        'button, a, input, select, textarea, .TE, .se_decide, .se_cancel, .se_tabs, .linkBtn, .popupArea, #questDetail, #battleInfoSec, #pointData, #scaleChangePlus, #scaleChangeMinus, #resetPosition'
      )
    );
  }

  function isNativeSceneTouchWrap(target) {
    if (!target || typeof target.closest !== 'function') return null;
    var wrap = target.closest('#touchWrap,#mapWrap,#chartWrap,#nativeTouchWrap');
    if (!wrap) return null;
    if (isInteractiveHudElement(target, wrap)) return null;
    // On #touchWrap ensure either Emotion Board or an active Event Map layer is mounted
    if (wrap.id === 'touchWrap') {
      var hasEmotion = Boolean(root.document && root.document.getElementById('scaleChangePlus'));
      var hasEventMap = Boolean(
        parentStage &&
          typeof parentStage.isEventMapLayerActive === 'function' &&
          (parentStage.isEventMapLayerActive(14) ||
            parentStage.isEventMapLayerActive(15) ||
            parentStage.isEventMapLayerActive(13) ||
            parentStage.isEventMapLayerActive(16) ||
            parentStage.isEventMapLayerActive(12) ||
            parentStage.isEventMapLayerActive(17) ||
            parentStage.isEventMapLayerActive(36))
      );
      if (!hasEmotion && !hasEventMap) return null;
    }
    return wrap;
  }

  root.addEventListener(
    'pointerdown',
    function (e) {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      var wrap = isNativeSceneTouchWrap(e.target);
      if (!wrap) return;
      e.preventDefault();
      var pts = toLogicalTouchPoint(e);
      activeMousePointerId = e.pointerId;
      activeMouseWrapId = wrap.id;
      activeMouseDownX = pts[0].clientX;
      activeMouseDownY = pts[0].clientY;
      activeMouseDragged = false;
      try {
        wrap.setPointerCapture(e.pointerId);
      } catch (_) {}
      if (wrap.id === 'touchWrap') {
        closeEmotionDetailIfOpen();
      }
      handleNativeCommand('5,' + JSON.stringify(pts));
    },
    true
  );

  root.addEventListener(
    'pointermove',
    function (e) {
      if (activeMousePointerId === null || e.pointerId !== activeMousePointerId) return;
      e.preventDefault();
      var pts = toLogicalTouchPoint(e);
      var dx = pts[0].clientX - activeMouseDownX;
      var dy = pts[0].clientY - activeMouseDownY;
      if (!activeMouseDragged && dx * dx + dy * dy >= 144) {
        activeMouseDragged = true;
      }
      handleNativeCommand('6,' + JSON.stringify(pts));
    },
    true
  );

  root.addEventListener(
    'pointerup',
    function (e) {
      if (activeMousePointerId === null || e.pointerId !== activeMousePointerId) return;
      e.preventDefault();
      var pts = toLogicalTouchPoint(e);
      var wrapId = activeMouseWrapId;
      var wasDrag = activeMouseDragged;
      activeMousePointerId = null;
      activeMouseWrapId = null;
      activeMouseDragged = false;
      if (!wasDrag && (wrapId === 'chartWrap' || wrapId === 'nativeTouchWrap' || wrapId === 'mapWrap')) {
        if (closeNativeMapDrawerIfOpen(wrapId)) {
          handleNativeCommand('8');
          return;
        }
      }
      handleNativeCommand('7,' + JSON.stringify(pts));
    },
    true
  );

  root.addEventListener(
    'pointercancel',
    function (e) {
      if (activeMousePointerId === null || e.pointerId !== activeMousePointerId) return;
      activeMousePointerId = null;
      activeMouseWrapId = null;
      activeMouseDragged = false;
      handleNativeCommand('8');
    },
    true
  );

  // Desktop mouse wheel adapter:
  // 1) Scene0 (Layer 36) active on #nativeTouchWrap -> steps horizontal filmstrip (+/- 130*s)
  // 2) #touchWrap / #mapWrap / #nativeTouchWrap with visible #scaleChangePlus / #scaleChangeMinus -> zoom
  root.addEventListener(
    'wheel',
    function (e) {
      var target = e.target;
      var wrap =
        target && typeof target.closest === 'function'
          ? target.closest('#touchWrap,#mapWrap,#nativeTouchWrap')
          : null;
      if (!wrap) return;

      if (
        wrap.id === 'nativeTouchWrap' &&
        parentStage &&
        typeof parentStage.isEventMapLayerActive === 'function' &&
        parentStage.isEventMapLayerActive(36) &&
        typeof parentStage.eventMapWheel === 'function'
      ) {
        var pts = toLogicalTouchPoint(e);
        e.preventDefault();
        parentStage.eventMapWheel(e.deltaY, pts[0].clientX, pts[0].clientY);
        return;
      }

      var btnId = e.deltaY < 0 ? 'scaleChangePlus' : 'scaleChangeMinus';
      var btn = root.document && root.document.getElementById(btnId);
      if (btn && !btn.classList.contains('off') && !btn.classList.contains('hide')) {
        e.preventDefault();
        btn.click();
      }
    },
    { capture: true, passive: false }
  );

  // ================= Universal Desktop Scroll Adapter (Mouse Hold-Drag + Wheel) =================
  // Original Magia Record lists (backboneCommon.scrollArr vertical & scrollArrX horizontal)
  // only bind mobile touchstart/touchmove/touchend. Adapt mouse hold-drag & mouse wheel cleanly
  // without touching any game vendor JS.
  // Wheel spec: scrolling DOWN (deltaY > 0) scrolls vertical lists downward and slides horizontal
  // lists right-to-left (revealing items to the right).
  var scrollHideTimers = new WeakMap();
  var activeListDrag = null;
  var suppressClickUntilMs = 0;

  // Hook AMD IScroll (used by MainQuest / SubQuest chapter lists etc.) so every IScroll wrapper
  // registers its instance on wrapper.__magiaIScroll for desktop mouse-wheel scrolling.
  function patchIScroll(IScroll) {
    if (!IScroll || !IScroll.prototype || IScroll.prototype.__magiaPatched) return;
    IScroll.prototype.__magiaPatched = true;
    var origInit = IScroll.prototype._init;
    IScroll.prototype._init = function () {
      if (this && this.wrapper) {
        this.wrapper.__magiaIScroll = this;
      }
      return origInit.apply(this, arguments);
    };
    var origDestroy = IScroll.prototype.destroy;
    IScroll.prototype.destroy = function () {
      if (this && this.wrapper && this.wrapper.__magiaIScroll === this) {
        try {
          delete this.wrapper.__magiaIScroll;
        } catch (_) {
          this.wrapper.__magiaIScroll = null;
        }
      }
      return origDestroy.apply(this, arguments);
    };
  }

  var iscrollHookInstalled = false;
  function installIScrollHook() {
    if (iscrollHookInstalled) return;
    var reqjs = root.requirejs || root.require;
    if (typeof reqjs !== 'function') return;
    iscrollHookInstalled = true;
    try {
      var prevOnLoad = reqjs.onResourceLoad;
      reqjs.onResourceLoad = function (context, map, depArray) {
        if (typeof prevOnLoad === 'function') {
          prevOnLoad.apply(this, arguments);
        }
        if (map && (map.id === 'iscroll' || map.id === 'js/libs/iscroll5')) {
          try {
            patchIScroll(root.require(map.id));
          } catch (_) {}
        }
      };
    } catch (_) {}
    try {
      if (typeof reqjs.defined === 'function') {
        if (reqjs.defined('iscroll')) patchIScroll(root.require('iscroll'));
        if (reqjs.defined('js/libs/iscroll5')) patchIScroll(root.require('js/libs/iscroll5'));
      }
    } catch (_) {}
    try {
      root.require(['iscroll'], function (IScroll) {
        patchIScroll(IScroll);
      });
    } catch (_) {}
  }

  installIScrollHook();
  if (root.document) {
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', installIScrollHook, true);
    } else {
      installIScrollHook();
    }
  }

  function getBackboneCommon() {
    if (typeof root.require !== 'function') return null;
    try {
      return root.require('backboneCommon');
    } catch (_) {
      return null;
    }
  }

  function flashScrollIndicator(indEl) {
    if (!indEl) return;
    indEl.classList.add('onScroll');
    var prev = scrollHideTimers.get(indEl);
    if (prev) root.clearTimeout(prev);
    var t = root.setTimeout(function () {
      indEl.classList.remove('onScroll');
      scrollHideTimers.delete(indEl);
    }, 450);
    scrollHideTimers.set(indEl, t);
  }

  function measureHorizontalLimit(inner) {
    var limit = inner.scrollWidth || 0;
    var children = inner.children;
    if (children && children.length > 0) {
      var maxRight = 0;
      for (var i = 0; i < children.length; i++) {
        var ch = children[i];
        var w = ch.offsetWidth || 0;
        if (w <= 0) continue;
        var r = (ch.offsetLeft || 0) + w;
        if (r > maxRight) maxRight = r;
      }
      if (maxRight > 0) {
        limit = Math.max(limit, maxRight + 10);
      }
    }
    return limit || inner.offsetWidth || 0;
  }

  function ensureCssSemicolon(css) {
    if (!css) return '';
    return /;\s*$/.test(css) ? css : css + ';';
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    try {
      var cs = root.getComputedStyle(el);
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    } catch (_) {}
    return (el.offsetWidth || 0) > 0 || (el.offsetHeight || 0) > 0;
  }

  function findScrollCandidate(startNode) {
    var doc = root.document;
    if (!doc || !startNode) return null;
    var common = getBackboneCommon();

    // Build lookup maps keyed by BOTH inner (exact multi-tab match, e.g. ShopTop #lists > .type793)
    // and outer -> list of candidates (for scrollbar thumb or outer padding hits).
    var vertByInner = new Map();
    var vertByOuter = new Map();
    var horizByInner = new Map();
    var horizByOuter = new Map();

    function pushMapList(map, key, item) {
      var arr = map.get(key);
      if (!arr) {
        arr = [];
        map.set(key, arr);
      }
      if (item.exact) arr.unshift(item);
      else arr.push(item);
    }

    if (common) {
      if (common.scrollArr) {
        var vKeys = Object.keys(common.scrollArr);
        for (var vi = 0; vi < vKeys.length; vi++) {
          var ve = common.scrollArr[vKeys[vi]];
          if (!ve || !ve.targetId || !ve.innerClass) continue;
          var vo = doc.getElementById(ve.targetId);
          if (!vo) continue;
          var vIn = vo.getElementsByClassName(ve.innerClass)[0];
          if (!vIn) continue;
          var vExact = !ve.thisPage || !common.location || ve.thisPage === common.location;
          var vItem = {
            kind: 'vertical',
            entry: ve,
            outer: vo,
            inner: vIn,
            common: common,
            exact: vExact,
          };
          if (vExact || !vertByInner.has(vIn)) {
            vertByInner.set(vIn, vItem);
          }
          pushMapList(vertByOuter, vo, vItem);
        }
      }
      if (common.scrollArrX) {
        var hKeys = Object.keys(common.scrollArrX);
        for (var hi = 0; hi < hKeys.length; hi++) {
          var he = common.scrollArrX[hKeys[hi]];
          if (!he || !he.targetId || !he.innerClass) continue;
          var ho = doc.getElementById(he.targetId);
          if (!ho) continue;
          var hIn = ho.getElementsByClassName(he.innerClass)[0];
          if (!hIn) continue;
          var hExact =
            !he.thisPage ||
            !common.location ||
            he.thisPage === common.location ||
            he.targetId === 'charaListScrollWrap';
          var hItem = {
            kind: 'horizontal',
            entry: he,
            outer: ho,
            inner: hIn,
            common: common,
            exact: hExact,
          };
          if (hExact || !horizByInner.has(hIn)) {
            horizByInner.set(hIn, hItem);
          }
          pushMapList(horizByOuter, ho, hItem);
        }
      }
    }

    function tryVertical(vHit, isThumb) {
      if (!vHit || !isElementVisible(vHit.inner)) return null;
      var viewH = vHit.outer.offsetHeight || vHit.entry.domHeight || 0;
      var measuredH = Math.max(vHit.inner.offsetHeight || 0, vHit.inner.scrollHeight || 0);
      var limH = measuredH > 0 ? measuredH : vHit.entry.limit || 0;
      vHit.entry.domHeight = viewH;
      vHit.entry.limit = limH;
      if (limH > viewH + 2) {
        vHit.isThumb = isThumb;
        return vHit;
      }
      return null;
    }

    function tryHorizontal(hHit, isThumb) {
      if (!hHit || !isElementVisible(hHit.inner)) return null;
      var viewW = hHit.outer.offsetWidth || hHit.entry.scrollDomWidth || 0;
      var measuredW = measureHorizontalLimit(hHit.inner);
      var limW = measuredW > 0 ? measuredW : hHit.entry.limit || 0;
      hHit.entry.scrollDomWidth = viewW;
      hHit.entry.limit = limW;
      if (limW > viewW + 2) {
        hHit.isThumb = isThumb;
        return hHit;
      }
      return null;
    }

    // Walk up from target to find the innermost scrollable container
    var node = startNode.nodeType === 1 ? startNode : startNode.parentElement;
    var hitThumb = false;
    while (node && node !== doc.body && node !== doc.documentElement) {
      if (isNativeSceneTouchWrap(node)) return null;
      if (
        node.classList &&
        (node.classList.contains('scrollIndicatorInner') || node.classList.contains('scrollIndicatorInnerX'))
      ) {
        hitThumb = true;
      }

      // 0) IScroll container (MainQuest / SubQuest chapter lists, etc.)
      if (node.__magiaIScroll && isElementVisible(node)) {
        var isc = node.__magiaIScroll;
        if (isc.enabled !== false) {
          return { kind: 'iscroll', iscroll: isc, outer: node, isThumb: false };
        }
      }

      // 1) Exact inner element match first (handles multiple tabbed inners inside one shared outer)
      var hInHit = tryHorizontal(horizByInner.get(node), hitThumb);
      if (hInHit) return hInHit;
      var vInHit = tryVertical(vertByInner.get(node), hitThumb);
      if (vInHit) return vInHit;

      // 2) Outer container match (scrollbar thumb / outer padding)
      var hList = horizByOuter.get(node);
      if (hList) {
        for (var i = 0; i < hList.length; i++) {
          var hm = tryHorizontal(hList[i], hitThumb);
          if (hm) return hm;
        }
      }
      var vList = vertByOuter.get(node);
      if (vList) {
        for (var j = 0; j < vList.length; j++) {
          var vm = tryVertical(vList[j], hitThumb);
          if (vm) return vm;
        }
      }

      // 3) Fallback for native CSS overflow scrollable areas
      try {
        var cs = root.getComputedStyle(node);
        if (cs) {
          var oy = cs.overflowY;
          var ox = cs.overflowX;
          if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight + 2) {
            return { kind: 'native-y', outer: node, isThumb: false };
          }
          if ((ox === 'auto' || ox === 'scroll') && node.scrollWidth > node.clientWidth + 2) {
            return { kind: 'native-x', outer: node, isThumb: false };
          }
        }
      } catch (_) {}

      // 4) Fallback when hovering left artwork/background area on MainQuest / SubQuest
      if (node.id === 'QuestMap' || node.id === 'SubQuest') {
        var qWraps = [doc.getElementById('questListWrap'), doc.getElementById('questListWrapSeason2')];
        for (var qi = 0; qi < qWraps.length; qi++) {
          var qw = qWraps[qi];
          if (qw && qw.__magiaIScroll && !qw.classList.contains('hide') && isElementVisible(qw)) {
            if (qw.__magiaIScroll.enabled !== false) {
              return { kind: 'iscroll', iscroll: qw.__magiaIScroll, outer: qw, isThumb: false };
            }
          }
        }
      }

      node = node.parentElement;
    }
    return null;
  }

  function applyVerticalScroll(cand, rawNext, exactInt) {
    var e = cand.entry;
    var outer = cand.outer;
    var inner = cand.inner;
    var domH = outer.offsetHeight || e.domHeight || 1;
    var measured = Math.max(inner.offsetHeight || 0, inner.scrollHeight || 0);
    var lim = measured > 0 ? measured : e.limit || domH;
    e.domHeight = domH;
    e.limit = lim;
    var minCount = Math.min(0, -(lim - domH));
    var clamped = Math.max(minCount, Math.min(0, rawNext));
    var intNext = Math.round(clamped);
    var cssNext = exactInt ? intNext : Math.round(clamped * 10) / 10;

    e.stopVelocity = true;
    e.scrollCount = intNext;
    e.touchStartNum = intNext;
    e.scrollbarPositionBase = intNext;
    e.scrollBarHeight = Math.max(16, Math.round((domH * domH) / Math.max(1, lim)));

    var baseCss = ensureCssSemicolon(e.defaultCss);
    inner.style.cssText = baseCss + '-webkit-transform:translate3d(0,' + cssNext + 'px,0);';

    var ind = outer.getElementsByClassName('scrollIndicatorInner')[0];
    if (ind) {
      var indY = exactInt
        ? Math.round((intNext / Math.max(1, lim)) * -domH)
        : Math.round(((clamped / Math.max(1, lim)) * -domH) * 10) / 10;
      ind.style.cssText =
        'height:' + e.scrollBarHeight + 'px;-webkit-transform:translate3d(0,' + indY + 'px,0);';
      flashScrollIndicator(ind);
    }
    return intNext;
  }

  function applyHorizontalScroll(cand, rawNext, exactInt) {
    var e = cand.entry;
    var outer = cand.outer;
    var inner = cand.inner;
    var domW = outer.offsetWidth || e.scrollDomWidth || 1;
    var measured = measureHorizontalLimit(inner);
    var lim = measured > 0 ? measured : e.limit || domW;
    e.scrollDomWidth = domW;
    e.limit = lim;
    var minCount = Math.min(0, -(lim - domW));
    var clamped = Math.max(minCount, Math.min(0, rawNext));
    var intNext = Math.round(clamped);
    var cssNext = exactInt ? intNext : Math.round(clamped * 10) / 10;

    e.scrollCount = intNext;
    e.touchStartNum = intNext;
    e.scrollbarPositionBase = intNext;
    e.scrollBarWidth = Math.max(16, Math.round((domW * domW) / Math.max(1, lim)));
    if (e.targetId === 'charaListScrollWrap' && cand.common) {
      cand.common.lastScrollCountX = intNext;
    }

    var baseCss = ensureCssSemicolon(e.defaultCss);
    inner.style.cssText = baseCss + '-webkit-transform:translate3d(' + cssNext + 'px,0,0);';

    var ind =
      outer.getElementsByClassName('scrollIndicatorInnerX')[0] ||
      outer.getElementsByClassName('scrollIndicatorInner')[0];
    if (ind) {
      var indX = exactInt
        ? Math.round((intNext / Math.max(1, lim)) * -domW)
        : Math.round(((clamped / Math.max(1, lim)) * -domW) * 10) / 10;
      ind.style.cssText =
        'width:' + e.scrollBarWidth + 'px;-webkit-transform:translate3d(' + indX + 'px,0,0);';
      flashScrollIndicator(ind);
    }
    return intNext;
  }

  // Smooth rAF-driven exponential ease-out animator (shared by wheel & drag-release inertia)
  var smoothWheelMap = new WeakMap();
  var SMOOTH_WHEEL_RATE = 18; // per-second decay rate for wheel (~90% in 128ms, settles in ~220ms)
  var DRAG_INERTIA_RATE = 12; // slightly gentler decay for drag-release coasting (~90% in 190ms)
  var DRAG_MIN_VELOCITY = 160; // px/s threshold below which drag stops immediately on release
  var DRAG_MAX_VELOCITY = 2800; // px/s cap so fast flicks stay controlled

  function getMonotonicNow() {
    return root.performance && typeof root.performance.now === 'function'
      ? root.performance.now()
      : Date.now();
  }

  function getSmoothKey(cand) {
    return cand ? cand.inner || cand.outer : null;
  }

  function getSmoothLivePos(cand, axis) {
    if (cand.kind === 'vertical' || cand.kind === 'horizontal') {
      return cand.entry.scrollCount || 0;
    }
    if (cand.kind === 'native-y') return cand.outer.scrollTop || 0;
    if (cand.kind === 'native-x') return cand.outer.scrollLeft || 0;
    if (cand.kind === 'iscroll') {
      return axis === 'x' ? cand.iscroll.x || 0 : cand.iscroll.y || 0;
    }
    return 0;
  }

  function getSmoothBounds(cand, axis) {
    if (cand.kind === 'vertical') {
      var domH = cand.outer.offsetHeight || cand.entry.domHeight || 1;
      var mH = Math.max(cand.inner.offsetHeight || 0, cand.inner.scrollHeight || 0);
      var limH = mH > 0 ? mH : cand.entry.limit || domH;
      return { min: Math.min(0, -(limH - domH)), max: 0 };
    }
    if (cand.kind === 'horizontal') {
      var domW = cand.outer.offsetWidth || cand.entry.scrollDomWidth || 1;
      var mW = measureHorizontalLimit(cand.inner);
      var limW = mW > 0 ? mW : cand.entry.limit || domW;
      return { min: Math.min(0, -(limW - domW)), max: 0 };
    }
    if (cand.kind === 'native-y') {
      return { min: 0, max: Math.max(0, (cand.outer.scrollHeight || 0) - (cand.outer.clientHeight || 0)) };
    }
    if (cand.kind === 'native-x') {
      return { min: 0, max: Math.max(0, (cand.outer.scrollWidth || 0) - (cand.outer.clientWidth || 0)) };
    }
    if (cand.kind === 'iscroll') {
      return axis === 'x'
        ? { min: Math.min(0, cand.iscroll.maxScrollX || 0), max: 0 }
        : { min: Math.min(0, cand.iscroll.maxScrollY || 0), max: 0 };
    }
    return { min: 0, max: 0 };
  }

  function applySmoothValue(cand, axis, val, isFinal) {
    if (cand.kind === 'vertical') {
      return applyVerticalScroll(cand, val, isFinal);
    }
    if (cand.kind === 'horizontal') {
      return applyHorizontalScroll(cand, val, isFinal);
    }
    if (cand.kind === 'native-y') {
      var ny = isFinal ? Math.round(val) : val;
      cand.outer.scrollTop = ny;
      return cand.outer.scrollTop;
    }
    if (cand.kind === 'native-x') {
      var nx = isFinal ? Math.round(val) : val;
      cand.outer.scrollLeft = nx;
      return cand.outer.scrollLeft;
    }
    if (cand.kind === 'iscroll' && cand.iscroll && typeof cand.iscroll.scrollTo === 'function') {
      var iv = isFinal ? Math.round(val) : val;
      if (axis === 'x') {
        cand.iscroll.scrollTo(iv, cand.iscroll.y || 0, 0);
        return cand.iscroll.x || 0;
      }
      cand.iscroll.scrollTo(cand.iscroll.x || 0, iv, 0);
      return cand.iscroll.y || 0;
    }
    return val;
  }

  function cancelSmoothWheel(cand) {
    var key = getSmoothKey(cand);
    if (!key) return;
    var st = smoothWheelMap.get(key);
    if (!st) return;
    if (st.rafId && typeof root.cancelAnimationFrame === 'function') {
      root.cancelAnimationFrame(st.rafId);
    }
    if (st.timerId) {
      root.clearTimeout(st.timerId);
    }
    st.rafId = 0;
    st.timerId = 0;
    st.running = false;
    var live = getSmoothLivePos(cand, st.axis);
    st.current = live;
    st.target = live;
    st.lastApplied = live;
  }

  function scheduleSmoothWheel(cand, axis, delta, customRate) {
    var key = getSmoothKey(cand);
    if (!key) return;
    var rate = typeof customRate === 'number' && customRate > 0 ? customRate : SMOOTH_WHEEL_RATE;
    var live = getSmoothLivePos(cand, axis);
    var bounds = getSmoothBounds(cand, axis);
    var st = smoothWheelMap.get(key);
    if (!st) {
      st = {
        rafId: 0,
        timerId: 0,
        running: false,
        lastTime: 0,
        axis: axis,
        rate: rate,
        current: live,
        target: live,
        lastApplied: live,
        cand: cand,
      };
      smoothWheelMap.set(key, st);
    }
    st.cand = cand;
    st.axis = axis;
    st.rate = rate;
    // Re-sync if idle or externally mutated (e.g. scrollRefresh / tab switch / drag)
    if (!st.running || Math.abs(live - st.lastApplied) > 2) {
      st.current = live;
      st.target = live;
      st.lastApplied = live;
    }
    st.target = Math.max(bounds.min, Math.min(bounds.max, st.target + delta));
    if (Math.abs(st.target - st.current) < 0.25) {
      st.lastApplied = applySmoothValue(cand, axis, st.target, true);
      st.current = st.lastApplied;
      return;
    }
    if (st.running) return;

    st.running = true;
    st.lastTime = getMonotonicNow();

    function scheduleNextFrame() {
      if (typeof root.requestAnimationFrame === 'function') {
        st.rafId = root.requestAnimationFrame(step);
      }
      // Fallback watchdog if Chromium pauses VSync rAF (e.g. hidden/occluded window)
      st.timerId = root.setTimeout(step, 34);
    }

    function step() {
      if (!st.running) return;
      if (st.rafId && typeof root.cancelAnimationFrame === 'function') {
        root.cancelAnimationFrame(st.rafId);
      }
      if (st.timerId) {
        root.clearTimeout(st.timerId);
      }
      st.rafId = 0;
      st.timerId = 0;

      var c = st.cand;
      if (!c || !c.outer || !c.outer.isConnected || (c.inner && !c.inner.isConnected)) {
        st.running = false;
        return;
      }
      if (activeListDrag && getSmoothKey(activeListDrag.cand) === key) {
        st.running = false;
        return;
      }
      var liveNow = getSmoothLivePos(c, st.axis);
      if (Math.abs(liveNow - st.lastApplied) > 2) {
        st.current = liveNow;
        st.target = liveNow;
        st.lastApplied = liveNow;
        st.running = false;
        return;
      }
      var curBounds = getSmoothBounds(c, st.axis);
      st.target = Math.max(curBounds.min, Math.min(curBounds.max, st.target));

      var now = getMonotonicNow();
      var dt = Math.min(0.05, Math.max(0.008, (now - st.lastTime) / 1000));
      st.lastTime = now;

      var diff = st.target - st.current;
      if (Math.abs(diff) <= 0.5) {
        var finalTarget = Math.round(st.target);
        st.current = finalTarget;
        st.target = finalTarget;
        st.lastApplied = applySmoothValue(c, st.axis, finalTarget, true);
        st.running = false;
        return;
      }

      var alpha = 1 - Math.exp(-(st.rate || SMOOTH_WHEEL_RATE) * dt);
      st.current += diff * alpha;
      st.lastApplied = applySmoothValue(c, st.axis, st.current, false);
      scheduleNextFrame();
    }

    scheduleNextFrame();
  }

  // Wheel scrolling for ALL vertical & horizontal lists (continuous smooth animation)
  root.addEventListener(
    'wheel',
    function (e) {
      var target = e.target;
      if (!target || isNativeSceneTouchWrap(target)) return;
      var cand = findScrollCandidate(target);
      if (!cand) return;

      var mult = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 320 : 0.85;
      var dy = (e.deltaY || 0) * mult;
      var dx = (e.deltaX || 0) * mult;

      if (cand.kind === 'iscroll') {
        var inst = cand.iscroll;
        if (!inst || inst.enabled === false) return;
        if (inst.maxScrollY >= 0 && inst.maxScrollX >= 0 && typeof inst.refresh === 'function') {
          try {
            inst.refresh();
          } catch (_) {}
        }
        if (inst.options && inst.options.scrollFit) {
          if (Math.abs(dy) < 0.01) return;
          var maxY = inst.maxScrollY || 0;
          if (maxY >= 0) return;
          e.preventDefault();
          var curY = typeof inst.y === 'number' ? inst.y : 0;
          var curIdx = Math.max(0, Math.round(-curY / 114));
          var dir = dy > 0 ? 1 : -1;
          var steps = Math.max(1, Math.round(Math.abs(e.deltaY || 0) / 120));
          var r = 0 | -(maxY / 114);
          var maxIdx = 60 > -(maxY % 114) ? r : r + 1;
          var nextIdx = Math.max(0, Math.min(maxIdx, curIdx + dir * steps));
          var nextY = -nextIdx * 114;
          if (nextY < maxY) nextY = maxY;
          if (nextY === curY && inst.listIndex === nextIdx) return;
          inst.newX = inst.x || 0;
          inst.newY = nextY;
          inst.listIndex = nextIdx;
          if (typeof inst._execEvent === 'function') {
            inst._execEvent('setNewPosition');
          }
          if (typeof inst.scrollTo === 'function') {
            inst.scrollTo(inst.x || 0, nextY, 180);
          }
        } else if (inst.hasVerticalScroll) {
          if (Math.abs(dy) < 0.01) return;
          e.preventDefault();
          scheduleSmoothWheel(cand, 'y', -dy);
        } else if (inst.hasHorizontalScroll) {
          var idelta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
          if (Math.abs(idelta) < 0.01) return;
          e.preventDefault();
          scheduleSmoothWheel(cand, 'x', -idelta);
        }
      } else if (cand.kind === 'vertical') {
        if (Math.abs(dy) < 0.01) return;
        e.preventDefault();
        scheduleSmoothWheel(cand, 'y', -dy);
      } else if (cand.kind === 'horizontal') {
        // Wheel DOWN (dy > 0) slides horizontal list right-to-left (scrollCount decreases)
        var delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
        if (Math.abs(delta) < 0.01) return;
        e.preventDefault();
        scheduleSmoothWheel(cand, 'x', -delta);
      } else if (cand.kind === 'native-y') {
        if (Math.abs(dy) < 0.01) return;
        e.preventDefault();
        scheduleSmoothWheel(cand, 'y', dy);
      } else if (cand.kind === 'native-x') {
        var nd = Math.abs(dx) > Math.abs(dy) ? dx : dy;
        if (Math.abs(nd) < 0.01) return;
        e.preventDefault();
        scheduleSmoothWheel(cand, 'x', nd);
      }
    },
    { capture: true, passive: false }
  );

  // Mouse hold-and-drag scrolling for ALL vertical & horizontal lists
  root.addEventListener(
    'pointerdown',
    function (e) {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      var target = e.target;
      if (!target || isNativeSceneTouchWrap(target)) return;
      var tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') return;

      var cand = findScrollCandidate(target);
      if (!cand) return;
      cancelSmoothWheel(cand);
      if (cand.kind === 'iscroll') return;

      var startScroll =
        cand.kind === 'vertical' || cand.kind === 'horizontal'
          ? cand.entry.scrollCount || 0
          : cand.kind === 'native-y'
            ? cand.outer.scrollTop
            : cand.outer.scrollLeft;

      activeListDrag = {
        pointerId: e.pointerId,
        cand: cand,
        startX: e.clientX,
        startY: e.clientY,
        startScroll: startScroll,
        moved: false,
        samples: [{ t: getMonotonicNow(), pos: startScroll }],
      };
    },
    true
  );

  root.addEventListener(
    'pointermove',
    function (e) {
      if (!activeListDrag || e.pointerId !== activeListDrag.pointerId) return;
      if (e.isTrusted && (e.buttons & 1) === 0) {
        finishListDrag(e);
        return;
      }
      var dx = e.clientX - activeListDrag.startX;
      var dy = e.clientY - activeListDrag.startY;
      var cand = activeListDrag.cand;

      if (!activeListDrag.moved) {
        var primaryDelta =
          cand.kind === 'horizontal' || cand.kind === 'native-x' ? Math.abs(dx) : Math.abs(dy);
        if (primaryDelta < 6) return;
        activeListDrag.moved = true;
      }

      e.preventDefault();
      var appliedPos = activeListDrag.startScroll;
      if (cand.kind === 'vertical') {
        var vDelta = dy;
        if (cand.isThumb) {
          var domH = cand.entry.domHeight || cand.outer.offsetHeight || 1;
          var barH = cand.entry.scrollBarHeight || 30;
          var vRatio = (cand.entry.limit - domH) / Math.max(1, domH - barH);
          vDelta = -dy * vRatio;
        }
        appliedPos = applyVerticalScroll(cand, activeListDrag.startScroll + vDelta, true);
      } else if (cand.kind === 'horizontal') {
        var hDelta = dx;
        if (cand.isThumb) {
          var domW = cand.entry.scrollDomWidth || cand.outer.offsetWidth || 1;
          var barW = cand.entry.scrollBarWidth || 30;
          var hRatio = (cand.entry.limit - domW) / Math.max(1, domW - barW);
          hDelta = -dx * hRatio;
        }
        appliedPos = applyHorizontalScroll(cand, activeListDrag.startScroll + hDelta, true);
      } else if (cand.kind === 'native-y') {
        cand.outer.scrollTop = activeListDrag.startScroll - dy;
        appliedPos = cand.outer.scrollTop;
      } else if (cand.kind === 'native-x') {
        cand.outer.scrollLeft = activeListDrag.startScroll - dx;
        appliedPos = cand.outer.scrollLeft;
      }

      // Record recent drag velocity samples (~100ms sliding window) for release inertia
      var sampleNow = getMonotonicNow();
      var samples = activeListDrag.samples;
      samples.push({ t: sampleNow, pos: appliedPos });
      while (samples.length > 2 && sampleNow - samples[0].t > 100) {
        samples.shift();
      }
      if (samples.length > 10) {
        samples.shift();
      }
    },
    true
  );

  function finishListDrag(e) {
    if (!activeListDrag || (e && e.pointerId !== activeListDrag.pointerId)) return;
    var drag = activeListDrag;
    activeListDrag = null;
    if (drag.moved) {
      suppressClickUntilMs = Date.now() + 120;
    }

    // Apply gentle C1-continuous inertial deceleration on mouse release (skip scrollbar thumb)
    if (
      drag.moved &&
      !drag.cand.isThumb &&
      (!e || e.type === 'pointerup') &&
      drag.samples &&
      drag.samples.length >= 2
    ) {
      var now = getMonotonicNow();
      var newest = drag.samples[drag.samples.length - 1];
      // If user held cursor stationary > 55ms before releasing, stop cleanly without drifting
      if (now - newest.t <= 55) {
        var oldest = drag.samples[0];
        for (var i = drag.samples.length - 2; i >= 0; i--) {
          oldest = drag.samples[i];
          if (newest.t - oldest.t >= 45) break;
        }
        var spanMs = newest.t - oldest.t;
        if (spanMs >= 12) {
          var velocity = ((newest.pos - oldest.pos) / spanMs) * 1000; // px/s
          if (Math.abs(velocity) >= DRAG_MIN_VELOCITY) {
            var clampedV = Math.max(-DRAG_MAX_VELOCITY, Math.min(DRAG_MAX_VELOCITY, velocity));
            var inertiaDelta = clampedV / DRAG_INERTIA_RATE;
            var axis =
              drag.cand.kind === 'horizontal' || drag.cand.kind === 'native-x' ? 'x' : 'y';
            scheduleSmoothWheel(drag.cand, axis, inertiaDelta, DRAG_INERTIA_RATE);
          }
        }
      }
    }
  }

  root.addEventListener('pointerup', finishListDrag, true);
  root.addEventListener('pointercancel', finishListDrag, true);
  root.addEventListener('blur', function () {
    activeListDrag = null;
  });

  // Prevent trailing click from activating a list item after dragging to scroll
  root.addEventListener(
    'click',
    function (e) {
      if (Date.now() < suppressClickUntilMs) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );

  // Prevent browser ghost-image dragging inside scrollable lists
  root.addEventListener(
    'dragstart',
    function (e) {
      if (activeListDrag || (e.target && findScrollCandidate(e.target))) {
        e.preventDefault();
      }
    },
    true
  );

  // Expose diagnostic helper for smoke tests
  root.__MAGIA_FIND_SCROLL__ = findScrollCandidate;

  // Report uncaught errors, promise rejections, and SPA hash route transitions to main diagnostics
  root.addEventListener('error', function (ev) {
    try {
      if (parentStage && typeof parentStage.reportDiagnostic === 'function') {
        var msg = (ev && ev.message) ? String(ev.message) : 'window.onerror';
        var loc = ev && ev.filename ? ' (' + ev.filename + ':' + (ev.lineno || 0) + ':' + (ev.colno || 0) + ')' : '';
        parentStage.reportDiagnostic('ERROR', 'GAME', msg + loc);
      }
    } catch (_) {}
  });
  root.addEventListener('unhandledrejection', function (ev) {
    try {
      if (parentStage && typeof parentStage.reportDiagnostic === 'function') {
        var reason = ev && ev.reason;
        var text = reason && reason.stack ? String(reason.stack) : String(reason || 'unhandledrejection');
        parentStage.reportDiagnostic('ERROR', 'GAME', 'UnhandledRejection: ' + text);
      }
    } catch (_) {}
  });
  var lastReportedHash = '';
  function reportCurrentHash() {
    try {
      var h = String((root.location && root.location.hash) || '');
      if (!h || h === lastReportedHash) return;
      lastReportedHash = h;
      if (parentStage && typeof parentStage.reportRouteChange === 'function') {
        parentStage.reportRouteChange(h);
      }
    } catch (_) {}
  }
  root.addEventListener('hashchange', reportCurrentHash);
  root.setTimeout(reportCurrentHash, 0);

  // Escape key -> Android Back Key channel (#androidBackKey)
  root.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      try {
        var pb = root.parent && root.parent !== root && root.parent.document && root.parent.document.body;
        if (pb && (pb.classList.contains('battle-active') || pb.classList.contains('story-active'))) {
          return;
        }
      } catch (_) {}
      emitNoArg('androidBackKey', 0);
    }
  });
})(window);
