/* SPDX-License-Identifier: GPL-3.0-only */
(function () {
  'use strict';

  const stageRoot = document.getElementById('stageRoot');
  const viewportHost = document.getElementById('viewportHost');
  const gameFrame = document.getElementById('gameFrame');
  const stageBgA = document.getElementById('stageBgA');
  const stageBgB = document.getElementById('stageBgB');
  const stageBgCanvas = document.getElementById('stageBgCanvas');
  const stageBgBlackout = document.getElementById('stageBgBlackout');
  const stageL2dLayer = document.getElementById('stageL2dLayer');
  const stageL2dCanvas = document.getElementById('stageL2dCanvas');
  const stageFallbackPortrait = document.getElementById('stageFallbackPortrait');
  const stageFallbackSubPortrait = document.getElementById('stageFallbackSubPortrait');
  const stageL2dBadge = document.getElementById('stageL2dBadge');
  const stageCaptionWrap = document.getElementById('stageCaptionWrap');
  const stageCaptionText = document.getElementById('stageCaptionText');
  const stageOverlayScene = document.getElementById('stageOverlayScene');
  const stageDisplayFx = document.getElementById('stageDisplayFx');
  const stageEmotionLayer = document.getElementById('stageEmotionLayer');
  const emotionBoardCanvas = document.getElementById('emotionBoardCanvas');
  const emotionCutinOverlay = document.getElementById('emotionCutinOverlay');
  const stageEventMapLayer = document.getElementById('stageEventMapLayer');
  const eventMapCanvas = document.getElementById('eventMapCanvas');
  const eventMapTopOverlay = document.getElementById('eventMapTopOverlay');
  const openLauncherBtn = document.getElementById('openLauncherBtn');
  const profileSelect = document.getElementById('profileSelect');
  const dateInput = document.getElementById('dateInput');
  const applySessionBtn = document.getElementById('applySessionBtn');
  const advanceDayBtn = document.getElementById('advanceDayBtn');
  const devToolsBtn = document.getElementById('devToolsBtn');
  const diagLogBtn = document.getElementById('diagLogBtn');
  const diagErrBadge = document.getElementById('diagErrBadge');
  const diagShotBtn = document.getElementById('diagShotBtn');
  const diagRecBtn = document.getElementById('diagRecBtn');
  const diagReplayBtn = document.getElementById('diagReplayBtn');
  const stageShotFlash = document.getElementById('stageShotFlash');
  const shellToast = document.getElementById('shellToast');
  const editBoxModal = document.getElementById('editBoxModal');
  const editBoxInput = document.getElementById('editBoxInput');
  const editBoxHint = document.getElementById('editBoxHint');
  const editBoxOkBtn = document.getElementById('editBoxOkBtn');
  const editBoxCancelBtn = document.getElementById('editBoxCancelBtn');
  const movieOverlay = document.getElementById('movieOverlay');
  const movieVideo = document.getElementById('movieVideo');
  const movieFreezeCanvas = document.getElementById('movieFreezeCanvas');
  const movieTouchPrompt = document.getElementById('movieTouchPrompt');
  const topIntroSkipCatcher = document.getElementById('topIntroSkipCatcher');
  const battleStageLayer = document.getElementById('battleStageLayer');
  const storyStageLayer = document.getElementById('storyStageLayer');
  const startupSplashOverlay = document.getElementById('startupSplashOverlay');
  const startupSplashCard = document.getElementById('startupSplashCard');
  const startupSplashImg = document.getElementById('startupSplashImg');

  const mediaRuntime = new window.DesktopMediaRuntime({
    movieOverlay,
    movieVideo,
    movieFreezeCanvas,
    movieTouchPrompt,
    getDownloadConfig: () =>
      window.MagiaDesktop && typeof window.MagiaDesktop.getDownloadConfig === 'function'
        ? window.MagiaDesktop.getDownloadConfig()
        : { voice: 1, movie: 1 },
    getSoundConfig: () =>
      window.MagiaDesktop && typeof window.MagiaDesktop.getSoundConfig === 'function'
        ? window.MagiaDesktop.getSoundConfig()
        : { bgm: 0.8, se: 0.8, voice: 1.0 },
    setSoundConfig: (patch) =>
      window.MagiaDesktop && typeof window.MagiaDesktop.setSoundConfig === 'function'
        ? window.MagiaDesktop.setSoundConfig(patch)
        : patch,
  });
  window.__MAGIA_MEDIA_RUNTIME__ = mediaRuntime;

  const stageRuntime = new window.DesktopStageRuntime({
    stageBgA,
    stageBgB,
    stageBgCanvas,
    stageBgBlackout,
    stageL2dLayer,
    stageL2dCanvas,
    stageFallbackPortrait,
    stageFallbackSubPortrait,
    stageL2dBadge,
    stageCaptionWrap,
    stageCaptionText,
    stageOverlayScene,
    stageDisplayFx,
    topIntroSkipCatcher,
    mediaRuntime,
  });
  window.__MAGIA_STAGE_RUNTIME__ = stageRuntime;

  const emotionBoardView = new window.DesktopEmotionBoardView({
    layerEl: stageEmotionLayer,
    canvas: emotionBoardCanvas,
    cutinEl: emotionCutinOverlay,
    mediaRuntime,
  });
  window.__MAGIA_EMOTION_BOARD__ = emotionBoardView;

  const eventMapView = new window.DesktopEventMapView({
    layerEl: stageEventMapLayer,
    canvas: eventMapCanvas,
    topOverlayEl: eventMapTopOverlay,
    stageBridge: null,
  });
  window.__MAGIA_EVENT_MAP_VIEW__ = eventMapView;

  const storyPlayer = new window.DesktopStoryPlayer({
    storyStageLayer,
    stageRuntime,
    mediaRuntime,
    validateEditBoxText: (text) => validateEditBoxText(text),
  });
  window.__MAGIA_STORY_PLAYER__ = storyPlayer;

  const battleStage = new window.DesktopBattleStage({
    battleStageLayer,
    gameFrame,
    mediaRuntime,
    storyPlayer,
    stageBridge: null,
    showToast: (text, isError) => showToast(text, isError),
  });
  window.__MAGIA_BATTLE_STAGE__ = battleStage;

  let toastTimer = null;
  let fontCharSet = null;

  function ensureFontCharSet() {
    if (fontCharSet !== null) return fontCharSet;
    const raw =
      window.MagiaDesktop && typeof window.MagiaDesktop.getFontCharWhitelist === 'function'
        ? window.MagiaDesktop.getFontCharWhitelist()
        : '';
    if (!raw) {
      fontCharSet = new Set();
      return fontCharSet;
    }
    const set = new Set();
    for (const ch of raw) {
      set.add(ch.codePointAt(0));
    }
    fontCharSet = set;
    return fontCharSet;
  }

  function validateEditBoxText(text) {
    const whitelist = ensureFontCharSet();
    if (!whitelist || whitelist.size === 0) return true;
    for (const ch of String(text || '')) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined && cp !== 0x0a && cp !== 0x0d && !whitelist.has(cp)) {
        return false;
      }
    }
    return true;
  }

  function openDesktopEditBox(opts, done) {
    const initText = typeof opts?.text === 'string' ? opts.text : '';
    const maxLength = Number(opts?.maxLength) > 0 ? Number(opts.maxLength) : 256;
    editBoxInput.value = initText;
    editBoxInput.maxLength = maxLength;
    editBoxHint.textContent = maxLength < 256 ? `最多 ${maxLength} 个字符` : '';
    editBoxModal.classList.remove('hidden');
    setTimeout(() => {
      editBoxInput.focus();
      editBoxInput.select();
    }, 10);

    const cleanup = () => {
      editBoxModal.classList.add('hidden');
      editBoxOkBtn.onclick = null;
      editBoxCancelBtn.onclick = null;
      editBoxInput.onkeydown = null;
    };

    editBoxOkBtn.onclick = () => {
      const value = editBoxInput.value;
      cleanup();
      if (!validateEditBoxText(value)) {
        done({
          resultCode: 'error',
          title: 'エラー',
          errorTxt: '使用禁止文字列が含まれています。',
        });
      } else {
        done({ resultCode: 'success', text: value });
      }
    };

    editBoxCancelBtn.onclick = () => {
      cleanup();
      done({ resultCode: 'cancel', text: initText });
    };

    editBoxInput.onkeydown = (e) => {
      if (e.key === 'Enter') editBoxOkBtn.click();
      if (e.key === 'Escape') editBoxCancelBtn.click();
    };
  }

  function updateStageScale() {
    const rect = viewportHost.getBoundingClientRect();
    const scale = Math.min(rect.width / 1024, rect.height / 576);
    const clamped = Math.max(0.35, Math.min(isFinite(scale) ? scale : 1, 4.0));
    stageRoot.style.transform = `scale(${clamped})`;
  }

  window.addEventListener('resize', updateStageScale);
  if (typeof ResizeObserver === 'function' && viewportHost) {
    new ResizeObserver(updateStageScale).observe(viewportHost);
  }
  updateStageScale();

  function showToast(text, isError) {
    shellToast.textContent = text;
    shellToast.style.borderColor = isError ? '#ff9aa5' : '#d5b47a';
    shellToast.style.background = isError ? 'rgba(165, 32, 48, 0.94)' : 'rgba(34, 24, 48, 0.94)';
    shellToast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => shellToast.classList.add('hidden'), 3600);
  }

  // Stage bridge invoked synchronously by same-origin gameFrame (/magica/index.html)
  let lastWebViewVisible = true;
  window.__MAGIA_STAGE_BRIDGE__ = {
    setWebViewVisible(visible) {
      const next = Boolean(visible);
      gameFrame.classList.toggle('webview-hidden', !next);
      if (next !== lastWebViewVisible) {
        lastWebViewVisible = next;
        if (window.MagiaDesktop && window.MagiaDesktop.diagnostics) {
          window.MagiaDesktop.diagnostics.reportEvent({
            level: 'INFO',
            source: 'NAV',
            message: `webview visible=${next}`,
          });
        }
      }
    },
    reportDiagnostic(level, source, message, detail) {
      if (window.MagiaDesktop && window.MagiaDesktop.diagnostics) {
        window.MagiaDesktop.diagnostics.reportEvent({ level, source, message, detail });
      }
    },
    reportRouteChange(hash) {
      if (window.MagiaDesktop && window.MagiaDesktop.diagnostics) {
        window.MagiaDesktop.diagnostics.reportRouteChange(String(hash || ''));
      }
    },
    changeBg(payload) {
      void stageRuntime.changeBg(payload);
    },
    removeBg() {
      stageRuntime.removeBg();
    },
    updateL2d(payload) {
      void stageRuntime.handleL2dCommand(311, payload, null);
    },
    removeL2d() {
      stageRuntime.clearL2d();
    },
    pushGacha(code, payload, onFinish) {
      stageRuntime.pushGacha(code, payload, onFinish);
    },
    popGacha() {
      stageRuntime.popGacha();
    },
    pushGrowthScene(code, payload, onFinish) {
      stageRuntime.pushGrowthScene(code, payload, onFinish);
    },
    displayCommand(code, payloadRaw, payloadObj, callbacks) {
      stageRuntime.handleDisplayCommand(code, payloadRaw, payloadObj, callbacks);
    },
    emotionBoardCommand(code, payloadObj, callbacks) {
      void emotionBoardView.handleCommand(code, payloadObj, callbacks);
    },
    eventMapCommand(code, payloadRaw, payloadObj, callbacks) {
      return eventMapView.handleCommand(code, payloadRaw, payloadObj, callbacks);
    },
    eventMapWheel(deltaY, x, y) {
      return eventMapView.handleWheel(deltaY, x, y);
    },
    isEventMapLayerActive(layerId) {
      return eventMapView.isLayerActive(layerId);
    },
    handleTouches(code, touches) {
      if (emotionBoardView.mounted) {
        emotionBoardView.handleTouches(code, touches);
        return;
      }
      if (eventMapView.hasActiveInteractiveLayer()) {
        eventMapView.handleTouches(code, touches);
      }
    },
    toast(text, isError) {
      showToast(text, Boolean(isError));
    },
    logCommand(raw) {
      if (window.MagiaDesktop && typeof window.MagiaDesktop.logCommand === 'function') {
        window.MagiaDesktop.logCommand(raw);
      }
    },
    clipboardSet(text) {
      return window.MagiaDesktop ? window.MagiaDesktop.clipboardSet(text) : false;
    },
    clipboardGet() {
      return window.MagiaDesktop ? window.MagiaDesktop.clipboardGet() : '';
    },
    assetExists(paths) {
      return window.MagiaDesktop && typeof window.MagiaDesktop.assetExists === 'function'
        ? window.MagiaDesktop.assetExists(paths)
        : false;
    },
    resolveBase64Paths(map) {
      return window.MagiaDesktop && typeof window.MagiaDesktop.resolveBase64Paths === 'function'
        ? window.MagiaDesktop.resolveBase64Paths(map)
        : null;
    },
    getDownloadConfig() {
      return window.MagiaDesktop && typeof window.MagiaDesktop.getDownloadConfig === 'function'
        ? window.MagiaDesktop.getDownloadConfig()
        : { voice: 1, movie: 1 };
    },
    setDownloadConfig(patch) {
      return window.MagiaDesktop && typeof window.MagiaDesktop.setDownloadConfig === 'function'
        ? window.MagiaDesktop.setDownloadConfig(patch)
        : { voice: 1, movie: 1 };
    },
    openEditBox(opts, done) {
      openDesktopEditBox(opts, done);
    },
    stageL2dCommand(code, payload, callbacks) {
      void stageRuntime.handleL2dCommand(code, payload, callbacks);
    },
    topSceneCommand(code, payload, callbacks) {
      // Prevent TopPage intro/BGM from firing over an active battle or resumed battle session
      if (battleStage.active && code !== 202) {
        return;
      }
      void stageRuntime.handleTopSceneCommand(code, payload, callbacks);
    },
    stopNonBattleStage() {
      try {
        void stageRuntime.handleTopSceneCommand(202, null, null);
        stageRuntime.handleDisplayCommand(611, '', null, null);
        stageRuntime.handleDisplayCommand(601, '', null, null);
      } catch {}
    },
    audioCommand(code, payloadRaw, callbacks) {
      // Ignore stray non-battle TopPage BGM/Voice commands while battle stage owns audio
      if (battleStage.active && (code === 100 || code === 120)) {
        return;
      }
      mediaRuntime.handleAudioCommand(code, payloadRaw, callbacks);
    },
    movieCommand(code, payloadRaw, onFinish) {
      void mediaRuntime.handleMovieCommand(code, payloadRaw, onFinish);
    },
    getVoiceRms() {
      return mediaRuntime.getVoiceRms();
    },
    isVoicePlaying(name) {
      return mediaRuntime.isVoicePlaying(name);
    },
    playVoice(voiceName, onComplete) {
      void mediaRuntime.playVoice(voiceName, onComplete);
    },
    playSe(seInput) {
      void mediaRuntime.playSe(seInput);
    },
    playSurround(name, loop) {
      void mediaRuntime.playSurround(name, loop);
    },
    stopSurround() {
      mediaRuntime.stopSurround();
    },
    hasVoice(voiceName) {
      return window.MagiaDesktop && typeof window.MagiaDesktop.hasVoice === 'function'
        ? window.MagiaDesktop.hasVoice(voiceName)
        : false;
    },
    getStorySaveData() {
      return window.MagiaDesktop && typeof window.MagiaDesktop.getStorySaveData === 'function'
        ? window.MagiaDesktop.getStorySaveData()
        : null;
    },
    writeStorySaveData(data) {
      return window.MagiaDesktop && typeof window.MagiaDesktop.writeStorySaveData === 'function'
        ? window.MagiaDesktop.writeStorySaveData(data)
        : false;
    },
    consumeStorySaveData() {
      return window.MagiaDesktop && typeof window.MagiaDesktop.consumeStorySaveData === 'function'
        ? window.MagiaDesktop.consumeStorySaveData()
        : null;
    },
    storyCommand(code, payloadObj, callbacks) {
      if (code === 261) {
        void storyPlayer.startAdvStory(payloadObj, callbacks, { isQuest: false });
      } else if (code === 262) {
        void storyPlayer.startAdvStory(payloadObj, callbacks, { isQuest: true });
      } else if (code === 263) {
        void storyPlayer.startBranchStory(payloadObj, callbacks);
      } else if (code === 264) {
        void storyPlayer.startStoredStory(callbacks);
      } else if (code === 331) {
        void storyPlayer.startPrologue(payloadObj, callbacks);
      }
    },
    battleCommand(code, payloadRaw, payloadObj, callbacks) {
      if (code === 271) {
        void battleStage.startQuestOrArena(payloadObj || {}, callbacks);
      } else if (code === 272) {
        battleStage.endBattle();
      } else if (code === 275) {
        void battleStage.startReplay(payloadObj || {}, callbacks);
      } else if (code === 321) {
        void battleStage.checkStoredBattle(payloadRaw, callbacks);
      } else if (code === 1005) {
        void battleStage.startMirrorBattle(payloadObj || {}, callbacks);
      }
    },
  };
  battleStage.stageBridge = window.__MAGIA_STAGE_BRIDGE__;
  eventMapView.stageBridge = window.__MAGIA_STAGE_BRIDGE__;

  async function refreshStatus() {
    if (!window.MagiaDesktop) return;
    if (typeof window.MagiaDesktop.listSlots === 'function') {
      const slots = await window.MagiaDesktop.listSlots();
      if (Array.isArray(slots) && slots.length) {
        profileSelect.innerHTML = '';
        for (const s of slots) {
          const opt = document.createElement('option');
          opt.value = s.id;
          opt.textContent = `${s.label} (${s.template})`;
          profileSelect.appendChild(opt);
        }
      }
    }
    const st = await window.MagiaDesktop.getStatus();
    profileSelect.value = st.slotId || st.profileId;
    if (st.date) dateInput.value = st.date;
  }

  let splashAbortController = null;
  const splashState = {
    active: false,
    logosShown: [],
    skipped: false,
    finished: false,
  };
  window.__MAGIA_SPLASH_STATE__ = splashState;

  function abortStartupSplash() {
    if (splashAbortController) {
      splashAbortController.abort();
      splashAbortController = null;
    }
    splashState.active = false;
    splashState.finished = true;
    if (startupSplashCard) startupSplashCard.classList.remove('visible');
    if (startupSplashOverlay) {
      startupSplashOverlay.classList.remove('fading-out');
      startupSplashOverlay.classList.add('hidden');
    }
  }

  function runStartupSplashSequence(onComplete) {
    if (!startupSplashOverlay || !startupSplashCard || !startupSplashImg) {
      splashState.finished = true;
      onComplete();
      return;
    }
    const logos = [
      { id: 'logo01', url: '/_stage/startup-logo/logo01.png' },
      { id: 'logo02', url: '/_stage/startup-logo/logo02.png' },
    ];
    let stepIndex = 0;
    let stepTimer = null;
    let phase = 'idle';
    let finished = false;
    splashState.active = true;
    splashState.logosShown = [];
    splashState.skipped = false;
    splashState.finished = false;

    const clearStepTimer = () => {
      if (stepTimer) {
        clearTimeout(stepTimer);
        stepTimer = null;
      }
    };

    const finishSplash = (immediate) => {
      if (finished) return;
      finished = true;
      clearStepTimer();
      startupSplashOverlay.onclick = null;
      splashAbortController = null;
      splashState.active = false;
      splashState.finished = true;
      startupSplashCard.classList.remove('visible');
      onComplete();
      if (immediate) {
        startupSplashOverlay.classList.remove('fading-out');
        startupSplashOverlay.classList.add('hidden');
      } else {
        startupSplashOverlay.classList.add('fading-out');
        setTimeout(() => {
          startupSplashOverlay.classList.add('hidden');
          startupSplashOverlay.classList.remove('fading-out');
        }, 240);
      }
    };

    splashAbortController = {
      abort: () => finishSplash(true),
    };

    const playLogoStep = (idx) => {
      if (finished) return;
      if (idx >= logos.length) {
        finishSplash(false);
        return;
      }
      stepIndex = idx;
      phase = 'loading';
      const logo = logos[idx];
      startupSplashCard.classList.remove('visible');

      let settled = false;
      const beginFade = (ok) => {
        if (settled || finished) return;
        settled = true;
        clearStepTimer();
        if (!ok) {
          playLogoStep(idx + 1);
          return;
        }
        splashState.logosShown.push(logo.id);
        phase = 'showing';
        // Force style flush so opacity transition always runs cleanly
        void startupSplashCard.offsetWidth;
        startupSplashCard.classList.add('visible');
        stepTimer = setTimeout(() => {
          if (finished) return;
          phase = 'fading';
          startupSplashCard.classList.remove('visible');
          stepTimer = setTimeout(() => {
            playLogoStep(idx + 1);
          }, 420);
        }, 1650);
      };

      startupSplashImg.onload = () => beginFade(true);
      startupSplashImg.onerror = () => beginFade(false);
      startupSplashImg.src = logo.url;
      if (startupSplashImg.complete && startupSplashImg.naturalWidth > 0) {
        beginFade(true);
      } else {
        stepTimer = setTimeout(() => beginFade(false), 1500);
      }
    };

    startupSplashOverlay.onclick = (e) => {
      if (e) e.stopPropagation();
      if (finished) return;
      splashState.skipped = true;
      clearStepTimer();
      startupSplashImg.onload = null;
      startupSplashImg.onerror = null;
      if (stepIndex + 1 < logos.length) {
        startupSplashCard.classList.remove('visible');
        setTimeout(() => playLogoStep(stepIndex + 1), 60);
      } else {
        finishSplash(true);
      }
    };

    window.__MAGIA_SKIP_SPLASH__ = () => {
      if (!finished) {
        splashState.skipped = true;
        finishSplash(true);
      }
    };

    startupSplashOverlay.classList.remove('fading-out');
    startupSplashOverlay.classList.remove('hidden');
    playLogoStep(0);
  }

  function navigateGame(route) {
    abortStartupSplash();
    const normalized = route.startsWith('#') ? route : `#/${route.replace(/^\/+/, '')}`;
    try {
      const win = gameFrame.contentWindow;
      if (win && win.location && win.location.pathname === '/magica/index.html') {
        win.location.hash = normalized;
        return;
      }
    } catch {
      // Fallback to full iframe load
    }
    gameFrame.src = `/magica/index.html${normalized}`;
  }

  document.querySelectorAll('.quickNav button[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => navigateGame(btn.getAttribute('data-route')));
  });

  openLauncherBtn.addEventListener('click', () => {
    if (window.MagiaDesktop && typeof window.MagiaDesktop.openLauncher === 'function') {
      void window.MagiaDesktop.openLauncher();
    }
  });

  devToolsBtn.addEventListener('click', () => {
    if (window.MagiaDesktop) void window.MagiaDesktop.toggleDevTools();
  });

  applySessionBtn.addEventListener('click', async () => {
    if (!window.MagiaDesktop) return;
    applySessionBtn.disabled = true;
    try {
      await window.MagiaDesktop.switchSession({
        slotId: profileSelect.value,
        clockMode: 'historical',
        date: dateInput.value || '2024-07-20',
      });
      await refreshStatus();
      gameFrame.src = `/magica/index.html#/MyPage?_t=${Date.now()}`;
      showToast(`已切换至 ${profileSelect.value} · ${dateInput.value}`);
    } catch (err) {
      showToast(`切换失败: ${err}`, true);
    } finally {
      applySessionBtn.disabled = false;
    }
  });

  advanceDayBtn.addEventListener('click', async () => {
    if (!window.CNOfflineHost) return;
    try {
      const pageRaw = window.CNOfflineHost.dispatch('GET', '/magica/api/page/MyPage?value=', {});
      const pageReply = JSON.parse(pageRaw);
      const token =
        pageReply &&
        pageReply.body &&
        pageReply.body.offlineHistoricalDay &&
        pageReply.body.offlineHistoricalDay.token;
      if (!token) {
        showToast('当前存档或状态无法使用 +1 天推进', true);
        return;
      }
      const raw = window.CNOfflineHost.dispatch(
        'POST',
        '/magica/api/offline/historical-day/advance',
        { expected: token }
      );
      const reply = JSON.parse(raw);
      if (reply && reply.status === 200) {
        await refreshStatus();
        gameFrame.src = `/magica/index.html#/MyPage?_t=${Date.now()}`;
        showToast(`历史日期已前进至 ${dateInput.value}`);
      } else {
        showToast(`无法前进日期: ${reply && reply.body && reply.body.errorCode}`, true);
      }
    } catch (err) {
      showToast(`日期前进失败: ${err}`, true);
    }
  });

  // Parse shell URL query parameters early so diagnostic hooks can read initialRoute / isSmoke
  const params = new URLSearchParams(window.location.search);
  const initialRoute = params.get('route') || '#/MyPage';
  const showSplash = params.get('splash') === '1';
  const isSmoke = params.get('smoke') === '1';
  const bootStart = performance.now();

  // ================= Diagnostic Suite (Log Modal, Screenshot, Window Recorder, Hotkeys) =================
  window.addEventListener('error', (ev) => {
    if (window.MagiaDesktop && window.MagiaDesktop.diagnostics) {
      const msg = ev && ev.message ? String(ev.message) : 'shell window.onerror';
      const loc = ev && ev.filename ? ` (${ev.filename}:${ev.lineno || 0})` : '';
      window.MagiaDesktop.diagnostics.reportEvent({
        level: 'ERROR',
        source: 'GAME',
        message: `[shell] ${msg}${loc}`,
      });
    }
  });
  window.addEventListener('unhandledrejection', (ev) => {
    if (window.MagiaDesktop && window.MagiaDesktop.diagnostics) {
      const reason = ev && ev.reason;
      const text = reason && reason.stack ? String(reason.stack) : String(reason || 'unhandledrejection');
      window.MagiaDesktop.diagnostics.reportEvent({
        level: 'ERROR',
        source: 'GAME',
        message: `[shell] UnhandledRejection: ${text}`,
      });
    }
  });

  function getActiveGameRoute() {
    try {
      const h = gameFrame && gameFrame.contentWindow && gameFrame.contentWindow.location && gameFrame.contentWindow.location.hash;
      if (h) return String(h);
    } catch (_) {}
    return initialRoute || '#/MyPage';
  }

  function isEditableFocused() {
    const checkDoc = (doc) => {
      if (!doc || !doc.activeElement) return false;
      const el = doc.activeElement;
      const tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (el.isContentEditable) return true;
      return false;
    };
    if (checkDoc(document)) return true;
    try {
      if (gameFrame && gameFrame.contentDocument && checkDoc(gameFrame.contentDocument)) return true;
    } catch (_) {}
    return false;
  }

  function collectAllStageDiagnostics() {
    const safeCall = (fn) => {
      try {
        return fn();
      } catch (err) {
        return { error: String(err) };
      }
    };
    return {
      route: getActiveGameRoute(),
      viewport: {
        windowInnerWidth: window.innerWidth,
        windowInnerHeight: window.innerHeight,
        stageRect: stageRoot ? stageRoot.getBoundingClientRect().toJSON() : null,
      },
      mediaRuntime: safeCall(() => mediaRuntime.getDiagnostics()),
      stageRuntime: safeCall(() => stageRuntime.getDiagnostics()),
      emotionBoard: safeCall(() => emotionBoardView.getDiagnostics()),
      eventMap: safeCall(() => eventMapView.getDiagnostics()),
      storyPlayer: safeCall(() => storyPlayer.getDiagnostics()),
      battleStage: safeCall(() => battleStage.getDiagnostics()),
    };
  }

  window.__MAGIA_COLLECT_DIAG_SNAPSHOT__ = collectAllStageDiagnostics;

  let flashTimer = null;
  function flashStageBorder() {
    if (!stageShotFlash) return;
    stageShotFlash.classList.remove('hidden');
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      stageShotFlash.classList.add('hidden');
    }, 120);
  }

  async function triggerManualScreenshot() {
    if (!window.MagiaDesktop || !window.MagiaDesktop.diagnostics) return null;
    const res = await window.MagiaDesktop.diagnostics.captureScreenshot({
      fullWindow: false,
      reason: 'manual',
    });
    if (res && res.ok) {
      flashStageBorder();
      const kb = Math.max(1, Math.round((res.bytes || 0) / 1024));
      showToast(`截图已保存：${res.fileName} (${kb} KiB)`);
    } else {
      showToast(`截图失败：${(res && res.error) || 'unknown'}`, true);
    }
    return res;
  }

  let latestDiagSettings = {
    recordingEnabled: true,
    granularity: 'summary',
    autoScreenshotOnError: true,
    replayBufferEnabled: false,
    recordAudio: true,
  };

  const diagRecorder = new window.DesktopDiagnosticRecorder({
    getRoute: () => getActiveGameRoute(),
    onToast: (msg, isErr) => showToast(msg, Boolean(isErr)),
    onStatusChange: (recState) => {
      if (diagRecBtn) {
        if (recState.recording) {
          diagRecBtn.classList.add('recording');
          diagRecBtn.innerHTML = `<span class="diag-rec-dot"></span>${recState.elapsedLabel}`;
        } else {
          diagRecBtn.classList.remove('recording');
          diagRecBtn.textContent = '录屏';
        }
      }
      if (diagReplayBtn) {
        diagReplayBtn.disabled = Boolean(recState.replaySaving);
      }
    },
  });
  window.__MAGIA_DIAG_RECORDER__ = diagRecorder;

  function applyDiagnosticTopbarState(st) {
    if (!st) return;
    if (st.settings) {
      latestDiagSettings = st.settings;
      if (diagReplayBtn) {
        diagReplayBtn.classList.toggle('hidden', !st.settings.replayBufferEnabled);
      }
      if (!isSmoke) {
        void diagRecorder.syncReplayBuffer(Boolean(st.settings.replayBufferEnabled), {
          recordAudio: Boolean(st.settings.recordAudio),
        });
      }
    }
    const errCount = Number(st.unreadErrorCount || 0);
    if (diagErrBadge) {
      if (errCount > 0) {
        diagErrBadge.textContent = errCount > 99 ? '99+' : String(errCount);
        diagErrBadge.classList.remove('hidden');
      } else {
        diagErrBadge.textContent = '0';
        diagErrBadge.classList.add('hidden');
      }
    }
  }

  if (diagLogBtn) {
    diagLogBtn.addEventListener('click', () => {
      if (window.MagiaDesktop && window.MagiaDesktop.diagnostics) {
        void window.MagiaDesktop.diagnostics.toggleWindow('toggle');
      }
    });
  }
  if (diagShotBtn) {
    diagShotBtn.addEventListener('click', () => {
      void triggerManualScreenshot();
    });
  }
  if (diagRecBtn) {
    diagRecBtn.addEventListener('click', () => {
      void diagRecorder.toggleManualRecording({ recordAudio: Boolean(latestDiagSettings.recordAudio) });
    });
  }
  if (diagReplayBtn) {
    diagReplayBtn.addEventListener('click', () => {
      void diagRecorder.saveReplayBuffer();
    });
  }

  if (window.MagiaDesktop && window.MagiaDesktop.diagnostics) {
    void window.MagiaDesktop.diagnostics.getState().then((st) => applyDiagnosticTopbarState(st));
    window.MagiaDesktop.diagnostics.onState((st) => applyDiagnosticTopbarState(st));
    window.MagiaDesktop.diagnostics.onHotkey((key) => {
      if (isEditableFocused()) return;
      if (key === 'F8') {
        void window.MagiaDesktop.diagnostics.toggleWindow('toggle');
      } else if (key === 'F9') {
        void diagRecorder.toggleManualRecording({ recordAudio: Boolean(latestDiagSettings.recordAudio) });
      } else if (key === 'F10') {
        void diagRecorder.saveReplayBuffer();
      } else if (key === 'F12') {
        void triggerManualScreenshot();
      }
    });
  }

  window.addEventListener('beforeunload', () => {
    diagRecorder.dispose();
  });

  // Boot gameFrame (play ANIPLEX -> f4samurai splash first when launched with splash=1)
  void refreshStatus();
  if (showSplash && !isSmoke) {
    runStartupSplashSequence(() => {
      gameFrame.src = `/magica/index.html${initialRoute}`;
    });
  } else {
    splashState.finished = true;
    gameFrame.src = `/magica/index.html${initialRoute}`;
  }

  if (isSmoke && window.MagiaDesktop) {
    const poll = setInterval(() => {
      try {
        const win = gameFrame.contentWindow;
        const doc = win && win.document;
        if (!doc) return;
        const myPageEl = doc.getElementById('MyPage');
        const hash = win.location.hash;
        if (myPageEl && /^#\/MyPage/.test(hash)) {
          clearInterval(poll);
          const elapsedMs = Math.round(performance.now() - bootStart);
          const desc = JSON.parse(window.CNOfflineHost.describe());
          window.MagiaDesktop.notifySmokeResult({
            ok: desc && desc.status === 200,
            hash,
            elapsedMs,
            dayDate: dateInput.value,
          });
        }
      } catch (err) {
        clearInterval(poll);
        window.MagiaDesktop.notifySmokeResult({
          ok: false,
          error: String(err),
        });
      }
    }, 50);
  }
})();
