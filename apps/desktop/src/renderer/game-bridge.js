/* SPDX-License-Identifier: GPL-3.0-only */
/* Desktop Game WebView Bridge (runs inside #gameFrame before runtime.js & start.js)
 * Strictly aligned with reverse-engineered T1/T2/T3 specs (libmadomagi_native.so v1.7.7).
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
  root.app_ver = '1.7.7';

  // Bind CNOfflineHost synchronously to Electron's ipcRenderer.sendSync preload bridge in parent shell
  if (root.parent && root.parent !== root && root.parent.CNOfflineHost) {
    root.CNOfflineHost = root.parent.CNOfflineHost;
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
    var fire = function () {
      var fn = root[name];
      if (typeof fn === 'function') {
        if (hasArg) fn(arg);
        else fn();
        return;
      }
      var $ = root.jQuery || root.$;
      var ch = CHANNEL_MAP[name];
      if ($ && ch) {
        if (hasArg) $(ch.selector).trigger(ch.eventName, [arg]);
        else $(ch.selector).trigger(ch.eventName);
      } else if ($) {
        if (hasArg) $('#commandDiv').trigger(name, [arg]);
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
      root.app_ver = '1.7.7';
      if (typeof root.appVersionGet === 'function') root.appVersionGet('1.7.7');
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
      // No stored interrupted story -> MUST emit 0-arg callback (never null!)
      emitNoArg(payloadRaw.trim() || 'nativeCallback');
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
    if (codeNum === 223 || codeNum === 211 || codeNum === 201 || codeNum === 202 || codeNum === 302) {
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
    if (codeNum === 261 || codeNum === 262 || codeNum === 264) {
      showToast('已跳过剧情演出 (' + codeNum + ')（M3 接入完整 ADV 播放器）。');
      emitNoArg('nativeCallback');
      return;
    }
    if (codeNum === 263) {
      showToast('已跳过分支剧情 (' + codeNum + ')（M3 接入完整 ADV 播放器）。');
      emitWithArg('nativeCallback', { alternativeIdList: [] });
      return;
    }
    if (codeNum === 271 || codeNum === 275 || codeNum === 1005) {
      showToast('已捕获战斗指令 (' + codeNum + ')（M4 接入战斗引擎）。');
      return;
    }
    if (codeNum === 272) {
      return;
    }
    if (codeNum === 280 || codeNum === 284) {
      emitWithArg('nativeCallback', { isSuccess: false, message: 'Desktop camera disabled' });
      return;
    }
    if (codeNum === 301) {
      var cb301 = payloadObj && typeof payloadObj.callback === 'string' ? payloadObj.callback : 'nativeCallback';
      emitNoArg(cb301);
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
      // No stored interrupted battle -> 0-arg callback on dynamic name (saveDataCallback)
      emitNoArg(payloadRaw.trim() || 'nativeCallback');
      return;
    }
    if (codeNum === 331) {
      var cb331 = payloadObj && typeof payloadObj.callback === 'string' ? payloadObj.callback : 'nativeCallback';
      var sec = payloadObj && typeof payloadObj.beginningId === 'string' ? payloadObj.beginningId : 'OP020';
      emitWithArg(cb331, sec);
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
    if (codeNum === 1025) {
      emitNoArg('nativeCallback');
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

  // Desktop mouse pointer adapter for #touchWrap (Emotion Board / Single Raid)
  // Per T2 §6.1: #touchWrap only binds mobile touchstart/move/end. Convert desktop mouse pointer events to 5/6/7/8.
  var activeMousePointerId = null;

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
    if (!doc) return;
    var pointData = doc.getElementById('pointData');
    if (pointData && pointData.classList.contains('show')) {
      // Replicate CharaEnhancementTree.js touchStart -> this.closeDetail() UI cleanup
      var getListData = doc.getElementById('getListData');
      if (getListData && getListData.classList.contains('show')) {
        var moreDetail = doc.getElementById('moreDetail');
        if (moreDetail) moreDetail.click();
        return;
      }
      pointData.classList.remove('show');
      pointData.classList.add('hide');
      var richeWrap = doc.getElementById('richeWrap');
      if (richeWrap) richeWrap.classList.remove('show');
      ['changeChara', 'scaleChangePlus', 'scaleChangeMinus', 'resetPosition'].forEach(function (id) {
        var el = doc.getElementById(id);
        if (el) el.classList.remove('hide');
      });
    }
  }

  root.addEventListener(
    'pointerdown',
    function (e) {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      var target = e.target;
      if (!target || target.id !== 'touchWrap') return;
      e.preventDefault();
      activeMousePointerId = e.pointerId;
      try {
        target.setPointerCapture(e.pointerId);
      } catch (_) {}
      closeEmotionDetailIfOpen();
      handleNativeCommand('5,' + JSON.stringify(toLogicalTouchPoint(e)));
    },
    true
  );

  root.addEventListener(
    'pointermove',
    function (e) {
      if (activeMousePointerId === null || e.pointerId !== activeMousePointerId) return;
      e.preventDefault();
      handleNativeCommand('6,' + JSON.stringify(toLogicalTouchPoint(e)));
    },
    true
  );

  root.addEventListener(
    'pointerup',
    function (e) {
      if (activeMousePointerId === null || e.pointerId !== activeMousePointerId) return;
      e.preventDefault();
      activeMousePointerId = null;
      handleNativeCommand('7,' + JSON.stringify(toLogicalTouchPoint(e)));
    },
    true
  );

  root.addEventListener(
    'pointercancel',
    function (e) {
      if (activeMousePointerId === null || e.pointerId !== activeMousePointerId) return;
      activeMousePointerId = null;
      handleNativeCommand('8');
    },
    true
  );

  // Desktop mouse wheel zoom convenience on Emotion Board #touchWrap -> clicks #scaleChangePlus / #scaleChangeMinus
  root.addEventListener(
    'wheel',
    function (e) {
      var target = e.target;
      if (!target || target.id !== 'touchWrap') return;
      var btnId = e.deltaY < 0 ? 'scaleChangePlus' : 'scaleChangeMinus';
      var btn = root.document && root.document.getElementById(btnId);
      if (btn && !btn.classList.contains('off') && !btn.classList.contains('hide')) {
        e.preventDefault();
        btn.click();
      }
    },
    { capture: true, passive: false }
  );

  // Escape key -> Android Back Key channel (#androidBackKey)
  root.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      emitNoArg('androidBackKey', 0);
    }
  });
})(window);
