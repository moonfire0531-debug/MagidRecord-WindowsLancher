/* SPDX-License-Identifier: GPL-3.0-only */
/* Desktop Game WebView Bridge (runs inside #gameFrame before runtime.js & start.js) */
(function (root) {
  'use strict';

  var parentStage =
    root.parent && root.parent !== root && root.parent.__MAGIA_STAGE_BRIDGE__
      ? root.parent.__MAGIA_STAGE_BRIDGE__
      : null;

  var commandLog = [];

  // Lock window.isDebug = true so replacement.js cannot disable base.js router init on Win32/Win64.
  root.isBrowser = true;
  Object.defineProperty(root, 'isDebug', {
    get: function () {
      return true;
    },
    set: function () {},
    configurable: true,
  });
  root.g_sns = 'win-offline-user';
  root.app_ver = '2.2.1';

  // Bind CNOfflineHost synchronously to Electron's ipcRenderer.sendSync preload bridge in parent shell
  if (root.parent && root.parent !== root && root.parent.CNOfflineHost) {
    root.CNOfflineHost = root.parent.CNOfflineHost;
  }

  function showToast(msg, isError) {
    if (parentStage) {
      parentStage.toast(msg, isError);
    } else {
      console.log('[MagiaDesktop]', msg);
    }
  }

  function handleNativeCommand(rawCmd) {
    var text = String(rawCmd || '');
    var comma = text.indexOf(',');
    var code = comma >= 0 ? text.slice(0, comma).trim() : text.trim();
    var payloadStr = comma >= 0 ? text.slice(comma + 1) : '';
    var payloadObj = null;
    if (payloadStr) {
      try {
        payloadObj = JSON.parse(payloadStr);
      } catch (_) {
        payloadObj = null;
      }
    }

    commandLog.push({ t: Date.now(), code: code, payload: payloadStr.slice(0, 240) });
    if (commandLog.length > 200) commandLog.shift();
    if (parentStage) parentStage.logCommand(text);

    var $ = root.jQuery || root.$;
    var trigger = function (selector, eventName, data) {
      root.setTimeout(function () {
        if ($) $(selector).trigger(eventName, data !== undefined ? [data] : undefined);
      }, 25);
    };

    // 1. System & data queries
    if (code === '4') {
      trigger('#commandDiv', 'nativeCallback', { isExist: false });
      return;
    }
    if (code === '20') {
      root.g_sns = 'win-offline-user';
      return;
    }
    if (code === '21') {
      if (typeof root.appVersionGet === 'function') root.appVersionGet('2.2.1');
      return;
    }
    if (code === '22') {
      trigger('#configCallback', 'configCallback', { movie: 0 });
      return;
    }
    if (code === '23') {
      if (typeof root.setDeviceInfo === 'function') {
        root.setDeviceInfo({ modelName: 'MAGIA-Windows', osVersion: 'Win11', bootCount: '1' });
      }
      return;
    }
    if (code === '27' || code === '321') {
      trigger('#commandDiv', 'saveDataCallback', null);
      return;
    }
    if (code === '60') {
      // DATA_GET_BASE64 -> direct VFS /magica/<path> URLs
      if (payloadObj && typeof payloadObj === 'object') {
        var resolved = {};
        Object.keys(payloadObj).forEach(function (k) {
          resolved[k] = '/magica/' + payloadObj[k];
        });
        trigger('#baseReceive', 'getBaseDataBrowser', resolved);
      }
      return;
    }
    if (code === '62') {
      // DATA_SET_CLIPBOARD
      if (parentStage) {
        var clipText = payloadObj && payloadObj.text !== undefined ? String(payloadObj.text) : payloadStr;
        parentStage.clipboardSet(clipText);
      }
      return;
    }
    if (code === '63') {
      // DATA_GET_CLIPBOARD
      var val = parentStage ? parentStage.clipboardGet() : '';
      trigger('#commandDiv', 'nativeCallback', { text: val });
      return;
    }
    if (code === '520') {
      trigger('#configCallback', 'configCallback', { ap: 0 });
      return;
    }

    // 2. Dual-layer WebView & Stage controls
    if (code === '400') {
      var visible = payloadObj === true || (payloadObj && payloadObj.visible !== false);
      if (payloadStr === 'false') visible = false;
      if (parentStage) parentStage.setWebViewVisible(visible);
      return;
    }
    if (code === '410') {
      if (parentStage) parentStage.changeBg(payloadObj);
      return;
    }
    if (code === '411') {
      if (parentStage) parentStage.removeBg();
      return;
    }
    if (code === '420' || code === '311' || code === '481' || code === '482') {
      if (parentStage) parentStage.updateL2d(payloadObj);
      return;
    }
    if (code === '421' || code === '312') {
      if (parentStage) parentStage.removeL2d();
      return;
    }

    // 3. WebView navigation reload
    if (code === '203') {
      if (payloadObj && payloadObj.url) {
        var hashIdx = String(payloadObj.url).indexOf('#');
        if (hashIdx >= 0) root.location.hash = String(payloadObj.url).slice(hashIdx);
      }
      root.location.reload();
      return;
    }

    // 4. Native battle entry (M4 real battle-engine)
    if (code === '271') {
      showToast('已捕获战斗指令 (271)：M0 阶段尚未接入 M4 战斗引擎。');
      return;
    }

    // 5. Native scenes / animations / stories (M0 auto-callback so UI never hangs)
    if (
      code === '221' ||
      code === '231' ||
      code === '232' ||
      code === '241' ||
      code === '251' ||
      code === '261' ||
      code === '262' ||
      code === '263' ||
      code === '301' ||
      code === '320' ||
      code === '331' ||
      code === '351' ||
      code === '353' ||
      code === '361'
    ) {
      if (code === '261' || code === '262' || code === '263') {
        showToast('M0 占位：已跳过原生剧情 (' + code + ') 并回传 nativeCallback。');
      } else if (code === '231') {
        showToast('M0 占位：已跳过扭蛋演出 (231)，直达结果页。');
      }
      trigger('#commandDiv', 'nativeCallback', { isExist: false });
      return;
    }
  }

  root.__MAGIA_COMMAND_LOG__ = commandLog;

  // Lock RequireJS command.sendCommand so isBrowser.js cannot overwrite it while keeping getBaseDataBrowser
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
  }, 40);
})(window);
