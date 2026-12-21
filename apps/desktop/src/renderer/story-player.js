/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Desktop ADV Story Player (`apps/desktop/src/renderer/story-player.js`, M3.2):
 * - Direct consumer of the single authoritative `@magia/story-engine` bundle (`window.MagiaStoryEngine`)
 * - 21-layer `LayoutOrder (0..20)` stage inside `#storyStageLayer` (above `#gameFrame`, below `#movieOverlay`)
 * - Full implementation of all 18 `Story*Unit` hosts, HUD (AUTO/LOG/SKIP/SAVE), StoryLog (CN Hook + ArchiveCaption wrap),
 *   TopModal (Skip/BranchSkip/Save/InputText/PrologueBattle), and 7-step Prologue orchestrator (`331` -> `"prologue"`).
 * - Tolerant degradation guarantee: missing/corrupt assets ALWAYS invoke `queue.finishCommand()` immediately.
 */
(function (root) {
  'use strict';

  const STAGE_W = 1024;
  const STAGE_H = 576;
  const DEFAULT_TURN_CHANGE_SEC = 0.4;

  function getEngine() {
    const eng = root.MagiaStoryEngine;
    if (!eng) {
      throw new Error('[StoryPlayer] window.MagiaStoryEngine is not loaded');
    }
    return eng;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function spriteUrl(frameName) {
    return `/_story/api/sprite/${encodeURIComponent(frameName)}`;
  }

  function resolveColor(nameOrHex, fallback) {
    if (!nameOrHex || typeof nameOrHex !== 'string') return fallback || '#FFFFFF';
    const raw = nameOrHex.trim();
    if (!raw) return fallback || '#FFFFFF';
    if (raw.startsWith('#') || raw.startsWith('rgb')) return raw;
    const eng = getEngine();
    if (eng.INLINE_COLOR_MAP[raw]) return eng.INLINE_COLOR_MAP[raw];
    const pref = 'text' + raw.charAt(0).toUpperCase() + raw.slice(1);
    if (eng.INLINE_COLOR_MAP[pref]) return eng.INLINE_COLOR_MAP[pref];
    if (/^[0-9a-fA-F]{6}$/.test(raw)) return '#' + raw;
    return fallback || '#FFFFFF';
  }

  function normalizeNativeAssetUrl(rawPath) {
    const clean = String(rawPath || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!clean) return '';
    if (clean.startsWith('http://') || clean.startsWith('https://') || clean.startsWith('data:') || clean.startsWith('/')) {
      return clean;
    }
    if (clean.startsWith('package/story/')) {
      return spriteUrl(clean.slice('package/story/'.length));
    }
    if (clean.startsWith('resource/')) {
      return `/magica/${clean}`;
    }
    return `/magica/resource/scenario/img/${clean}`;
  }

  /**
   * Parses `263` `branchData` array into `@magia/story-engine` `BranchStateMap`.
   * Matches `StoryTurnBranchAdvQueue::parse` (`32_story_parse_model_turn.cpp` L30231-30270):
   * keys `alternativeId` (int), `count` (int), `visible` (bool, fallback `isVisible`).
   */
  function parseBranchData(payload) {
    const map = {};
    const list =
      payload && Array.isArray(payload.branchData)
        ? payload.branchData
        : Array.isArray(payload)
          ? payload
          : [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const altId = Number(item.alternativeId);
      if (!Number.isFinite(altId)) continue;
      const visible =
        item.visible !== undefined
          ? Boolean(item.visible)
          : item.isVisible !== undefined
            ? Boolean(item.isVisible)
            : true;
      const selectedCount = Number.isFinite(Number(item.count)) ? Math.trunc(Number(item.count)) : 0;
      map[Math.trunc(altId)] = { visible, selectedCount };
    }
    return map;
  }

  class DesktopStoryPlayer {
    constructor(options) {
      this.rootEl = options.storyStageLayer;
      this.stageRuntime = options.stageRuntime || null;
      this.mediaRuntime = options.mediaRuntime || null;
      this.onActiveChange = options.onActiveChange || null;
      this.validateEditBoxText = options.validateEditBoxText || null;

      this.layers = new Array(21);
      this.active = false;
      this.uiHidden = false;
      this.fastForwardHeld = false;
      this.fastForwardAccum = 0;

      // Active playback session state
      this.sessionSeq = 0;
      this.queue = null;
      this.sessionMeta = null;
      this.activePrologue = null;
      this.rafId = null;
      this.watchdogTimer = null;
      this.lastFrameMs = 0;

      // Reusable measurement canvas for CN ArchiveCaption StoryLog wrapping
      this.measureCanvas = document.createElement('canvas');
      this.measureCtx = this.measureCanvas.getContext('2d');

      // Pixi multi-character Live2D stage inside Layer 4
      this.charaPixiCanvas = null;
      this.charaPixiApp = null;
      this.charaModelCache = new Map(); // id -> PIXI.live2d.Live2DModel (6-model LRU)
      this.charaParamsCache = new Map(); // id -> params.json
      this.assetResolveCache = new Map(); // query -> resolved json

      // Unit runtime states
      this.bgState = null;
      this.charaStates = new Map(); // id -> state
      this.charaSlotOccupants = new Map(); // pos (0|1|2) -> id
      this.charaAliasMap = new Map(); // alias -> id
      this.itemStates = new Map(); // path -> state
      this.armatureStates = new Map(); // id -> state
      this.activeTweens = []; // frame-driven Action DSL / slide / shake tweens
      this.activeAsyncCancels = new Set();

      this.turnChangeInSec = DEFAULT_TURN_CHANGE_SEC;
      this.turnChangeOutSec = DEFAULT_TURN_CHANGE_SEC;
      this.activeSpeakerSlot = -1;
      this.slotSpeakerNames = { left: '', center: '', right: '', narration: '', fnarration: '' };
      this._pendingTextBg = '';
      this._lastBubbleKey = '';
      this.isTypewriting = false;
      this.typewriterState = null;
      this.subtitleState = null;
      this.narrationState = null;
      this.freeNarrationState = null;
      this.hudEls = null;
      this.logOpen = false;
      this.modalState = null;
      this.movieActive = false;

      this.diagnostics = {
        active: false,
        mode: null,
        storyId: null,
        isQuest: false,
        groupName: null,
        turnIndex: 0,
        logCount: 0,
        isAuto: false,
        uiHidden: false,
        logOpen: false,
        activeCharaIds: [],
        live2dLoadedIds: [],
        enemyLoadedIds: [],
        lastMessageText: '',
        lastSpeakerName: '',
        lastNarrationText: '',
        lastSelectOptions: [],
        lastExitResult: null,
        prologueSignals: [],
        sessionsPlayed: 0,
        layerCount: 0,
      };

      this._build21Layers();
      this._bindDesktopInteractions();
    }

    // =========================================================================
    // 21-Layer DOM Construction (LayoutOrder 0..20)
    // =========================================================================

    _build21Layers() {
      if (!this.rootEl) return;
      this.rootEl.innerHTML = '';

      // Shared SVG filter definitions (water ripple for exitWitchSpace + AdaptShader filters)
      const svgNS = 'http://www.w3.org/2000/svg';
      const svgDefs = document.createElementNS(svgNS, 'svg');
      svgDefs.setAttribute('class', 'story-svg-defs');
      svgDefs.setAttribute('width', '0');
      svgDefs.setAttribute('height', '0');
      svgDefs.innerHTML =
        '<defs>' +
        '<filter id="storyWitchRipple">' +
        '<feTurbulence type="fractalNoise" baseFrequency="0.018 0.032" numOctaves="2" seed="3" result="noise">' +
        '<animate attributeName="baseFrequency" dur="1.6s" values="0.012 0.024;0.035 0.055;0.01 0.02" repeatCount="indefinite"/>' +
        '</feTurbulence>' +
        '<feDisplacementMap in="SourceGraphic" in2="noise" scale="18" xChannelSelector="R" yChannelSelector="G"/>' +
        '</filter>' +
        '</defs>';
      this.rootEl.appendChild(svgDefs);

      for (let order = 0; order <= 20; order++) {
        const layer = document.createElement('div');
        layer.className = `story-layer story-layer-${order}`;
        layer.dataset.order = String(order);
        layer.style.zIndex = String(order);
        this.rootEl.appendChild(layer);
        this.layers[order] = layer;
      }
      this.diagnostics.layerCount = this.layers.length;

      this._initLayer0Bg();
      this._initLayer4Chara();
      this._initLayer8MessageAndSubtitle();
      this._initLayer14Narration();
      this._initLayer15TurnChange();
      this._initLayer17Select();
      this._initLayer18Hud();
      this._initLayer19Log();
      this._initLayer20Modal();
    }

    _initLayer0Bg() {
      const l0 = this.layers[0];
      l0.innerHTML =
        '<div class="story-bg-viewport">' +
        '<div class="story-bg-slot" id="storyBgSlotA"></div>' +
        '<div class="story-bg-slot" id="storyBgSlotB"></div>' +
        '<canvas class="story-bg-fx-canvas hidden" id="storyBgFxCanvas" width="1024" height="576"></canvas>' +
        '</div>';
      this.bgViewportEl = l0.querySelector('.story-bg-viewport');
      this.bgSlotA = l0.querySelector('#storyBgSlotA');
      this.bgSlotB = l0.querySelector('#storyBgSlotB');
      this.bgFxCanvas = l0.querySelector('#storyBgFxCanvas');
      this.bgState = {
        activeSlot: 'A',
        pendingChangeEffect: '',
        currentBgUrl: '',
        shakeTimer: null,
        shakeMode: null,
      };
    }

    _initLayer4Chara() {
      const l4 = this.layers[4];
      this.charaPixiCanvas = document.createElement('canvas');
      this.charaPixiCanvas.className = 'story-chara-pixi-canvas';
      this.charaPixiCanvas.width = STAGE_W;
      this.charaPixiCanvas.height = STAGE_H;
      l4.appendChild(this.charaPixiCanvas);

      this.charaDomContainer = document.createElement('div');
      this.charaDomContainer.className = 'story-chara-dom-layer';
      l4.appendChild(this.charaDomContainer);
    }

    _ensureCharaPixiApp() {
      if (this.charaPixiApp) return this.charaPixiApp;
      if (
        this.stageRuntime &&
        this.stageRuntime.cubismCoreAvailable &&
        root.PIXI &&
        root.PIXI.live2d &&
        this.charaPixiCanvas
      ) {
        try {
          this.charaPixiApp = new root.PIXI.Application({
            view: this.charaPixiCanvas,
            width: STAGE_W,
            height: STAGE_H,
            backgroundAlpha: 0,
            antialias: true,
            autoDensity: true,
            resolution: window.devicePixelRatio || 1,
          });
          this.charaPixiApp.stage.sortableChildren = true;
          return this.charaPixiApp;
        } catch {
          this.charaPixiApp = null;
        }
      }
      return null;
    }

    _initLayer8MessageAndSubtitle() {
      const l8 = this.layers[8];
      const tapIconHtml =
        `<img class="story-tap-shadow" src="${spriteUrl('adv_shadow.png')}" alt="" />` +
        `<img class="story-tap-arrow" src="${spriteUrl('adv_point.png')}" alt="" />`;
      l8.innerHTML =
        '<div id="storyMessageBox" class="story-message-box hidden">' +
        '  <img id="storyMessageBubbleImg" class="story-message-bubble-img" alt="" />' +
        '  <div id="storyMessageName" class="story-message-name"></div>' +
        '  <div id="storyMessageBody" class="story-message-body">' +
        '    <div id="storyMessageBodyInner" class="story-message-body-inner"></div>' +
        '  </div>' +
        `  <div id="storyMessageTapIcon" class="story-message-tap hidden">${tapIconHtml}</div>` +
        '</div>' +
        '<div id="storySubtitleBox" class="story-subtitle-box hidden">' +
        '  <div id="storySubtitleName" class="story-subtitle-name"></div>' +
        '  <div id="storySubtitleBody" class="story-subtitle-body"></div>' +
        `  <div id="storySubtitleTapIcon" class="story-subtitle-tap hidden">${tapIconHtml}</div>` +
        '</div>';
      this.msgBoxEl = l8.querySelector('#storyMessageBox');
      this.msgBubbleImg = l8.querySelector('#storyMessageBubbleImg');
      this.msgNameEl = l8.querySelector('#storyMessageName');
      this.msgBodyEl = l8.querySelector('#storyMessageBody');
      this.msgBodyInnerEl = l8.querySelector('#storyMessageBodyInner');
      this.msgTapEl = l8.querySelector('#storyMessageTapIcon');

      this.subBoxEl = l8.querySelector('#storySubtitleBox');
      this.subNameEl = l8.querySelector('#storySubtitleName');
      this.subBodyEl = l8.querySelector('#storySubtitleBody');
      this.subTapEl = l8.querySelector('#storySubtitleTapIcon');
      if (this.subBoxEl) {
        this.subBoxEl.style.backgroundImage = `url("${spriteUrl('bg_adv_text.png')}")`;
      }
    }

    _initLayer14Narration() {
      const l14 = this.layers[14];
      l14.innerHTML =
        '<div id="storyNarrationWrap" class="story-narration-wrap hidden">' +
        '  <div id="storyNarrationBg" class="story-narration-bg"></div>' +
        '  <div id="storyNarrationCover" class="story-narration-cover">' +
        '    <div id="storyNarrationText" class="story-narration-text"></div>' +
        '  </div>' +
        '</div>' +
        '<div id="storyFreeNarrationWrap" class="story-fnarration-wrap hidden">' +
        '  <div id="storyFreeNarrationBg" class="story-narration-bg"></div>' +
        '  <div id="storyFreeNarrationCover" class="story-fnarration-cover">' +
        '    <div id="storyFreeNarrationText" class="story-fnarration-text"></div>' +
        '  </div>' +
        '</div>';
      this.narrWrapEl = l14.querySelector('#storyNarrationWrap');
      this.narrBgEl = l14.querySelector('#storyNarrationBg');
      this.narrCoverEl = l14.querySelector('#storyNarrationCover');
      this.narrTextEl = l14.querySelector('#storyNarrationText');

      this.fnarrWrapEl = l14.querySelector('#storyFreeNarrationWrap');
      this.fnarrBgEl = l14.querySelector('#storyFreeNarrationBg');
      this.fnarrCoverEl = l14.querySelector('#storyFreeNarrationCover');
      this.fnarrTextEl = l14.querySelector('#storyFreeNarrationText');
    }

    _initLayer15TurnChange() {
      const l15 = this.layers[15];
      l15.innerHTML =
        '<div id="storyTurnChangeCurtain" class="story-turn-curtain hidden"></div>' +
        '<img id="storyTurnChangeLogo" class="story-turn-logo hidden" alt="" />';
      this.turnCurtainEl = l15.querySelector('#storyTurnChangeCurtain');
      this.turnLogoEl = l15.querySelector('#storyTurnChangeLogo');

      const l16 = this.layers[16];
      l16.innerHTML = '<div id="storyTurnFilmOverlay" class="story-turn-film hidden"></div>';
      this.turnFilmEl = l16.querySelector('#storyTurnFilmOverlay');
    }

    _initLayer17Select() {
      const l17 = this.layers[17];
      l17.innerHTML = '<div id="storySelectContainer" class="story-select-container hidden"></div>';
      this.selectContainerEl = l17.querySelector('#storySelectContainer');
    }

    _initLayer18Hud() {
      const l18 = this.layers[18];
      // Official `package/story/story_ui.json` layout:
      // Left vertical column (x=40): LOG (y=14), AUTO (y=89), PAUSE/SAVE (y=164, only when canSave=true).
      // Top-right (right=51, top=14): SKIP.
      // Hide UI button is intentionally hidden from HUD per spec while keyboard `H` (`setUiHidden`) remains active.
      l18.innerHTML =
        '<div id="storyHudBar" class="story-hud-bar">' +
        '  <button id="storyHudLogBtn" class="story-hud-btn story-hud-log" type="button" title="剧情回看 (滚轮上)" aria-label="剧情回看">' +
        `    <img src="${spriteUrl('story_ui_log_b.png')}" alt="LOG" />` +
        '  </button>' +
        '  <button id="storyHudAutoBtn" class="story-hud-btn story-hud-auto" type="button" title="自动播放" aria-label="自动播放">' +
        `    <img src="${spriteUrl('story_ui_auto_b.png')}" alt="AUTO" />` +
        '  </button>' +
        '  <button id="storyHudSaveBtn" class="story-hud-btn story-hud-pause hidden" type="button" title="中断剧情" aria-label="中断剧情">' +
        `    <img src="${spriteUrl('story_ui_pause_b_on.png')}" alt="中断" />` +
        '  </button>' +
        '  <button id="storyHudHideBtn" class="story-hud-btn story-hud-hide hidden" type="button" title="隐藏界面 (H)" aria-label="隐藏界面" tabindex="-1"></button>' +
        '  <button id="storyHudSkipBtn" class="story-hud-btn story-hud-skip" type="button" title="跳过剧情 (Esc)" aria-label="跳过剧情">' +
        `    <img src="${spriteUrl('story_ui_skip.png')}" alt="SKIP" />` +
        '  </button>' +
        '</div>' +
        '<div id="storyFastForwardBadge" class="story-ff-badge hidden">▶▶ 快进中 (Ctrl)</div>';

      this.hudEls = {
        bar: l18.querySelector('#storyHudBar'),
        autoBtn: l18.querySelector('#storyHudAutoBtn'),
        autoImg: l18.querySelector('#storyHudAutoBtn img'),
        logBtn: l18.querySelector('#storyHudLogBtn'),
        hideBtn: l18.querySelector('#storyHudHideBtn'),
        saveBtn: l18.querySelector('#storyHudSaveBtn'),
        skipBtn: l18.querySelector('#storyHudSkipBtn'),
        ffBadge: l18.querySelector('#storyFastForwardBadge'),
      };

      const stopProp = (e) => {
        if (e) e.stopPropagation();
      };
      for (const btn of [
        this.hudEls.autoBtn,
        this.hudEls.logBtn,
        this.hudEls.hideBtn,
        this.hudEls.saveBtn,
        this.hudEls.skipBtn,
      ]) {
        if (!btn) continue;
        btn.addEventListener('pointerdown', stopProp);
        btn.addEventListener('pointerup', stopProp);
      }

      this.hudEls.autoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.toggleAuto();
      });
      this.hudEls.logBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openLog();
      });
      this.hudEls.hideBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setUiHidden(!this.uiHidden);
      });
      this.hudEls.saveBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._openSaveConfirmModal();
      });
      this.hudEls.skipBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._requestSkipUi();
      });
    }

    _initLayer19Log() {
      const l19 = this.layers[19];
      // Official `package/story/story_log_ui.json`: full-screen dark scrim + scrollable bubbles + bottom-left close icon (no header bar)
      l19.innerHTML =
        '<div id="storyLogOverlay" class="story-log-overlay hidden">' +
        '  <div id="storyLogList" class="story-log-list"></div>' +
        '  <button id="storyLogCloseBtn" class="story-log-close" type="button" title="关闭回看 (Esc)" aria-label="关闭回看">' +
        `    <img src="${spriteUrl('story_ui_close_b.png')}" alt="关闭" />` +
        '  </button>' +
        '</div>';
      this.logOverlayEl = l19.querySelector('#storyLogOverlay');
      this.logListEl = l19.querySelector('#storyLogList');
      this.logCloseBtn = l19.querySelector('#storyLogCloseBtn');

      this.logOverlayEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      this.logOverlayEl.addEventListener('pointerup', (e) => e.stopPropagation());
      this.logCloseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.closeLog();
      });
      this.logListEl.addEventListener(
        'wheel',
        (e) => {
          e.stopPropagation();
          if (e.deltaY > 0) {
            const atBottom =
              this.logListEl.scrollTop + this.logListEl.clientHeight >= this.logListEl.scrollHeight - 4;
            if (atBottom && e.deltaY > 40) {
              this.closeLog();
            }
          }
        },
        { passive: true }
      );
    }

    _initLayer20Modal() {
      const l20 = this.layers[20];
      l20.innerHTML = '<div id="storyTopModalBackdrop" class="story-top-modal hidden"></div>';
      this.topModalEl = l20.querySelector('#storyTopModalBackdrop');
      this.topModalEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      this.topModalEl.addEventListener('pointerup', (e) => e.stopPropagation());
    }

    // =========================================================================
    // Desktop Mouse & Keyboard Interactions
    // =========================================================================

    _bindDesktopInteractions() {
      if (!this.rootEl) return;

      this.rootEl.addEventListener('pointerup', (e) => {
        if (!this.active || e.button !== 0) return;
        if (this.logOpen || this.modalState || this.movieActive) return;
        e.stopPropagation();
        if (this.uiHidden) {
          this.setUiHidden(false);
          return;
        }
        if (this.queue) {
          this.queue.touchEnd();
        }
      });

      this.rootEl.addEventListener(
        'wheel',
        (e) => {
          if (!this.active || this.modalState || this.movieActive) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.deltaY < 0 && !this.logOpen) {
            if (this.sessionMeta && this.sessionMeta.canOpenLog !== false) {
              this.openLog();
            }
          }
        },
        { passive: false }
      );

      window.addEventListener('keydown', (e) => {
        if (!this.active) return;
        const activeTag = document.activeElement && document.activeElement.tagName;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

        if (e.key === 'Control') {
          if (!this.fastForwardHeld) {
            this.fastForwardHeld = true;
            this.fastForwardAccum = 0;
            if (this.hudEls?.ffBadge) this.hudEls.ffBadge.classList.remove('hidden');
          }
          return;
        }

        if (e.key === ' ' || e.key === 'Enter') {
          if (this.logOpen || this.modalState || this.movieActive) return;
          e.preventDefault();
          if (this.uiHidden) {
            this.setUiHidden(false);
          } else if (this.queue) {
            this.queue.touchEnd();
          }
          return;
        }

        if (e.key === 'h' || e.key === 'H') {
          if (this.logOpen || this.modalState || this.movieActive) return;
          e.preventDefault();
          this.setUiHidden(!this.uiHidden);
          return;
        }

        if (e.key === 'Escape') {
          e.preventDefault();
          if (this.logOpen) {
            this.closeLog();
          } else if (this.modalState && typeof this.modalState.onCancel === 'function') {
            this.modalState.onCancel();
          } else if (this.sessionMeta && this.sessionMeta.canSkip !== false) {
            this._requestSkipUi();
          }
        }
      });

      window.addEventListener('keyup', (e) => {
        if (e.key === 'Control' && this.fastForwardHeld) {
          this.fastForwardHeld = false;
          if (this.hudEls?.ffBadge) this.hudEls.ffBadge.classList.add('hidden');
        }
      });

      window.addEventListener('blur', () => {
        if (this.fastForwardHeld) {
          this.fastForwardHeld = false;
          if (this.hudEls?.ffBadge) this.hudEls.ffBadge.classList.add('hidden');
        }
      });
    }

    // =========================================================================
    // Public Entry Points (261 / 262 / 263 / 264 / 331)
    // =========================================================================

    async startAdvStory(payload, callbacks, opts) {
      const eng = getEngine();
      const data = payload && typeof payload === 'object' ? payload : {};
      const storyId = String(data.storyId || opts?.storyId || '').trim();
      const isQuest = Boolean(opts?.isQuest);
      const insidePrologue = Boolean(opts?.insidePrologue);
      const userName = typeof data.userName === 'string' ? data.userName : '';
      const canSkip = data.canSkip !== undefined ? Boolean(data.canSkip) : true;
      const canAuto = data.canAuto !== undefined ? Boolean(data.canAuto) : true;
      const canOpenLog = data.canOpenLog !== undefined ? Boolean(data.canOpenLog) : true;
      const canSave = data.canSave !== undefined ? Boolean(data.canSave) : false;

      const script = await this._fetchScript('adv', storyId);
      if (!script || !script.ok || !script.doc) {
        // Tolerant fallback: missing script -> exit cleanly without deadlocking WebView
        const cb = eng.buildStoryExitCallback({
          displayType: eng.StoryDisplayType.Adv,
          insidePrologue,
          isSkipped: false,
          isSaved: false,
          userNameChanged: false,
        });
        this._dispatchExitCallback(cb, callbacks, opts?.onComplete);
        return false;
      }

      const parsed = eng.parseStoryJson(script.doc, {
        displayType: eng.StoryDisplayType.Adv,
        storyId,
        userName,
      });

      this._beginSession({
        mode: isQuest ? 'quest-adv' : insidePrologue ? 'prologue-adv' : 'adv',
        storyId,
        isQuest,
        insidePrologue,
        canSkip,
        canAuto,
        canOpenLog,
        canSave,
        callbacks,
        onComplete: opts?.onComplete,
      });

      this.queue = new eng.StoryTurnAdvQueue({
        story: parsed,
        storyId,
        isQuest,
        insidePrologue,
        initialUserName: userName,
        canSkip,
        canAuto,
        canOpenLog,
        canSave,
        host: this._createUnitHost(),
      });

      this._syncHudVisibility();
      this._startLoop();
      return true;
    }

    async startBranchStory(payload, callbacks) {
      const eng = getEngine();
      const data = payload && typeof payload === 'object' ? payload : {};
      const storyId = String(data.storyId || '').trim();
      const userName = typeof data.userName === 'string' ? data.userName : '';
      const branchStates = parseBranchData(data);

      const script = await this._fetchScript('adv', storyId);
      if (!script || !script.ok || !script.doc) {
        if (callbacks && typeof callbacks.emitWithArg === 'function') {
          callbacks.emitWithArg('nativeCallback', { alternativeIdList: [] }, 0);
        }
        return false;
      }

      const parsed = eng.parseStoryJson(script.doc, {
        displayType: eng.StoryDisplayType.BranchAdv,
        storyId,
        userName,
      });

      this._beginSession({
        mode: 'branch-adv',
        storyId,
        isQuest: false,
        insidePrologue: false,
        canSkip: data.canSkip !== undefined ? Boolean(data.canSkip) : true,
        canAuto: data.canAuto !== undefined ? Boolean(data.canAuto) : true,
        canOpenLog: data.canOpenLog !== undefined ? Boolean(data.canOpenLog) : true,
        canSave: false,
        callbacks,
      });

      this.queue = new eng.StoryTurnBranchAdvQueue({
        story: parsed,
        branchStates,
        initialUserName: userName,
        host: this._createUnitHost(),
      });

      this._syncHudVisibility();
      this._startLoop();
      return true;
    }

    async startStoredStory(callbacks) {
      const saved =
        root.MagiaDesktop && typeof root.MagiaDesktop.consumeStorySaveData === 'function'
          ? root.MagiaDesktop.consumeStorySaveData()
          : null;
      if (!saved || !saved.storyId) {
        if (callbacks && typeof callbacks.emitNoArg === 'function') {
          callbacks.emitNoArg('nativeCallback', 0);
        }
        return false;
      }
      return this.startAdvStory(saved, callbacks, { isQuest: false, insidePrologue: false });
    }

    async startPrologue(payload, callbacks) {
      const eng = getEngine();
      const data = payload && typeof payload === 'object' ? payload : {};
      const cbName = typeof data.callback === 'string' && data.callback ? data.callback : 'nativeCallback';
      const beginningId = typeof data.beginningId === 'string' ? data.beginningId : '';

      this.diagnostics.prologueSignals = [];

      const emitSignal = (signal) => {
        this.diagnostics.prologueSignals.push(signal);
        if (callbacks && typeof callbacks.emitWithArg === 'function') {
          callbacks.emitWithArg(cbName, signal, 0);
        }
      };

      const machine = new eng.PrologueStateMachine({
        beginningId,
        commonDownloadPending: false,
        onSignal: emitSignal,
      });

      this.activePrologue = {
        machine,
        cbName,
        callbacks,
        finished: false,
      };

      // Handle already past step 7 (`OP080` / `OP999`)
      machine.advanceIfPastSteps();
      if (machine.isComplete) {
        this._finishPrologueUi();
        return true;
      }

      await this._runCurrentPrologueStep();
      return true;
    }

    async _runCurrentPrologueStep() {
      const pro = this.activePrologue;
      if (!pro || pro.finished || pro.machine.isComplete) {
        this._finishPrologueUi();
        return;
      }

      const step = pro.machine.getCurrentStep();
      if (!step) {
        pro.machine.advanceIfPastSteps();
        this._finishPrologueUi();
        return;
      }

      if (step.type === 'story') {
        await this.startAdvStory(
          {
            storyId: step.target,
            userName: '',
            canSkip: true,
            canAuto: true,
            canOpenLog: true,
            canSave: false,
          },
          pro.callbacks,
          {
            isQuest: false,
            insidePrologue: true,
            onComplete: () => {
              if (!this.activePrologue || this.activePrologue !== pro || pro.finished) return;
              pro.machine.completeCurrentStep();
              if (pro.machine.isComplete) {
                this._finishPrologueUi();
              } else {
                void this._runCurrentPrologueStep();
              }
            },
          }
        );
      } else {
        // Lightweight Prologue Battle Card (steps 2, 4, 6) until M4 battle engine lands
        this._showPrologueBattleCard(pro, step);
      }
    }

    _showPrologueBattleCard(pro, step) {
      this.diagnostics.mode = 'prologue-quest';
      this.diagnostics.storyId = step.target;
      const battleNum = step.step === 2 ? 1 : step.step === 4 ? 2 : 3;
      const battleStage = root.__MAGIA_BATTLE_STAGE__;

      if (battleStage && typeof battleStage.startPrologueBattle === 'function') {
        // Hide story overlay so #battleStageLayer (z:16) renders live playable prologue battle
        this._teardownSession(true);
        this.diagnostics.mode = 'prologue-quest';
        this.diagnostics.storyId = step.target;
        void battleStage.startPrologueBattle(battleNum, {
          onComplete: () => {
            if (!this.activePrologue || this.activePrologue !== pro || pro.finished) return;
            pro.machine.completeCurrentStep();
            if (pro.machine.isComplete) {
              this._finishPrologueUi();
            } else {
              void this._runCurrentPrologueStep();
            }
          },
        });
        return;
      }

      // Fallback modal if battleStage is unavailable
      this._setActive(true);
      this._openCustomModal({
        title: `序章教学战斗 ${battleNum} / 3`,
        body: `正在衔接序章战斗场景（${step.target.split('/').pop()}）。`,
        primaryText: '完成本场战斗，进入下一幕 ▸',
        secondaryText: '跳过全部序章',
        onConfirm: () => {
          this._closeTopModal();
          if (!this.activePrologue || this.activePrologue !== pro || pro.finished) return;
          pro.machine.completeCurrentStep();
          if (pro.machine.isComplete) {
            this._finishPrologueUi();
          } else {
            void this._runCurrentPrologueStep();
          }
        },
        onCancel: () => {
          this._closeTopModal();
          this.skipPrologueAll();
        },
      });
    }

    skipPrologueAll() {
      const pro = this.activePrologue;
      if (!pro || pro.finished) return false;
      pro.finished = true;
      if (root.__MAGIA_BATTLE_STAGE__ && root.__MAGIA_BATTLE_STAGE__.mode === 'prologue') {
        root.__MAGIA_BATTLE_STAGE__.endBattle();
      }
      this._teardownSession(false);
      pro.machine.skipAll();
      this._finishPrologueUi();
      return true;
    }

    _finishPrologueUi() {
      if (this.activePrologue) {
        this.activePrologue.finished = true;
        this.activePrologue = null;
      }
      this._closeTopModal();
      this._teardownSession(true);
    }

    // =========================================================================
    // Session Lifecycle & rAF Loop
    // =========================================================================

    _setActive(isActive) {
      this.active = Boolean(isActive);
      this.diagnostics.active = this.active;
      if (this.rootEl) {
        this.rootEl.classList.toggle('hidden', !this.active);
      }
      document.body.classList.toggle('story-active', this.active);
      if (typeof this.onActiveChange === 'function') {
        this.onActiveChange(this.active);
      }
    }

    _beginSession(meta) {
      this._teardownSession(false);
      this.sessionSeq += 1;
      this.sessionMeta = meta;
      this.diagnostics.sessionsPlayed += 1;
      this.diagnostics.mode = meta.mode;
      this.diagnostics.storyId = meta.storyId;
      this.diagnostics.isQuest = Boolean(meta.isQuest);
      this.diagnostics.lastExitResult = null;
      this.diagnostics.lastSelectOptions = [];

      if (this.rootEl) {
        this.rootEl.classList.toggle('quest-transparent', Boolean(meta.isQuest));
      }

      this._resetAllUnits();
      this._setActive(true);
    }

    _teardownSession(hideLayer) {
      this.sessionSeq += 1;
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.watchdogTimer !== null) {
        clearInterval(this.watchdogTimer);
        this.watchdogTimer = null;
      }
      for (const cancel of this.activeAsyncCancels) {
        try {
          cancel();
        } catch {}
      }
      this.activeAsyncCancels.clear();
      this.activeTweens.length = 0;
      this.queue = null;
      this.sessionMeta = null;
      this.fastForwardHeld = false;
      this.uiHidden = false;
      this.logOpen = false;
      this.movieActive = false;
      this._closeTopModal();
      this._resetAllUnits();
      if (hideLayer) {
        this._setActive(false);
      }
    }

    _resetAllUnits() {
      this.turnChangeInSec = DEFAULT_TURN_CHANGE_SEC;
      this.turnChangeOutSec = DEFAULT_TURN_CHANGE_SEC;
      this.activeSpeakerSlot = -1;
      this.slotSpeakerNames = { left: '', center: '', right: '', narration: '', fnarration: '' };
      this._pendingTextBg = '';
      this._lastBubbleKey = '';
      this.isTypewriting = false;
      this.typewriterState = null;
      this.subtitleState = {
        name: '',
        names: { left: '', center: '', right: '' },
        nameColor: '#FFFFFF',
        textColor: '#FFFFFF',
        typewriter: null,
      };
      this.narrationState = this._defaultNarrationState();
      this.freeNarrationState = this._defaultFreeNarrationState();

      // Layer 0 BG
      if (this.bgState?.shakeTimer) {
        clearInterval(this.bgState.shakeTimer);
      }
      this.bgState = {
        activeSlot: 'A',
        pendingChangeEffect: '',
        currentBgUrl: '',
        shakeTimer: null,
        shakeMode: null,
      };
      if (this.bgSlotA) {
        this.bgSlotA.innerHTML = '';
        this.bgSlotA.style.opacity = '0';
        this.bgSlotA.style.filter = '';
        this.bgSlotA.classList.remove('visible');
      }
      if (this.bgSlotB) {
        this.bgSlotB.innerHTML = '';
        this.bgSlotB.style.opacity = '0';
        this.bgSlotB.style.filter = '';
        this.bgSlotB.classList.remove('visible');
      }
      if (this.bgViewportEl) {
        this.bgViewportEl.style.transform = '';
        this.bgViewportEl.style.filter = '';
      }
      if (this.bgFxCanvas) {
        this.bgFxCanvas.classList.add('hidden');
      }

      // Clear dynamic effect/item/chapter/armature/movie layers
      for (const order of [1, 2, 3, 5, 6, 7, 9, 10, 11, 12, 13]) {
        if (this.layers[order]) this.layers[order].innerHTML = '';
      }
      if (this.rootEl) {
        this.rootEl.style.filter = '';
        this.rootEl.classList.remove('shader-sepia', 'shader-gray', 'shader-bloom', 'shader-contrast', 'shader-bright');
      }

      // Clear characters & items & armatures
      this._clearAllCharas();
      this._clearAllItems();
      this.armatureStates.clear();

      // Hide message / subtitle / narration / turnChange / select / log
      if (this.msgBoxEl) this.msgBoxEl.classList.add('hidden');
      if (this.msgTapEl) this.msgTapEl.classList.add('hidden');
      if (this.subBoxEl) this.subBoxEl.classList.add('hidden');
      if (this.subTapEl) this.subTapEl.classList.add('hidden');
      if (this.narrWrapEl) this.narrWrapEl.classList.add('hidden');
      if (this.fnarrWrapEl) this.fnarrWrapEl.classList.add('hidden');
      if (this.turnCurtainEl) {
        this.turnCurtainEl.classList.add('hidden');
        this.turnCurtainEl.style.opacity = '0';
        this.turnCurtainEl.style.transform = '';
      }
      if (this.turnLogoEl) {
        this.turnLogoEl.classList.add('hidden');
        this.turnLogoEl.style.opacity = '0';
      }
      if (this.turnFilmEl) this.turnFilmEl.classList.add('hidden');
      if (this.selectContainerEl) {
        this.selectContainerEl.innerHTML = '';
        this.selectContainerEl.classList.add('hidden');
      }
      if (this.logOverlayEl) this.logOverlayEl.classList.add('hidden');
      if (this.hudEls?.ffBadge) this.hudEls.ffBadge.classList.add('hidden');
      if (this.hudEls?.bar) this.hudEls.bar.classList.remove('ui-hidden');
    }

    _syncHudVisibility() {
      if (!this.hudEls || !this.sessionMeta) return;
      this.hudEls.autoBtn.classList.toggle('hidden', this.sessionMeta.canAuto === false);
      this.hudEls.logBtn.classList.toggle('hidden', this.sessionMeta.canOpenLog === false);
      this.hudEls.skipBtn.classList.toggle('hidden', this.sessionMeta.canSkip === false);
      this.hudEls.saveBtn.classList.toggle('hidden', !this.sessionMeta.canSave);
      this._updateAutoButtonVisual(Boolean(this.queue && this.queue.isAuto));
    }

    _updateAutoButtonVisual(enabled) {
      this.diagnostics.isAuto = Boolean(enabled);
      if (!this.hudEls) return;
      this.hudEls.autoBtn.classList.toggle('active', Boolean(enabled));
      if (this.hudEls.autoImg) {
        this.hudEls.autoImg.src = spriteUrl(enabled ? 'story_ui_auto_b_on.png' : 'story_ui_auto_b.png');
      }
    }

    _startLoop() {
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      if (this.watchdogTimer !== null) clearInterval(this.watchdogTimer);
      this.lastFrameMs = performance.now();
      const mySeq = this.sessionSeq;

      const stepFrame = (now) => {
        if (mySeq !== this.sessionSeq || !this.queue) return false;
        const dt = Math.min(0.1, Math.max(0, (now - this.lastFrameMs) / 1000));
        this.lastFrameMs = now;

        // 1. Tick active tweens (Action DSL / slide / fade)
        this._tickTweens(dt);

        // 2. Tick active armatures
        this._tickArmatures(now);

        // 3. Tick active typewriter (Message / Subtitle / Narration / FreeNarration)
        this._tickTypewriters(dt);

        // 4. Control fast-forward (respects select / inputText / freeze / pause)
        if (
          this.fastForwardHeld &&
          !this.logOpen &&
          !this.modalState &&
          !this.movieActive &&
          !this.queue.isPaused &&
          !this.queue.isWaitingForSelect &&
          !this.queue.isWaitingForInputText &&
          this.queue.activeDelayKind !== 'freeze'
        ) {
          this.fastForwardAccum += dt;
          if (this.fastForwardAccum >= 0.05) {
            this.fastForwardAccum = 0;
            this.queue.touchEnd();
          }
        }

        // 5. Step authoritative @magia/story-engine TurnQueue
        this.queue.step(dt);

        if (this.queue) {
          this.diagnostics.groupName = this.queue.currentGroupName;
          this.diagnostics.turnIndex = this.queue.currentTurnIndex;
          this.diagnostics.logCount = this.queue.logEntries.length;
        }

        return mySeq === this.sessionSeq && Boolean(this.queue) && !this.queue.isFinished;
      };

      const rafTick = (now) => {
        if (stepFrame(now)) {
          this.rafId = requestAnimationFrame(rafTick);
        } else {
          this.rafId = null;
        }
      };

      // Kick immediate initial step so first turn renders on frame 0
      this.queue.step(0.016);
      if (mySeq === this.sessionSeq && this.queue && !this.queue.isFinished) {
        this.rafId = requestAnimationFrame(rafTick);
        // Wall-clock fallback when rAF is paused (e.g. hidden headless smoke window)
        this.watchdogTimer = setInterval(() => {
          if (mySeq !== this.sessionSeq || !this.queue || this.queue.isFinished) {
            clearInterval(this.watchdogTimer);
            this.watchdogTimer = null;
            return;
          }
          const now = performance.now();
          if (now - this.lastFrameMs >= 30) {
            stepFrame(now);
          }
        }, 33);
      }
    }

    // =========================================================================
    // StoryUnitHost Adapter (18 Units)
    // =========================================================================

    _createUnitHost() {
      const self = this;
      const eng = getEngine();
      const CT = eng.CommandType;

      return {
        onCommand(cmd, ctx) {
          try {
            switch (cmd.unit) {
              case CT.Bg:
                return self._handleBgCommand(cmd, ctx);
              case CT.Chara:
                return self._handleCharaCommand(cmd, ctx);
              case CT.Item:
                return self._handleItemCommand(cmd, ctx);
              case CT.Message:
                return self._handleMessageCommand(cmd, ctx);
              case CT.Subtitle:
                return self._handleSubtitleCommand(cmd, ctx);
              case CT.Narration:
                return self._handleNarrationCommand(cmd, ctx, false);
              case CT.FreeNarration:
                return self._handleNarrationCommand(cmd, ctx, true);
              case CT.Effect:
                return self._handleEffectCommand(cmd, ctx);
              case CT.TurnChange:
                return self._handleTurnChangeCommand(cmd, ctx);
              case CT.AnimationTurn:
                return self._handleAnimationTurnCommand(cmd, ctx);
              case CT.Armature:
                return self._handleArmatureCommand(cmd, ctx);
              case CT.Chapter:
                return self._handleChapterCommand(cmd, ctx);
              case CT.Movie:
                return self._handleMovieCommand(cmd, ctx);
              case CT.Sound:
                return self._handleSoundCommand(cmd, ctx);
              case CT.Delay:
              case CT.Log:
              case CT.GroupSelect:
              case CT.InputText:
                return 'sync';
              default:
                return 'sync';
            }
          } catch (err) {
            console.warn('[StoryPlayer] Command execution error (gracefully continued):', cmd.key, err);
            return 'sync';
          }
        },

        onTouchEnded() {
          self._handleTouchFastForward();
        },

        onLogEntry(_entry) {
          if (self.queue) {
            self.diagnostics.logCount = self.queue.logEntries.length;
          }
        },

        onSelectPrompt(options) {
          self._showSelectOptions(options);
        },

        onInputTextPrompt(field) {
          self._showInputTextModal(field);
        },

        onAutoModeChanged(enabled) {
          self._updateAutoButtonVisual(enabled);
        },

        isVoicePlaying() {
          return self.mediaRuntime ? self.mediaRuntime.isVoicePlaying() : false;
        },

        hasVoice(voiceName) {
          return root.MagiaDesktop && typeof root.MagiaDesktop.hasVoice === 'function'
            ? root.MagiaDesktop.hasVoice(voiceName)
            : false;
        },

        onStopAudioOnExit() {
          if (self.mediaRuntime) {
            self.mediaRuntime.stopBgm();
            self.mediaRuntime.stopSurround();
            self.mediaRuntime.stopVoice();
          }
        },

        onExit(result) {
          self.diagnostics.lastExitResult = result;
          const meta = self.sessionMeta;
          const callbacks = meta?.callbacks;
          const onComplete = meta?.onComplete;
          const keepLayerForPrologue = Boolean(self.activePrologue && !self.activePrologue.finished);

          self._teardownSession(!keepLayerForPrologue);
          self._dispatchExitCallback(result, callbacks, onComplete);
        },
      };
    }

    _dispatchExitCallback(result, callbacks, onComplete) {
      if (typeof onComplete === 'function') {
        onComplete(result);
        return;
      }
      if (!result || result.suppressNativeCallback) return;
      if (!callbacks) return;
      if (result.hasCallbackArg) {
        callbacks.emitWithArg('nativeCallback', result.callbackArg, 0);
      } else {
        callbacks.emitNoArg('nativeCallback', 0);
      }
    }

    // =========================================================================
    // Unit 5: StoryBgUnit (Layer 0)
    // =========================================================================

    _handleBgCommand(cmd) {
      if (cmd.key === 'bgChangeEffect') {
        this.bgState.pendingChangeEffect = String(cmd.value || '').trim();
        return 'sync';
      }
      if (cmd.key === 'bgEffect') {
        this._applyBgShake(String(cmd.value || '').trim());
        return 'sync';
      }
      if (cmd.key === 'bg' || cmd.key === 'questBg') {
        const bgName = String(cmd.value || '').trim();
        const effect = this.bgState.pendingChangeEffect || '';
        this.bgState.pendingChangeEffect = '';
        void this._switchBg(bgName, effect);
        return 'sync';
      }
      return 'sync';
    }

    async _switchBg(bgName, effect) {
      const mySeq = this.sessionSeq;
      const eng = getEngine();
      const resolved = await this._resolveAsset('bg', { name: bgName });
      if (mySeq !== this.sessionSeq) return;
      const url = resolved?.url || `/magica/resource/image_native/bg/story/${bgName}`;

      const incoming = this.bgState.activeSlot === 'A' ? this.bgSlotB : this.bgSlotA;
      const outgoing = this.bgState.activeSlot === 'A' ? this.bgSlotA : this.bgSlotB;
      this.bgState.activeSlot = this.bgState.activeSlot === 'A' ? 'B' : 'A';
      this.bgState.currentBgUrl = url;

      if (!incoming || !outgoing) return;

      const img = document.createElement('img');
      img.className = 'story-bg-img';
      img.alt = '';
      img.onload = () => {
        if (mySeq !== this.sessionSeq) return;
        // 1.7.8 HD wide bg_adv_* scaling via authoritative computeHdStoryBgScale
        const hd = eng.computeHdStoryBgScale(img.naturalWidth || STAGE_W, bgName);
        if (hd.isHd) {
          img.style.width = `${Math.round(img.naturalWidth * hd.scale)}px`;
          img.style.height = 'auto';
        } else {
          img.style.width = '1024px';
          img.style.height = 'auto';
        }
      };
      img.onerror = () => {
        img.style.display = 'none';
      };
      img.src = url;

      incoming.innerHTML = '';
      incoming.appendChild(img);
      incoming.style.filter = '';
      incoming.style.transform = '';

      if (effect === 'exitWitchSpace') {
        incoming.style.transition = 'opacity 0.2s ease';
        incoming.style.opacity = '1';
        incoming.classList.add('visible');
        outgoing.style.transition = 'opacity 1.6s ease';
        outgoing.style.filter = 'url(#storyWitchRipple)';
        outgoing.style.opacity = '0';
        setTimeout(() => {
          if (mySeq === this.sessionSeq) {
            outgoing.style.filter = '';
            outgoing.classList.remove('visible');
          }
        }, 1650);
      } else if (effect === 'enterWitchSpace') {
        incoming.style.transition = 'opacity 0.4s ease';
        incoming.style.opacity = '1';
        incoming.classList.add('visible');
        outgoing.style.transition = 'opacity 0.4s ease';
        outgoing.style.opacity = '0';
        outgoing.classList.remove('visible');
        void this._playTransientEffectArmature('ef_adv_03', 2);
      } else if (effect === 'cameraPan') {
        incoming.style.transition = 'transform 0.8s ease-out, opacity 0.4s ease';
        incoming.style.transform = 'translateX(60px)';
        incoming.style.opacity = '1';
        incoming.classList.add('visible');
        void incoming.offsetWidth;
        incoming.style.transform = 'translateX(0)';
        outgoing.style.transition = 'opacity 0.5s ease';
        outgoing.style.opacity = '0';
        outgoing.classList.remove('visible');
      } else {
        const dur = effect === 'fade' ? 0.4 : 0.2;
        incoming.style.transition = `opacity ${dur}s ease`;
        outgoing.style.transition = `opacity ${dur}s ease`;
        incoming.style.opacity = '1';
        incoming.classList.add('visible');
        outgoing.style.opacity = '0';
        outgoing.classList.remove('visible');
      }
    }

    _applyBgShake(mode) {
      if (this.bgState.shakeTimer) {
        clearInterval(this.bgState.shakeTimer);
        this.bgState.shakeTimer = null;
      }
      this.bgState.shakeMode = null;
      if (!this.bgViewportEl) return;
      if (!mode || mode === 'stop') {
        this.bgViewportEl.style.transform = '';
        return;
      }
      let remaining = mode === 'shakeSmall' ? 5 : mode === 'shakeLarge' ? 10 : -1;
      const amp = mode === 'shakeSmall' ? 6 : mode === 'shakeLarge' ? 14 : 9;
      const intervalMs = mode === 'earthquake' ? 100 : 60;
      this.bgState.shakeMode = mode;
      let step = 0;
      this.bgState.shakeTimer = setInterval(() => {
        if (!this.active || !this.bgViewportEl) {
          clearInterval(this.bgState.shakeTimer);
          this.bgState.shakeTimer = null;
          return;
        }
        if (remaining === 0) {
          clearInterval(this.bgState.shakeTimer);
          this.bgState.shakeTimer = null;
          this.bgViewportEl.style.transform = '';
          return;
        }
        const dx = ((step % 2 === 0 ? 1 : -1) * amp) * (0.6 + Math.random() * 0.4);
        const dy = ((step % 3 === 0 ? 1 : -1) * amp * 0.65);
        this.bgViewportEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
        step += 1;
        if (remaining > 0) remaining -= 1;
      }, intervalMs);
    }

    // =========================================================================
    // Unit 11: StoryCharaUnit (Layer 4 — Live2D Cubism 4 + Enemy PNG)
    // =========================================================================

    _clearAllCharas() {
      for (const st of this.charaStates.values()) {
        if (st.pixiModel) {
          st.pixiModel.filters = null;
          st.pixiModel.filterArea = null;
          st.pixiModel.visible = false;
        }
        if (st.domEl && st.domEl.parentNode) {
          st.domEl.parentNode.removeChild(st.domEl);
        }
        if (st.shakeTimer) clearInterval(st.shakeTimer);
      }
      this.charaStates.clear();
      this.charaSlotOccupants.clear();
      this.charaAliasMap.clear();
      if (this.charaDomContainer) this.charaDomContainer.innerHTML = '';
      this.diagnostics.activeCharaIds = [];
    }

    _getOrCreateCharaState(meta) {
      const id = meta.id;
      let st = this.charaStates.get(id);
      if (!st) {
        const eng = getEngine();
        st = {
          id,
          isLive2d: eng.isLive2dCharaId(id),
          isEnemy: eng.isEnemyCharaId(id),
          cutInId: meta.cutInId || 0,
          name: meta.name || '',
          live2dName: meta.live2dName || '',
          pos: 1,
          slotPos: -1,
          hasEntered: false,
          evicting: false,
          pendingFadeIn: null,
          alphaFilter: null,
          posX: 0,
          posY: 0,
          questPosY: 0,
          zOrder: 0,
          scale: 1.0,
          flippedX: false,
          opacity: 255,
          cheek: -1,
          eyeClose: 0,
          mouthOpen: 0,
          dollMouthOpen: 0,
          tear: 0,
          soulGem: -1,
          lipSynch: 1,
          dollLipSynch: 0,
          freeze: 0,
          live2dParams: Object.create(null),
          face: '',
          motion: null,
          motionQueue: [],
          pixiModel: null,
          modelParams: null,
          domEl: null,
          loading: false,
          shakeTimer: null,
          shakeOffsetX: 0,
          shakeOffsetY: 0,
        };
        this.charaStates.set(id, st);
        if (meta.name) this.charaAliasMap.set(`name:${meta.name}`, id);
        if (meta.live2dName) this.charaAliasMap.set(`live2dName:${meta.live2dName}`, id);
        this._syncCharaDiagnostics();
        void this._ensureCharaVisual(st);
      } else {
        if (meta.cutInId !== undefined) st.cutInId = meta.cutInId;
        if (meta.name) {
          st.name = meta.name;
          this.charaAliasMap.set(`name:${meta.name}`, id);
        }
        if (meta.live2dName) {
          st.live2dName = meta.live2dName;
          this.charaAliasMap.set(`live2dName:${meta.live2dName}`, id);
        }
      }
      return st;
    }

    _syncCharaDiagnostics() {
      this.diagnostics.activeCharaIds = Array.from(this.charaStates.keys());
    }

    async _ensureCharaVisual(st) {
      if (st.loading || st.pixiModel || st.domEl) return;
      st.loading = true;
      const mySeq = this.sessionSeq;

      try {
        if (st.isLive2d) {
          if (this.stageRuntime && this.stageRuntime.cubismReadyPromise) {
            await this.stageRuntime.cubismReadyPromise;
          }
          if (mySeq !== this.sessionSeq || !this.charaStates.has(st.id)) return;

          const resolved = await this._resolveAsset('live2d', { id: String(st.id) });
          if (mySeq !== this.sessionSeq || !this.charaStates.has(st.id)) return;

          const app = this._ensureCharaPixiApp();
          if (app && resolved && resolved.ok && resolved.isCubism4 && root.PIXI?.live2d?.Live2DModel) {
            st.modelParams = await this._loadCharaModelParams(st.id);
            let model = this.charaModelCache.get(st.id);
            if (!model) {
              model = await root.PIXI.live2d.Live2DModel.from(resolved.modelUrl, { autoInteract: false });
              if (mySeq !== this.sessionSeq) return;
              this._attachStoryLive2dHook(model, st.id);
              this.charaModelCache.set(st.id, model);
              while (this.charaModelCache.size > 6) {
                const oldestId = this.charaModelCache.keys().next().value;
                if (!this.charaStates.has(oldestId)) {
                  const oldest = this.charaModelCache.get(oldestId);
                  this.charaModelCache.delete(oldestId);
                  if (oldest && oldest.parent) oldest.parent.removeChild(oldest);
                  try {
                    oldest.destroy();
                  } catch {}
                } else {
                  break;
                }
              }
            }
            if (!model.parent) app.stage.addChild(model);
            model.visible = true;
            model.anchor.set(0.5, 0.5);
            st.pixiModel = model;
            if (!this.diagnostics.live2dLoadedIds.includes(st.id)) {
              this.diagnostics.live2dLoadedIds.push(st.id);
            }
            this._applyCharaTransform(st);
            if (st.face) this._applyCharaFace(st, st.face);
            if (st.motion !== null) this._applyCharaMotion(st, st.motion);
            if (st.pendingFadeIn && !st.evicting) {
              this._beginCharaFadeIn(st);
            }
            return;
          }

          // Fallback 2D portrait when Cubism Core or model3.json is unavailable
          const fallbackUrl =
            this.stageRuntime && typeof this.stageRuntime._resolveFallbackPortraitUrl === 'function'
              ? await this.stageRuntime._resolveFallbackPortraitUrl(String(st.id))
              : resolved?.fallbackTextureUrl || '/magica/resource/image_native/live2d/xxxxxx.png';
          if (mySeq !== this.sessionSeq || !this.charaStates.has(st.id)) return;
          this._mountCharaDomImg(st, fallbackUrl, 'story-chara-fallback');
        } else {
          // Enemy PNG (`id <= 99999`, `chara_<id>_<cutInId:02d>_b.png`)
          const resolved = await this._resolveAsset('enemy', {
            id: String(st.id),
            cutInId: String(st.cutInId || 0),
          });
          if (mySeq !== this.sessionSeq || !this.charaStates.has(st.id)) return;
          const url = resolved?.url || `/magica/resource/image_native/chara/chara_${st.id}_00_b.png`;
          this._mountCharaDomImg(st, url, 'story-chara-enemy');
          if (!this.diagnostics.enemyLoadedIds.includes(st.id)) {
            this.diagnostics.enemyLoadedIds.push(st.id);
          }
        }
      } catch {
        // Tolerant fallback: leave character without throwing
      } finally {
        st.loading = false;
      }
    }

    _mountCharaDomImg(st, url, cls) {
      if (!this.charaDomContainer) return;
      const img = document.createElement('img');
      img.className = `story-chara-img ${cls}`;
      img.alt = '';
      img.src = url;
      img.onerror = () => {
        img.style.opacity = '0';
      };
      this.charaDomContainer.appendChild(img);
      st.domEl = img;
      this._applyCharaTransform(st);
      if (st.pendingFadeIn && !st.evicting) {
        this._beginCharaFadeIn(st);
      }
    }

    async _loadCharaModelParams(l2dId) {
      if (this.charaParamsCache.has(l2dId)) return this.charaParamsCache.get(l2dId);
      const fallback = { textureWidth: 512, height: -80, modelScale: 1.3 };
      try {
        const res = await fetch(`/magica/resource/image_native/live2d_v4/${l2dId}/params.json`);
        if (res.ok) {
          const parsed = await res.json();
          const merged = {
            textureWidth: typeof parsed.textureWidth === 'number' ? parsed.textureWidth : 512,
            height: typeof parsed.height === 'number' ? parsed.height : -80,
            modelScale: typeof parsed.modelScale === 'number' && parsed.modelScale > 0 ? parsed.modelScale : 1.3,
          };
          this.charaParamsCache.set(l2dId, merged);
          return merged;
        }
      } catch {}
      this.charaParamsCache.set(l2dId, fallback);
      return fallback;
    }

    _attachStoryLive2dHook(model, charaId) {
      const internal = model.internalModel;
      if (!internal || typeof internal.on !== 'function' || model.__magiaStoryHooked) return;
      model.__magiaStoryHooked = true;
      internal.on('beforeModelUpdate', () => {
        const st = this.charaStates.get(charaId);
        if (!st || st.pixiModel !== model) return;
        const core = internal.coreModel;
        if (!core) return;

        const setParam = (pid, val) => {
          try {
            core.setParameterValueById(pid, val);
          } catch {}
        };

        if (!st.freeze) {
          const breath = this.stageRuntime ? this.stageRuntime.breathValue : 0.5;
          setParam('ParamBreath', breath);
        }

        if (st.cheek >= 0) {
          setParam('ParamCheek', st.cheek);
          setParam('PARAM_CHEEK', st.cheek);
        }
        if (st.eyeClose) {
          setParam('ParamEyeLOpen', 0);
          setParam('ParamEyeROpen', 0);
        }
        if (st.tear) {
          setParam('ParamTear', 1);
          setParam('PARAM_TEAR', 1);
        }
        if (st.soulGem >= 0) {
          setParam('ParamSoulGem', st.soulGem);
        }

        // LipSync: active speaker gets WebAudio RMS or typewriter oscillation; explicit mouthOpen overrides
        let mouthVal = -1;
        if (st.mouthOpen) {
          mouthVal = 1.0;
        } else if (st.lipSynch && st.pos === this.activeSpeakerSlot && !st.freeze) {
          const voicePlaying = this.mediaRuntime ? this.mediaRuntime.isVoicePlaying() : false;
          if (voicePlaying && this.mediaRuntime) {
            const rms = this.mediaRuntime.getVoiceRms();
            mouthVal = rms > 0.008 ? Math.min(1.0, rms * 10.0) : 0;
          } else if (this.isTypewriting) {
            mouthVal = 0.45 + 0.45 * Math.abs(Math.sin(performance.now() * 0.018));
          }
        }
        if (mouthVal >= 0) {
          const lipIds =
            Array.isArray(internal.lipSyncIds) && internal.lipSyncIds.length > 0
              ? internal.lipSyncIds
              : ['ParamMouthOpenY'];
          for (const pid of lipIds) setParam(pid, mouthVal);
          setParam('ParamMouthOpenY', mouthVal);
        }
        if (st.dollMouthOpen) {
          setParam('ParamDollMouthOpenY', 1.0);
        } else if (st.dollLipSynch && st.pos === this.activeSpeakerSlot && !st.freeze && mouthVal >= 0) {
          setParam('ParamDollMouthOpenY', mouthVal);
        }

        // Custom live2dParam overrides (highest priority per T4 spec prio 23 after face prio 25)
        for (const [k, v] of Object.entries(st.live2dParams)) {
          setParam(k, v);
        }
      });
    }

    _applyCharaTransform(st) {
      const eng = getEngine();
      // IRONCLAD RULE: computeCharaPosition halves Y offset for Live2D (`id > 99999`), NOT for Enemy (`id <= 99999`)!
      const computed = eng.computeCharaPosition({
        id: st.id,
        pos: st.pos,
        posX: st.posX,
        posY: st.posY,
        questPosY: st.questPosY,
        isQuest: Boolean(this.sessionMeta && this.sessionMeta.isQuest),
        screenRatio: 1.0,
        stageHeight: STAGE_H,
      });

      const finalX = computed.x + (st.shakeOffsetX || 0);
      const flipSign = st.flippedX ? -1 : 1;
      const alpha = Math.max(0, Math.min(1, st.opacity / 255));

      if (st.pixiModel) {
        const params = st.modelParams || { height: -80, modelScale: 1.3 };
        const origH = st.pixiModel.internalModel?.originalHeight || 1024;
        // ADV-calibrated Live2D framing (matches Android StoryCharaLive2DSprite vs MyPage)
        const targetH = STAGE_H * 1.27 * (params.modelScale || 1.3) * (st.scale || 1.0);
        const baseScale = targetH / Math.max(1, origH);
        const paramHeight = typeof params.height === 'number' ? params.height : -80;
        const stageY = STAGE_H * 0.5 + 96 - paramHeight * 0.65 - computed.offsetY + (st.shakeOffsetY || 0);
        const explicitZ = Number(st.zOrder) || 0;
        const focusZ = explicitZ > 20 ? explicitZ : st.pos === this.activeSpeakerSlot ? 5 : 4;
        st.pixiModel.x = finalX;
        st.pixiModel.y = stageY;
        st.pixiModel.scale.set(baseScale * flipSign, baseScale);
        st.pixiModel.alpha = alpha;
        st.pixiModel.zIndex = focusZ;
        st.pixiModel.visible = alpha > 0.005;
        // pixi-live2d-display v0.4 ignores DisplayObject.worldAlpha during WebGL draw!
        // Use a full-stage AlphaFilter while mid-fade so the character composites flat like
        // Android's LAppCocosSprite RenderTexture (zero mesh seam bleed & zero steady-state cost).
        if (alpha > 0.005 && alpha < 0.995) {
          if (root.PIXI?.filters?.AlphaFilter) {
            if (!st.alphaFilter) {
              st.alphaFilter = new root.PIXI.filters.AlphaFilter(alpha);
            } else {
              st.alphaFilter.alpha = alpha;
            }
            if (this.charaPixiApp?.screen) {
              st.pixiModel.filterArea = this.charaPixiApp.screen;
            }
            if (!st.pixiModel.filters || st.pixiModel.filters[0] !== st.alphaFilter) {
              st.pixiModel.filters = [st.alphaFilter];
            }
          } else {
            try {
              st.pixiModel.internalModel?.renderer?.setModelColor?.(1, 1, 1, alpha);
            } catch {}
          }
        } else {
          if (st.pixiModel.filters) st.pixiModel.filters = null;
          if (st.pixiModel.filterArea) st.pixiModel.filterArea = null;
          try {
            st.pixiModel.internalModel?.renderer?.setModelColor?.(1, 1, 1, 1);
          } catch {}
        }
      }

      if (st.domEl) {
        // Cocos Y-up -> CSS Y-down
        const cssY = STAGE_H * 0.5 - computed.offsetY + (st.shakeOffsetY || 0);
        const explicitZ = Number(st.zOrder) || 0;
        const focusZ = explicitZ > 20 ? explicitZ : st.pos === this.activeSpeakerSlot ? 5 : 4;
        st.domEl.style.left = `${finalX}px`;
        st.domEl.style.top = `${cssY}px`;
        st.domEl.style.opacity = String(alpha);
        st.domEl.style.zIndex = String(focusZ);
        st.domEl.style.transform = `translate(-50%, -50%) scale(${(st.scale || 1) * flipSign}, ${st.scale || 1})`;
      }
    }

    _applyCharaFace(st, faceName) {
      st.face = faceName;
      if (!st.pixiModel || !faceName) return;
      const expName = String(faceName).replace(/exp\.json/g, 'exp3.json');
      try {
        void st.pixiModel.expression(expName);
      } catch {}
    }

    _applyCharaMotion(st, motionNum) {
      st.motion = motionNum;
      if (!st.pixiModel || motionNum === null || motionNum === undefined) return;
      try {
        const targetName = `motion_${String(motionNum).padStart(3, '0')}`;
        const motionDefs = st.pixiModel.internalModel?.motionManager?.definitions;
        const groupName =
          motionDefs && motionDefs.Motion ? 'Motion' : motionDefs ? Object.keys(motionDefs)[0] : null;
        const list = groupName ? motionDefs[groupName] : null;
        if (Array.isArray(list) && list.length > 0) {
          let idx = list.findIndex(
            (m) => m && (m.Name === targetName || (typeof m.File === 'string' && m.File.includes(targetName)))
          );
          if (idx < 0) idx = 0;
          void st.pixiModel.motion(groupName, idx, 3);
        }
      } catch {}
    }

    _handleCharaCommand(cmd) {
      if (cmd.key === 'chara.reset') {
        this._clearAllCharas();
        return 'sync';
      }
      if (cmd.key === 'chara.speakerLipSynch') {
        const val = cmd.value || {};
        this.activeSpeakerSlot = typeof val.slot === 'number' ? val.slot : -1;
        for (const chSt of this.charaStates.values()) {
          this._applyCharaTransform(chSt);
        }
        return 'sync';
      }
      if (!cmd.chara) return 'sync';
      const st = this._getOrCreateCharaState(cmd.chara);
      const val = cmd.value;

      switch (cmd.key) {
        case 'chara.pos': {
          const newPos = Number(val);
          const prevPos = st.slotPos;
          if (prevPos >= 0 && this.charaSlotOccupants.get(prevPos) === st.id) {
            this.charaSlotOccupants.delete(prevPos);
          }
          // Native `StoryCharaUnit::onPos` (`0xcc732c`): placing a different character into an
          // occupied slot automatically fades out (0.22s) and removes the previous occupant!
          const occupantId = this.charaSlotOccupants.get(newPos);
          let hadEviction = false;
          if (occupantId !== undefined && occupantId !== st.id) {
            this.charaSlotOccupants.delete(newPos);
            const prevSt = this.charaStates.get(occupantId);
            if (prevSt && !prevSt.evicting) {
              prevSt.slotPos = -1;
              this._evictChara(prevSt, 0.22);
              hadEviction = true;
            }
          }
          st.evicting = false;
          st.pos = newPos;
          st.slotPos = newPos;
          this.charaSlotOccupants.set(newPos, st.id);
          if (prevPos === -1 && !st.hasEntered) {
            st.hasEntered = true;
            st.opacity = 0;
            // Defer fade-in until model is actually mounted (and briefly after outgoing fade-out)
            st.pendingFadeIn = {
              delaySec: hadEviction ? 0.14 : 0,
              durationSec: 0.24,
              requestedAt: performance.now(),
            };
            this._applyCharaTransform(st);
            if (st.pixiModel || st.domEl) {
              this._beginCharaFadeIn(st);
            }
          } else {
            st.hasEntered = true;
            this._applyCharaTransform(st);
          }
          return 'sync';
        }
        case 'chara.posX':
          st.posX = Number(val) || 0;
          this._applyCharaTransform(st);
          return 'sync';
        case 'chara.posY':
          st.posY = Number(val) || 0;
          this._applyCharaTransform(st);
          return 'sync';
        case 'chara.questPosY':
          st.questPosY = Number(val) || 0;
          this._applyCharaTransform(st);
          return 'sync';
        case 'chara.zOrder':
          st.zOrder = Number(val) || 0;
          this._applyCharaTransform(st);
          return 'sync';
        case 'chara.scale':
          st.scale = Number(val) || 1.0;
          this._applyCharaTransform(st);
          return 'sync';
        case 'chara.flippedX':
          st.flippedX = Boolean(val);
          this._applyCharaTransform(st);
          return 'sync';
        case 'chara.face':
          this._applyCharaFace(st, String(val || ''));
          return 'sync';
        case 'chara.motion':
          this._applyCharaMotion(st, Number(val));
          return 'sync';
        case 'chara.motionList':
          if (Array.isArray(val) && val.length > 0) {
            this._applyCharaMotion(st, val[0]);
          }
          return 'sync';
        case 'chara.cheek':
          st.cheek = Number(val);
          return 'sync';
        case 'chara.eyeClose':
          st.eyeClose = Number(val) ? 1 : 0;
          return 'sync';
        case 'chara.mouthOpen':
          st.mouthOpen = Number(val) ? 1 : 0;
          return 'sync';
        case 'chara.dollMouthOpen':
          st.dollMouthOpen = Number(val) ? 1 : 0;
          return 'sync';
        case 'chara.tear':
          st.tear = Number(val) ? 1 : 0;
          return 'sync';
        case 'chara.soulGem':
          st.soulGem = Number(val);
          return 'sync';
        case 'chara.lipSynch':
          st.lipSynch = Number(val) ? 1 : 0;
          return 'sync';
        case 'chara.dollLipSynch':
          st.dollLipSynch = Number(val) ? 1 : 0;
          return 'sync';
        case 'chara.freeze':
          st.freeze = Number(val) ? 1 : 0;
          return 'sync';
        case 'chara.live2dParam':
          if (val && typeof val === 'object') {
            Object.assign(st.live2dParams, val);
          }
          return 'sync';
        case 'chara.voice':
        case 'chara.voiceFull':
          if (this.mediaRuntime) {
            const v = String(val || '').trim();
            if (v === 'stop') this.mediaRuntime.stopVoice();
            else if (v) void this.mediaRuntime.playVoice(v);
          }
          return 'sync';
        case 'chara.voiceStop':
        case 'chara.voiceFullStop':
          if (this.mediaRuntime) {
            const v = String(val || '').trim();
            this.mediaRuntime.stopVoice(v && v !== 'all' ? v : undefined);
          }
          return 'sync';
        case 'chara.slideIn':
          this._applyCharaEffect(st, `slideIn${String(val || 'Left')}`);
          return 'sync';
        case 'chara.slideOut':
          this._applyCharaEffect(st, `slideOut${String(val || 'Left')}`);
          return 'sync';
        case 'chara.effect':
          this._applyCharaEffect(st, String(val || ''));
          return 'sync';
        case 'chara.action':
          return this._runActionOnChara(st, val);
        default:
          return 'sync';
      }
    }

    _applyCharaEffect(st, eff) {
      if (!eff) return;
      if (st.shakeTimer) {
        clearInterval(st.shakeTimer);
        st.shakeTimer = null;
        st.shakeOffsetX = 0;
        st.shakeOffsetY = 0;
      }
      if (eff === 'stop') {
        this._applyCharaTransform(st);
        return;
      }
      if (eff === 'fadeout') {
        this._evictChara(st, 0.25);
        return;
      }
      if (eff === 'shake' || eff === 'shakeModelOffset') {
        let count = 0;
        st.shakeTimer = setInterval(() => {
          if (!this.charaStates.has(st.id) || count >= 8) {
            clearInterval(st.shakeTimer);
            st.shakeTimer = null;
            st.shakeOffsetX = 0;
            st.shakeOffsetY = 0;
            if (this.charaStates.has(st.id)) this._applyCharaTransform(st);
            return;
          }
          st.shakeOffsetX = (count % 2 === 0 ? 1 : -1) * 10;
          this._applyCharaTransform(st);
          count += 1;
        }, 45);
        return;
      }
      if (/^slide(In|Out)(Left|Right)(Fast)?$/i.test(eff)) {
        const isIn = /In/i.test(eff);
        const isLeft = /Left/i.test(eff);
        const dur = /Fast/i.test(eff) ? 0.18 : 0.35;
        const delta = (isLeft ? -1 : 1) * 320;
        const startX = isIn ? st.posX + delta : st.posX;
        const endX = isIn ? st.posX : st.posX + delta;
        const startOp = isIn ? 0 : st.opacity;
        const endOp = isIn ? 255 : 0;
        if (isIn) {
          st.hasEntered = true;
          st.evicting = false;
        } else {
          st.evicting = true;
          if (st.slotPos >= 0 && this.charaSlotOccupants.get(st.slotPos) === st.id) {
            this.charaSlotOccupants.delete(st.slotPos);
          }
          st.slotPos = -1;
        }
        this._enqueueSimpleTween(dur, (u) => {
          if (!this.charaStates.has(st.id)) return;
          st.posX = startX + (endX - startX) * u;
          st.opacity = startOp + (endOp - startOp) * u;
          this._applyCharaTransform(st);
        }, () => {
          if (!isIn && st.evicting) this._removeChara(st.id);
        });
        return;
      }
      // Custom ExportJson effect (e.g., ef_adv_05)
      void this._playTransientEffectArmature(eff, 6);
    }

    _beginCharaFadeIn(st) {
      const spec = st && st.pendingFadeIn;
      if (!spec || st.evicting || !this.charaStates.has(st.id)) return;
      st.pendingFadeIn = null;
      const elapsedSec = Math.max(0, (performance.now() - spec.requestedAt) / 1000);
      const remainDelay = Math.max(0, spec.delaySec - elapsedSec);
      const dur = Math.max(0.05, spec.durationSec || 0.24);
      const total = remainDelay + dur;
      st.opacity = 0;
      this._applyCharaTransform(st);
      this._enqueueSimpleTween(total, (u) => {
        if (st.evicting || !this.charaStates.has(st.id)) return;
        const curSec = u * total;
        if (curSec < remainDelay) {
          st.opacity = 0;
        } else {
          const p = Math.min(1, (curSec - remainDelay) / dur);
          st.opacity = 255 * p;
        }
        this._applyCharaTransform(st);
      });
    }

    _evictChara(st, durationSec = 0.22) {
      if (!st || st.evicting) return;
      st.evicting = true;
      st.pendingFadeIn = null;
      if (st.slotPos >= 0 && this.charaSlotOccupants.get(st.slotPos) === st.id) {
        this.charaSlotOccupants.delete(st.slotPos);
      }
      st.slotPos = -1;
      const startOp = Number.isFinite(st.opacity) ? st.opacity : 255;
      this._enqueueSimpleTween(durationSec, (u) => {
        if (!st.evicting || !this.charaStates.has(st.id)) return;
        st.opacity = startOp * (1 - u);
        this._applyCharaTransform(st);
      }, () => {
        if (st.evicting) {
          this._removeChara(st.id);
        }
      });
    }

    _removeChara(id) {
      const st = this.charaStates.get(id);
      if (!st) return;
      if (st.slotPos >= 0 && this.charaSlotOccupants.get(st.slotPos) === id) {
        this.charaSlotOccupants.delete(st.slotPos);
      }
      if (st.shakeTimer) clearInterval(st.shakeTimer);
      if (st.pixiModel) {
        st.pixiModel.filters = null;
        st.pixiModel.filterArea = null;
        st.pixiModel.visible = false;
      }
      if (st.domEl && st.domEl.parentNode) st.domEl.parentNode.removeChild(st.domEl);
      this.charaStates.delete(id);
      this._syncCharaDiagnostics();
    }

    _runActionOnChara(st, actionNode) {
      const eng = getEngine();
      if (!actionNode) return 'sync';
      const totalDur = eng.getActionDuration(actionNode);
      const initial = { x: st.posX, y: st.posY, scale: st.scale, opacity: st.opacity };
      if (totalDur <= 0) {
        const end = eng.evaluateAction(actionNode, initial, 0);
        st.posX = end.x;
        st.posY = end.y;
        st.scale = end.scale;
        st.opacity = end.opacity;
        this._applyCharaTransform(st);
        return 'sync';
      }
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        const end = eng.evaluateAction(actionNode, initial, totalDur);
        st.posX = end.x;
        st.posY = end.y;
        st.scale = end.scale;
        st.opacity = end.opacity;
        this._applyCharaTransform(st);
        if (this.queue) this.queue.finishCommand();
      };
      this.activeTweens.push({
        elapsed: 0,
        duration: totalDur,
        blocking: true,
        update: (el) => {
          const cur = eng.evaluateAction(actionNode, initial, el);
          st.posX = cur.x;
          st.posY = cur.y;
          st.scale = cur.scale;
          st.opacity = cur.opacity;
          this._applyCharaTransform(st);
        },
        finish: done,
      });
      return 'async';
    }

    // =========================================================================
    // Unit 10: StoryItemUnit (Default Layer 4, anchor="skip", Base64, Action DSL)
    // =========================================================================

    _clearAllItems() {
      for (const st of this.itemStates.values()) {
        if (st.el && st.el.parentNode) st.el.parentNode.removeChild(st.el);
        if (st.backdropEl && st.backdropEl.parentNode) st.backdropEl.parentNode.removeChild(st.backdropEl);
      }
      this.itemStates.clear();
    }

    _handleItemCommand(cmd) {
      if (cmd.key === 'item.reset') {
        this._clearAllItems();
        return 'sync';
      }
      const p = cmd.value;
      if (!p || typeof p !== 'object') return 'sync';
      const eng = getEngine();
      const key = p.path || '__base64_item__';
      let st = this.itemStates.get(key);

      if (!st) {
        const layerOrder = typeof p.layoutOrder === 'number' ? p.layoutOrder : eng.ITEM_DEFAULT_LAYOUT_ORDER;
        const targetLayer = this.layers[layerOrder] || this.layers[4];
        const img = document.createElement('img');
        img.className = 'story-item-img';
        img.alt = '';
        img.src = p.base64
          ? (p.base64.startsWith('data:') ? p.base64 : `data:image/png;base64,${p.base64}`)
          : normalizeNativeAssetUrl(p.path);
        img.onerror = () => {
          img.style.display = 'none';
        };
        targetLayer.appendChild(img);

        st = {
          key,
          path: p.path || '',
          el: img,
          backdropEl: null,
          layoutOrder: layerOrder,
          posX: 0,
          posY: 0,
          questPosY: 0,
          scale: 1.0,
          opacity: 255,
          rotation: 0,
          anchor: p.anchor ?? eng.ItemAnchor.Center,
          isJpg: /\.jpe?g$/i.test(p.path || ''),
        };
        this.itemStates.set(key, st);
      } else if (p.layoutOrder !== undefined && p.layoutOrder !== st.layoutOrder) {
        st.layoutOrder = p.layoutOrder;
        const targetLayer = this.layers[st.layoutOrder] || this.layers[4];
        targetLayer.appendChild(st.el);
      }

      if (p.posX !== undefined) st.posX = p.posX;
      if (p.posY !== undefined) st.posY = p.posY;
      if (p.questPosY !== undefined) st.questPosY = p.questPosY;
      if (p.scale !== undefined) st.scale = p.scale;
      // iPhoneXScale applies raw ONLY when screenRatio < 1.0 (desktop 1024x576 has screenRatio = 1.0)
      if (p.opacity !== undefined) st.opacity = p.opacity;
      if (p.rotation !== undefined) st.rotation = p.rotation;
      if (p.anchor !== undefined) st.anchor = p.anchor;

      if (p.setVisible !== undefined) {
        const vis = Boolean(p.setVisible);
        st.el.style.display = vis ? '' : 'none';
        if (st.isJpg) {
          this._setItemJpgBackdrop(st, vis);
        }
      }

      if (p.visible === 'appear') {
        st.el.style.display = '';
        st.opacity = 0;
        this._applyItemTransform(st);
        this._enqueueSimpleTween(0.3, (u) => {
          st.opacity = 255 * u;
          this._applyItemTransform(st);
        });
      } else if (p.visible === 'hide') {
        const startOp = st.opacity;
        this._enqueueSimpleTween(0.3, (u) => {
          st.opacity = startOp * (1 - u);
          this._applyItemTransform(st);
        }, () => {
          if (st.el && st.el.parentNode) st.el.parentNode.removeChild(st.el);
          if (st.backdropEl && st.backdropEl.parentNode) st.backdropEl.parentNode.removeChild(st.backdropEl);
          this.itemStates.delete(key);
        });
      } else {
        this._applyItemTransform(st);
      }

      if (p.action) {
        return this._runActionOnItem(st, p.action);
      }
      return 'sync';
    }

    _setItemJpgBackdrop(st, visible) {
      if (visible) {
        if (!st.backdropEl) {
          const bg = document.createElement('div');
          bg.className = 'story-item-jpg-backdrop';
          const layer = this.layers[st.layoutOrder] || this.layers[4];
          layer.insertBefore(bg, st.el);
          st.backdropEl = bg;
        }
        st.backdropEl.style.display = '';
      } else if (st.backdropEl) {
        st.backdropEl.style.display = 'none';
      }
    }

    _applyItemTransform(st) {
      const eng = getEngine();
      const isQuest = Boolean(this.sessionMeta && this.sessionMeta.isQuest);
      const yOff = st.posY + (isQuest ? st.questPosY : 0);
      let baseX = STAGE_W * 0.5;
      let baseY = STAGE_H * 0.5;

      if (st.anchor === eng.ItemAnchor.Top) {
        baseY = 0;
      } else if (st.anchor === eng.ItemAnchor.Bottom) {
        baseY = STAGE_H;
      } else if (st.anchor === eng.ItemAnchor.Skip && this.hudEls?.skipBtn && this.rootEl) {
        // Dynamic anchor to HUD SKIP button bottom-left world coordinates!
        const rootRect = this.rootEl.getBoundingClientRect();
        const skipRect = this.hudEls.skipBtn.getBoundingClientRect();
        if (rootRect.width > 0 && rootRect.height > 0 && skipRect.width > 0) {
          baseX = ((skipRect.left - rootRect.left) * STAGE_W) / rootRect.width;
          baseY = ((skipRect.bottom - rootRect.top) * STAGE_H) / rootRect.height;
        } else {
          baseX = STAGE_W - 110;
          baseY = 54;
        }
      }

      st.el.style.left = `${baseX + st.posX}px`;
      st.el.style.top = `${baseY - yOff}px`;
      st.el.style.opacity = String(Math.max(0, Math.min(1, st.opacity / 255)));
      st.el.style.transform = `translate(-50%, -50%) scale(${st.scale}) rotate(${st.rotation}deg)`;
    }

    _runActionOnItem(st, actionNode) {
      const eng = getEngine();
      const totalDur = eng.getActionDuration(actionNode);
      const initial = { x: st.posX, y: st.posY, scale: st.scale, opacity: st.opacity };
      if (totalDur <= 0) {
        const end = eng.evaluateAction(actionNode, initial, 0);
        st.posX = end.x;
        st.posY = end.y;
        st.scale = end.scale;
        st.opacity = end.opacity;
        this._applyItemTransform(st);
        return 'sync';
      }
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        const end = eng.evaluateAction(actionNode, initial, totalDur);
        st.posX = end.x;
        st.posY = end.y;
        st.scale = end.scale;
        st.opacity = end.opacity;
        this._applyItemTransform(st);
        if (this.queue) this.queue.finishCommand();
      };
      this.activeTweens.push({
        elapsed: 0,
        duration: totalDur,
        blocking: true,
        update: (el) => {
          const cur = eng.evaluateAction(actionNode, initial, el);
          st.posX = cur.x;
          st.posY = cur.y;
          st.scale = cur.scale;
          st.opacity = cur.opacity;
          this._applyItemTransform(st);
        },
        finish: done,
      });
      return 'async';
    }

    // =========================================================================
    // Unit 7: StoryMessageUnit & Unit 8: StorySubtitleUnit (Layer 8)
    // =========================================================================

    _handleMessageCommand(cmd) {
      const eng = getEngine();
      const layout = eng.getStoryLayoutConfig('cn');

      if (cmd.key === 'textClear') {
        this.typewriterState = null;
        this.isTypewriting = false;
        this._lastBubbleKey = '';
        if (this.msgBoxEl) this.msgBoxEl.classList.add('hidden');
        if (this.msgTapEl) this.msgTapEl.classList.add('hidden');
        return 'sync';
      }
      if (cmd.key === 'textBg') {
        this._pendingTextBg = String(cmd.value || '').trim();
        return 'sync';
      }
      if (cmd.key === 'textBgMotion') {
        return 'sync';
      }
      if (cmd.key === 'nameLeft' || cmd.key === 'nameCenter' || cmd.key === 'nameRight') {
        const side = cmd.key === 'nameLeft' ? 'left' : cmd.key === 'nameRight' ? 'right' : 'center';
        const nameStr = String(cmd.value || '');
        this.slotSpeakerNames[side] = nameStr;
        this.diagnostics.lastSpeakerName = nameStr;
        return 'sync';
      }
      if (cmd.key === 'messageEnd') {
        if (this.msgTapEl) this.msgTapEl.classList.remove('hidden');
        return 'sync';
      }
      if (cmd.key === 'textLeft' || cmd.key === 'textCenter' || cmd.key === 'textRight') {
        const side = cmd.key === 'textLeft' ? 'left' : cmd.key === 'textRight' ? 'right' : 'center';
        const parsed = cmd.value;
        const textBg = this._pendingTextBg || '';
        this._pendingTextBg = '';
        const isShout = textBg === 'shout';
        const speakerName = this.slotSpeakerNames[side] || '';
        this.diagnostics.lastSpeakerName = speakerName;

        this._showMessageBubble(side, isShout, speakerName, layout);
        this.diagnostics.lastMessageText = parsed ? parsed.plainText : '';

        return this._startTypewriter({
          kind: 'message',
          parsed,
          containerEl: this.msgBodyInnerEl || this.msgBodyEl,
          tapEl: this.msgTapEl,
          defaultColor: layout.message.body.color,
          defaultFontSize: layout.message.body.fontSize,
          intervalSec: layout.message.body.typewriterIntervalSec,
        });
      }
      return 'sync';
    }

    _resolveMessageBubbleFrame(side, isShout, hasName) {
      if (isShout) return 'story_ui_fukidashi_02_r.png';
      if (side === 'right') return hasName ? 'story_ui_fukidashi_01_r.png' : 'story_ui_fukidashi_01_r02.png';
      if (side === 'center') return hasName ? 'story_ui_fukidashi_03_r.png' : 'story_ui_fukidashi_03_r02.png';
      return hasName ? 'story_ui_fukidashi_01_l.png' : 'story_ui_fukidashi_01_l02.png';
    }

    _showMessageBubble(side, isShout, speakerName, layout) {
      if (!this.msgBoxEl) return;
      const hasName = Boolean(speakerName && speakerName.length > 0);
      const frameName = this._resolveMessageBubbleFrame(side, isShout, hasName);
      const bubbleKey = `${side}:${isShout ? 1 : 0}:${hasName ? 1 : 0}`;
      const wasHidden = this.msgBoxEl.classList.contains('hidden');

      this.msgBoxEl.dataset.side = side;
      this.msgBoxEl.classList.toggle('is-shout', isShout);
      if (this.msgBubbleImg) {
        this.msgBubbleImg.src = spriteUrl(frameName);
      }

      // Native SE 1004 (cueId 3) on bubble transition
      if ((wasHidden || this._lastBubbleKey !== bubbleKey) && this.mediaRuntime) {
        void this.mediaRuntime.playSe('1004');
      }
      this._lastBubbleKey = bubbleKey;

      // Native shout 6-step shake (`StoryMessageUnit::messageAnimation`)
      this.msgBoxEl.classList.remove('is-shout-shake');
      if (isShout) {
        void this.msgBoxEl.offsetWidth;
        this.msgBoxEl.classList.add('is-shout-shake');
      }

      const bubbleCenterX = isShout ? 313.5 : 287;
      const bubbleCenterY = isShout ? 102 : 89;

      if (this.msgNameEl) {
        const nameCfg = layout.message.name;
        const baselineY = typeof nameCfg.baselineY === 'number' ? nameCfg.baselineY : 63;
        const posLeftX = Array.isArray(nameCfg.posLeft) ? nameCfg.posLeft[0] : -215;
        const posRightX = Array.isArray(nameCfg.posRight) ? nameCfg.posRight[0] : 215;

        this.msgNameEl.textContent = speakerName;
        this.msgNameEl.style.fontSize = `${nameCfg.fontSize}px`;
        this.msgNameEl.style.lineHeight = `${nameCfg.lineHeight}px`;
        this.msgNameEl.classList.toggle('hidden', !hasName);
        const nameY = isShout ? bubbleCenterY - baselineY - 2 : bubbleCenterY - baselineY;
        this.msgNameEl.style.top = `${Math.round(nameY)}px`;
        if (side === 'right') {
          this.msgNameEl.style.left = 'auto';
          this.msgNameEl.style.right = `${Math.round(bubbleCenterX - posRightX)}px`;
          this.msgNameEl.style.transform = 'translateY(-50%)';
          this.msgNameEl.style.textAlign = 'right';
        } else if (side === 'center') {
          this.msgNameEl.style.left = '50%';
          this.msgNameEl.style.right = 'auto';
          this.msgNameEl.style.transform = 'translate(-50%, -50%)';
          this.msgNameEl.style.textAlign = 'center';
        } else {
          this.msgNameEl.style.left = `${Math.round(bubbleCenterX + posLeftX)}px`;
          this.msgNameEl.style.right = 'auto';
          this.msgNameEl.style.transform = 'translateY(-50%)';
          this.msgNameEl.style.textAlign = 'left';
        }
      }

      if (this.msgBodyEl) {
        const bodyCfg = layout.message.body;
        const dimH = (bodyCfg.dimensions && bodyCfg.dimensions[1]) || 114;
        const anchorY = (bodyCfg.anchor && bodyCfg.anchor[1]) || 0.9;
        const [bx, by] = isShout ? bodyCfg.posShout : bodyCfg.posNormal;
        const boxLeft = Math.round(bubbleCenterX + bx);
        const boxTop = Math.round(bubbleCenterY - by - (1 - anchorY) * dimH);
        this.msgBodyEl.style.left = `${boxLeft}px`;
        this.msgBodyEl.style.top = `${boxTop}px`;
        this.msgBodyEl.style.width = `${bodyCfg.maxLineWidth}px`;
        this.msgBodyEl.style.height = `${dimH}px`;
        this.msgBodyEl.style.fontSize = `${bodyCfg.fontSize}px`;
        this.msgBodyEl.style.lineHeight = `${bodyCfg.lineHeight}px`;
        this.msgBodyEl.style.color = bodyCfg.color;
      }

      if (this.msgTapEl) this.msgTapEl.classList.add('hidden');
      this.msgBoxEl.classList.remove('hidden');
    }

    _handleSubtitleCommand(cmd) {
      const eng = getEngine();
      const layout = eng.getStoryLayoutConfig('cn').subtitle;

      if (cmd.key === 'textAvClear') {
        this.typewriterState = null;
        this.isTypewriting = false;
        if (this.subBoxEl) this.subBoxEl.classList.add('hidden');
        return 'sync';
      }
      if (cmd.key === 'textAvColor' || cmd.key === 'textAvColorRGB') {
        this.subtitleState.textColor = resolveColor(String(cmd.value || ''), '#FFFFFF');
        return 'sync';
      }
      if (cmd.key === 'nameAvColor' || cmd.key === 'nameAvColorRGB') {
        this.subtitleState.nameColor = resolveColor(String(cmd.value || ''), '#FFFFFF');
        return 'sync';
      }
      if (cmd.key === 'nameAvLeft' || cmd.key === 'nameAvCenter' || cmd.key === 'nameAvRight') {
        const side = cmd.key === 'nameAvLeft' ? 'left' : cmd.key === 'nameAvRight' ? 'right' : 'center';
        const val = String(cmd.value || '');
        this.subtitleState.name = val;
        if (this.subtitleState.names) this.subtitleState.names[side] = val;
        this.diagnostics.lastSpeakerName = val;
        return 'sync';
      }
      if (cmd.key === 'textAvLeft' || cmd.key === 'textAvCenter' || cmd.key === 'textAvRight') {
        const side = cmd.key === 'textAvLeft' ? 'left' : cmd.key === 'textAvRight' ? 'right' : 'center';
        const parsed = cmd.value;
        const activeSubName =
          (this.subtitleState.names && this.subtitleState.names[side]) || this.subtitleState.name || '';
        if (this.subBoxEl) this.subBoxEl.classList.remove('hidden');
        if (this.subNameEl) {
          this.subNameEl.textContent = activeSubName ? `ー${activeSubName}ー` : '';
          this.subNameEl.style.color = this.subtitleState.nameColor || '#FFFFFF';
          this.subNameEl.style.fontSize = `${layout.name.fontSize}px`;
        }
        if (this.subBodyEl) {
          this.subBodyEl.style.fontSize = `${layout.body.fontSize}px`;
          this.subBodyEl.style.lineHeight = `${layout.body.lineHeight}px`;
          this.subBodyEl.style.maxWidth = `${layout.body.maxLineWidth}px`;
          this.subBodyEl.style.color = this.subtitleState.textColor || '#FFFFFF';
        }
        this.diagnostics.lastMessageText = parsed ? parsed.plainText : '';
        return this._startTypewriter({
          kind: 'subtitle',
          parsed,
          containerEl: this.subBodyEl,
          tapEl: this.subTapEl,
          defaultColor: this.subtitleState.textColor || '#FFFFFF',
          defaultFontSize: layout.body.fontSize,
          intervalSec: 0.02,
        });
      }
      return 'sync';
    }

    _startTypewriter(opts) {
      const parsed = opts.parsed;
      if (!parsed || !opts.containerEl) {
        return 'sync';
      }
      const chars = this._buildStyledCharArray(parsed, opts.defaultColor, opts.defaultFontSize);
      const inlineCmds = Array.isArray(parsed.commands) ? parsed.commands.slice() : [];

      opts.containerEl.innerHTML = '';
      if (opts.tapEl) opts.tapEl.classList.add('hidden');

      this.isTypewriting = true;
      this.typewriterState = {
        kind: opts.kind,
        chars,
        inlineCmds,
        cmdCursor: 0,
        shownCount: 0,
        accumSec: 0,
        intervalSec: opts.intervalSec || 0.02,
        pauseKind: null, // 'wait' | 'freeze'
        pauseRemaining: 0,
        containerEl: opts.containerEl,
        tapEl: opts.tapEl,
        finished: false,
      };

      // Flush index-0 inline commands immediately
      this._flushInlineCommandsUpTo(this.typewriterState, 0, false);

      if (chars.length === 0 && !this.typewriterState.pauseKind) {
        this._completeTypewriter(this.typewriterState);
        return 'sync';
      }
      return 'async';
    }

    _buildStyledCharArray(parsed, defaultColor, defaultFontSize) {
      const out = [];
      const segs = Array.isArray(parsed.segments) ? parsed.segments : [];
      for (const seg of segs) {
        const segChars = Array.from(seg.text || '');
        for (const ch of segChars) {
          out.push({
            ch,
            color: seg.color || defaultColor,
            fontSize: seg.fontSize || defaultFontSize,
          });
        }
      }
      return out;
    }

    _appendCharToContainer(containerEl, item, defaultFontSize) {
      if (item.ch === '\n') {
        containerEl.appendChild(document.createElement('br'));
        return;
      }
      const span = document.createElement('span');
      span.className = 'story-char-pop';
      span.textContent = item.ch;
      if (item.color) span.style.color = item.color;
      if (item.fontSize && item.fontSize !== defaultFontSize) {
        span.style.fontSize = `${item.fontSize}px`;
      }
      containerEl.appendChild(span);
    }

    _tickTypewriters(dt) {
      const tw = this.typewriterState;
      if (!tw || tw.finished) return;

      if (tw.pauseKind) {
        tw.pauseRemaining -= dt;
        if (tw.pauseRemaining > 0) return;
        tw.pauseKind = null;
        tw.pauseRemaining = 0;
      }

      tw.accumSec += dt;
      while (tw.accumSec >= tw.intervalSec && tw.shownCount < tw.chars.length) {
        tw.accumSec -= tw.intervalSec;
        const item = tw.chars[tw.shownCount];
        this._appendCharToContainer(tw.containerEl, item, 0);
        tw.shownCount += 1;
        this._flushInlineCommandsUpTo(tw, tw.shownCount, false);
        if (tw.pauseKind) return;
      }

      if (tw.shownCount >= tw.chars.length) {
        this._flushInlineCommandsUpTo(tw, Number.MAX_SAFE_INTEGER, false);
        if (!tw.pauseKind) {
          this._completeTypewriter(tw);
        }
      }
    }

    _flushInlineCommandsUpTo(tw, charIdx, isFastForward) {
      while (tw.cmdCursor < tw.inlineCmds.length) {
        const ic = tw.inlineCmds[tw.cmdCursor];
        if (ic.charIndex > charIdx) break;
        tw.cmdCursor += 1;

        if (ic.kind === 'value') {
          if (ic.tag === 'wait') {
            if (!isFastForward && ic.numericValue > 0) {
              tw.pauseKind = 'wait';
              tw.pauseRemaining = ic.numericValue;
              return;
            }
          } else if (ic.tag === 'freeze') {
            if (!isFastForward && ic.numericValue > 0) {
              tw.pauseKind = 'freeze';
              tw.pauseRemaining = ic.numericValue;
              return;
            }
          } else {
            this._executeInlineValueCommand(ic);
          }
        } else if (ic.kind === 'chara') {
          this._executeInlineCharaCommand(ic);
        } else if (ic.kind === 'item') {
          this._executeInlineItemCommand(ic);
        }
      }
    }

    _executeInlineValueCommand(ic) {
      const v = ic.value;
      if (ic.tag === 'bgm') this._handleSoundCommand({ key: 'bgm', value: v });
      else if (ic.tag === 'bgmFadeOut') this._handleSoundCommand({ key: 'bgmFadeOut', value: Number(v) || 500 });
      else if (ic.tag === 'se') this._handleSoundCommand({ key: 'se', value: v });
      else if (ic.tag === 'jingle') this._handleSoundCommand({ key: 'jingle', value: v });
      else if (ic.tag === 'surround') this._handleSoundCommand({ key: 'surround', value: v });
      else if (ic.tag === 'voice') this._handleSoundCommand({ key: 'voice', value: v });
      else if (ic.tag === 'voiceStop') this._handleSoundCommand({ key: 'voiceStop', value: v });
      else if (ic.tag === 'voiceFull') this._handleSoundCommand({ key: 'voiceFull', value: v });
      else if (ic.tag === 'voiceFullStop') this._handleSoundCommand({ key: 'voiceFullStop', value: v });
      else if (ic.tag === 'bgEffect') this._applyBgShake(v);
      else if (ic.tag === 'bgChangeEffect') this.bgState.pendingChangeEffect = v;
      else if (ic.tag === 'turnEffect') this._handleEffectCommand({ key: 'turnEffect', value: v });
      else if (ic.tag === 'flashEffect') this._handleEffectCommand({ key: 'flashEffect', value: v });
      else if (ic.tag === 'nameLeft' || ic.tag === 'nameRight' || ic.tag === 'nameCenter') {
        const side = ic.tag === 'nameLeft' ? 'left' : ic.tag === 'nameRight' ? 'right' : 'center';
        const nameVal = String(v || '');
        this.slotSpeakerNames[side] = nameVal;
        if (this.queue && typeof this.queue.setSlotSpeakerName === 'function') {
          this.queue.setSlotSpeakerName(side, nameVal);
        }
        if (this.msgNameEl && this.msgBoxEl && this.msgBoxEl.dataset.side === side) {
          this.msgNameEl.textContent = nameVal;
          this.msgNameEl.classList.toggle('hidden', !nameVal);
          if (this.msgBubbleImg) {
            const isShout = this.msgBoxEl.classList.contains('is-shout');
            this.msgBubbleImg.src = spriteUrl(this._resolveMessageBubbleFrame(side, isShout, Boolean(nameVal)));
          }
        }
      }
    }

    _executeInlineCharaCommand(ic) {
      let id = ic.charaId;
      if (id === undefined) {
        id = this.charaAliasMap.get(`${ic.selectorType}:${ic.target}`);
      }
      if (id === undefined) return;
      const meta = { id, isEnemy: Boolean(ic.isEnemy) };
      for (const p of ic.props || []) {
        const key = p.prop === 'lastFace' ? 'chara.face' : `chara.${p.prop}`;
        const num = Number(p.value);
        const val =
          p.prop === 'face' || p.prop === 'lastFace' || p.prop === 'effect' || p.prop.startsWith('voice')
            ? p.value
            : Number.isFinite(num)
              ? num
              : p.value;
        this._handleCharaCommand({ key, value: val, chara: meta });
      }
    }

    _executeInlineItemCommand(ic) {
      const eng = getEngine();
      const payload = { path: ic.path, layoutOrder: eng.ITEM_DEFAULT_LAYOUT_ORDER };
      for (const p of ic.props || []) {
        const num = Number(p.value);
        if (p.prop === 'zOrder') {
          payload.layoutOrder = eng.resolveLayoutOrder(p.value, eng.ITEM_DEFAULT_LAYOUT_ORDER);
        } else if (p.prop === 'visible') {
          payload.visible = p.value;
        } else if (Number.isFinite(num)) {
          payload[p.prop] = num;
        }
      }
      this._handleItemCommand({ key: 'item', value: payload });
    }

    _completeTypewriter(tw) {
      if (tw.finished) return;
      tw.finished = true;
      this.isTypewriting = false;
      this.typewriterState = null;
      if (tw.tapEl) tw.tapEl.classList.remove('hidden');
      if (this.queue) this.queue.finishCommand();
    }

    _handleTouchFastForward() {
      // 1. Fast-forward active typewriter (respecting inline [freeze:]!)
      const tw = this.typewriterState;
      if (tw && !tw.finished) {
        if (tw.pauseKind === 'freeze') {
          return; // Native rule: [freeze:] is NOT skippable!
        }
        tw.pauseKind = null;
        tw.pauseRemaining = 0;
        while (tw.shownCount < tw.chars.length) {
          this._appendCharToContainer(tw.containerEl, tw.chars[tw.shownCount], 0);
          tw.shownCount += 1;
        }
        this._flushInlineCommandsUpTo(tw, Number.MAX_SAFE_INTEGER, true);
        this._completeTypewriter(tw);
        return;
      }

      // 2. Fast-forward active narration staggered reveal
      if (this.narrationState?.revealCancel) {
        this.narrationState.revealCancel(true);
        return;
      }
      if (this.freeNarrationState?.revealCancel) {
        this.freeNarrationState.revealCancel(true);
        return;
      }

      // 3. Fast-forward blocking tweens
      for (let i = this.activeTweens.length - 1; i >= 0; i--) {
        const t = this.activeTweens[i];
        if (t.blocking) {
          this.activeTweens.splice(i, 1);
          t.finish();
        }
      }
    }

    // =========================================================================
    // Unit 0: StoryNarrationUnit & Unit 1: StoryFreeNarrationUnit (Layer 14)
    // =========================================================================

    _defaultNarrationState() {
      const cfg = getEngine().getStoryLayoutConfig('cn').narration.centerDefaults;
      return {
        anchor: 'center',
        coverColor: '#000000',
        coverOpacity: cfg.coverOpacity,
        fontSize: cfg.fontSize,
        lineSpace: cfg.lineSpace,
        lineMargin: cfg.lineMargin,
        posX: 0,
        hAlign: 'center',
        lineCount: 1,
        pending: null,
        revealCancel: null,
      };
    }

    _defaultFreeNarrationState() {
      return {
        anchor: 'center',
        coverBg: '',
        coverColor: '#000000',
        coverOpacity: 178.5,
        x: 0,
        y: 0,
        width: 760,
        height: 0,
        fontSize: 28,
        lineSpace: 26,
        lineMargin: 14,
        posX: 0,
        hAlign: 'center',
        textColor: '#FFFFFF',
        outlineColor: '#000000',
        outlineWeight: 0,
        lineCount: 1,
        pending: null,
        revealCancel: null,
      };
    }

    _handleNarrationCommand(cmd, _ctx, isFree) {
      const eng = getEngine();
      const cfg = eng.getStoryLayoutConfig('cn').narration;
      const st = isFree ? this.freeNarrationState : this.narrationState;
      const wrapEl = isFree ? this.fnarrWrapEl : this.narrWrapEl;
      const bgEl = isFree ? this.fnarrBgEl : this.narrBgEl;
      const coverEl = isFree ? this.fnarrCoverEl : this.narrCoverEl;
      const textEl = isFree ? this.fnarrTextEl : this.narrTextEl;

      const k = cmd.key;
      const v = cmd.value;

      if (k === 'narrationBg' || k === 'FnarrationBg') {
        void this._resolveAsset('bg', { name: String(v || '') }).then((res) => {
          if (bgEl && res?.url) {
            bgEl.style.backgroundImage = `url("${res.url}")`;
            bgEl.style.opacity = '1';
          }
        });
        return 'sync';
      }
      if (k === 'narrationAnchor') {
        st.anchor = v === 'bottom' ? 'bottom' : 'center';
        if (st.anchor === 'bottom') {
          st.coverOpacity = cfg.bottomPreset.coverOpacity;
          st.lineSpace = cfg.bottomPreset.lineSpace;
          st.fontSize = cfg.bottomPreset.fontSize;
        } else {
          st.coverOpacity = cfg.centerDefaults.coverOpacity;
          st.lineSpace = cfg.centerDefaults.lineSpace;
          st.fontSize = cfg.centerDefaults.fontSize;
        }
        return 'sync';
      }
      if (k === 'FnarrationAnchor') {
        st.anchor = String(v || 'center');
        return 'sync';
      }
      if (k === 'FnarrationCoverBg') {
        st.coverBg = String(v || '');
        return 'sync';
      }
      if (k === 'narrationCoverColor' || k === 'FnarrationCoverColor') {
        st.coverColor = resolveColor(String(v || ''), '#000000');
        return 'sync';
      }
      if (k === 'narrationCoverOpacity' || k === 'FnarrationCoverOpacity') {
        st.coverOpacity = Number(v);
        return 'sync';
      }
      if (k === 'narrationFontSize' || k === 'FnarrationFontSize') {
        st.fontSize = Number(v);
        return 'sync';
      }
      if (k === 'narrationLineMargin' || k === 'FnarrationLineMargin') {
        st.lineMargin = Number(v);
        return 'sync';
      }
      if (k === 'narrationLineSpace' || k === 'FnarrationLineSpace') {
        st.lineSpace = Number(v);
        return 'sync';
      }
      if (k === 'narrationPosX' || k === 'FnarrationPosX') {
        st.posX = Number(v) || 0;
        return 'sync';
      }
      if (k === 'narrationHAlignment' || k === 'FnarrationHAlignment') {
        st.hAlign = v === 'left' ? 'left' : 'center';
        return 'sync';
      }
      if (k === 'narrationLineSize') {
        st.lineCount = Math.max(1, Number(v) || 1);
        return 'sync';
      }
      if (k === 'FnarrationX') { st.x = Number(v) || 0; return 'sync'; }
      if (k === 'FnarrationY') { st.y = Number(v) || 0; return 'sync'; }
      if (k === 'FnarrationWidth') { st.width = Number(v) || 760; return 'sync'; }
      if (k === 'FnarrationHeight') { st.height = Number(v) || 0; return 'sync'; }
      if (k === 'FnarrationTextColor' || k === 'FnarrationTextColorRGB') {
        st.textColor = resolveColor(String(v || ''), '#FFFFFF');
        return 'sync';
      }
      if (k === 'FnarrationOutlineColor') {
        st.outlineColor = resolveColor(String(v || ''), '#000000');
        return 'sync';
      }
      if (k === 'FnarrationOutlineWeight') {
        st.outlineWeight = Number(v) || 0;
        return 'sync';
      }

      if (k === 'narrationEffect' || k === 'FnarrationEffect') {
        if (!wrapEl) return 'sync';
        const isIn = v === 'in';
        if (isIn) {
          this._applyNarrationBoxStyle(st, wrapEl, coverEl, textEl, isFree);
          wrapEl.classList.remove('hidden');
          wrapEl.style.opacity = '0';
          return this._enqueueBlockingTween(cfg.motionFadeSec, (u) => {
            wrapEl.style.opacity = String(u);
          });
        } else {
          return this._enqueueBlockingTween(cfg.motionFadeSec, (u) => {
            wrapEl.style.opacity = String(1 - u);
          }, () => {
            wrapEl.classList.add('hidden');
            if (textEl) textEl.innerHTML = '';
            if (bgEl) {
              bgEl.style.backgroundImage = '';
              bgEl.style.opacity = '0';
            }
          });
        }
      }

      if (k === 'narration' || k === 'progressNarration' || k === 'Fnarration' || k === 'progressFnarration') {
        st.pending = v; // { parsed, progressive }
        this.diagnostics.lastNarrationText = v?.parsed?.plainText || '';
        return 'sync';
      }

      if (k === 'narrationStart') {
        const pending = st.pending;
        st.pending = null;
        if (!pending || !pending.parsed || !wrapEl || !textEl) return 'sync';

        this._applyNarrationBoxStyle(st, wrapEl, coverEl, textEl, isFree);
        wrapEl.classList.remove('hidden');
        wrapEl.style.opacity = '1';

        if (pending.progressive) {
          return this._startTypewriter({
            kind: isFree ? 'fnarration' : 'narration',
            parsed: pending.parsed,
            containerEl: textEl,
            tapEl: null,
            defaultColor: isFree ? st.textColor : '#FFFFFF',
            defaultFontSize: st.fontSize,
            intervalSec: cfg.progressiveCharIntervalSec,
          });
        }

        // Standard staggered line reveal (`0.9s` interval + `0.7s` slide-up + fade-in)
        const lines = (pending.parsed.plainText || '').split('\n');
        textEl.innerHTML = '';
        const lineEls = [];
        for (const line of lines) {
          const div = document.createElement('div');
          div.className = 'story-narration-line';
          div.textContent = line || '\u00A0';
          div.style.opacity = '0';
          div.style.transform = `translateY(${cfg.lineRevealMoveByY}px)`;
          textEl.appendChild(div);
          lineEls.push(div);
        }

        const timers = [];
        let finished = false;
        const finishReveal = (instant) => {
          if (finished) return;
          finished = true;
          st.revealCancel = null;
          for (const t of timers) clearTimeout(t);
          for (const el of lineEls) {
            if (instant) el.style.transition = 'none';
            el.style.opacity = '1';
            el.style.transform = 'translateY(0)';
          }
          if (this.queue) this.queue.finishCommand();
        };

        st.revealCancel = finishReveal;
        this.activeAsyncCancels.add(() => finishReveal(true));

        lineEls.forEach((el, idx) => {
          const t = setTimeout(() => {
            if (finished) return;
            el.style.transition = `opacity ${cfg.lineRevealDurationSec}s ease-out, transform ${cfg.lineRevealDurationSec}s cubic-bezier(0.16, 1, 0.3, 1)`;
            el.style.opacity = '1';
            el.style.transform = 'translateY(0)';
          }, Math.round(idx * cfg.staggerSec * 1000) + 16);
          timers.push(t);
        });

        const totalMs = Math.round(((Math.max(1, lineEls.length) - 1) * cfg.staggerSec + cfg.lineRevealDurationSec) * 1000) + 40;
        timers.push(setTimeout(() => finishReveal(false), totalMs));
        return 'async';
      }

      return 'sync';
    }

    _applyNarrationBoxStyle(st, wrapEl, coverEl, textEl, isFree) {
      const eng = getEngine();
      if (!coverEl || !textEl) return;
      const alpha = Math.max(0, Math.min(1, (st.coverOpacity ?? 178.5) / 255));
      coverEl.style.backgroundColor = st.coverColor || '#000000';
      coverEl.style.setProperty('--cover-alpha', String(alpha));
      coverEl.style.background = `rgba(0, 0, 0, ${alpha.toFixed(3)})`;
      if (st.coverColor && st.coverColor !== '#000000') {
        coverEl.style.background = st.coverColor;
        coverEl.style.opacity = String(alpha);
      } else {
        coverEl.style.opacity = '1';
      }

      if (!isFree) {
        const isBottom = st.anchor === 'bottom';
        wrapEl.classList.toggle('anchor-bottom', isBottom);
        if (isBottom) {
          // Native `StoryNarrationUnit::motionIn` (`0xcee550` L5479-5490):
          // ONLY `anchor === 'bottom'` resizes the dark cover to the dynamic multi-line strip height.
          const boxH = eng.computeNarrationCoverHeight(st.lineCount, {
            anchor: 'bottom',
            fontSize: st.fontSize,
            lineSpace: st.lineSpace,
            lineMargin: st.lineMargin,
          });
          coverEl.style.height = 'auto';
          coverEl.style.minHeight = `${Math.round(boxH)}px`;
          coverEl.style.padding = `${Math.round(st.lineMargin)}px 48px`;
        } else {
          // Default centered narration: FULL-SCREEN `1024×576` veil at `coverOpacity` (178.5/255 = 0.70)!
          coverEl.style.height = '100%';
          coverEl.style.minHeight = '100%';
          coverEl.style.padding = '0 56px';
        }
      } else {
        wrapEl.dataset.anchor = st.anchor || 'center';
        coverEl.style.width = st.width > 0 ? `${st.width}px` : '760px';
        if (st.height > 0) coverEl.style.minHeight = `${st.height}px`;
        if (st.coverBg) {
          coverEl.style.backgroundImage = `url("${normalizeNativeAssetUrl(st.coverBg)}")`;
          coverEl.style.backgroundSize = 'cover';
        }
        coverEl.style.transform = `translate(${st.x || 0}px, ${-(st.y || 0)}px)`;
      }

      textEl.style.fontSize = `${Math.round(st.fontSize * (isFree ? 0.9 : 1))}px`;
      textEl.style.lineHeight = isFree
        ? `${Math.round(st.fontSize + Math.max(4, st.lineSpace - 8))}px`
        : `${Math.round(st.fontSize + Math.max(8, st.lineSpace * 0.75))}px`;
      textEl.style.textAlign = st.hAlign === 'left' ? 'left' : 'center';
      textEl.style.color = isFree ? st.textColor || '#FFFFFF' : '#FFFFFF';
      textEl.style.transform = st.posX ? `translateX(${st.posX}px)` : '';
      if (isFree && st.outlineWeight > 0) {
        textEl.style.webkitTextStroke = `${st.outlineWeight}px ${st.outlineColor || '#000000'}`;
      } else {
        textEl.style.webkitTextStroke = '';
      }
    }

    // =========================================================================
    // Unit 2: StoryEffectUnit (Layers 2 / 7 / 10)
    // =========================================================================

    _handleEffectCommand(cmd) {
      const val = String(cmd.value || '').trim();
      if (cmd.key === 'turnEffect') {
        this._applyTurnEffect(val);
        return 'sync';
      }
      if (cmd.key === 'flashEffect') {
        this._applyFlashEffect(val);
        return 'sync';
      }
      return 'sync';
    }

    _applyTurnEffect(effect) {
      const l2 = this.layers[2];
      const l7 = this.layers[7];
      const clearShaders = () => {
        if (this.rootEl) {
          this.rootEl.classList.remove('shader-sepia', 'shader-gray', 'shader-bloom', 'shader-contrast', 'shader-bright');
        }
        if (l7) l7.innerHTML = '';
        if (l2) {
          l2.querySelectorAll('.story-turn-effect-node').forEach((n) => n.remove());
        }
      };

      if (!effect || effect === 'stop') {
        if (l7) {
          l7.style.transition = 'opacity 0.2s ease';
          l7.style.opacity = '0';
        }
        setTimeout(() => {
          clearShaders();
          if (l7) l7.style.opacity = '1';
        }, 200);
        return;
      }

      if (effect === 'bloom') {
        this.rootEl?.classList.add('shader-bloom');
        return;
      }
      if (effect === 'promist') {
        this.rootEl?.classList.add('shader-bright');
        return;
      }
      if (effect === 'blackPromist') {
        this.rootEl?.classList.add('shader-contrast');
        return;
      }
      if (effect === 'gray') {
        this.rootEl?.classList.add('shader-gray');
        return;
      }
      if (effect === 'sepiaFrame') {
        this.rootEl?.classList.add('shader-sepia');
        if (l7) {
          l7.innerHTML = `<img class="story-frame-overlay" src="${spriteUrl('sepiaFrame.png')}" alt="" />`;
        }
        return;
      }
      if (effect === 'blackFrame') {
        if (l7) {
          l7.innerHTML = `<img class="story-frame-overlay" src="${spriteUrl('blackFrame.png')}" alt="" />`;
        }
        return;
      }
      if (effect === 'thinking') {
        if (l2) {
          const img = document.createElement('img');
          img.className = 'story-frame-overlay story-turn-effect-node story-thinking-overlay';
          img.src = spriteUrl('bg_adv_think.png');
          img.alt = '';
          l2.appendChild(img);
        }
        return;
      }

      // Custom ExportJson on Layer 2 (silently tolerates typos/missing files)
      void this._playTransientEffectArmature(effect, 2);
    }

    _applyFlashEffect(val) {
      const l10 = this.layers[10];
      if (!l10) return;
      if (!val || val === 'stop') {
        l10.innerHTML = '';
        return;
      }

      const overlay = document.createElement('div');
      overlay.className = 'story-flash-overlay';
      l10.appendChild(overlay);

      if (val === 'explosion') {
        overlay.style.background = '#FFFFFF';
        overlay.style.opacity = '0';
        overlay.style.transition = 'opacity 0.1s ease-in';
        requestAnimationFrame(() => {
          overlay.style.opacity = '1';
          setTimeout(() => {
            overlay.style.transition = 'opacity 1.3s ease-out';
            overlay.style.opacity = '0';
            setTimeout(() => overlay.remove(), 1350);
          }, 110);
        });
        return;
      }

      if (!/flash/i.test(val)) {
        overlay.remove();
        return;
      }

      const color = /Black/i.test(val) ? '#000000' : /Red/i.test(val) ? '#FF2A4A' : '#FFFFFF';
      const isSlow = /Slow/i.test(val);
      const count = /2/.test(val) ? 2 : 1;
      const fadeMs = isSlow ? 400 : 50;
      const gapMs = isSlow ? 400 : 0;
      overlay.style.background = color;
      overlay.style.opacity = '0';

      let n = 0;
      const pulse = () => {
        if (!this.active) {
          overlay.remove();
          return;
        }
        overlay.style.transition = `opacity ${fadeMs}ms ease-in`;
        overlay.style.opacity = '0.92';
        setTimeout(() => {
          overlay.style.transition = `opacity ${fadeMs}ms ease-out`;
          overlay.style.opacity = '0';
          setTimeout(() => {
            n += 1;
            if (n < count) {
              setTimeout(pulse, gapMs);
            } else {
              overlay.remove();
            }
          }, fadeMs + 20);
        }, fadeMs + 50);
      };
      requestAnimationFrame(pulse);
    }

    // =========================================================================
    // Unit 4: StoryTurnChangeUnit (Layers 15 & 16 — resets to 0.4s after each fade/white!)
    // =========================================================================

    _handleTurnChangeCommand(cmd) {
      if (cmd.key === 'turnChangeInTime') {
        const s = Number(cmd.value);
        if (Number.isFinite(s) && s >= 0) this.turnChangeInSec = s;
        return 'sync';
      }
      if (cmd.key === 'turnChangeOutTime') {
        const s = Number(cmd.value);
        if (Number.isFinite(s) && s >= 0) this.turnChangeOutSec = s;
        return 'sync';
      }

      const action = String(cmd.value || '').trim();
      if (!action) return 'sync';
      const isIn = cmd.key === 'turnChangeIn' || cmd.key === 'questTurnChangeIn';
      const curtain = this.turnCurtainEl;
      if (!curtain) return 'sync';

      // Film cut on Layer 16
      if (/Film$/i.test(action)) {
        if (this.turnFilmEl) {
          this.turnFilmEl.classList.toggle('hidden', !isIn);
        }
        return this._enqueueBlockingTween(0.35, (u) => {
          if (this.turnFilmEl) this.turnFilmEl.style.opacity = String(isIn ? u : 1 - u);
        });
      }

      // Faction Logo transition (`fadeInLogo_*` / `rollInLogo_*` / `fadeOutLogo_*` / `rollOutLogo_*`)
      if (action.includes('Logo_')) {
        const dur = isIn ? this.turnChangeInSec : this.turnChangeOutSec;
        if (isIn) this.turnChangeInSec = DEFAULT_TURN_CHANGE_SEC;
        else this.turnChangeOutSec = DEFAULT_TURN_CHANGE_SEC;
        curtain.style.background = '#000000';
        curtain.classList.remove('hidden');
        void this._resolveAsset('logo', { action }).then((res) => {
          if (res?.ok && res.url && this.turnLogoEl) {
            this.turnLogoEl.src = res.url;
            this.turnLogoEl.classList.remove('hidden');
            this.turnLogoEl.style.opacity = isIn ? '1' : '0';
          }
        });
        return this._enqueueBlockingTween(Math.max(0.15, dur), (u) => {
          const op = isIn ? u : 1 - u;
          curtain.style.opacity = String(op);
          if (this.turnLogoEl && !this.turnLogoEl.classList.contains('hidden')) {
            this.turnLogoEl.style.opacity = String(op);
          }
        }, () => {
          if (!isIn) {
            curtain.classList.add('hidden');
            if (this.turnLogoEl) this.turnLogoEl.classList.add('hidden');
          }
        });
      }

      // Roll transition (`rollIn`, `rollOut`, `rollInFast`, `rollOutFast`)
      if (/^roll(In|Out)/i.test(action)) {
        const dur = /Fast/i.test(action) ? 0.2 : 0.4;
        curtain.style.background = '#000000';
        curtain.style.opacity = '1';
        curtain.classList.remove('hidden');
        return this._enqueueBlockingTween(dur, (u) => {
          const tx = isIn ? (1 - u) * -STAGE_W : u * STAGE_W;
          curtain.style.transform = `translateX(${tx.toFixed(1)}px)`;
        }, () => {
          curtain.style.transform = '';
          if (!isIn) curtain.classList.add('hidden');
        });
      }

      // Standard Fade / White transition — MUST reset single-use duration back to 0.4s!
      const isWhite = /^white/i.test(action);
      const dur = isIn ? this.turnChangeInSec : this.turnChangeOutSec;
      if (isIn) this.turnChangeInSec = DEFAULT_TURN_CHANGE_SEC;
      else this.turnChangeOutSec = DEFAULT_TURN_CHANGE_SEC;

      curtain.style.background = isWhite ? '#FFFFFF' : '#000000';
      curtain.style.transform = '';
      curtain.classList.remove('hidden');

      if (dur <= 0) {
        curtain.style.opacity = isIn ? '1' : '0';
        if (!isIn) curtain.classList.add('hidden');
        return 'sync';
      }

      return this._enqueueBlockingTween(dur, (u) => {
        curtain.style.opacity = String(isIn ? u : 1 - u);
      }, () => {
        if (!isIn) curtain.classList.add('hidden');
      });
    }

    // =========================================================================
    // Unit 3: StoryAnimationTurnUnit (Layer 2 — witchAppear / witchHide)
    // =========================================================================

    _handleAnimationTurnCommand(cmd) {
      const l2 = this.layers[2];
      if (!l2) return 'sync';
      const val = cmd.value || {};
      if (val.effect === 'witchHide') {
        const existing = l2.querySelector('.story-witch-banner');
        if (!existing) return 'sync';
        return this._enqueueBlockingTween(0.2, (u) => {
          existing.style.opacity = String(1 - u);
        }, () => existing.remove());
      }

      l2.querySelectorAll('.story-witch-banner').forEach((n) => n.remove());
      const banner = document.createElement('div');
      banner.className = 'story-witch-banner';
      banner.innerHTML = `<div class="story-witch-name">${escapeHtml(val.witchName || '')}</div>`;
      l2.appendChild(banner);
      void this._playTransientEffectArmature('ef_adv_04', 2);
      return this._enqueueBlockingTween(0.45, (u) => {
        banner.style.opacity = String(u);
      });
    }

    // =========================================================================
    // Unit 17: StoryArmatureUnit (Default Layer 12, .ExpansionJson displayVersion)
    // =========================================================================

    _handleArmatureCommand(cmd) {
      const item = cmd.value;
      if (!item || typeof item !== 'object') return 'sync';

      if (cmd.key === 'deleteArmatureList') {
        const id = String(item.armatureId || '');
        const existing = this.armatureStates.get(id);
        if (existing) {
          if (existing.wrapEl && existing.wrapEl.parentNode) {
            existing.wrapEl.parentNode.removeChild(existing.wrapEl);
          }
          this.armatureStates.delete(id);
        }
        return 'sync';
      }

      if (cmd.key === 'armatureList') {
        void this._mountArmature(item);
        return 'sync';
      }
      return 'sync';
    }

    async _mountArmature(item) {
      const mySeq = this.sessionSeq;
      if (!item.filePath || !this.stageRuntime || typeof this.stageRuntime._loadExportBgScene !== 'function') {
        return;
      }
      const relPath = item.filePath.startsWith('resource/')
        ? item.filePath
        : `resource/image_native/effect/story/${item.filePath}`;
      const [scene, expRes] = await Promise.all([
        this.stageRuntime._loadExportBgScene(relPath),
        fetch(`/_story/api/expansion-json?path=${encodeURIComponent(relPath)}`)
          .then((r) => (r.ok ? r.json() : { displayVersion: 0 }))
          .catch(() => ({ displayVersion: 0 })),
      ]);
      if (mySeq !== this.sessionSeq || !scene) return;

      const eng = getEngine();
      const order = typeof item.layoutOrder === 'number' ? item.layoutOrder : eng.ARMATURE_DEFAULT_LAYOUT_ORDER;
      const targetLayer = this.layers[order] || this.layers[12];
      const id = String(item.armatureId || relPath);

      const prev = this.armatureStates.get(id);
      if (prev && prev.wrapEl && prev.wrapEl.parentNode) {
        prev.wrapEl.parentNode.removeChild(prev.wrapEl);
      }

      const wrap = document.createElement('div');
      wrap.className = `story-armature-wrap display-v${Number(expRes?.displayVersion) || 0}`;
      const canvas = document.createElement('canvas');
      canvas.width = STAGE_W;
      canvas.height = STAGE_H;
      wrap.appendChild(canvas);
      targetLayer.appendChild(wrap);

      const firstAnim = Array.isArray(item.animations) && item.animations[0] ? item.animations[0] : '';
      const movSpec = (firstAnim && scene.movementsByName && scene.movementsByName.get(firstAnim)) || scene;

      this.armatureStates.set(id, {
        id,
        wrapEl: wrap,
        canvas,
        scene,
        movSpec,
        startMs: performance.now(),
        emitters: new Map(),
      });
    }

    async _playTransientEffectArmature(effectName, layerOrder) {
      const resolved = await this._resolveAsset('effect', { name: effectName });
      if (!resolved || !resolved.ok || !resolved.path) return;
      await this._mountArmature({
        filePath: resolved.path,
        armatureId: `__fx_${effectName}_${Date.now()}`,
        animations: [],
        layoutOrder: layerOrder,
      });
    }

    _tickArmatures(nowMs) {
      if (!this.stageRuntime || typeof this.stageRuntime._drawExportMovement !== 'function') return;
      for (const [id, st] of this.armatureStates.entries()) {
        const ctx = st.canvas.getContext('2d');
        if (!ctx) continue;
        ctx.clearRect(0, 0, STAGE_W, STAGE_H);
        const elapsed = this.stageRuntime._drawExportMovement(ctx, st.scene, st.movSpec, nowMs, st.startMs, false, {
          onlyTrackedBones: false,
          emitters: st.emitters,
        });
        if (!st.movSpec.loop && elapsed >= st.movSpec.durationFrames - 1 && id.startsWith('__fx_')) {
          if (st.wrapEl && st.wrapEl.parentNode) st.wrapEl.parentNode.removeChild(st.wrapEl);
          this.armatureStates.delete(id);
        }
      }
    }

    // =========================================================================
    // Unit 15: StoryChapterUnit (Layer 11)
    // =========================================================================

    _handleChapterCommand(cmd) {
      const l11 = this.layers[11];
      if (!l11) return 'sync';

      if (cmd.key === 'chapterOut') {
        const card = l11.querySelector('.story-chapter-card');
        if (!card) return 'sync';
        return this._enqueueBlockingTween(0.35, (u) => {
          card.style.opacity = String(1 - u);
        }, () => card.remove());
      }

      if (cmd.key === 'chapterIn') {
        const chapId = String(cmd.value || '').trim();
        l11.innerHTML = '';
        const card = document.createElement('div');
        card.className = 'story-chapter-card';
        card.style.opacity = '0';
        l11.appendChild(card);

        const mySeq = this.sessionSeq;
        void this._resolveAsset('chapter', { id: chapId }).then((res) => {
          if (mySeq !== this.sessionSeq || !res) return;
          if (res.chapterUrl) {
            const img1 = document.createElement('img');
            img1.className = 'story-chapter-img';
            img1.src = res.chapterUrl;
            img1.onerror = () => (img1.style.display = 'none');
            card.appendChild(img1);
          }
          if (res.titleUrl) {
            const img2 = document.createElement('img');
            img2.className = 'story-title-img';
            img2.src = res.titleUrl;
            img2.onerror = () => (img2.style.display = 'none');
            card.appendChild(img2);
          }
        });

        return this._enqueueBlockingTween(0.45, (u) => {
          card.style.opacity = String(u);
        });
      }
      return 'sync';
    }

    // =========================================================================
    // Unit 9: StoryMovieUnit (Layer 13 — NEVER hangs on missing movie!)
    // =========================================================================

    _handleMovieCommand(cmd) {
      const movieName = String(cmd.value || '').trim();
      const l13 = this.layers[13];
      if (!movieName || !l13) return 'sync';

      const mySeq = this.sessionSeq;
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        this.movieActive = false;
        l13.innerHTML = '';
        if (this.hudEls?.bar) this.hudEls.bar.classList.remove('movie-hidden');
        if (mySeq === this.sessionSeq && this.queue) {
          this.queue.finishCommand();
        }
      };

      this.movieActive = true;
      if (this.hudEls?.bar) this.hudEls.bar.classList.add('movie-hidden');
      this.activeAsyncCancels.add(done);

      void (async () => {
        try {
          const asset = await this._resolveAsset('movie', { name: movieName });
          if (mySeq !== this.sessionSeq || finished || !asset || !asset.ok || !asset.resolveUrl) {
            done();
            return;
          }
          const res = await fetch(asset.resolveUrl, { cache: 'no-store' });
          if (!res.ok) {
            done();
            return;
          }
          const info = await res.json();
          if (mySeq !== this.sessionSeq || finished || !info || !info.ok || !Array.isArray(info.parts) || info.parts.length === 0) {
            done();
            return;
          }
          const video = document.createElement('video');
          video.className = 'story-movie-video';
          video.playsInline = true;
          video.src = info.parts[0].url;
          video.volume = this.mediaRuntime ? this.mediaRuntime.volumes.bgm : 0.8;
          video.onended = done;
          video.onerror = done;
          video.onclick = (e) => {
            e.stopPropagation();
            done();
          };
          l13.innerHTML = '';
          l13.appendChild(video);
          try {
            await video.play();
          } catch {
            video.muted = true;
            try {
              await video.play();
            } catch {
              done();
            }
          }
        } catch {
          done();
        }
      })();

      return 'async';
    }

    // =========================================================================
    // Unit 6: StorySoundUnit
    // =========================================================================

    _handleSoundCommand(cmd) {
      if (!this.mediaRuntime) return 'sync';
      const val = cmd.value;
      const str = String(val ?? '').trim();

      switch (cmd.key) {
        case 'bgm':
          if (str === 'stop') this.mediaRuntime.stopBgm();
          else if (str) void this.mediaRuntime.playBgm(str, false);
          return 'sync';
        case 'bgmFadeOut':
          this.mediaRuntime.stopBgm(Number(val) || 500);
          return 'sync';
        case 'se':
          if (str && str !== 'stop') void this.mediaRuntime.playSe(str);
          return 'sync';
        case 'jingle':
          if (str === 'stop') this.mediaRuntime.stopJingle();
          else if (str) void this.mediaRuntime.playJingle(str);
          return 'sync';
        case 'surround':
          if (str === 'stop') this.mediaRuntime.stopSurround();
          else if (str) void this.mediaRuntime.playSurround(str, true);
          return 'sync';
        case 'voice':
        case 'voiceFull':
          if (str === 'stop') this.mediaRuntime.stopVoice();
          else if (str) void this.mediaRuntime.playVoice(str);
          return 'sync';
        case 'voiceStop':
        case 'voiceFullStop':
          this.mediaRuntime.stopVoice(str && str !== 'all' ? str : undefined);
          return 'sync';
        default:
          return 'sync';
      }
    }

    // =========================================================================
    // Unit 14: StoryGroupSelectUnit (Layer 17)
    // =========================================================================

    _showSelectOptions(options) {
      if (!this.selectContainerEl) return;
      this.diagnostics.lastSelectOptions = options.map((o) => ({
        text: o.parsedText ? o.parsedText.plainText : o.textSelect,
        group: o.group,
        alternativeId: o.alternativeId,
        isSelected: Boolean(o.isSelected),
      }));

      this.selectContainerEl.innerHTML = '';
      this.selectContainerEl.classList.remove('hidden');

      let locked = false;
      options.forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `story-select-btn ${idx % 2 === 0 ? 'slide-left' : 'slide-right'}${opt.isSelected ? ' is-selected' : ''}`;
        btn.dataset.index = String(idx);
        btn.dataset.group = opt.group || '';
        if (opt.alternativeId !== undefined) btn.dataset.alternativeId = String(opt.alternativeId);
        const frame = opt.isSelected ? 'adv_choice_selected.png' : 'adv_choice_b.png';
        btn.style.backgroundImage = `url("${spriteUrl(frame)}")`;

        const label = document.createElement('span');
        label.className = 'story-select-label';
        label.textContent = opt.parsedText ? opt.parsedText.plainText : opt.textSelect;
        btn.appendChild(label);

        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('pointerup', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (locked) return;
          locked = true;
          btn.classList.add('chosen');
          this.selectContainerEl.querySelectorAll('.story-select-btn').forEach((other) => {
            if (other !== btn) other.classList.add('not-chosen');
          });
          setTimeout(() => {
            this.selectContainerEl.classList.add('hidden');
            this.selectContainerEl.innerHTML = '';
            if (this.queue) this.queue.selectBranch(idx);
          }, 260);
        });

        this.selectContainerEl.appendChild(btn);
      });
    }

    // =========================================================================
    // Unit 16: StoryInputTextUnit & Layer 20 TopModals (Skip / Save / InputText)
    // =========================================================================

    _showInputTextModal(field) {
      if (!this.topModalEl) {
        if (this.queue) this.queue.submitInputText('环彩羽');
        return;
      }
      const eng = getEngine();
      const maxLen = eng.UNIT_ASSET_CONSTANTS.StoryInputTextUnit.maxLength || 8;
      this.topModalEl.innerHTML =
        '<div class="story-modal-card story-input-card">' +
        '  <div class="story-modal-title">输入玩家名称</div>' +
        '  <div class="story-modal-content">' +
        `    <div class="story-name-input-wrap"><input id="storyNameInput" class="story-name-input" type="text" maxlength="${maxLen}" placeholder="最多 ${maxLen} 个字符" autocomplete="off" /></div>` +
        '    <div id="storyNameErr" class="story-modal-err hidden"></div>' +
        '  </div>' +
        '  <div class="story-modal-actions">' +
        '    <button id="storyNameSubmitBtn" type="button" class="story-modal-btn primary">确定</button>' +
        '  </div>' +
        '</div>';
      this.topModalEl.classList.remove('hidden');

      const input = this.topModalEl.querySelector('#storyNameInput');
      const errEl = this.topModalEl.querySelector('#storyNameErr');
      const okBtn = this.topModalEl.querySelector('#storyNameSubmitBtn');

      const submit = () => {
        const val = String(input.value || '').trim();
        if (!val) {
          errEl.textContent = '名称不能为空';
          errEl.classList.remove('hidden');
          return;
        }
        if (typeof this.validateEditBoxText === 'function' && !this.validateEditBoxText(val)) {
          errEl.textContent = '包含不允许使用的字符';
          errEl.classList.remove('hidden');
          return;
        }
        this._closeTopModal();
        if (this.queue) this.queue.submitInputText(val);
      };

      okBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        submit();
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submit();
      });
      this.modalState = { kind: 'inputText', field, onCancel: null };
      setTimeout(() => input.focus(), 20);
    }

    _openCustomModal(opts) {
      if (!this.topModalEl) return;
      if (this.queue) this.queue.setPaused(true);
      this.topModalEl.innerHTML =
        '<div class="story-modal-card">' +
        `  <div class="story-modal-title">${escapeHtml(opts.title || '')}</div>` +
        '  <div class="story-modal-content">' +
        `    <div class="story-modal-body">${escapeHtml(opts.body || '')}</div>` +
        '  </div>' +
        '  <div class="story-modal-actions">' +
        (opts.secondaryText
          ? `<button id="storyModalSecondaryBtn" type="button" class="story-modal-btn secondary">${escapeHtml(opts.secondaryText)}</button>`
          : '') +
        `    <button id="storyModalPrimaryBtn" type="button" class="story-modal-btn primary">${escapeHtml(opts.primaryText || '是')}</button>` +
        '  </div>' +
        '</div>';
      this.topModalEl.classList.remove('hidden');

      const cancelFn = () => {
        this._closeTopModal();
        if (typeof opts.onCancel === 'function') opts.onCancel();
      };
      this.modalState = { kind: 'confirm', onCancel: cancelFn };

      const primaryBtn = this.topModalEl.querySelector('#storyModalPrimaryBtn');
      const secondaryBtn = this.topModalEl.querySelector('#storyModalSecondaryBtn');
      if (primaryBtn) {
        primaryBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this._closeTopModal();
          if (typeof opts.onConfirm === 'function') opts.onConfirm();
        });
      }
      if (secondaryBtn) {
        secondaryBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          cancelFn();
        });
      }
    }

    _closeTopModal() {
      this.modalState = null;
      if (this.topModalEl) {
        this.topModalEl.classList.add('hidden');
        this.topModalEl.innerHTML = '';
      }
      if (this.queue && !this.logOpen) {
        this.queue.setPaused(false);
      }
    }

    _requestSkipUi() {
      if (!this.queue || this.queue.isFinished) return;
      const eng = getEngine();

      if (this.queue.displayType === eng.StoryDisplayType.BranchAdv) {
        const res = this.queue.requestSkip();
        if (!res.allowed) return;
        if (res.mode === 'exit') return;
        this._openCustomModal({
          title: '跳过剧情',
          body: '要跳过当前段落并前进至下一个分支节点吗？\n※已跳过的对话将记录至剧情回看。',
          primaryText: '是',
          secondaryText: '否',
          onConfirm: () => {
            if (this.queue && typeof this.queue.confirmBranchSkip === 'function') {
              this.queue.confirmBranchSkip();
            }
          },
          onCancel: () => {
            if (this.queue && typeof this.queue.cancelBranchSkip === 'function') {
              this.queue.cancelBranchSkip();
            }
          },
        });
        return;
      }

      // Option A: official `popup_bg03` + `common_btn02_01` confirmation modal for ADV skip
      this._openCustomModal({
        title: '跳过剧情',
        body: this.activePrologue ? '要跳过当前序章剧情吗？' : '要跳过这段剧情吗？',
        primaryText: '是',
        secondaryText: '否',
        onConfirm: () => {
          if (this.queue && typeof this.queue.skip === 'function') {
            this.queue.skip();
          }
        },
      });
    }

    _openSaveConfirmModal() {
      if (!this.queue || !this.sessionMeta?.canSave) return;
      this._openCustomModal({
        title: '中断剧情',
        body: '要停止观看剧情吗？\n下次可以从中断的场景继续观看。\n※若已有中断数据，该数据将被覆盖。',
        primaryText: '是',
        secondaryText: '否',
        onConfirm: () => {
          this.saveAndExitActiveStory();
        },
      });
    }

    // =========================================================================
    // Unit 12: StoryLogUnit (Layer 19 — Official `adv_log_*.png` + CN Hook wrap)
    // =========================================================================

    _renderLogBodyWithColors(targetEl, wrappedText, parsedText) {
      const segs = parsedText && Array.isArray(parsedText.segments) ? parsedText.segments : [];
      const hasCustomColor = segs.some((s) => s && s.color);
      if (!hasCustomColor) {
        targetEl.textContent = wrappedText;
        return;
      }

      const charColors = [];
      for (const seg of segs) {
        const col = seg.color || '';
        for (const ch of Array.from(seg.text || '')) {
          if (ch === '\n') continue;
          charColors.push(col);
        }
      }

      targetEl.innerHTML = '';
      let cursor = 0;
      let buf = '';
      let curCol = '';
      const flush = () => {
        if (!buf) return;
        if (curCol) {
          const span = document.createElement('span');
          span.style.color = curCol;
          span.textContent = buf;
          targetEl.appendChild(span);
        } else {
          targetEl.appendChild(document.createTextNode(buf));
        }
        buf = '';
      };

      for (const ch of Array.from(wrappedText)) {
        if (ch === '\n') {
          flush();
          targetEl.appendChild(document.createTextNode('\n'));
          continue;
        }
        const col = cursor < charColors.length ? charColors[cursor] : '';
        cursor += 1;
        if (col !== curCol) {
          flush();
          curCol = col;
        }
        buf += ch;
      }
      flush();
    }

    openLog() {
      if (!this.active || !this.queue || !this.logOverlayEl || !this.logListEl) return;
      if (this.sessionMeta && this.sessionMeta.canOpenLog === false) return;
      this.logOpen = true;
      this.diagnostics.logOpen = true;
      this.queue.setPaused(true);

      const eng = getEngine();
      const logCfg = eng.getStoryLayoutConfig('cn').log;
      const entries = this.queue.logEntries;

      if (this.measureCtx) {
        this.measureCtx.font = `${logCfg.fontSize}px "MagiaStageRound", "Microsoft YaHei", sans-serif`;
      }
      const measureFn = (substr) =>
        this.measureCtx ? this.measureCtx.measureText(substr).width : substr.length * logCfg.fontSize;

      this.logListEl.innerHTML = '';
      if (entries.length === 0) {
        this.logListEl.innerHTML = '<div class="story-log-empty">暂无对话记录</div>';
      } else {
        for (const entry of entries) {
          const row = document.createElement('div');
          const side = entry.side || 'left';
          const isNarr = side === 'narration' || side === 'fnarration';
          row.className = `story-log-row side-${side}`;

          const bubbleFrame =
            side === 'right'
              ? 'adv_log_l.png'
              : side === 'center'
                ? 'adv_log_ce.png'
                : isNarr
                  ? 'adv_log_na.png'
                  : 'adv_log_l.png';

          const wrapped = isNarr
            ? { text: entry.text || '', lines: String(entry.text || '').split('\n') }
            : eng.wrapStoryLogText(entry.text || '', measureFn, 'cn');
          const voiceKey = entry.voiceFull || entry.voice || '';

          const card = document.createElement('div');
          card.className = `story-log-bubble side-${side}${voiceKey ? ' has-voice' : ''}`;

          if (!isNarr) {
            const bgEl = document.createElement('div');
            bgEl.className = `story-log-bg${side === 'right' ? ' flipped-x' : ''}`;
            bgEl.style.backgroundImage = `url("${spriteUrl(bubbleFrame)}")`;
            card.appendChild(bgEl);
          } else {
            card.style.setProperty('--log-na-bg', `url("${spriteUrl('adv_log_na.png')}")`);
          }

          // Official native rule: NEVER fabricate "旁白" when narration speakerName is empty!
          const speakerText = entry.speakerName || '';
          if (speakerText) {
            const nameEl = document.createElement('div');
            nameEl.className = 'story-log-name';
            nameEl.textContent = speakerText;
            card.appendChild(nameEl);
          }

          const bodyWrap = document.createElement('div');
          bodyWrap.className = 'story-log-body';
          const bodyInner = document.createElement('div');
          bodyInner.className = 'story-log-body-inner';
          bodyInner.style.fontSize = `${logCfg.fontSize}px`;
          bodyInner.style.lineHeight = `${logCfg.lineHeight}px`;
          this._renderLogBodyWithColors(bodyInner, wrapped.text, entry.parsedText);
          bodyWrap.appendChild(bodyInner);
          card.appendChild(bodyWrap);

          // Voice replay via direct bubble click (clean native look, no extra pill button)
          if (voiceKey) {
            card.title = '点击重播语音';
            card.addEventListener('click', (e) => {
              e.stopPropagation();
              if (this.mediaRuntime) {
                this.mediaRuntime.stopVoice();
                void this.mediaRuntime.playVoice(voiceKey);
              }
            });
          }

          row.appendChild(card);
          this.logListEl.appendChild(row);
        }
      }

      this.logOverlayEl.classList.remove('hidden');
      this.logListEl.scrollTop = this.logListEl.scrollHeight;
    }

    closeLog() {
      if (!this.logOpen) return;
      this.logOpen = false;
      this.diagnostics.logOpen = false;
      if (this.logOverlayEl) this.logOverlayEl.classList.add('hidden');
      // Native `StoryLogUnit::hide` SE 1003 (cueId 2)
      if (this.mediaRuntime) {
        void this.mediaRuntime.playSe('1003');
      }
      if (this.queue && !this.modalState) {
        this.queue.setPaused(false);
      }
    }

    toggleAuto() {
      if (!this.queue || this.sessionMeta?.canAuto === false) return false;
      this.queue.setAuto(!this.queue.isAuto);
      return this.queue.isAuto;
    }

    setUiHidden(hidden) {
      this.uiHidden = Boolean(hidden);
      this.diagnostics.uiHidden = this.uiHidden;
      if (this.layers[8]) this.layers[8].classList.toggle('ui-hidden', this.uiHidden);
      if (this.hudEls?.bar) this.hudEls.bar.classList.toggle('ui-hidden', this.uiHidden);
    }

    saveAndExitActiveStory() {
      if (!this.queue || typeof this.queue.saveAndExit !== 'function') return null;
      const saveData = this.queue.saveAndExit();
      if (saveData && root.MagiaDesktop && typeof root.MagiaDesktop.writeStorySaveData === 'function') {
        root.MagiaDesktop.writeStorySaveData(saveData);
      }
      return saveData;
    }

    skipActiveStory() {
      if (!this.queue) return false;
      const eng = getEngine();
      if (this.queue.displayType === eng.StoryDisplayType.BranchAdv) {
        const res = this.queue.requestSkip();
        if (res.allowed && res.mode === 'transition') {
          return this.queue.confirmBranchSkip();
        }
        return Boolean(res.allowed);
      }
      if (typeof this.queue.skip === 'function') {
        this.queue.skip();
        return true;
      }
      return false;
    }

    // =========================================================================
    // Tweens & Asset Fetching Helpers
    // =========================================================================

    _enqueueSimpleTween(durationSec, onUpdate, onComplete) {
      if (durationSec <= 0) {
        onUpdate(1);
        if (onComplete) onComplete();
        return;
      }
      this.activeTweens.push({
        elapsed: 0,
        duration: durationSec,
        blocking: false,
        update: (el) => onUpdate(Math.min(1, el / durationSec)),
        finish: () => {
          onUpdate(1);
          if (onComplete) onComplete();
        },
      });
    }

    _enqueueBlockingTween(durationSec, onUpdate, onComplete) {
      if (durationSec <= 0) {
        onUpdate(1);
        if (onComplete) onComplete();
        return 'sync';
      }
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        onUpdate(1);
        if (onComplete) onComplete();
        if (this.queue) this.queue.finishCommand();
      };
      this.activeTweens.push({
        elapsed: 0,
        duration: durationSec,
        blocking: true,
        update: (el) => onUpdate(Math.min(1, el / durationSec)),
        finish: done,
      });
      return 'async';
    }

    _tickTweens(dt) {
      for (let i = this.activeTweens.length - 1; i >= 0; i--) {
        const t = this.activeTweens[i];
        t.elapsed += dt;
        if (t.elapsed >= t.duration) {
          this.activeTweens.splice(i, 1);
          t.finish();
        } else {
          t.update(t.elapsed);
        }
      }
    }

    async _fetchScript(type, storyId, live2dId) {
      const qs = new URLSearchParams({ type: String(type || 'adv') });
      if (storyId) qs.set('storyId', String(storyId));
      if (live2dId) qs.set('live2dId', String(live2dId));
      try {
        const res = await fetch(`/_story/api/script?${qs.toString()}`, { cache: 'no-store' });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    }

    async _resolveAsset(kind, params) {
      const qs = new URLSearchParams({ kind, ...(params || {}) });
      const cacheKey = qs.toString();
      if (this.assetResolveCache.has(cacheKey)) return this.assetResolveCache.get(cacheKey);
      try {
        const res = await fetch(`/_story/api/resolve-asset?${cacheKey}`, { cache: 'no-store' });
        if (!res.ok) return null;
        const json = await res.json();
        if (this.assetResolveCache.size > 256) {
          this.assetResolveCache.delete(this.assetResolveCache.keys().next().value);
        }
        this.assetResolveCache.set(cacheKey, json);
        return json;
      } catch {
        return null;
      }
    }

    getDiagnostics() {
      return {
        ...this.diagnostics,
        isWaitingForSelect: Boolean(this.queue && this.queue.isWaitingForSelect),
        isWaitingForInputText: Boolean(this.queue && this.queue.isWaitingForInputText),
        isTurnFinished: Boolean(this.queue && this.queue.isTurnFinished()),
        state: this.queue ? this.queue.state : null,
        prologueActive: Boolean(this.activePrologue && !this.activePrologue.finished),
        prologueStepIndex: this.activePrologue ? this.activePrologue.machine.stepIndex : null,
      };
    }
  }

  root.DesktopStoryPlayer = DesktopStoryPlayer;
})(window);
