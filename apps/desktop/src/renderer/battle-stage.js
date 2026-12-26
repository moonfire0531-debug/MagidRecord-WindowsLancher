/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Desktop 3x3 Tactical Battle Stage (`apps/desktop/src/renderer/battle-stage.js`, M4.2):
 * - Consumes the single authoritative `@magia/battle-engine` browser bundle (`window.MagiaBattleEngine`)
 * - Mounted in `#battleStageLayer` (`z-index: 16`, above `#gameFrame: 2`, below `#storyStageLayer: 18`)
 * - Full command bus lifecycle: 271 (startQuest/startArena), 272 (endQuest/endArena),
 *   275 (startQuestReplay), 321 (checkQuestStored), 1005 (startMirrorBattle), and 331 (prologueBattle1..3)
 * - Wall-clock `setTimeout` animation & Auto scheduler (never stalls in hidden/headless windows)
 */
(function (root) {
  'use strict';

  const ALIGN_META = {
    0: { key: 'VOID', label: '无', color: '#6b7280' },
    1: { key: 'FIRE', label: '火', color: '#d94134' },
    2: { key: 'WATER', label: '水', color: '#2680e6' },
    3: { key: 'TIMBER', label: '木', color: '#2aa352' },
    4: { key: 'LIGHT', label: '光', color: '#d6a41c' },
    5: { key: 'DARK', label: '暗', color: '#8344dc' },
  };

  const BUFF_LABEL_MAP = {
    1: '攻击',
    2: '防御',
    3: '伤害',
    4: 'Accele',
    5: 'Blast',
    6: 'Charge',
    7: 'Magia',
    8: '异常耐性',
    9: 'MP获得',
    10: 'Charge伤害',
    11: 'MP100+获得',
    12: 'Doppel',
    13: 'Blast易伤',
    14: 'Charge易伤',
    15: '水易伤',
    16: '火易伤',
    17: '木易伤',
    18: '光易伤',
    19: '暗易伤',
    20: '无易伤',
    21: '火攻击',
    22: '暗攻击',
    23: '光攻击',
    24: '水攻击',
    25: '木攻击',
    26: '固定伤害',
  };

  const CONDITION_LABEL_MAP = {
    CHARM: '魅惑',
    STUN: '眩晕',
    RESTRAINT: '拘束',
    POISON: '中毒',
    BURN: '灼烧',
    CURSE: '诅咒',
    FOG: '幻惑',
    DARKNESS: '黑暗',
    BLINDNESS: '致盲',
    BAN_SKILL: '封技',
    BAN_MAGIA: '封必杀',
    INVALID_HEAL_HP: '封疗',
    INVALID_HEAL_MP: '封回蓝',
    DAMAGE_UP: '伤害UP',
    DAMAGE_DOWN: '减伤',
    CRITICAL: '暴击',
    DEFENSE_IGNORED: '无视防御',
    AVOID: '回避',
    COUNTER: '反击',
    PURSUE: '追击',
    GUTS: '根性',
    PROVOKE: '挑衅',
    AUTO_HEAL: '自动回复',
    PROTECT: '援护',
    SURVIVE: '存续',
    BARRIER: '护盾',
    REFLECT_DEBUFF: '弱体反射',
    NO_COST_CHARGE: 'Charge不耗',
    MP_PLUS_BLAST: 'Blast回蓝',
    MP_PLUS_DAMAGED: '受击回蓝',
    C_COMBO_PLUS: 'Charge+层',
  };

  // Exact SeNumberTable mapping for battle presentation spec §6.3 SE indices
  const BATTLE_SE_BY_INDEX = {
    46: '2001', // wave / title banner
    52: '2008', // Combo trigger
    53: '2010', // Charge +1
    54: '2011', // Charge release
    57: '2015', // Boss warning
    68: '3003', // Girl active skill
    69: '3004', // Connect start
    70: '3005', // Magia cut-in
    71: '3006', // Magia white flash release
    76: '3103', // Enemy/witch skill
    78: '3202', // Resurrect
    79: '3203', // Dead buff
    80: '3204', // Dead debuff
  };

  // Exact `QbDef::IndicateType` (0..11) badges per M4_BATTLE_PRESENTATION_SPEC.md §6.4
  const INDICATE_TYPE_META = {
    0: { badge: '异常', cls: 'debuff' },
    1: { badge: '起手', cls: 'atk' },
    2: { badge: '防御', cls: 'def' },
    3: { badge: '命中', cls: 'atk' },
    4: { badge: '受击', cls: 'def' },
    5: { badge: '亡语+', cls: 'buff' },
    6: { badge: '亡语-', cls: 'debuff' },
    7: { badge: '反击', cls: 'atk' },
    8: { badge: '反击无效', cls: 'def' },
    9: { badge: '追击', cls: 'atk' },
    10: { badge: 'COMBO', cls: 'combo' },
    11: { badge: '反射', cls: 'buff' },
  };

  const CUTIN_COLOR_MAP = {
    red: '#ff4b5c',
    blue: '#3b9eff',
    green: '#38c76b',
    light: '#ffda57',
    dark: '#a962ff',
    void: '#b0b8cc',
    default: '#f497d8',
  };

  // Exact 287 SeNumberTable entries supported by magireco.acb (avoids 404 console noise for unknown SE IDs)
  const KNOWN_BATTLE_SE_SET = new Set([
    1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1101, 1102, 1103, 1104, 1105, 1106, 1111, 1121, 1122,
    1131, 1132, 1133, 1134, 1135, 1136, 1201, 1202, 1203, 1204, 1205, 1206, 1301, 1305, 1306, 1307, 1501,
    1502, 1503, 1504, 1601, 1602, 1603, 1604, 1606, 1607, 1701, 1702, 1703, 2001, 2002, 2003, 2004, 2005,
    2006, 2008, 2010, 2011, 2012, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 3001, 3002,
    3003, 3004, 3005, 3006, 3007, 3008, 3101, 3102, 3103, 3201, 3202, 3203, 3204, 3205, 3206, 3207, 3208,
    3209, 3210, 3211, 3212, 3213, 3214, 3215, 3220, 3221, 3222, 3223, 4000, 4001, 4002, 4003, 4004, 4005,
    4006, 4007, 4008, 4009, 4010, 4011, 4012, 4013, 4014, 4015, 4016, 4017, 4018, 4019, 4020, 4021, 4022,
    4024, 4025, 4026, 4027, 4028, 4050, 4051, 4052, 4053, 4054, 4055, 4056, 4057, 4058, 4059, 4060, 4061,
    4062, 4063, 4064, 4065, 4066, 4067, 4068, 4069, 4070, 4071, 4072, 4073, 4074, 4141, 5000, 5001, 5002,
    5003, 5004, 5005, 5006, 5007, 5008, 5009, 5010, 5011, 5012, 5013, 5014, 5015, 5016, 5017, 5018, 5019,
    5050, 5051, 5100, 5101, 6000, 6001, 6002, 6003, 6004, 6005, 6006, 6007, 6008, 6009, 6010, 6011, 6012,
    6013, 6014, 6015, 6016, 6017, 6050, 6051, 6052, 6053, 6054, 6055, 6056, 6057, 6058, 6059, 6060, 6061,
    6062, 6063, 6064, 6065, 6066, 6067, 6068, 6069, 6070, 6071, 6072, 6073, 6074, 6075, 6076, 6077, 6078,
    6079, 6080, 6100, 6101, 6102, 6103, 6104, 6105, 6106, 6107, 6108, 6109, 6110, 6111, 6112, 6113, 6114,
    6115, 6116, 6117, 6118, 6119, 6120, 6121, 6150, 6151, 6152, 6200, 6252, 6253, 6254, 6255, 6256, 6257,
    6258, 6259, 6260, 6261, 7101, 7103, 7106, 7107, 7108, 7201, 7203, 7204, 7205, 7208, 7209, 7210, 7211,
    7212, 7213, 7214, 7215, 7216, 7217, 7218, 7219, 7222, 7224, 7226, 8000, 8001, 8002,
  ]);

  function getBattleApi() {
    const api = root.MagiaBattleEngine;
    if (!api || !api.BattleEngine) {
      throw new Error('[BattleStage] window.MagiaBattleEngine is not loaded');
    }
    return api;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatNum(n) {
    const v = Math.round(Number(n) || 0);
    return v.toLocaleString('en-US');
  }

  function extractHashRoute(urlOrHash, fallback) {
    const raw = String(urlOrHash || '').trim();
    if (!raw) return fallback || '#/MyPage';
    const idx = raw.indexOf('#');
    if (idx >= 0) return raw.slice(idx);
    if (raw.startsWith('/')) return '#' + raw;
    return '#/' + raw.replace(/^\/+/, '');
  }

  function dispatchOfflineSync(method, url, body) {
    if (!root.CNOfflineHost || typeof root.CNOfflineHost.dispatch !== 'function') {
      return { status: 500, body: { resultCode: 'error', errorCode: 'offline_host_missing' } };
    }
    try {
      const raw = root.CNOfflineHost.dispatch(method, url, body);
      return JSON.parse(raw);
    } catch (err) {
      return {
        status: 500,
        body: { resultCode: 'error', errorCode: 'dispatch_parse_error', message: String(err) },
      };
    }
  }

  function getUiTex() {
    return root.MagiaBattleUiTextures || {
      uiSpriteUrl: (f) => `/_battle/api/ui-sprite?frame=${encodeURIComponent(String(f || ''))}`,
      skillIconUrl: (id) => `/_battle/api/skill-icon?id=${encodeURIComponent(String(id || '0000'))}`,
      tipsBgUrl: () => '/_battle/api/tips-bg',
      alignIconUrl: () => '/_battle/api/ui-sprite?frame=icon_void.png',
      qusAttUrl: () => '/_battle/api/ui-sprite?frame=qus_att_void.png',
      statusIconUrl: (id) => `/_battle/api/ui-sprite?frame=icon_status_${id || 1000}.png`,
      resolveStatusIconId: () => 1001,
      getDiscTextureSpec: () => ({
        kind: 'blast_h',
        cls: 'type-blast',
        label: 'Blast',
        dir: '•',
        color: '#ff5d96',
        baseFrame: 'ui_command_11.png',
        txFrame: 'ui_command_tx_01.png',
        qusFrame: 'qus_command_blast_h.png',
      }),
      questEmblemFrame: () => 'qb_menu_top_02.png',
      renderSpriteDigitsHtml: (v) => `<span>${v}</span>`,
      renderTargetRangeGridHtml: () => '',
    };
  }

  function discMeta(discType) {
    const api = getBattleApi();
    const DT = api.DiscType || {};
    return getUiTex().getDiscTextureSpec(discType, DT);
  }

  class DesktopBattleStage {
    constructor(options) {
      this.rootEl = options.battleStageLayer;
      this.gameFrame = options.gameFrame || null;
      this.mediaRuntime = options.mediaRuntime || null;
      this.storyPlayer = options.storyPlayer || null;
      this.stageBridge = options.stageBridge || null;
      this.showToast = options.showToast || (() => {});

      this.active = false;
      this.sessionSeq = 0;
      this.mode = null; // 'quest' | 'arena' | 'prologue' | 'replay' | 'mirror'
      this.engine = null;
      this.sessionMeta = null;

      this.autoEnabled = false;
      this.speedLevel = 1; // 1 | 2 | 3
      this.isAnimating = false;
      this.isSettling = false;
      this.skillDrawerOpen = false;
      this.pauseModalOpen = false;
      this.continueModalOpen = false;
      this.resumeModalState = null;

      // Shadow presentation state keyed by unit uniqueId
      this.shadowByUid = new Map();
      this.actingUid = null;
      this.hitUids = new Set();
      this.playedStoryIds = new Set();

      // Resolved asset URLs for current wave (prevents 404 console errors)
      this.bgUrl = null;
      this.bgLayers = { far: null, near: null, ground: null };
      this.chestDropCount = 0;
      this.unitArtMap = new Map(); // "cardId:charId:miniCharId:kind" -> url | null

      // Connect drag-and-drop state
      this.connectDrag = null;
      this._suppressClickUntil = 0;
      this._lastAttackPlayerUid = 0;
      this.pendingTimers = new Set();

      // Native battle CN i18n dictionary (engine_i18n.tsv loaded lazily once per session)
      this.i18nExact = null;
      this.i18nPrefix = null;
      this.i18nLoadPromise = null;
      void this._ensureI18nLoaded();

      // Mirror scripted battle state (1005)
      this.mirrorState = null;

      // Stage 2A/2B SD Armature, VFX & Skill Director state (M5.1 + M5.2)
      const persistedCfg =
        root.MagiaDesktop && typeof root.MagiaDesktop.getBattleStageConfig === 'function'
          ? root.MagiaDesktop.getBattleStageConfig()
          : {
              battleStageMode: 'sd',
              skipMagiaInAuto: false,
              autoUseMagia: true,
              autoUseSkill: true,
              autoUseConnect: true,
            };
      this.stageMode = persistedCfg && persistedCfg.battleStageMode === 'card' ? 'card' : 'sd';
      this.skipMagiaInAuto = Boolean(persistedCfg && persistedCfg.skipMagiaInAuto);
      this.autoUseMagia = persistedCfg ? persistedCfg.autoUseMagia !== false : true;
      this.autoUseSkill = persistedCfg ? persistedCfg.autoUseSkill !== false : true;
      this.autoUseConnect = persistedCfg ? persistedCfg.autoUseConnect !== false : true;
      // Bottom 3-state Android deck mode: 'deck' | 'magia' | 'skill'
      this.deckMode = 'deck';
      this.subModalKind = null; // null | 'pause' | 'auto' | 'help' | 'skillConfirm' | 'fieldArt'
      this.unitDetailOpen = false;
      this.unitDetailUid = null;
      this.battleClock =
        root.MagiaArmatureCore && typeof root.MagiaArmatureCore.BattleClock === 'function'
          ? new root.MagiaArmatureCore.BattleClock()
          : null;
      this.vfxPlayer =
        typeof root.ProceduralBattleVfxPlayer === 'function'
          ? new root.ProceduralBattleVfxPlayer()
          : null;
      this.armatureRenderer = null;
      this.frameEventInterpreter = null;
      this.sdLoadedUids = new Set();
      this.sdFallbackUids = new Set();
      this.activeTicketPlayback = null;
      this.activeSkillDirector = null;
      this.skillMovieState = {
        active: false,
        mirrorX: false,
        queue: [],
        resolveDone: null,
        skipped: false,
      };
      this.lastVoiceNumByUid = new Map();
      this._rafId = 0;
      this._watchdogTimer = 0;
      this._lastTickMs = 0;

      this.diagnostics = {
        active: false,
        mode: null,
        stageMode: this.stageMode,
        skipMagiaInAuto: this.skipMagiaInAuto,
        questId: null,
        waveIndex: 0,
        totalWaves: 0,
        totalTurn: 0,
        playerCount: 0,
        enemyCount: 0,
        bossMultiPartCount: 0,
        autoEnabled: false,
        speedLevel: 1,
        isAnimating: false,
        lastResult: null,
        lastFailedType: null,
        lastNavigatedHash: null,
        resumeModalOpen: false,
        continueModalOpen: false,
        sessionsStarted: 0,
        ticketsPlayed: 0,
        sdLoadedCount: 0,
        sdFallbackCount: 0,
        armatureFramesRendered: 0,
        frameEventsProcessed: 0,
        vfxTriggeredCount: 0,
        magiaDirectorRuns: 0,
        doppelDirectorRuns: 0,
        skillMoviePlayedCount: 0,
        skillMovieSkipCount: 0,
        connectCutinCount: 0,
        comboBannerCount: 0,
        indicateCutinCount: 0,
        bgmDuckingActive: false,
      };

      this._buildDom();
      this._initStage2ARuntime();
      this._bindGlobalEvents();
    }

    // =========================================================================
    // DOM Scaffolding
    // =========================================================================

    _buildDom() {
      if (!this.rootEl) return;
      const tex = getUiTex();
      this.rootEl.innerHTML =
        '<div class="battle-bg-layer">' +
        '  <img id="battleBgImg" class="battle-bg-img hidden" alt="" />' +
        '  <div class="battle-bg-vignette"></div>' +
        '</div>' +
        '<header class="battle-top-bar">' +
        '  <div class="battle-top-left">' +
        `    <button id="battlePauseBtn" type="button" class="battle-ctrl-btn battle-tex-menu-btn" title="暂停菜单 / 任务 / 详情 / 自动设定 (Esc)" aria-label="MENU"><img class="battle-btn-bg" src="${tex.uiSpriteUrl('qb_menu_01.png')}" alt="MENU" draggable="false" /><span class="battle-card-only-label">暂停</span></button>` +
        '    <span id="battleTitleEl" class="battle-title">战斗舞台</span>' +
        `    <span id="battleWavePill" class="battle-pill wave battle-tex-wave"><img class="battle-plate-bg" src="${tex.uiSpriteUrl('hd_battle.png')}" alt="" draggable="false" /><span id="battleWaveVal" class="battle-plate-val">1/1</span></span>` +
        `    <span id="battleTurnPill" class="battle-pill battle-tex-turn"><img id="battleTurnBgImg" class="battle-plate-bg" src="${tex.uiSpriteUrl('hd_turn.png')}" alt="" draggable="false" /><span id="battleTurnVal" class="battle-plate-val">1</span></span>` +
        '    <span id="battleModePill" class="battle-pill mode hidden"></span>' +
        '  </div>' +
        '  <div class="battle-top-right">' +
        `    <span id="battleChestPill" class="battle-pill chest battle-tex-chest"><img class="battle-plate-bg" src="${tex.uiSpriteUrl('hd_treasure.png')}" alt="" draggable="false" /><img class="battle-chest-ico" src="${tex.uiSpriteUrl('hd_treasure_box2.png')}" alt="" draggable="false" /><span id="battleChestVal" class="battle-chest-val">0</span></span>` +
        '    <button id="battleSkipPrologueBtn" type="button" class="battle-ctrl-btn danger hidden">跳过序章战斗</button>' +
        '    <button id="battleViewToggleBtn" type="button" class="battle-ctrl-btn battle-desktop-only-btn" title="切换 SD 骨骼 / 精简卡片视图 (V)">SD 骨骼</button>' +
        '    <button id="battleSkipMagiaBtn" type="button" class="battle-ctrl-btn battle-desktop-only-btn" title="切换 Auto 模式下是否使用轻量必杀过场">Auto略必杀</button>' +
        `    <button id="battleAutoBtn" type="button" class="battle-ctrl-btn battle-tex-auto-btn" title="切换自动战斗 (A / Space)" aria-label="AUTO"><img id="battleAutoImg" class="battle-btn-bg" src="${tex.uiSpriteUrl('hd_menu_auto_off.png')}" alt="AUTO" draggable="false" /><span class="battle-card-only-label">AUTO</span></button>` +
        `    <button id="battleSpeedBtn" type="button" class="battle-ctrl-btn battle-tex-speed-btn" title="切换倍速 (S)" aria-label="倍速"><img id="battleSpeedImg" class="battle-btn-bg" src="${tex.uiSpriteUrl('rapid_button_01.png')}" alt="" draggable="false" /><span id="battleSpeedLabel" class="battle-speed-label">x1.0</span></button>` +
        '  </div>' +
        '</header>' +
        // Top-Center Selected 3-Disc Queue + Lead Disc Bonus Banner (Android `entryMngr`)
        '<div id="battleSelectedQueue" class="battle-selected-queue hidden"></div>' +
        // Top-Center Large Boss Wide HP/MP Bar (`boss_hp_bg.png`)
        '<div id="battleBossHpBar" class="battle-boss-hp-bar hidden"></div>' +
        // Right-Side Charge Counter (`UI_CHARGE_POS`) & Field Art Button (`fieldArtButton`)
        '<div id="battleChargePill" class="battle-charge-widget hidden"></div>' +
        `<button id="battleFieldArtBtn" type="button" class="battle-field-art-btn hidden" title="场地效果"><img src="${tex.uiSpriteUrl('field_art_button.png')}" alt="场地效果" draggable="false" /></button>` +
        // Subtle Official AUTO BATTLE floating ribbon
        `<div id="battleAutoBanner" class="battle-auto-banner hidden"><img class="battle-auto-banner-bg" src="${tex.uiSpriteUrl('autobattle_00.png')}" alt="" draggable="false" /><img class="battle-auto-banner-txt" src="${tex.uiSpriteUrl('autobattle_01.png')}" alt="AUTO" draggable="false" /></div>` +
        '<section id="battleSdStage" class="battle-sd-stage">' +
        '  <canvas id="battleSdCanvas" class="battle-sd-canvas" width="1024" height="576"></canvas>' +
        '  <div id="battleSdHudLayer" class="battle-sd-hud-layer"></div>' +
        '</section>' +
        '<section id="battleArenaEl" class="battle-arena">' +
        '  <div class="battle-camp-panel">' +
        '    <div class="battle-camp-header"><span class="camp-label enemy">ENEMY · 敌方九宫格</span><span id="battleEnemyCountLabel"></span></div>' +
        '    <div id="battleEnemyGrid" class="battle-grid"></div>' +
        '  </div>' +
        '  <div class="battle-camp-panel">' +
        '    <div class="battle-camp-header"><span class="camp-label player">PLAYER · 己方九宫格</span><span id="battlePlayerCountLabel"></span></div>' +
        '    <div id="battlePlayerGrid" class="battle-grid"></div>' +
        '  </div>' +
        '</section>' +
        '<section id="battleMirrorEl" class="battle-mirror-stage hidden"></section>' +
        '<svg id="battleFxSvg" class="battle-fx-svg" viewBox="0 0 1024 576"></svg>' +
        '<div id="battleIndicateLayer" class="battle-indicate-layer"></div>' +
        '<div id="battlePopupsLayer" class="battle-popups-layer"></div>' +
        '<div id="battleCutinLayer" class="battle-cutin-layer hidden"></div>' +
        '<div id="battleSkillMovieOverlay" class="battle-skill-movie-overlay hidden">' +
        '  <video id="battleSkillMovieVideo" class="battle-skill-movie-video" playsinline></video>' +
        '  <canvas id="battleSkillMovieFreeze" class="battle-skill-movie-freeze hidden" width="1024" height="576"></canvas>' +
        '  <div class="battle-skill-movie-skip-hint">点击任意处跳过必杀演出</div>' +
        '</div>' +
        '<div id="battleBannerEl" class="battle-banner hidden"></div>' +
        // Bottom 3-State Official Android Command Deck (`DECK` / `MAGIA` / `SKILL`)
        '<section id="battleBottomDeck" class="battle-bottom-deck">' +
        '  <div class="battle-deck-top-row">' +
        '    <div id="battleCardMagiaBar" class="battle-magia-bar"></div>' +
        '    <div class="battle-deck-actions">' +
        '      <span id="battleQueueIndicator" class="battle-queue-indicator">已选 0 / 3</span>' +
        '      <button id="battleUndoBtn" type="button" class="battle-ctrl-btn" title="取消上一枚行动盘 (Backspace)">撤销</button>' +
        '      <button id="battleCommitBtn" type="button" class="battle-ctrl-btn active hidden">执行回合</button>' +
        '    </div>' +
        '  </div>' +
        `  <button id="battleMagiaOrbBtn" type="button" class="battle-orb-btn battle-orb-magia" title="展开 Magia / Doppel 必杀盘 (M)"><img id="battleMagiaOrbImg" src="${tex.uiSpriteUrl('magia_disable.png')}" alt="MAGIA" draggable="false" /></button>` +
        '  <div id="battleDiscRow" class="battle-disc-row"></div>' +
        '  <div id="battleMagiaBar" class="battle-magia-strip hidden"></div>' +
        `  <button id="battleSkillDrawerBtn" type="button" class="battle-orb-btn battle-orb-skill" title="展开主动技能栏"><img id="battleSkillOrbImg" src="${tex.uiSpriteUrl('skill_b01.png')}" alt="SKILL" draggable="false" /><span class="battle-card-only-label">主动技能</span></button>` +
        '</section>' +
        // Bottom-Anchored Official Android Skill Strip (`faceMngr`, replaces blocking center box)
        '<div id="battleSkillDrawer" class="battle-skill-drawer hidden">' +
        '  <div class="battle-skill-drawer-head">' +
        '    <span>主动技能（点击技能图标查看详情或发动）</span>' +
        '    <button id="battleSkillDrawerCloseBtn" type="button" class="battle-ctrl-btn">返回行动盘</button>' +
        '  </div>' +
        '  <div id="battleSkillDrawerBody" class="battle-skill-drawer-body"></div>' +
        '</div>' +
        // Fullscreen Official Unit Detail Screen (`qus_*`)
        '<div id="battleUnitDetailOverlay" class="battle-unit-detail-overlay hidden"></div>' +
        '<div id="battleTooltip" class="battle-tooltip hidden"></div>' +
        '<div id="battleModalBackdrop" class="battle-modal-backdrop hidden"></div>' +
        '<div id="battleTipsOverlay" class="battle-tips-overlay hidden"></div>';

      this.els = {
        bgImg: this.rootEl.querySelector('#battleBgImg'),
        title: this.rootEl.querySelector('#battleTitleEl'),
        wavePill: this.rootEl.querySelector('#battleWavePill'),
        waveVal: this.rootEl.querySelector('#battleWaveVal'),
        turnPill: this.rootEl.querySelector('#battleTurnPill'),
        turnBgImg: this.rootEl.querySelector('#battleTurnBgImg'),
        turnVal: this.rootEl.querySelector('#battleTurnVal'),
        chargePill: this.rootEl.querySelector('#battleChargePill'),
        chestPill: this.rootEl.querySelector('#battleChestPill'),
        chestVal: this.rootEl.querySelector('#battleChestVal'),
        modePill: this.rootEl.querySelector('#battleModePill'),
        selectedQueue: this.rootEl.querySelector('#battleSelectedQueue'),
        bossHpBar: this.rootEl.querySelector('#battleBossHpBar'),
        fieldArtBtn: this.rootEl.querySelector('#battleFieldArtBtn'),
        autoBanner: this.rootEl.querySelector('#battleAutoBanner'),
        skipPrologueBtn: this.rootEl.querySelector('#battleSkipPrologueBtn'),
        viewToggleBtn: this.rootEl.querySelector('#battleViewToggleBtn'),
        skipMagiaBtn: this.rootEl.querySelector('#battleSkipMagiaBtn'),
        skillDrawerBtn: this.rootEl.querySelector('#battleSkillDrawerBtn'),
        skillOrbImg: this.rootEl.querySelector('#battleSkillOrbImg'),
        magiaOrbBtn: this.rootEl.querySelector('#battleMagiaOrbBtn'),
        magiaOrbImg: this.rootEl.querySelector('#battleMagiaOrbImg'),
        autoBtn: this.rootEl.querySelector('#battleAutoBtn'),
        autoImg: this.rootEl.querySelector('#battleAutoImg'),
        speedBtn: this.rootEl.querySelector('#battleSpeedBtn'),
        speedImg: this.rootEl.querySelector('#battleSpeedImg'),
        speedLabel: this.rootEl.querySelector('#battleSpeedLabel'),
        pauseBtn: this.rootEl.querySelector('#battlePauseBtn'),
        sdStage: this.rootEl.querySelector('#battleSdStage'),
        sdCanvas: this.rootEl.querySelector('#battleSdCanvas'),
        sdHudLayer: this.rootEl.querySelector('#battleSdHudLayer'),
        arena: this.rootEl.querySelector('#battleArenaEl'),
        enemyGrid: this.rootEl.querySelector('#battleEnemyGrid'),
        playerGrid: this.rootEl.querySelector('#battlePlayerGrid'),
        enemyCountLabel: this.rootEl.querySelector('#battleEnemyCountLabel'),
        playerCountLabel: this.rootEl.querySelector('#battlePlayerCountLabel'),
        mirrorEl: this.rootEl.querySelector('#battleMirrorEl'),
        fxSvg: this.rootEl.querySelector('#battleFxSvg'),
        indicateLayer: this.rootEl.querySelector('#battleIndicateLayer'),
        popupsLayer: this.rootEl.querySelector('#battlePopupsLayer'),
        cutinLayer: this.rootEl.querySelector('#battleCutinLayer'),
        skillMovieOverlay: this.rootEl.querySelector('#battleSkillMovieOverlay'),
        skillMovieVideo: this.rootEl.querySelector('#battleSkillMovieVideo'),
        skillMovieFreeze: this.rootEl.querySelector('#battleSkillMovieFreeze'),
        banner: this.rootEl.querySelector('#battleBannerEl'),
        bottomDeck: this.rootEl.querySelector('#battleBottomDeck'),
        magiaBar: this.rootEl.querySelector('#battleMagiaBar'),
        cardMagiaBar: this.rootEl.querySelector('#battleCardMagiaBar'),
        queueIndicator: this.rootEl.querySelector('#battleQueueIndicator'),
        undoBtn: this.rootEl.querySelector('#battleUndoBtn'),
        commitBtn: this.rootEl.querySelector('#battleCommitBtn'),
        discRow: this.rootEl.querySelector('#battleDiscRow'),
        skillDrawer: this.rootEl.querySelector('#battleSkillDrawer'),
        skillDrawerCloseBtn: this.rootEl.querySelector('#battleSkillDrawerCloseBtn'),
        skillDrawerBody: this.rootEl.querySelector('#battleSkillDrawerBody'),
        unitDetailOverlay: this.rootEl.querySelector('#battleUnitDetailOverlay'),
        tooltip: this.rootEl.querySelector('#battleTooltip'),
        modalBackdrop: this.rootEl.querySelector('#battleModalBackdrop'),
        tipsOverlay: this.rootEl.querySelector('#battleTipsOverlay'),
      };

      this.els.autoBtn.addEventListener('click', () => this.toggleAuto());
      this.els.speedBtn.addEventListener('click', () => this.cycleSpeed());
      this.els.pauseBtn.addEventListener('click', () => this.togglePauseModal());
      this.els.viewToggleBtn.addEventListener('click', () => this.toggleStageMode());
      if (this.els.skipMagiaBtn) {
        this.els.skipMagiaBtn.addEventListener('click', () => this.toggleSkipMagiaInAuto());
      }
      if (this.els.magiaOrbBtn) {
        this.els.magiaOrbBtn.addEventListener('click', () => this.toggleMagiaDeckMode());
      }
      if (this.els.fieldArtBtn) {
        this.els.fieldArtBtn.addEventListener('click', () => this.openFieldArtModal());
      }
      if (this.els.skillMovieOverlay) {
        this.els.skillMovieOverlay.addEventListener('pointerup', (e) => {
          e.stopPropagation();
          this.skipActiveSkillPresentation();
        });
      }
      if (this.rootEl) {
        this.rootEl.addEventListener('pointerup', () => {
          if (!this.pauseModalOpen && !this.unitDetailOpen && this.activeSkillDirector?.allowTapSkip) {
            this.skipActiveSkillPresentation();
          }
        });
      }
      if (this.els.cutinLayer) {
        this.els.cutinLayer.addEventListener('pointerup', (e) => {
          if (this.activeSkillDirector) {
            e.stopPropagation();
            this.skipActiveSkillPresentation();
          }
        });
      }
      if (this.els.sdStage) {
        this.els.sdStage.addEventListener('pointerup', () => {
          if (!this.pauseModalOpen && !this.unitDetailOpen && this.activeSkillDirector?.allowTapSkip) {
            this.skipActiveSkillPresentation();
          }
        });
      }
      this.els.skillDrawerBtn.addEventListener('click', () => this.toggleSkillDrawer());
      this.els.skillDrawerCloseBtn.addEventListener('click', () => this.closeSkillDrawer());
      this.els.undoBtn.addEventListener('click', () => this.cancelLastDisc());
      this.els.commitBtn.addEventListener('click', () => void this._commitManualTurn());
      this.els.skipPrologueBtn.addEventListener('click', () => this.skipPrologueBattle());

      // Right-click on disc row or selected queue cancels last selected disc
      this.els.discRow.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        this.cancelLastDisc();
      });
      if (this.els.selectedQueue) {
        this.els.selectedQueue.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          this.cancelLastDisc();
        });
      }

      // Keep hidden actions out of keyboard focus as well as hit testing.
      // Unit details can be opened over the pause menu and must return to it.
      const overlayLayers = [this.els.tipsOverlay, this.els.unitDetailOverlay, this.els.modalBackdrop];
      const syncInputLayer = () => {
        const top = overlayLayers.find((layer) => !layer.classList.contains('hidden'));
        if (top) {
          this._cancelConnectDrag();
          this._hideTooltip();
        }
        for (const child of this.rootEl.children) {
          if (child instanceof HTMLElement) child.inert = Boolean(top && child !== top);
        }
      };
      const observer = new MutationObserver(syncInputLayer);
      for (const layer of overlayLayers) observer.observe(layer, { attributeFilter: ['class'] });

      // Keep battle stage clicks physically isolated from underlying #gameFrame
      this.rootEl.addEventListener('pointerdown', (e) => e.stopPropagation());
      this.rootEl.addEventListener('pointerup', (e) => e.stopPropagation());
    }

    _bindGlobalEvents() {
      // The stage isolates pointer events from the web game. Observe releases
      // in capture phase, including releases outside the logical stage.
      window.addEventListener('pointermove', (e) => {
        if (this.connectDrag?.pointerId === e.pointerId) this._updateConnectDrag(e);
      }, true);
      window.addEventListener('pointerup', (e) => {
        if (this.connectDrag?.pointerId === e.pointerId) this._finishConnectDrag(e);
      }, true);
      const cancelDrag = (e) => {
        if (this.connectDrag?.pointerId === e.pointerId) this._cancelConnectDrag();
      };
      window.addEventListener('pointercancel', cancelDrag, true);
      window.addEventListener('lostpointercapture', cancelDrag, true);
      window.addEventListener('blur', () => this._cancelConnectDrag());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this._cancelConnectDrag();
      });

      // Battle keyboard shortcuts (only active when battle stage is on top & no story/input active)
      window.addEventListener('keydown', (e) => {
        if (!this.active) return;
        if (this.storyPlayer && this.storyPlayer.active) return;
        const activeTag = document.activeElement && document.activeElement.tagName;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
        if (this.continueModalOpen || this.resumeModalState) return;

        if (e.key === 'Escape') {
          e.preventDefault();
          if (this.connectDrag) {
            this._cancelConnectDrag();
          } else if (this.unitDetailOpen) {
            this.closeUnitDetail();
          } else if (this.subModalKind === 'auto' || this.subModalKind === 'help') {
            this.openPauseModal();
          } else if (this.subModalKind === 'skillConfirm' || this.subModalKind === 'fieldArt') {
            this._closeSubModal();
          } else if (this.pauseModalOpen) {
            this.closePauseModal();
          } else if (this.skillDrawerOpen || this.deckMode !== 'deck') {
            this.setDeckMode('deck');
          } else {
            this.togglePauseModal();
          }
          return;
        }
        if (this.pauseModalOpen || this.unitDetailOpen || this.subModalKind || this.connectDrag || this.isSettling) return;
        if (this.mode === 'mirror') return;

        if (e.key === 'm' || e.key === 'M') {
          e.preventDefault();
          this.toggleMagiaDeckMode();
          return;
        }

        if (e.key === 'a' || e.key === 'A' || e.key === ' ') {
          e.preventDefault();
          this.toggleAuto();
          return;
        }
        if (e.key === 's' || e.key === 'S') {
          e.preventDefault();
          this.cycleSpeed();
          return;
        }
        if (e.key === 'v' || e.key === 'V') {
          e.preventDefault();
          this.toggleStageMode();
          return;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          this.cancelLastDisc();
          return;
        }
        if (/^[1-5]$/.test(e.key)) {
          e.preventDefault();
          const idx = Number(e.key) - 1;
          this.selectDiscByIndex(idx);
        }
      });
    }

    // =========================================================================
    // Stage 2A Runtime: BattleClock, ArmatureRenderer, FrameEventInterpreter & SD/Card Mode
    // =========================================================================

    _initStage2ARuntime() {
      const core = root.MagiaArmatureCore;
      if (typeof root.BattleArmatureRenderer === 'function' && this.els && this.els.sdCanvas) {
        this.armatureRenderer = new root.BattleArmatureRenderer({
          canvas: this.els.sdCanvas,
          vfxPlayer: this.vfxPlayer,
          onFrameEvent: (evt, av, boneName, frameIndex) => {
            this._handleArmatureFrameEvent(evt, av, boneName, frameIndex);
          },
        });
      }
      if (core && typeof core.FrameEventInterpreter === 'function') {
        this.frameEventInterpreter = new core.FrameEventInterpreter({
          onSe: (cmd) => {
            if (cmd.seId && KNOWN_BATTLE_SE_SET.has(cmd.seId)) {
              this._playSeSafe(String(cmd.seId));
            }
          },
          onBgm: (cmd) => {
            if (
              cmd.name &&
              this.mediaRuntime &&
              typeof this.mediaRuntime.playBgm === 'function' &&
              root.MagiaDesktop &&
              root.MagiaDesktop.assetExists([`resource/sound_native/bgm/${cmd.name}.hca`])
            ) {
              void this.mediaRuntime.playBgm(cmd.name);
            }
          },
          onJingle: (cmd) => {
            if (
              cmd.name &&
              this.mediaRuntime &&
              typeof this.mediaRuntime.playJingle === 'function' &&
              root.MagiaDesktop &&
              root.MagiaDesktop.assetExists([`resource/sound_native/jingle/${cmd.name}.hca`])
            ) {
              void this.mediaRuntime.playJingle(cmd.name);
            }
          },
          onSurround: (cmd) => {
            if (
              cmd.name &&
              this.mediaRuntime &&
              typeof this.mediaRuntime.playSurround === 'function' &&
              root.MagiaDesktop &&
              root.MagiaDesktop.assetExists([
                `resource/sound_native/surround/${cmd.name}.hca`,
                `resource/sound_native/surround/${cmd.name}_hca.hca`,
              ])
            ) {
              void this.mediaRuntime.playSurround(cmd.name, false);
            }
          },
          onVoice: (cmd, ctx) => {
            const av = ctx && ctx.avatar;
            if (!cmd.voiceId || !this.mediaRuntime || typeof this.mediaRuntime.playVoice !== 'function') return;
            const unit = av ? this._findUnitByUniqueId(av.uniqueId) : this.activeSkillDirector && this.activeSkillDirector.unit;
            const charId = cmd.voiceCharId || (unit && unit.charId) || 0;
            if (!charId) return;
            const pad = String(cmd.voiceId).padStart(2, '0');
            const vName = `vo_char_${charId}_00_${pad}`;
            if (root.MagiaDesktop && root.MagiaDesktop.hasVoice && root.MagiaDesktop.hasVoice(vName)) {
              void this.mediaRuntime.playVoice(vName);
            }
          },
          onCutIn: (cmd, ctx) => {
            const dir = this.activeSkillDirector;
            const av = ctx && ctx.avatar;
            const unit = (dir && dir.unit) || (av && this._findUnitByUniqueId(av.uniqueId));
            this._showSkillCutin(
              unit,
              (dir && dir.skillName) || '',
              (dir && dir.kind) || 'm',
              cmd.cutInType || cmd.name || 'default'
            );
            this._playSeSafe(BATTLE_SE_BY_INDEX[70]);
          },
          onNameAnime: () => {
            const dir = this.activeSkillDirector;
            if (!dir) return;
            this._showSkillNameBanner(dir.unit, dir.skillName, dir.kind);
            if (dir.skillAsset && this.armatureRenderer) {
              const nameClip = dir.side === 'l' ? 'name_l' : 'name_r';
              if (dir.skillAsset.armature.movements.has(nameClip)) {
                this.armatureRenderer.playSkillOverlay(dir.skillAsset, nameClip, {
                  zOrder: 240,
                  sourceAvatar: dir.actorAv,
                  loop: false,
                });
              }
            }
          },
          onPlayMovie: () => {
            this._handleSkillPlayMovieEvent();
          },
          onStopMovie: () => {
            this._handleSkillStopMovieEvent();
          },
          onShake: (cmd) => {
            if (this.armatureRenderer) {
              this.armatureRenderer.triggerShake(cmd.cmd, cmd.frames || 10, cmd.amplitude || 18);
            }
          },
          onFade: (cmd) => {
            if (this.armatureRenderer && cmd.color) {
              this.armatureRenderer.triggerFade(
                cmd.color.r,
                cmd.color.g,
                cmd.color.b,
                cmd.fadeDirection || 'out',
                cmd.frames || 15,
                cmd.fadeOpacity || 75
              );
            }
          },
          onSlow: (cmd) => {
            if (this.battleClock) {
              this.battleClock.pushSlow(cmd.frames || 20, cmd.percent || 50);
            }
          },
          onSlowCancel: () => {
            if (this.battleClock) {
              this.battleClock.cancelSlow();
            }
          },
          onZoom: (cmd, ctx) => {
            if (!this.armatureRenderer) return;
            const dur = Math.max(0.08, cmd.durationSec || 0.25);
            if (cmd.cmd === 'zoomSelfCancel' || cmd.cmd === 'zoomUnitCancel') {
              this.armatureRenderer.resetCamera(dur, cmd.easeOff);
              return;
            }
            const scale = Math.max(0.85, Math.min(1.65, (cmd.scalePct || 135) / 100));
            const av = ctx && ctx.avatar;
            if (cmd.cmd === 'zoomSelf' && av) {
              this.armatureRenderer.moveCamera(av.worldX * 0.45, av.worldY * 0.45, scale, dur, cmd.easeOff);
            } else if (cmd.cmd === 'zoomTarget') {
              const targetPos = this._resolvePrimaryHitWorldPos();
              if (targetPos) {
                this.armatureRenderer.moveCamera(targetPos.x * 0.45, targetPos.y * 0.45, scale, dur, cmd.easeOff);
              }
            } else if (av) {
              this.armatureRenderer.moveCamera(av.worldX * 0.35, av.worldY * 0.35, scale, dur, cmd.easeOff);
            }
          },
          onCameraShift: (cmd) => {
            if (!this.armatureRenderer) return;
            const dur = Math.max(0.08, cmd.durationSec || 0.25);
            const dir = cmd.direction === 1 ? 1 : -1;
            const mult = Math.min(4, Math.max(1, cmd.multiplier || 1));
            if (cmd.cmd === 'pan') {
              this.armatureRenderer.shiftCamera(dir * 28 * mult, 0, dur);
            } else {
              this.armatureRenderer.shiftCamera(0, dir * 18 * mult, dur);
            }
          },
          onMoveTarget: (cmd, ctx) => {
            const av = ctx && ctx.avatar;
            if (!av || !this.armatureRenderer) return;
            const targetPos = this._resolvePrimaryHitWorldPos();
            if (!targetPos) return;
            const offsetX = av.side === 'player' ? 112 : -112;
            const dist = Math.abs(av.worldX - (targetPos.x + offsetX));
            const dur = Math.max(0.12, 0.33 * (dist / 640));
            this.armatureRenderer.moveAvatarTo(av.id, targetPos.x + offsetX, targetPos.y, dur, cmd.jump ? 150 : 0);
          },
          onJumpHome: (_cmd, ctx) => {
            const av = ctx && ctx.avatar;
            if (av && this.armatureRenderer) {
              this.armatureRenderer.returnAvatarHome(av.id, true);
            }
          },
          onVanish: (_cmd, ctx) => {
            const av = ctx && ctx.avatar;
            if (av) av.vanished = true;
          },
          onSilhouette: (cmd) => {
            if (!this.armatureRenderer) return;
            for (const av of this.armatureRenderer.avatars.values()) {
              av.silhouette = !cmd.off;
            }
          },
          onFreeze: (cmd) => {
            if (this.armatureRenderer) {
              this.armatureRenderer.frozenField = !cmd.off;
            }
          },
          onChangeBg: (cmd) => {
            if (!this.engine || !this.els || !this.els.bgImg) return;
            const wave = this.engine.model.waves[this.engine.model.currentWaveIndex];
            const list = wave && Array.isArray(wave.fieldList) ? wave.fieldList : [];
            const slot = Number(cmd.bgSlot) || 0;
            const bgId = list[slot] || (wave && wave.field);
            if (bgId) {
              this.els.bgImg.src = `/_battle/api/bg?name=${encodeURIComponent(String(bgId))}`;
              this.els.bgImg.classList.remove('hidden');
            }
          },
          onVfx: (cmd, ctx) => {
            const av = ctx && ctx.avatar;
            if (!this.vfxPlayer || !av) return;
            if (cmd.vfxAction === 'stop' || cmd.vfxAction === 'finish') {
              this.vfxPlayer.stopVfx(av, cmd.vfxKeyframe);
            } else if (cmd.vfxKeyframe) {
              this.vfxPlayer.playKeyframe(av, cmd.vfxKeyframe, av.align);
            }
          },
          onPlayUnit: (cmd, ctx) => {
            this._handleSpatialPlayEvent(cmd, ctx, false);
          },
          onPlayField: (cmd, ctx) => {
            this._handleSpatialPlayEvent(cmd, ctx, true);
          },
          onAttack: (cmd, ctx) => {
            this._handleAttackFrameEvent(cmd, ctx);
          },
        });
      }
      this._applyStageModeUi();
    }

    _handleArmatureFrameEvent(rawEvt, avatar, boneName, frameIndex) {
      if (!this.frameEventInterpreter || !rawEvt) return;
      this.frameEventInterpreter.dispatch(rawEvt, {
        actorUniqueId: avatar ? avatar.uniqueId : 0,
        avatar,
        boneName,
        frameIndex,
      });
      this.diagnostics.frameEventsProcessed = this.frameEventInterpreter.processedCount;
      if (this.vfxPlayer) {
        this.diagnostics.vfxTriggeredCount = this.vfxPlayer.triggeredCount;
      }
    }

    _handleSpatialPlayEvent(cmd, ctx, isField) {
      const av = ctx && ctx.avatar;
      const core = root.MagiaArmatureCore;
      if (!av || !core) return;
      const targetSide = av.side === 'player' ? 'enemy' : 'player';
      const pb = this.activeTicketPlayback;
      const points = [];

      if (pb && Array.isArray(pb.hits) && pb.hits.length > 0) {
        const matched = this._filterHitsBySpatial(pb.hits, cmd.spatialMode || 'a', cmd.spatialIndex || 0);
        const list = matched.length > 0 ? matched : pb.hits;
        for (const hit of list) {
          const tAv = this.armatureRenderer && this.armatureRenderer.getAvatar(hit.targetUniqueId);
          if (tAv) {
            points.push({ x: tAv.worldX, y: tAv.worldY });
          } else if (hit.targetPos >= 1 && hit.targetPos <= 9) {
            const gp = core.getGridWorldPos(targetSide, hit.targetPos);
            points.push({ x: gp.worldX, y: gp.worldY });
          }
        }
      }
      if (points.length === 0) {
        const gp = core.getGridWorldPos(targetSide, 5);
        points.push({ x: gp.worldX, y: gp.worldY });
      }

      const seen = new Set();
      for (const pt of points) {
        const k = `${Math.round(pt.x)}:${Math.round(pt.y)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const spawned =
          cmd.clip && this.armatureRenderer
            ? this.armatureRenderer.spawnSubClip(av.id, cmd.clip, pt.x, pt.y, {
                zOrder: cmd.zOrder || (isField ? 20000000 : 30050),
              })
            : false;
        if (!spawned && this.vfxPlayer) {
          this.vfxPlayer.playNamedVfx(cmd.clip || cmd.raw, pt.x, -pt.y - 45, 'front', av.align);
        }
      }
    }

    _filterHitsBySpatial(hits, mode, idx) {
      const core = root.MagiaArmatureCore;
      if (!core || !Array.isArray(hits) || hits.length === 0) return [];
      const m = String(mode || 'all').toLowerCase();
      if (m === 'all' || m === 'a') return hits;
      if (m === 'n') {
        const item = hits[idx];
        return item ? [item] : [];
      }
      if (m === 'f') {
        const targetGx = idx % 3;
        const targetGy = Math.floor(idx / 3);
        return hits.filter((h) => {
          const g = core.posToGridXY(h.targetPos || 5);
          return g.gx === targetGx && g.gy === targetGy;
        });
      }
      if (m === 'h' || m === 'hb') {
        return hits.filter((h) => core.posToGridXY(h.targetPos || 5).gy === idx);
      }
      if (m === 'v' || m === 'vb') {
        return hits.filter((h) => core.posToGridXY(h.targetPos || 5).gx === idx);
      }
      if (m === 's' || m === 'b') {
        return hits.filter((h) => {
          const g = core.posToGridXY(h.targetPos || 5);
          return m === 's' ? g.gx + g.gy === idx : g.gx - g.gy + 2 === idx;
        });
      }
      if (m === 'w' || m === 'r') {
        const primary = hits[0];
        if (!primary) return [];
        if (idx === 0) return [primary];
        const pCoord = core.posToGridXY(primary.targetPos || 5);
        if (m === 'w') {
          const ring = idx <= 1 ? core.GRID_RANGE_BIAS_TABLE_1 : core.GRID_RANGE_BIAS_TABLE_2;
          return hits.filter((h) => {
            const g = core.posToGridXY(h.targetPos || 5);
            return ring.some(([dx, dy]) => pCoord.gx + dx === g.gx && pCoord.gy + dy === g.gy);
          });
        }
        const table = idx <= 8 ? core.GRID_RANGE_BIAS_TABLE_1 : core.GRID_RANGE_BIAS_TABLE_2;
        const entry = table[idx <= 8 ? idx - 1 : idx - 9];
        if (!entry) return [];
        return hits.filter((h) => {
          const g = core.posToGridXY(h.targetPos || 5);
          return pCoord.gx + entry[0] === g.gx && pCoord.gy + entry[1] === g.gy;
        });
      }
      return hits;
    }

    _handleAttackFrameEvent(cmd, ctx) {
      const pb = this.activeTicketPlayback;
      if (!pb || !Array.isArray(pb.hits) || pb.hits.length === 0) return;

      const mode = cmd.attackMode || 'all';
      let matched = this._filterHitsBySpatial(pb.hits, mode, cmd.index || 0);
      // Graceful fallback when enemy stands in a different column/row than the clip's spatial index
      if (matched.length === 0 && mode !== 'all') {
        const remaining = pb.hits.filter((_, i) => !pb.emittedHitIndices.has(i));
        if (remaining.length > 0) {
          matched = [remaining[0]];
        }
      }
      if (matched.length === 0) return;

      const av = ctx && ctx.avatar;
      const hitRate = Math.max(0.1, Math.min(1.0, (cmd.hitRatePct || 100) / 100));

      for (const hit of matched) {
        const hitIdx = pb.hits.indexOf(hit);
        const alreadyFull = pb.emittedHitIndices.has(hitIdx);
        const targetUid = hit.targetUniqueId;
        if (targetUid <= 0) continue;

        this.hitUids.add(targetUid);
        const tAv = this.armatureRenderer && this.armatureRenderer.getAvatar(targetUid);
        if (tAv && !tAv.dead) {
          if (!hit.isHeal && !hit.isMiss && !hit.isEvade && cmd.daOn !== false) {
            this.armatureRenderer.playClip(tAv.id, 'damage', {
              loop: false,
              onComplete: () => this._restoreAvatarIdle(tAv.uniqueId),
            });
          } else if (hit.isHeal) {
            this.armatureRenderer.playClip(tAv.id, 'reaction', {
              loop: false,
              onComplete: () => this._restoreAvatarIdle(tAv.uniqueId),
            });
          }
          if (this.vfxPlayer && cmd.efOn !== false) {
            this.vfxPlayer.playNamedVfx(
              hit.isHeal ? 'resurrect' : 'hit',
              tAv.worldX,
              -tAv.worldY - 52,
              'front',
              av ? av.align : tAv.align
            );
          }
        }

        // Incremental segmented shadow HP update (always clamped to authoritative gaugeHp)
        if (!alreadyFull) {
          const curShadow = this.shadowByUid.get(targetUid);
          if (curShadow && !hit.isMiss && !hit.isEvade && hit.damage > 0) {
            const prevApplied = pb.appliedDamageByHitIdx.get(hitIdx) || 0;
            const segAmt = Math.min(
              hit.damage - prevApplied,
              Math.max(1, Math.round(hit.damage * hitRate))
            );
            const totalApplied = prevApplied + segAmt;
            pb.appliedDamageByHitIdx.set(hitIdx, totalApplied);

            const nextHp = hit.isHeal
              ? Math.min(curShadow.maxHp, curShadow.hp + segAmt)
              : Math.max(hit.gaugeHp, curShadow.hp - segAmt);
            this.shadowByUid.set(targetUid, Object.assign({}, curShadow, { hp: nextHp }));
            if (totalApplied >= hit.damage) {
              pb.emittedHitIndices.add(hitIdx);
              this._emitHitPopups(hit);
            } else {
              this._spawnUnitPopup(
                targetUid,
                hit.isHeal ? `+${formatNum(segAmt)}` : `-${formatNum(segAmt)}`,
                hit.isHeal ? 'heal' : hit.isCritical ? 'crit' : 'dmg'
              );
            }
          } else {
            pb.emittedHitIndices.add(hitIdx);
            this._emitHitPopups(hit);
          }
        }
      }

      this._renderBattlefield();
    }

    _resolvePrimaryHitWorldPos() {
      const pb = this.activeTicketPlayback;
      if (pb && Array.isArray(pb.hits) && pb.hits.length > 0) {
        const uid = pb.hits[0].targetUniqueId;
        const tAv = this.armatureRenderer && this.armatureRenderer.getAvatar(uid);
        if (tAv) return { x: tAv.worldX, y: tAv.worldY };
      }
      return null;
    }

    _findUnitByUniqueId(uniqueId) {
      if (!this.engine) return null;
      return (
        this.engine.model.playerCamp.getUnitById(uniqueId) ||
        this.engine.model.enemyCamp.getUnitById(uniqueId) ||
        null
      );
    }

    _startStageLoop() {
      if (this._rafId || this._watchdogTimer) return;
      this._lastTickMs = performance.now();
      const onRaf = (now) => {
        if (!this.active) {
          this._rafId = 0;
          return;
        }
        this._tickStage2A(now);
        this._rafId = window.requestAnimationFrame(onRaf);
      };
      this._rafId = window.requestAnimationFrame(onRaf);
      // Hidden-window wall-clock protection so headless/background smoke never stalls
      this._watchdogTimer = window.setInterval(() => {
        if (!this.active) {
          this._stopStageLoop();
          return;
        }
        const now = performance.now();
        if (now - this._lastTickMs >= 28) {
          this._tickStage2A(now);
        }
      }, 33);
    }

    _stopStageLoop() {
      if (this._rafId) {
        window.cancelAnimationFrame(this._rafId);
        this._rafId = 0;
      }
      if (this._watchdogTimer) {
        window.clearInterval(this._watchdogTimer);
        this._watchdogTimer = 0;
      }
    }

    _tickStage2A(nowMs) {
      const rawDt = Math.max(0, (nowMs - this._lastTickMs) / 1000);
      this._lastTickMs = nowMs;
      if (!this.armatureRenderer || !this.active || !this.engine) return;

      const scaledDt = this.battleClock ? this.battleClock.step(rawDt) : Math.min(rawDt, 0.1) * this.speedLevel;
      if (scaledDt > 0) {
        this.armatureRenderer.update(scaledDt);
      }
      if (this.stageMode === 'sd') {
        this.armatureRenderer.render();
        this.diagnostics.armatureFramesRendered = this.armatureRenderer.framesRendered;
      }
      if (this.frameEventInterpreter) {
        this.diagnostics.frameEventsProcessed = this.frameEventInterpreter.processedCount;
      }
      if (this.vfxPlayer) {
        this.diagnostics.vfxTriggeredCount = this.vfxPlayer.triggeredCount;
      }
    }

    setStageMode(mode, persist = true) {
      const next = mode === 'card' ? 'card' : 'sd';
      this._cancelConnectDrag();
      this.stageMode = next;
      this.diagnostics.stageMode = next;
      if (persist && root.MagiaDesktop && typeof root.MagiaDesktop.setBattleStageConfig === 'function') {
        root.MagiaDesktop.setBattleStageConfig({ battleStageMode: next });
      }
      this._applyStageModeUi();
      if (this.active && this.engine && this.mode !== 'mirror') {
        if (next === 'card' && this.deckMode === 'magia') this.deckMode = 'deck';
        this._renderAll();
        if (this.stageMode === 'sd' && this.armatureRenderer) {
          this.armatureRenderer.render();
          this.diagnostics.armatureFramesRendered = this.armatureRenderer.framesRendered;
        }
      }
      return next;
    }

    toggleStageMode() {
      return this.setStageMode(this.stageMode === 'sd' ? 'card' : 'sd', true);
    }

    setSkipMagiaInAuto(enabled, persist = true) {
      const next = Boolean(enabled);
      this.skipMagiaInAuto = next;
      this.diagnostics.skipMagiaInAuto = next;
      if (persist && root.MagiaDesktop && typeof root.MagiaDesktop.setBattleStageConfig === 'function') {
        root.MagiaDesktop.setBattleStageConfig({ skipMagiaInAuto: next });
      }
      this._applyStageModeUi();
      return next;
    }

    updateAutoSettings(patch, persist = true) {
      if (!patch || typeof patch !== 'object') return;
      if (typeof patch.skipMagiaInAuto === 'boolean') {
        this.skipMagiaInAuto = patch.skipMagiaInAuto;
        this.diagnostics.skipMagiaInAuto = patch.skipMagiaInAuto;
      }
      if (typeof patch.autoUseMagia === 'boolean') this.autoUseMagia = patch.autoUseMagia;
      if (typeof patch.autoUseSkill === 'boolean') this.autoUseSkill = patch.autoUseSkill;
      if (typeof patch.autoUseConnect === 'boolean') this.autoUseConnect = patch.autoUseConnect;
      if (persist && root.MagiaDesktop && typeof root.MagiaDesktop.setBattleStageConfig === 'function') {
        root.MagiaDesktop.setBattleStageConfig({
          skipMagiaInAuto: this.skipMagiaInAuto,
          autoUseMagia: this.autoUseMagia,
          autoUseSkill: this.autoUseSkill,
          autoUseConnect: this.autoUseConnect,
        });
      }
      this._applyStageModeUi();
    }

    toggleSkipMagiaInAuto() {
      return this.setSkipMagiaInAuto(!this.skipMagiaInAuto, true);
    }

    setDeckMode(mode) {
      const next = mode === 'magia' || mode === 'skill' ? mode : 'deck';
      if (next !== 'deck' && !this._canChooseAction()) return;
      this._cancelConnectDrag();
      this.deckMode = next;
      this.skillDrawerOpen = next === 'skill';
      this._syncDeckModeUi();
      if (next === 'skill') {
        this._renderSkillDrawer();
      } else if (next === 'magia') {
        this._renderMagiaBar();
      } else {
        this._renderDiscHand();
      }
    }

    toggleMagiaDeckMode() {
      if (!this.engine || this.isAnimating) return;
      if (this.deckMode === 'magia') {
        this._playSeSafe('1003');
        this.setDeckMode('deck');
        return;
      }
      if (!this._hasAnyReadyMagia()) {
        this._playSeSafe('1003');
        return;
      }
      this._playSeSafe('1002');
      this.setDeckMode('magia');
    }

    _hasAnyReadyMagia() {
      if (!this.engine) return false;
      const consumeDoppelMp = this.engine.model.consumeDoppelMp || 1500;
      for (const u of this.engine.model.playerCamp.getBodyUnits()) {
        if (!u.isDead && (u.canCastDoppel(consumeDoppelMp) || u.canCastMagia())) return true;
      }
      return false;
    }

    _hasAnyReadyActiveSkill() {
      if (!this.engine) return false;
      for (const u of this.engine.model.playerCamp.getBodyUnits()) {
        if (u.isDead) continue;
        const actives = u.getActiveMemorias();
        for (let i = 0; i < actives.length; i++) {
          if (u.canCastActiveSkill(i)) return true;
        }
      }
      return false;
    }

    _syncDeckModeUi() {
      if (!this.els) return;
      const tex = getUiTex();
      const mode = this.deckMode || 'deck';
      const isSd = this.stageMode === 'sd';
      const anyMagia = this._hasAnyReadyMagia();
      const anySkill = this._hasAnyReadyActiveSkill();

      if (this.els.bottomDeck) {
        this.els.bottomDeck.dataset.deckMode = mode;
      }
      if (this.els.discRow) {
        this.els.discRow.classList.toggle('hidden', isSd && mode !== 'deck');
      }
      if (this.els.magiaBar) {
        this.els.magiaBar.classList.toggle('hidden', !(isSd && mode === 'magia'));
      }
      if (this.els.skillDrawer) {
        this.els.skillDrawer.classList.toggle('hidden', mode !== 'skill');
      }
      if (this.els.magiaOrbBtn && this.els.magiaOrbImg) {
        const hideMagiaOrb = mode === 'skill';
        this.els.magiaOrbBtn.classList.toggle('hidden', hideMagiaOrb);
        this.els.magiaOrbBtn.classList.toggle('is-ready', mode === 'deck' && anyMagia);
        this.els.magiaOrbBtn.classList.toggle('is-back', mode === 'magia');
        const frame =
          mode === 'magia'
            ? 'magia_b_back.png'
            : anyMagia
              ? 'magia_b.png'
              : 'magia_disable.png';
        this.els.magiaOrbImg.src = tex.uiSpriteUrl(frame);
      }
      if (this.els.skillDrawerBtn && this.els.skillOrbImg) {
        const hideSkillOrb = isSd && mode === 'magia';
        this.els.skillDrawerBtn.classList.toggle('hidden', hideSkillOrb);
        this.els.skillDrawerBtn.classList.toggle('is-ready', mode === 'deck' && anySkill);
        this.els.skillDrawerBtn.classList.toggle('is-back', mode === 'skill');
        const frame =
          mode === 'skill'
            ? 'ui_disk_bt.png'
            : anySkill
              ? 'skill_b02.png'
              : 'skill_b01.png';
        this.els.skillOrbImg.src = tex.uiSpriteUrl(frame);
      }
    }

    _applyStageModeUi() {
      if (!this.els) return;
      const isSd = this.stageMode === 'sd';
      if (this.rootEl) {
        this.rootEl.classList.toggle('mode-sd', isSd);
        this.rootEl.classList.toggle('mode-card', !isSd);
      }
      if (this.els.viewToggleBtn) {
        this.els.viewToggleBtn.textContent = isSd ? 'SD 骨骼' : '精简卡片';
        this.els.viewToggleBtn.classList.toggle('active', isSd);
      }
      if (this.els.skipMagiaBtn) {
        this.els.skipMagiaBtn.textContent = this.skipMagiaInAuto ? 'Auto略必杀:开' : 'Auto略必杀:关';
        this.els.skipMagiaBtn.classList.toggle('active', this.skipMagiaInAuto);
      }
      const inBattleBoard = Boolean(this.engine && this.mode !== 'mirror' && !this.resumeModalState);
      if (this.els.sdStage) {
        this.els.sdStage.classList.toggle('hidden', !(inBattleBoard && isSd));
      }
      if (this.els.arena) {
        this.els.arena.classList.toggle('hidden', !(inBattleBoard && !isSd));
      }
      this._syncBgImgVisibility();
      const pauseToggle = this.els.modalBackdrop && this.els.modalBackdrop.querySelector('#battlePauseViewToggleBtn');
      if (pauseToggle) {
        pauseToggle.textContent = isSd ? '切换视图：精简卡片' : '切换视图：SD 骨骼';
      }
      const pauseSkipToggle =
        this.els.modalBackdrop && this.els.modalBackdrop.querySelector('#battlePauseSkipMagiaBtn');
      if (pauseSkipToggle) {
        pauseSkipToggle.textContent = this.skipMagiaInAuto
          ? 'Auto 跳过必杀动画：开启'
          : 'Auto 跳过必杀动画：关闭';
      }
    }

    // =========================================================================
    // Native Battle Chinese Localization (`engine_i18n.tsv` via `/_battle/api/i18n`)
    // =========================================================================

    _ensureI18nLoaded() {
      if (this.i18nExact) return Promise.resolve(true);
      if (root.__MAGIA_BATTLE_I18N__ && root.__MAGIA_BATTLE_I18N__.exact) {
        this.i18nExact = root.__MAGIA_BATTLE_I18N__.exact;
        this.i18nPrefix = root.__MAGIA_BATTLE_I18N__.prefix || [];
        return Promise.resolve(true);
      }
      if (this.i18nLoadPromise) return this.i18nLoadPromise;
      this.i18nLoadPromise = fetch('/_battle/api/i18n', { cache: 'force-cache' })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (json && json.exact && typeof json.exact === 'object') {
            this.i18nExact = json.exact;
            this.i18nPrefix = Array.isArray(json.prefix) ? json.prefix : [];
            root.__MAGIA_BATTLE_I18N__ = { exact: this.i18nExact, prefix: this.i18nPrefix };
            return true;
          }
          return false;
        })
        .catch(() => false);
      return this.i18nLoadPromise;
    }

    _t(raw) {
      if (typeof raw !== 'string' || raw.length === 0) return raw || '';
      const trimmed = raw.trim();
      if (!trimmed) return raw;
      const exact = this.i18nExact;
      if (exact) {
        if (Object.prototype.hasOwnProperty.call(exact, raw)) return exact[raw];
        if (Object.prototype.hasOwnProperty.call(exact, trimmed)) return exact[trimmed];
        // Handle Roman numeral / bracketed tier suffixes (e.g. `薔薇の魔女の手下Ⅱ`, `テンペスト[Ⅶ]`)
        const suffixMatch = trimmed.match(/^(.+?)(\s*(?:\[[Ⅰ-ⅩIVX]+\]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]|\(\d+\)))$/);
        if (suffixMatch) {
          const base = suffixMatch[1].trim();
          const suffix = suffixMatch[2];
          if (Object.prototype.hasOwnProperty.call(exact, base)) {
            return `${exact[base]}${suffix}`;
          }
          if (Object.prototype.hasOwnProperty.call(exact, `${base} (1)`)) {
            return `${exact[`${base} (1)`]}${suffix}`;
          }
          // Common enemy variant: `薔薇の魔女の手下` vs `薔薇園の魔女の手下 (1)`
          if (base.includes('薔薇の魔女の手下') && Object.prototype.hasOwnProperty.call(exact, '薔薇園の魔女の手下 (1)')) {
            return `${exact['薔薇園の魔女の手下 (1)']}${suffix}`;
          }
        }
        // Prefix rules (`^` entries from engine_i18n.tsv)
        if (Array.isArray(this.i18nPrefix)) {
          for (let i = 0; i < this.i18nPrefix.length; i++) {
            const pair = this.i18nPrefix[i];
            if (pair && pair[0] && trimmed.startsWith(pair[0])) {
              return pair[1] + trimmed.slice(pair[0].length);
            }
          }
        }
      }
      const api = getBattleApi();
      if (api && typeof api.translateBattleMissionDescription === 'function') {
        const m = api.translateBattleMissionDescription(trimmed);
        if (m && m !== trimmed) return m;
      }
      return raw;
    }

    // =========================================================================
    // M5.2: 19-Type Battle Voice Pool (M4_BATTLE_PRESENTATION_SPEC.md §6.3)
    // =========================================================================

    _playUnitVoiceType(unit, voiceType) {
      if (!unit || !unit.charId || !this.mediaRuntime || typeof this.mediaRuntime.playVoice !== 'function') {
        return null;
      }
      const vt = Number(voiceType) || 0;
      if (vt < 1 || vt > 19) return null;
      const rarity = Number(unit.rank || unit.rarity) || 3;
      const delta = Math.max(0, rarity - 3);

      let pool = [];
      const range = (a, b) => {
        const out = [];
        for (let i = a; i <= b; i++) out.push(i);
        return out;
      };
      if (vt === 1) pool = [42];
      else if (vt === 2) pool = range(43, 43 + delta);
      else if (vt === 3) pool = range(47, 49 + delta);
      else if (vt === 4) pool = [51];
      else if (vt === 5) pool = [52];
      else if (vt === 6) pool = [53, 54, 55];
      else if (vt === 7) pool = [56, 57, 58];
      else if (vt === 8) pool = [59, 60];
      else if (vt === 9) pool = [61, 62];
      else if (vt === 10) pool = range(63, 65 + delta);
      else if (vt === 11) pool = [67];
      else if (vt === 12) pool = [68];
      else if (vt === 13) pool = [69];
      else if (vt >= 14 && vt <= 18) pool = [70 + (vt - 14)];
      else if (vt === 19) pool = [75];

      if (pool.length === 0) return null;
      const lastNum = this.lastVoiceNumByUid.get(unit.uniqueId);
      let chosen = pool[0];
      if (pool.length > 1) {
        for (let tries = 0; tries < 20; tries++) {
          const cand = pool[Math.floor(Math.random() * pool.length)];
          chosen = cand;
          if (cand !== lastNum) break;
        }
      }
      this.lastVoiceNumByUid.set(unit.uniqueId, chosen);

      const rawPrefix = unit.voicePrefix || (unit.raw && unit.raw.voicePrefix) || '00';
      const prefix = String(rawPrefix).padStart(2, '0');
      const pad = String(chosen).padStart(2, '0');
      const vName = `vo_char_${unit.charId}_${prefix}_${pad}`;
      if (root.MagiaDesktop && typeof root.MagiaDesktop.hasVoice === 'function' && !root.MagiaDesktop.hasVoice(vName)) {
        return null;
      }
      void this.mediaRuntime.playVoice(vName);
      return vName;
    }

    // =========================================================================
    // M5.2: Magia / Doppel Director, Skill Movie (.usm), Connect & QbUiCutin
    // =========================================================================

    _setBgmDucking(ducked) {
      const next = Boolean(ducked);
      this.diagnostics.bgmDuckingActive = next;
      if (this.mediaRuntime && typeof this.mediaRuntime.setBgmDucking === 'function') {
        this.mediaRuntime.setBgmDucking(next, 0.2);
      }
    }

    _getCandidateMiniIds(unit) {
      const out = [];
      const push = (v) => {
        const s = String(v || '').replace(/\D/g, '');
        if (s && s !== '0' && !out.includes(s)) out.push(s);
      };
      if (!unit) return out;
      push(unit.miniCharId);
      if (unit.charId) push(unit.charId * 100);
      if (unit.cardId && unit.cardId >= 10000) push(Math.floor(unit.cardId / 10) * 100);
      if (unit.cardId) push(unit.cardId);
      return out;
    }

    _resolveUnitPortraitUrl(unit) {
      if (!unit) return null;
      const kind = unit.side === 1 ? 'enemy' : 'face';
      const cached = this.unitArtMap.get(this._unitArtKey(unit, kind));
      if (cached) return cached;
      if (unit.cardId) {
        return `/_battle/api/unit-art?cardId=${encodeURIComponent(String(unit.cardId))}&kind=card`;
      }
      return null;
    }

    _showSkillCutin(unit, skillName, kind, colorKey) {
      const layer = this.els && this.els.cutinLayer;
      if (!layer) return;
      const accent = CUTIN_COLOR_MAP[String(colorKey || '').toLowerCase()] || CUTIN_COLOR_MAP.default;
      const artUrl = this._resolveUnitPortraitUrl(unit);
      const isDoppel = kind === 'd';
      const charName = this._t((unit && unit.name) || '');
      const localSkillName = this._t(skillName || (isDoppel ? '魔女化身' : 'Magia'));

      layer.innerHTML =
        `<div class="battle-skill-cutin ${isDoppel ? 'kind-doppel' : 'kind-magia'}" style="--cutin-accent:${accent}">` +
        '  <div class="battle-skill-cutin-stripe">' +
        (artUrl ? `<img class="battle-skill-cutin-art" src="${escapeHtml(artUrl)}" alt="" />` : '') +
        '    <div class="battle-skill-cutin-meta">' +
        `      <div class="battle-skill-cutin-tag">${isDoppel ? '✦ DOPPEL UNLEASH' : '★ MAGIA ACTIVATE'}</div>` +
        `      <div class="battle-skill-cutin-title">${escapeHtml(localSkillName)}</div>` +
        (charName ? `      <div class="battle-skill-cutin-sub">${escapeHtml(charName)}</div>` : '') +
        '    </div>' +
        '  </div>' +
        '</div>';
      layer.classList.remove('hidden');
    }

    _showSkillNameBanner(unit, skillName, kind) {
      const label = `${kind === 'd' ? '✦ DOPPEL' : '★ MAGIA'} · ${this._t(skillName || (unit && unit.name) || '')}`;
      this._showBanner(label, kind === 'd' ? 'combo-PUELLA' : 'combo-ACCELE', 920);
    }

    _hideCutinLayer() {
      if (this.els && this.els.cutinLayer) {
        this.els.cutinLayer.classList.add('hidden');
        this.els.cutinLayer.innerHTML = '';
      }
    }

    _captureSkillMovieFreezeFrame() {
      const video = this.els && this.els.skillMovieVideo;
      const canvas = this.els && this.els.skillMovieFreeze;
      if (!video || !canvas || video.readyState < 2) return;
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.save();
        if (this.skillMovieState.mirrorX) {
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();
        canvas.classList.remove('hidden');
      } catch {}
    }

    /**
     * Plays a decoded Magia/Doppel `.usm` -> `.webm` skill movie inside `#battleSkillMovieOverlay`.
     * Supports enemy `mirrorX: true` (`scaleX(-1)`) and freeze-frame tap-to-skip with zero black flash.
     */
    async playSkillMovie(movieInfo, opts) {
      const overlay = this.els && this.els.skillMovieOverlay;
      const video = this.els && this.els.skillMovieVideo;
      const freeze = this.els && this.els.skillMovieFreeze;
      if (!overlay || !video || !movieInfo || !movieInfo.ok || !Array.isArray(movieInfo.parts) || movieInfo.parts.length === 0) {
        return false;
      }

      const o = opts || {};
      const maxDurationMs = Math.max(400, Number(o.maxDurationMs) || 12000);
      const mirrorX = Boolean(movieInfo.mirrorX);

      this._stopSkillMovie(false);
      this.skillMovieState = {
        active: true,
        mirrorX,
        queue: movieInfo.parts.slice(),
        resolveDone: null,
        skipped: false,
      };
      this.diagnostics.skillMoviePlayedCount += 1;

      video.classList.toggle('mirror-x', mirrorX);
      if (freeze) freeze.classList.add('hidden');
      overlay.classList.remove('hidden');

      const bgmVol =
        this.mediaRuntime && this.mediaRuntime.volumes && typeof this.mediaRuntime.volumes.bgm === 'number'
          ? this.mediaRuntime.volumes.bgm
          : 0.8;
      video.volume = Math.max(0, Math.min(1, bgmVol));
      video.muted = false;

      const playSinglePart = (part) =>
        new Promise((resolve) => {
          let settled = false;
          const finish = (skipped) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(guardTimer);
            video.onended = null;
            video.onerror = null;
            video.onplaying = null;
            resolve(skipped);
          };
          this.skillMovieState.resolveDone = (skipped) => finish(Boolean(skipped));
          const guardTimer = window.setTimeout(() => finish(false), maxDurationMs);
          video.onplaying = () => {
            if (freeze) freeze.classList.add('hidden');
          };
          video.onended = () => {
            this._captureSkillMovieFreezeFrame();
            finish(false);
          };
          video.onerror = () => finish(false);
          video.src = part.url;
          video.currentTime = 0;
          const p = video.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              // Retry muted if autoplay policy blocked unmuted play in headless window
              video.muted = true;
              const p2 = video.play();
              if (p2 && typeof p2.catch === 'function') {
                p2.catch(() => finish(false));
              }
            });
          }
        });

      for (const part of this.skillMovieState.queue) {
        if (!this.skillMovieState.active || this.skillMovieState.skipped) break;
        await playSinglePart(part);
      }

      // Brief 1-frame hold on freeze canvas to prevent black flash when returning to skeleton
      if (this.skillMovieState.active) {
        this._captureSkillMovieFreezeFrame();
        await this._sleepRaw(45);
      }
      this._stopSkillMovie(false);
      return true;
    }

    _stopSkillMovie(asSkip) {
      const overlay = this.els && this.els.skillMovieOverlay;
      const video = this.els && this.els.skillMovieVideo;
      const freeze = this.els && this.els.skillMovieFreeze;
      const st = this.skillMovieState;
      if (asSkip && st.active && !st.skipped) {
        st.skipped = true;
        this.diagnostics.skillMovieSkipCount += 1;
        this._captureSkillMovieFreezeFrame();
      }
      st.active = false;
      const resolver = st.resolveDone;
      st.resolveDone = null;
      if (video) {
        video.onended = null;
        video.onerror = null;
        video.onplaying = null;
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {}
      }
      if (freeze) freeze.classList.add('hidden');
      if (overlay) overlay.classList.add('hidden');
      if (resolver) resolver(Boolean(asSkip));
    }

    _handleSkillPlayMovieEvent() {
      const dir = this.activeSkillDirector;
      if (!dir || dir.skipped || dir.moviePlayed) return;
      if (dir.movieInfo && dir.movieInfo.ok && Array.isArray(dir.movieInfo.parts) && dir.movieInfo.parts.length > 0) {
        dir.moviePlayed = true;
        dir.moviePromise = this.playSkillMovie(dir.movieInfo, {
          maxDurationMs: this.autoEnabled ? 2200 : 12000,
        });
      }
    }

    _handleSkillStopMovieEvent() {
      if (this.skillMovieState.active) {
        this._stopSkillMovie(false);
      }
    }

    skipActiveSkillPresentation() {
      const dir = this.activeSkillDirector;
      if (this.skillMovieState.active) {
        this._stopSkillMovie(true);
      }
      if (dir && !dir.skipped) {
        dir.skipped = true;
        if (dir.inOverlay) dir.inOverlay.stop();
        if (typeof dir.skipResolve === 'function') {
          const fn = dir.skipResolve;
          dir.skipResolve = null;
          fn();
        }
        return true;
      }
      return false;
    }

    async _fetchSkillMovie(miniId, kind, side) {
      try {
        const url = `/_battle/api/skill-movie?miniId=${encodeURIComponent(String(miniId))}&kind=${kind}&side=${side}`;
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) return null;
        const json = await res.json();
        return json && json.ok ? json : null;
      } catch {
        return null;
      }
    }

    async _playMagiaOrDoppelDirector(ticket, actorAv, seq) {
      const api = getBattleApi();
      const TT = api.TicketType;
      const isDoppel = ticket.ticketType === TT.DOPPEL;
      const kind = isDoppel ? 'd' : 'm';
      const ar = ticket.actionResult;
      const unit = ar && ar.actorUniqueId > 0 ? this._findUnitByUniqueId(ar.actorUniqueId) : null;
      const side = unit && unit.side === 1 ? 'l' : 'r';
      const skillName = ticket.artUnitName || (isDoppel ? 'Doppel' : 'Magia');

      if (isDoppel) {
        this.diagnostics.doppelDirectorRuns += 1;
      } else {
        this.diagnostics.magiaDirectorRuns += 1;
      }

      // 1. Duck BGM to 55% for the full Magia/Doppel sequence
      this._setBgmDucking(true);

      try {
        // 2. Pre-launch presentation (Doppel meta + VoiceType 11; Magia white flash + SE 71)
        if (isDoppel) {
          this._playUnitVoiceType(unit, 11);
          if (this.armatureRenderer) {
            this.armatureRenderer.triggerFade(96, 36, 152, 'out', 16, 62);
            if (actorAv) {
              this.armatureRenderer.playClip(actorAv.id, 'meta', { loop: false });
            }
          }
          if (actorAv && this.vfxPlayer) {
            this.vfxPlayer.playNamedVfx('ef_battle1002', actorAv.worldX, -actorAv.worldY - 40, 'rear', actorAv.align);
          }
          await this._sleep(260);
        } else {
          this._playSeSafe(BATTLE_SE_BY_INDEX[71]);
          this._playUnitVoiceType(unit, 15);
          if (this.armatureRenderer) {
            this.armatureRenderer.triggerFade(255, 255, 255, 'out', 16, 78);
          }
          if (actorAv && this.vfxPlayer) {
            this.vfxPlayer.playNamedVfx('ef_battle1000', actorAv.worldX, -actorAv.worldY - 40, 'rear', actorAv.align);
          }
          await this._sleep(220);
        }
        if (seq !== this.sessionSeq || !this.active) return;

        // 3. Auto lightweight skip path (`mini_skip_{m,d}_{r,l}`)
        if (this.autoEnabled && this.skipMagiaInAuto) {
          this.diagnostics.skillMovieSkipCount += 1;
          const skipAsset = this.armatureRenderer
            ? await this.armatureRenderer.loadSkillAsset('skip', kind, side, true)
            : null;
          if (seq !== this.sessionSeq || !this.active) return;

          this.activeSkillDirector = {
            kind,
            side,
            unit,
            actorAv,
            skillName,
            skillAsset: skipAsset,
            movieInfo: null,
            moviePlayed: false,
            moviePromise: null,
            inOverlay: null,
            skipped: false,
            allowTapSkip: true,
            skipResolve: null,
          };
          this._showSkillNameBanner(unit, skillName, kind);
          if (skipAsset && this.armatureRenderer) {
            if (skipAsset.armature.movements.has('action_in')) {
              this.armatureRenderer.playSkillOverlay(skipAsset, 'action_in', {
                zOrder: 200,
                sourceAvatar: actorAv,
                loop: false,
              });
            }
            await this._sleep(160);
            if (seq !== this.sessionSeq || !this.active) return;
            if (skipAsset.armature.movements.has('action_out')) {
              this.armatureRenderer.playSkillOverlay(skipAsset, 'action_out', {
                zOrder: 210,
                sourceAvatar: actorAv,
                loop: false,
              });
            }
          }
          await this._sleep(240);
          return;
        }

        // 4. Full Director: load character skill armature (`mini_<id>_{m,d}_{r,l}`) + probe `.usm` skill movie
        const candidates = this._getCandidateMiniIds(unit);
        let skillAsset = null;
        let movieInfo = null;
        for (const cand of candidates) {
          const [sAsset, mInfo] = await Promise.all([
            this.armatureRenderer && !skillAsset
              ? this.armatureRenderer.loadSkillAsset(cand, kind, side, false)
              : Promise.resolve(skillAsset),
            !movieInfo ? this._fetchSkillMovie(cand, kind, side) : Promise.resolve(movieInfo),
          ]);
          if (sAsset) skillAsset = sAsset;
          if (mInfo) movieInfo = mInfo;
          if (skillAsset && movieInfo) break;
        }
        if (seq !== this.sessionSeq || !this.active) return;

        const dir = {
          kind,
          side,
          unit,
          actorAv,
          skillName,
          skillAsset,
          movieInfo,
          moviePlayed: false,
          moviePromise: null,
          inOverlay: null,
          skipped: false,
          allowTapSkip: true,
          skipResolve: null,
        };
        this.activeSkillDirector = dir;

        // 5. Phase A: `action_in` (full-stage skeleton + nameAnime + cutIn + optional `.usm` playMovie)
        const waitOverlayOrCap = (overlay, maxMs) =>
          new Promise((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              window.clearTimeout(capTimer);
              resolve();
            };
            dir.skipResolve = finish;
            if (overlay) {
              const prevComplete = overlay.onComplete;
              overlay.onComplete = (mov, ov) => {
                if (prevComplete) prevComplete(mov, ov);
                finish();
              };
            }
            const scale = this.battleClock ? Math.max(1, this.battleClock.getTimeScale()) : this.speedLevel;
            const capTimer = window.setTimeout(finish, Math.max(220, Math.round(maxMs / scale)));
          });

        if (skillAsset && this.armatureRenderer && skillAsset.armature.movements.has('action_in')) {
          this._showSkillNameBanner(unit, skillName, kind);
          const inOv = this.armatureRenderer.playSkillOverlay(skillAsset, 'action_in', {
            zOrder: 200,
            sourceAvatar: actorAv,
            loop: false,
          });
          dir.inOverlay = inOv;
          const movDef = skillAsset.armature.movements.get('action_in');
          const rawMs = movDef ? ((movDef.durationFrames || 60) / 60) * 1000 : 900;
          // P2-1: Manual mode plays full CocoStudio Magia/Doppel duration (tap anywhere to skip);
          // Auto mode keeps brisk cap so farming & smoke tests stay fast.
          const estMs = this.autoEnabled
            ? Math.min(2400, Math.max(480, rawMs))
            : Math.min(18000, Math.max(1200, rawMs + 800));
          await waitOverlayOrCap(inOv, estMs);
          if (inOv) inOv.stop();
          if (dir.moviePromise) {
            await dir.moviePromise;
          }
        } else {
          // Graceful fallback when skill armature is missing: Cut-in + Banner + optional `.usm` movie
          this._showSkillCutin(unit, skillName, kind, 'default');
          this._showSkillNameBanner(unit, skillName, kind);
          if (movieInfo && movieInfo.ok) {
            dir.moviePlayed = true;
            await this.playSkillMovie(movieInfo, { maxDurationMs: this.autoEnabled ? 2000 : 14000 });
          } else {
            await this._sleep(460);
          }
        }
        if (seq !== this.sessionSeq || !this.active) return;

        // Ensure movie overlay and cut-in are cleanly dismissed before `action_out`
        if (this.skillMovieState.active) {
          this._stopSkillMovie(false);
        }
        this._hideCutinLayer();

        // 6. Phase B: `action_out` (segmented `attack` / `attack_efOnDaOff` / `attack_daOff` / `playField` / `vfx`)
        if (skillAsset && this.armatureRenderer && skillAsset.armature.movements.has('action_out')) {
          const outOv = this.armatureRenderer.playSkillOverlay(skillAsset, 'action_out', {
            zOrder: 210,
            sourceAvatar: actorAv,
            loop: false,
          });
          const movDef = skillAsset.armature.movements.get('action_out');
          const rawMs = movDef ? ((movDef.durationFrames || 45) / 60) * 1000 : 750;
          const estMs = this.autoEnabled
            ? Math.min(1800, Math.max(450, rawMs))
            : Math.min(14000, Math.max(900, rawMs + 600));
          await waitOverlayOrCap(outOv, estMs);
          if (outOv) outOv.stop();
        } else if (actorAv && this.armatureRenderer) {
          this.armatureRenderer.playClip(actorAv.id, 'attack_out', { loop: false });
          await this._sleep(380);
        } else {
          await this._sleep(260);
        }
      } finally {
        if (this.skillMovieState.active) {
          this._stopSkillMovie(false);
        }
        if (this.armatureRenderer) {
          this.armatureRenderer.clearSkillOverlays();
        }
        this._hideCutinLayer();
        this.activeSkillDirector = null;
        this._setBgmDucking(false);
      }
    }

    async _playConnectDirector(ticket, actorAv, seq) {
      this.diagnostics.connectCutinCount += 1;
      const ar = ticket.actionResult;
      const donorUnit = ar && ar.actorUniqueId > 0 ? this._findUnitByUniqueId(ar.actorUniqueId) : null;
      const firstTarget = ar && Array.isArray(ar.results) && ar.results[0] ? ar.results[0].targetUniqueId : 0;
      const recvUnit = firstTarget > 0 ? this._findUnitByUniqueId(firstTarget) : null;
      const recvAv = this.armatureRenderer && firstTarget > 0 ? this.armatureRenderer.getAvatar(firstTarget) : null;

      // 1. Donor VoiceType 12 (68) + Connect SE 69 (3004) + activate clip
      this._playSeSafe(BATTLE_SE_BY_INDEX[69]);
      this._playUnitVoiceType(donorUnit, 12);
      if (actorAv && this.armatureRenderer) {
        this.armatureRenderer.playClip(actorAv.id, 'activate', { loop: false });
      }

      // 2. Dual-portrait & nameplate slide-in on #battleCutinLayer (0.1s in -> hold -> 0.2s fade out)
      const layer = this.els && this.els.cutinLayer;
      if (layer) {
        const donorArt = this._resolveUnitPortraitUrl(donorUnit);
        const recvArt = this._resolveUnitPortraitUrl(recvUnit);
        const skillTitle = this._t(ticket.artUnitName || 'CONNECT');
        layer.innerHTML =
          '<div class="battle-connect-cutin">' +
          '  <div class="battle-connect-card left">' +
          (donorArt ? `<img class="battle-connect-art" src="${escapeHtml(donorArt)}" alt="" />` : '') +
          `    <div class="battle-connect-name">${escapeHtml(this._t((donorUnit && donorUnit.name) || 'Donor'))}</div>` +
          '  </div>' +
          '  <div class="battle-connect-center">' +
          '    <div class="battle-connect-badge">✦ CONNECT ✦</div>' +
          `    <div class="battle-connect-skill">${escapeHtml(skillTitle)}</div>` +
          '  </div>' +
          '  <div class="battle-connect-card right">' +
          (recvArt ? `<img class="battle-connect-art" src="${escapeHtml(recvArt)}" alt="" />` : '') +
          `    <div class="battle-connect-name">${escapeHtml(this._t((recvUnit && recvUnit.name) || 'Partner'))}</div>` +
          '  </div>' +
          '</div>';
        layer.classList.remove('hidden');
      }

      // 3. Parabolic glowing Connect orb from donor to recipient
      if (actorAv && recvAv && this.armatureRenderer && this.stageMode === 'sd') {
        const alignMeta = ALIGN_META[(donorUnit && donorUnit.align) || 0] || ALIGN_META[0];
        this.armatureRenderer.triggerConnectOrb(
          actorAv.worldX,
          actorAv.worldY + 46,
          recvAv.worldX,
          recvAv.worldY + 46,
          alignMeta.color || '#ffd666',
          0.42
        );
      } else if (donorUnit && recvUnit) {
        this._drawTrajectories([[donorUnit.uniqueId, recvUnit.uniqueId]], '#ffd666');
      }

      await this._sleep(360);
      if (seq !== this.sessionSeq || !this.active) {
        this._hideCutinLayer();
        return;
      }

      // 4. Recipient VoiceType 13 (69) + reaction clip + golden aura VFX
      this._playUnitVoiceType(recvUnit, 13);
      if (recvAv && this.armatureRenderer) {
        this.armatureRenderer.playClip(recvAv.id, 'reaction', {
          loop: false,
          onComplete: () => this._restoreAvatarIdle(recvAv.uniqueId),
        });
        if (this.vfxPlayer) {
          this.vfxPlayer.playNamedVfx('ef_battle1000', recvAv.worldX, -recvAv.worldY - 40, 'front', recvAv.align);
        }
      }

      await this._sleep(260);
      this._hideCutinLayer();
    }

    _emitIndicateCutins(indicateArts) {
      const layer = this.els && this.els.indicateLayer;
      if (!layer || !Array.isArray(indicateArts) || indicateArts.length === 0) return;
      const seen = new Set();
      let leftIdx = 0;
      let rightIdx = 0;

      for (const rec of indicateArts) {
        if (!rec) continue;
        const key = `${rec.indicateType}:${rec.unitUniqueId}:${rec.artUnitId || rec.artUnitName}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const unit = rec.unitUniqueId > 0 ? this._findUnitByUniqueId(rec.unitUniqueId) : null;
        const side = unit && unit.side === 1 ? 'left' : 'right';
        const meta = INDICATE_TYPE_META[rec.indicateType] || { badge: '被动', cls: 'buff' };
        const slot = side === 'left' ? leftIdx++ : rightIdx++;
        if (slot >= 4) continue;

        const el = document.createElement('div');
        el.className = `battle-indicate-pill side-${side} kind-${meta.cls}`;
        el.style.top = `${10 + slot * 32}px`;
        const unitLabel = unit && unit.name ? `${this._t(unit.name)} · ` : '';
        el.innerHTML =
          `<span class="battle-indicate-badge">${escapeHtml(meta.badge)}</span>` +
          `<span class="battle-indicate-text">${escapeHtml(unitLabel + this._t(rec.artUnitName || '被动技能'))}</span>`;
        layer.appendChild(el);
        this.diagnostics.indicateCutinCount += 1;

        const tid = window.setTimeout(() => {
          this.pendingTimers.delete(tid);
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 1250);
        this.pendingTimers.add(tid);
      }
    }

    _chooseIdleClip(unit, snap) {
      if (!unit || !snap) return 'wait';
      if (snap.isDead) return 'dead';
      const activeConds = Array.isArray(snap.activeConditions) ? snap.activeConditions : [];
      if (
        activeConds.some((c) => c === 'STUN' || c === 'CHARM' || c === 'RESTRAINT') ||
        (unit.side === 0 && unit.canConnect())
      ) {
        return 'stance_con';
      }
      const selected = this.engine ? this.engine.getSelectedCommands() : [];
      if (
        selected.some(
          (c) =>
            (c.kind === 'DISC' &&
              this.engine.getHand().some((d) => d.discId === c.discId && d.ownerUniqueId === unit.uniqueId)) ||
            ((c.kind === 'MAGIA' || c.kind === 'DOPPEL') && c.casterPos === unit.pos)
        )
      ) {
        return 'stance_con';
      }
      if (snap.maxHp > 0 && snap.hp / snap.maxHp < 0.2) {
        return 'flatline';
      }
      return 'wait';
    }

    _restoreAvatarIdle(uniqueId) {
      if (!this.armatureRenderer || !this.engine) return;
      const av = this.armatureRenderer.getAvatar(uniqueId);
      const unit = this._findUnitByUniqueId(uniqueId);
      if (!av || !unit) return;
      const snap = this.shadowByUid.get(uniqueId) || unit.toShadowSnapshot();
      av.dead = Boolean(snap.isDead);
      if (av.dead) return;
      const clip = this._chooseIdleClip(unit, snap);
      if (av.instance.movementName !== clip) {
        this.armatureRenderer.playClip(av.id, clip, { loop: true });
      }
    }

    _syncAvatarStatusAuras() {
      if (!this.vfxPlayer || !this.armatureRenderer || !this.engine) return;
      for (const av of this.armatureRenderer.avatars.values()) {
        const unit = this._findUnitByUniqueId(av.uniqueId);
        const snap = unit ? this.shadowByUid.get(unit.uniqueId) || unit.toShadowSnapshot() : null;
        if (!unit || !snap || snap.isDead) {
          this.vfxPlayer.setStatusAura(av, []);
          continue;
        }
        const statusTags = Array.isArray(snap.activeConditions) ? snap.activeConditions.slice() : [];
        if (snap.barrierHp > 0) statusTags.push('BARRIER');
        this.vfxPlayer.setStatusAura(av, statusTags);
      }
    }

    async _loadSdAvatarsForWave(seq) {
      if (!this.armatureRenderer || !this.engine) return;
      this.armatureRenderer.clearAvatars();
      this.sdLoadedUids.clear();
      this.sdFallbackUids.clear();

      const tasks = [];
      const mountCamp = (camp, side) => {
        for (const body of camp.getBodyUnits()) {
          const allCells = [body, ...(body.partUnits || [])];
          const posList = allCells.map((c) => c.pos);
          const isMultiPart = posList.length > 1;
          const snap = this.shadowByUid.get(body.uniqueId) || body.toShadowSnapshot();

          const candidateMiniIds = [];
          const pushId = (v) => {
            const s = String(v || '').replace(/\D/g, '');
            if (s && s !== '0' && !candidateMiniIds.includes(s)) candidateMiniIds.push(s);
          };
          pushId(body.miniCharId);
          if (body.charId) pushId(body.charId * 100);
          if (body.cardId && body.cardId >= 10000) pushId(Math.floor(body.cardId / 10) * 100);
          if (body.cardId) pushId(body.cardId);

          tasks.push(
            (async () => {
              let asset = null;
              for (const cand of candidateMiniIds) {
                asset = await this.armatureRenderer.loadMiniAsset(cand, side === 'enemy' ? 'l' : 'r');
                if (asset) break;
              }
              if (seq !== this.sessionSeq || !this.armatureRenderer) return;
              if (asset) {
                const av = this.armatureRenderer.mountAvatar(body.uniqueId, asset, {
                  uniqueId: body.uniqueId,
                  side,
                  align: snap.align,
                  pos: body.pos,
                  posList,
                  isMultiPart,
                  name: body.name,
                  isDead: snap.isDead,
                  initialClip: snap.isDead ? 'dead' : 'app',
                });
                this.sdLoadedUids.add(body.uniqueId);
                if (!snap.isDead) {
                  this.armatureRenderer.playClip(av.id, 'app', {
                    loop: false,
                    onComplete: () => this._restoreAvatarIdle(body.uniqueId),
                  });
                }
              } else {
                this.sdFallbackUids.add(body.uniqueId);
              }
            })()
          );
        }
      };

      mountCamp(this.engine.model.playerCamp, 'player');
      mountCamp(this.engine.model.enemyCamp, 'enemy');
      await Promise.all(tasks);
      if (seq !== this.sessionSeq) return;

      this.diagnostics.sdLoadedCount = this.sdLoadedUids.size;
      this.diagnostics.sdFallbackCount = this.sdFallbackUids.size;
      this._syncAvatarStatusAuras();
      if (this.stageMode === 'sd' && this.armatureRenderer) {
        this.armatureRenderer.lockedTargetPos = this.engine.getLockedTargetPos();
        this.armatureRenderer.render();
        this.diagnostics.armatureFramesRendered = this.armatureRenderer.framesRendered;
      }
    }

    // =========================================================================
    // Timer & Stage Helper Utilities
    // =========================================================================

    _sleep(ms) {
      const scale =
        this.battleClock && this.battleClock.getTimeScale() > 0
          ? this.battleClock.getTimeScale()
          : this.speedLevel === 3
            ? 3.0
            : this.speedLevel === 2
              ? 2.0
              : 1.0;
      const scaled = Math.max(16, Math.round(ms / scale));
      return new Promise((resolve) => {
        const id = window.setTimeout(() => {
          this.pendingTimers.delete(id);
          resolve();
        }, scaled);
        this.pendingTimers.add(id);
      });
    }

    _sleepRaw(ms) {
      return new Promise((resolve) => {
        const id = window.setTimeout(() => {
          this.pendingTimers.delete(id);
          resolve();
        }, Math.max(1, ms));
        this.pendingTimers.add(id);
      });
    }

    _clearPendingTimers() {
      for (const id of this.pendingTimers) {
        window.clearTimeout(id);
      }
      this.pendingTimers.clear();
    }

    _setActive(isActive) {
      this.active = Boolean(isActive);
      this.diagnostics.active = this.active;
      if (this.rootEl) {
        this.rootEl.classList.toggle('hidden', !this.active);
      }
      document.body.classList.toggle('battle-active', this.active);
      if (this.active) {
        try {
          if (this.gameFrame && typeof this.gameFrame.blur === 'function') this.gameFrame.blur();
          if (typeof root.focus === 'function') root.focus();
        } catch {}
      } else {
        this._hideTooltip();
        this._clearFxSvg();
      }
    }

    _setWebViewVisible(visible) {
      if (this.stageBridge && typeof this.stageBridge.setWebViewVisible === 'function') {
        this.stageBridge.setWebViewVisible(Boolean(visible));
      } else if (this.gameFrame) {
        this.gameFrame.classList.toggle('webview-hidden', !visible);
      }
    }

    _navigateGameHash(urlOrHash) {
      const hash = extractHashRoute(urlOrHash, '#/MyPage');
      this.diagnostics.lastNavigatedHash = hash;
      try {
        const win = this.gameFrame && this.gameFrame.contentWindow;
        if (win && win.__MAGIA_GAME_BRIDGE__ && typeof win.__MAGIA_GAME_BRIDGE__.navigateHash === 'function') {
          win.__MAGIA_GAME_BRIDGE__.navigateHash(hash);
          return;
        }
        if (win && win.location && win.location.pathname === '/magica/index.html') {
          win.location.hash = hash;
          return;
        }
      } catch {}
      if (this.gameFrame) {
        this.gameFrame.src = `/magica/index.html${hash}`;
      }
    }

    _emitGameCallback(callbackName, hasArg, arg) {
      try {
        const win = this.gameFrame && this.gameFrame.contentWindow;
        if (win && win.__MAGIA_GAME_BRIDGE__) {
          if (hasArg) win.__MAGIA_GAME_BRIDGE__.emitWithArg(callbackName || 'nativeCallback', arg, 0);
          else win.__MAGIA_GAME_BRIDGE__.emitNoArg(callbackName || 'nativeCallback', 0);
          return true;
        }
      } catch {}
      return false;
    }

    _triggerQuestRetireEvent() {
      try {
        const win = this.gameFrame && this.gameFrame.contentWindow;
        if (win && win.__MAGIA_GAME_BRIDGE__ && typeof win.__MAGIA_GAME_BRIDGE__.triggerQuestRetire === 'function') {
          win.__MAGIA_GAME_BRIDGE__.triggerQuestRetire();
        }
      } catch {}
    }

    async _waitForQuestBackground(timeoutMs = 5000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        try {
          const win = this.gameFrame && this.gameFrame.contentWindow;
          const hash = win && win.location ? String(win.location.hash || '') : '';
          if (hash.indexOf('QuestBackground') >= 0) {
            const $ = win.jQuery || win.$;
            const cmdEl = win.document && win.document.getElementById('commandDiv');
            const evs = $ && $._data && cmdEl ? $._data(cmdEl, 'events') : null;
            if (evs && Array.isArray(evs.nativeCallback) && evs.nativeCallback.length > 0) {
              return true;
            }
          }
        } catch {}
        await this._sleepRaw(30);
      }
      return false;
    }

    _playSeSafe(seKey) {
      if (this.mediaRuntime && typeof this.mediaRuntime.playSe === 'function') {
        void this.mediaRuntime.playSe(seKey);
      }
    }

    _playBgmForCurrentWave() {
      if (!this.engine || !this.mediaRuntime || typeof this.mediaRuntime.playBgm !== 'function') return;
      const scenario = this.engine.model.rawInput.scenario || {};
      const wave = this.engine.model.waves[this.engine.model.currentWaveIndex];
      const track = (wave && wave.boss && scenario.bgmBoss) ? scenario.bgmBoss : (scenario.bgm || scenario.bgmBoss || '');
      if (track) {
        void this.mediaRuntime.playBgm(track);
      }
    }

    // =========================================================================
    // Save Persistence Wrappers (`start.json` & `send.json`)
    // =========================================================================

    _persistStartSave() {
      if (!this.engine || !this.sessionMeta) return;
      if (this.mode !== 'quest' && this.mode !== 'arena') return;
      if (this.engine.isFinished()) return;
      if (root.MagiaDesktop && typeof root.MagiaDesktop.writeBattleStartSave === 'function') {
        root.MagiaDesktop.writeBattleStartSave({
          version: 1,
          questId: String(this.sessionMeta.questId),
          resultUrl: this.sessionMeta.resultUrl,
          retireUrl: this.sessionMeta.retireUrl,
          isArena: Boolean(this.sessionMeta.isArena),
          questLoop: Boolean(this.sessionMeta.questLoop),
          snapshot: this.engine.serializeSaveSnapshot(),
        });
      }
    }

    _clearStartSave() {
      if (root.MagiaDesktop && typeof root.MagiaDesktop.clearBattleStartSave === 'function') {
        root.MagiaDesktop.clearBattleStartSave();
      }
    }

    _writeSendSave(payload) {
      if (!this.sessionMeta) return;
      if (this.mode !== 'quest' && this.mode !== 'arena') return;
      if (root.MagiaDesktop && typeof root.MagiaDesktop.writeBattleSendSave === 'function') {
        root.MagiaDesktop.writeBattleSendSave({
          version: 1,
          questId: String(this.sessionMeta.questId),
          resultUrl: this.sessionMeta.resultUrl,
          retireUrl: this.sessionMeta.retireUrl,
          isArena: Boolean(this.sessionMeta.isArena),
          isRetire: payload && payload.failedType === 'RETIRE',
          payload,
        });
      }
    }

    _clearSendSave() {
      if (root.MagiaDesktop && typeof root.MagiaDesktop.clearBattleSendSave === 'function') {
        root.MagiaDesktop.clearBattleSendSave();
      }
    }

    // =========================================================================
    // Command 271: startQuest / startArena
    // =========================================================================

    _showTipsOverlay(tips) {
      const el = this.els && this.els.tipsOverlay;
      if (!el || !tips || (!tips.title && !tips.text)) return;
      const tex = getUiTex();
      const title = this._t(String(tips.title || 'Tips'));
      const rawText = String(tips.text || '').replace(/@/g, '\n');
      const textHtml = escapeHtml(this._t(rawText)).replace(/\n/g, '<br/>');
      el.style.backgroundImage = `url("${tex.tipsBgUrl()}")`;
      el.innerHTML =
        '<div class="battle-tips-card">' +
        `  <div class="battle-tips-badge">TIPS · ${escapeHtml(title)}</div>` +
        `  <div class="battle-tips-text">${textHtml}</div>` +
        '</div>' +
        '<div class="battle-tips-loading">NOW LOADING...</div>';
      el.classList.remove('hidden');
      this._setActive(true);
    }

    _hideTipsOverlay() {
      const el = this.els && this.els.tipsOverlay;
      if (el) {
        el.classList.add('hidden');
        el.innerHTML = '';
      }
    }

    async startQuestOrArena(payload, callbacks) {
      const data = payload && typeof payload === 'object' ? payload : {};
      const questId = String(data.questId || data.userQuestBattleResultId || '').trim();
      const resultUrl = String(data.resultUrl || '/magica/index.html#/QuestResult');
      const retireUrl = String(data.retireUrl || '/magica/index.html#/MainQuest');
      const questLoop = Boolean(data.questLoop);

      if (!questId) {
        this.showToast('战斗启动失败：缺少 questId', true);
        this._setWebViewVisible(true);
        return false;
      }

      if (data.tips && (data.tips.title || data.tips.text)) {
        this._showTipsOverlay(data.tips);
      }

      const reply = dispatchOfflineSync('POST', '/magica/api/quest/native/get', {
        userQuestBattleResultId: questId,
      });
      const getResp = reply && reply.body ? reply.body : null;

      if (!reply || reply.status !== 200 || !getResp || getResp.resultCode === 'error') {
        this._hideTipsOverlay();
        this._setActive(false);
        const errCode = (getResp && getResp.errorCode) || 'quest_native_get_failed';
        this.showToast(`战斗数据拉取失败 (${errCode})`, true);
        this._setWebViewVisible(true);
        this._navigateGameHash(retireUrl);
        return false;
      }

      // Immediately deliver native/get response to WebView so FormationQuest/ArenaConfirmView
      // writes webData into Backbone storage and navigates to #/QuestBackground.
      if (callbacks && typeof callbacks.emitWithArg === 'function') {
        callbacks.emitWithArg('nativeCallback', getResp, 0);
      } else {
        this._emitGameCallback('nativeCallback', true, getResp);
      }

      // Story-only fast path (Episode 6 / Scene0 / NONE nodes with empty waveList)
      const isStoryOnly =
        getResp.battleType === 'NONE' ||
        !Array.isArray(getResp.waveList) ||
        getResp.waveList.length === 0;
      if (isStoryOnly) {
        this._hideTipsOverlay();
        this._setActive(false);
        await this._waitForQuestBackground(3000);
        const sendReply = dispatchOfflineSync('POST', '/magica/api/quest/native/result/send', {
          userQuestBattleResultId: questId,
          result: 'SUCCESSFUL',
        });
        const sendResp = sendReply && sendReply.body ? sendReply.body : { resultCode: 'success' };
        this._emitGameCallback('nativeCallback', true, sendResp);
        await this._sleepRaw(60);
        this._setWebViewVisible(true);
        this._navigateGameHash(resultUrl);
        return true;
      }

      const api = getBattleApi();
      const isArena =
        getResp.battleType === 'ARENA' ||
        getResp.battleType === 'ARENA_EVENT' ||
        resultUrl.indexOf('ArenaResult') >= 0;

      const engine = new api.BattleEngine(getResp, {
        seed: (Date.now() ^ (Number.parseInt(questId.replace(/\D/g, '').slice(-8), 10) || 0x4d414749)) >>> 0,
        userQuestBattleResultId: questId,
      });
      if (questLoop) {
        engine.model.questLoop = true;
      }

      await this._mountBattleSession({
        mode: isArena ? 'arena' : 'quest',
        engine,
        meta: {
          questId,
          resultUrl,
          retireUrl,
          isArena,
          questLoop,
        },
        persistStart: true,
      });
      return true;
    }

    // =========================================================================
    // Command 272: endQuest / endArena
    // =========================================================================

    endBattle() {
      this._teardownBattle(true);
    }

    // =========================================================================
    // Command 321: checkQuestStored (Interrupt Recovery & Pending Send Replay)
    // =========================================================================

    async checkStoredBattle(callbackName, callbacks) {
      const cbName = (callbackName && String(callbackName).trim()) || 'saveDataCallback';
      const emitZero = () => {
        if (callbacks && typeof callbacks.emitNoArg === 'function') {
          callbacks.emitNoArg(cbName, 0);
        } else {
          this._emitGameCallback(cbName, false, undefined);
        }
      };
      const emitArg = (arg) => {
        if (callbacks && typeof callbacks.emitWithArg === 'function') {
          callbacks.emitWithArg(cbName, arg, 0);
        } else {
          this._emitGameCallback(cbName, true, arg);
        }
      };

      // 1. Replay any pending send.json left behind by an unexpected mid-settlement exit
      const pendingSend =
        root.MagiaDesktop && typeof root.MagiaDesktop.getBattleSendSave === 'function'
          ? root.MagiaDesktop.getBattleSendSave()
          : null;
      if (pendingSend && pendingSend.payload && pendingSend.payload.userQuestBattleResultId) {
        const res = dispatchOfflineSync('POST', '/magica/api/quest/native/result/send', pendingSend.payload);
        if (res && res.status === 200) {
          this._clearSendSave();
          this._clearStartSave();
        }
      }

      // 2. Check start.json for an interrupted battle snapshot
      const startJson =
        root.MagiaDesktop && typeof root.MagiaDesktop.getBattleStartSave === 'function'
          ? root.MagiaDesktop.getBattleStartSave()
          : null;

      let validLocalResume = null;
      if (startJson && startJson.questId && startJson.snapshot) {
        const questId = String(startJson.questId);
        const checkReply = dispatchOfflineSync('POST', '/magica/api/quest/native/resume/check', {
          userQuestBattleResultId: questId,
        });
        const resumeResp = checkReply && checkReply.body ? checkReply.body : null;
        if (checkReply && checkReply.status === 200 && resumeResp && resumeResp.resultCode !== 'error') {
          validLocalResume = { questId, startJson, resumeResp };
        } else {
          this._clearStartSave();
        }
      }

      if (!validLocalResume) {
        // 3. No valid local start.json: query offline-core for orphaned battleSession / scene0Session
        //    (e.g. preparationOnly CREATED reservation or paid LOTTERY without local start.json).
        const handledServerRecovery = await this._checkServerPendingRecovery(cbName, emitZero);
        if (!handledServerRecovery) {
          emitZero();
        }
        return handledServerRecovery;
      }

      const questId = validLocalResume.questId;
      const resumeResp = validLocalResume.resumeResp;

      // Valid interrupted battle! Open Resume Confirmation Modal on #battleStageLayer
      await this._ensureI18nLoaded();
      const snap = startJson.snapshot;
      const rawTitle =
        (snap && snap.input && snap.input.scenario && snap.input.scenario.title) ||
        `战斗 #${questId}`;
      const title = this._t(rawTitle);
      const waveIdx = Number(snap.currentWaveIndex || 0) + 1;
      const totalWaves = Array.isArray(snap.input && snap.input.waveList) ? snap.input.waveList.length : 1;
      const turnNum = Number(snap.totalTurn || 0);
      const displayTurn = turnNum + 1;

      this._setActive(true);
      this.rootEl.classList.add('modal-only-mode');
      this.els.arena.classList.add('hidden');
      if (this.els.sdStage) this.els.sdStage.classList.add('hidden');
      this.els.bottomDeck.classList.add('hidden');
      this.els.mirrorEl.classList.add('hidden');
      this.els.title.textContent = '检测到中断战斗存档';
      if (this.els.waveVal) this.els.waveVal.textContent = `${waveIdx}/${totalWaves}`;
      if (this.els.turnVal) this.els.turnVal.textContent = `${displayTurn}`;

      const tex = getUiTex();
      this.diagnostics.resumeModalOpen = true;
      const decision = await new Promise((resolve) => {
        this.resumeModalState = { resolve };
        this.els.modalBackdrop.innerHTML =
          `<div class="battle-modal-card battle-popup-official">` +
          `  <img class="battle-popup-bg-img" src="${tex.uiSpriteUrl('popup_bg03.png')}" alt="" draggable="false" />` +
          '  <div class="battle-popup-content">' +
          '    <div class="battle-popup-header-title">未完成的战斗</div>' +
          '    <div class="battle-modal-body">' +
          `      <div class="battle-resume-quest-name">${escapeHtml(title)}</div>` +
          `      <div class="battle-resume-progress">WAVE ${waveIdx}/${totalWaves} · 第 ${displayTurn} 回合</div>` +
          '      <div class="battle-resume-prompt">是否继续进行未完成的战斗？</div>' +
          '    </div>' +
          '    <div class="battle-modal-actions">' +
          `      <button id="battleResumeAbandonBtn" type="button" class="battle-official-btn"><img src="${tex.uiSpriteUrl('common_btn02_01.png')}" alt="" draggable="false" /><span class="dark">放弃</span></button>` +
          `      <button id="battleResumeContinueBtn" type="button" class="battle-official-btn"><img src="${tex.uiSpriteUrl('common_btn01_01.png')}" alt="" draggable="false" /><span class="light">继续</span></button>` +
          '    </div>' +
          '  </div>' +
          '</div>';
        this.els.modalBackdrop.classList.remove('hidden');

        this.els.modalBackdrop.querySelector('#battleResumeContinueBtn').onclick = () => {
          this.chooseResume('continue');
        };
        this.els.modalBackdrop.querySelector('#battleResumeAbandonBtn').onclick = () => {
          this.chooseResume('abandon');
        };
      });

      this.diagnostics.resumeModalOpen = false;
      this.rootEl.classList.remove('modal-only-mode');
      this.els.modalBackdrop.classList.add('hidden');
      this.els.modalBackdrop.innerHTML = '';

      if (decision === 'continue') {
        if (this.stageBridge && typeof this.stageBridge.stopNonBattleStage === 'function') {
          this.stageBridge.stopNonBattleStage();
        }
        // Clone resumeResp into gameFrame's JS realm (preserving `offlineResumeHydration` so TopPage.js
        // swaps in its full `cnResumeModels` and routes cleanly to #/QuestBackground).
        let safeResumeResp = resumeResp;
        try {
          const w = this.gameFrame && this.gameFrame.contentWindow;
          safeResumeResp =
            w && w.JSON && typeof w.JSON.parse === 'function'
              ? w.JSON.parse(JSON.stringify(resumeResp))
              : resumeResp;
        } catch {
          safeResumeResp = resumeResp;
        }
        emitArg(safeResumeResp);
        const api = getBattleApi();
        const engine = api.BattleEngine.fromSaveSnapshot(snap, {
          userQuestBattleResultId: questId,
        });
        const isArena = Boolean(startJson.isArena) || engine.model.isArena();
        const resultUrl =
          startJson.resultUrl ||
          (isArena ? '/magica/index.html#/ArenaResult' : '/magica/index.html#/QuestResult');
        const retireUrl =
          startJson.retireUrl ||
          (isArena ? '/magica/index.html#/ArenaFreeRank' : '/magica/index.html#/MainQuest');

        await this._mountBattleSession({
          mode: isArena ? 'arena' : 'quest',
          engine,
          meta: {
            questId,
            resultUrl,
            retireUrl,
            isArena,
            questLoop: Boolean(startJson.questLoop),
            resumed: true,
          },
          persistStart: true,
        });
        return true;
      }

      // Abandon path: handle heart/group battle recoveryEpoch vs normal/arena abandon
      const isHeart =
        questId.startsWith('offline-heart-') ||
        (snap && snap.input && snap.input.battleType === 'GROUP_BATTLE_EVENT');
      const abandonBody = { userQuestBattleResultId: questId, confirm: true };
      if (isHeart) {
        const rc = dispatchOfflineSync('POST', '/magica/api/quest/native/recovery/check', {});
        const epoch = rc && rc.body && rc.body.pendingBattle && rc.body.pendingBattle.recoveryEpoch;
        if (typeof epoch === 'number' && epoch >= 1) {
          abandonBody.recoveryEpoch = epoch;
        }
      }
      dispatchOfflineSync('POST', '/magica/api/quest/native/recovery/abandon', abandonBody);
      this._clearStartSave();
      this._teardownBattle(true);
      emitZero();
      return false;
    }

    chooseResume(action) {
      if (!this.resumeModalState) return false;
      const fn = this.resumeModalState.resolve;
      this.resumeModalState = null;
      fn(action === 'continue' ? 'continue' : 'abandon');
      return true;
    }

    async _checkServerPendingRecovery(cbName, emitZero) {
      const checkReply = dispatchOfflineSync('POST', '/magica/api/quest/native/recovery/check', {});
      const pending =
        checkReply &&
        checkReply.status === 200 &&
        checkReply.body &&
        checkReply.body.resultCode !== 'error' &&
        checkReply.body.pendingBattle
          ? checkReply.body.pendingBattle
          : null;

      if (!pending || !pending.userQuestBattleResultId) {
        return false;
      }

      const questId = String(pending.userQuestBattleResultId);
      const recoveryKind = pending.recoveryKind ? String(pending.recoveryKind) : '';
      const isGroupBattle =
        recoveryKind === 'GROUP_BATTLE_EVENT' || questId.startsWith('offline-heart-');
      const isPreparationOnly = pending.preparationOnly === true;
      const canRestart =
        !isGroupBattle &&
        !pending.scene0StoryOnly &&
        pending.canRestart !== false;

      const kindLabels = {
        ARENA: '镜层对战',
        ARENA_MISSION: '镜层任务',
        ORIGINAL_ARENA_RANKING: '镜层排行战',
        LOCAL_ARENA_RANKING: '本地镜层排行战',
        GROUP_BATTLE_EVENT: '心魔战 / 团体战',
        EXTERMINATION_EVENT: '歼灭战',
      };
      const kindLabel = pending.scene0StoryOnly
        ? 'Scene0 剧情节点'
        : kindLabels[recoveryKind] || '常规关卡';
      const detailLine = pending.questBattleId
        ? `${kindLabel}（关卡 #${pending.questBattleId} / ${questId}）`
        : `${kindLabel}（${questId}）`;

      const modalTitle = isPreparationOnly ? '发现未进入战斗的出击预约' : '发现未结算的离线战斗记录';
      const modalHint = isPreparationOnly
        ? '该出击预约尚未消耗 AP/BP，且本地无回合断点存档。<br/>可继续进入该场战斗，或取消预约以解除存档锁定（修复 409 冲突）。'
        : '本地缺少回合断点存档（start.json），无法原地续接当前回合。<br/>请重新开战或放弃本场战斗，以解除存档锁定并恢复正常游玩。';
      const cancelLabel = isGroupBattle
        ? '放弃心魔战'
        : isPreparationOnly
          ? '取消出击预约'
          : '放弃本场战斗';
      const restartLabel = isPreparationOnly ? '继续进入战斗' : '重新开始战斗';

      this._setActive(true);
      this.rootEl.classList.add('modal-only-mode');
      this.els.arena.classList.add('hidden');
      if (this.els.sdStage) this.els.sdStage.classList.add('hidden');
      this.els.bottomDeck.classList.add('hidden');
      this.els.mirrorEl.classList.add('hidden');
      this.els.title.textContent = modalTitle;
      if (this.els.waveVal) this.els.waveVal.textContent = isPreparationOnly ? '预约' : '恢复';
      if (this.els.turnVal) this.els.turnVal.textContent = kindLabel;

      const tex = getUiTex();
      this.diagnostics.resumeModalOpen = true;
      const decision = await new Promise((resolve) => {
        this.resumeModalState = { resolve };
        this.els.modalBackdrop.innerHTML =
          `<div class="battle-modal-card battle-popup-official">` +
          `  <img class="battle-popup-bg-img" src="${tex.uiSpriteUrl('popup_bg03.png')}" alt="" draggable="false" />` +
          '  <div class="battle-popup-content">' +
          `    <div class="battle-popup-header-title">${escapeHtml(modalTitle)}</div>` +
          '    <div class="battle-modal-body">' +
          `      <div class="battle-resume-quest-name">${escapeHtml(detailLine)}</div>` +
          `      <div class="battle-resume-prompt">${modalHint}</div>` +
          '    </div>' +
          '    <div class="battle-modal-actions">' +
          `      <button id="battleResumeAbandonBtn" type="button" class="battle-official-btn"><img src="${tex.uiSpriteUrl('common_btn02_01.png')}" alt="" draggable="false" /><span class="dark">${escapeHtml(cancelLabel)}</span></button>` +
          (canRestart
            ? `      <button id="battleResumeContinueBtn" type="button" class="battle-official-btn"><img src="${tex.uiSpriteUrl('common_btn01_01.png')}" alt="" draggable="false" /><span class="light">${escapeHtml(restartLabel)}</span></button>`
            : '') +
          '    </div>' +
          '  </div>' +
          '</div>';
        this.els.modalBackdrop.classList.remove('hidden');

        const abandonBtn = this.els.modalBackdrop.querySelector('#battleResumeAbandonBtn');
        if (abandonBtn) {
          abandonBtn.onclick = () => this.chooseResume('abandon');
        }
        const continueBtn = this.els.modalBackdrop.querySelector('#battleResumeContinueBtn');
        if (continueBtn) {
          continueBtn.onclick = () => this.chooseResume('continue');
        }
      });

      this.diagnostics.resumeModalOpen = false;
      this.rootEl.classList.remove('modal-only-mode');
      this.els.modalBackdrop.classList.add('hidden');
      this.els.modalBackdrop.innerHTML = '';

      if (decision === 'continue' && canRestart) {
        const restartBody = { userQuestBattleResultId: questId };
        if (typeof pending.recoveryEpoch === 'number') {
          restartBody.recoveryEpoch = pending.recoveryEpoch;
        }
        const restartReply = dispatchOfflineSync(
          'POST',
          '/magica/api/quest/native/recovery/restart',
          restartBody
        );
        if (
          restartReply &&
          restartReply.status === 200 &&
          restartReply.body &&
          restartReply.body.resultCode !== 'error'
        ) {
          const restarted = await this._invokeFrontendOfflineRestart(restartReply.body, cbName);
          if (restarted) {
            return true;
          }
        }
        this.showToast('重新进入该场战斗失败，请点击取消/放弃以解除锁定。', true);
        return this._checkServerPendingRecovery(cbName, emitZero);
      }

      // Cancel unpaid preparation or abandon paid battle cleanly
      let releaseReply = null;
      if (isGroupBattle) {
        releaseReply = dispatchOfflineSync('POST', '/magica/api/quest/native/recovery/abandon', {
          userQuestBattleResultId: questId,
          confirm: true,
          recoveryEpoch: typeof pending.recoveryEpoch === 'number' ? pending.recoveryEpoch : 1,
        });
      } else if (isPreparationOnly) {
        releaseReply = dispatchOfflineSync('POST', '/magica/api/quest/native/recovery/cancel', {
          userQuestBattleResultId: questId,
          recoveryEpoch: typeof pending.recoveryEpoch === 'number' ? pending.recoveryEpoch : 0,
        });
      } else {
        releaseReply = dispatchOfflineSync('POST', '/magica/api/quest/native/recovery/abandon', {
          userQuestBattleResultId: questId,
          confirm: true,
        });
      }

      this._clearStartSave();
      this._clearSendSave();
      this._teardownBattle(true);

      if (releaseReply && releaseReply.status === 200) {
        this.showToast(isPreparationOnly ? '已取消未完成的出击预约，可正常游玩。' : '已放弃未完成的战斗记录，可正常游玩。');
      } else {
        const errCode =
          (releaseReply && releaseReply.body && releaseReply.body.errorCode) || 'recovery_release_failed';
        this.showToast(`清理战斗状态返回异常 (${errCode})`, true);
      }
      emitZero();
      return true;
    }

    _invokeFrontendOfflineRestart(restartResponse, cbName) {
      return new Promise((resolve) => {
        const w = this.gameFrame && this.gameFrame.contentWindow;
        if (!w || typeof w.require !== 'function') {
          this._teardownBattle(true);
          resolve(false);
          return;
        }
        try {
          if (typeof w.$ === 'function') {
            w.$('#commandDiv').off(cbName || 'saveDataCallback');
          }
          w.require(
            ['DeckUtil'],
            (util) => {
              if (!util || typeof util.offlineRestartQuest !== 'function') {
                this._teardownBattle(true);
                resolve(false);
                return;
              }
              try {
                // Clone into gameFrame's JS realm so `b[c] instanceof Array` in backboneCommon.responseSetStorage is true!
                const localResponse = w.JSON.parse(JSON.stringify(restartResponse));
                // Hide modal backdrop; offlineRestartQuest will dispatch 271 -> startQuestOrArena
                this._teardownBattle(true);
                util.offlineRestartQuest(localResponse);
                resolve(true);
              } catch (err) {
                console.warn('[BattleStage] offlineRestartQuest failed:', err);
                this._teardownBattle(true);
                resolve(false);
              }
            },
            () => {
              this._teardownBattle(true);
              resolve(false);
            }
          );
        } catch (err) {
          console.warn('[BattleStage] require DeckFormationUtil failed:', err);
          this._teardownBattle(true);
          resolve(false);
        }
      });
    }

    // =========================================================================
    // Command 275: startQuestReplay
    // =========================================================================

    async startReplay(payload, callbacks) {
      const data = payload && typeof payload === 'object' ? payload : {};
      const replayId = String(data.replayId || data.userQuestBattleReplayId || '').trim();
      const resultUrl = data.resultUrl ? String(data.resultUrl) : '';

      const finishReplay = () => {
        this._teardownBattle(true);
        if (callbacks && typeof callbacks.emitNoArg === 'function') {
          callbacks.emitNoArg('nativeCallback', 0);
        } else {
          this._emitGameCallback('nativeCallback', false, undefined);
        }
        this._setWebViewVisible(true);
        if (resultUrl) {
          this._navigateGameHash(resultUrl);
        }
      };

      if (!replayId) {
        this.showToast('回放数据为空，已返回上一页。');
        finishReplay();
        return false;
      }

      const reply = dispatchOfflineSync('POST', '/magica/api/quest/getReplayData', { replayId });
      const body = reply && reply.body ? reply.body : null;
      const replayNative =
        body && body.waveList && Array.isArray(body.waveList) && body.waveList.length > 0
          ? body
          : body && body.replayData && Array.isArray(body.replayData.waveList)
            ? body.replayData
            : null;

      if (!replayNative) {
        this.showToast('未找到可播放的战斗回放数据，已安全退出。');
        finishReplay();
        return false;
      }

      const api = getBattleApi();
      const engine = new api.BattleEngine(replayNative, {
        seed: 275275,
        userQuestBattleResultId: replayId,
      });

      await this._mountBattleSession({
        mode: 'replay',
        engine,
        meta: {
          questId: replayId,
          resultUrl,
          retireUrl: resultUrl,
          isArena: engine.model.isArena(),
          onCustomFinish: finishReplay,
        },
        persistStart: false,
      });
      this.setAuto(true);
      return true;
    }

    // =========================================================================
    // Command 1005: startMirrorBattle (Act 2 Mirror Story Replay, no result/send)
    // =========================================================================

    async startMirrorBattle(payload, callbacks) {
      const data = payload && typeof payload === 'object' ? payload : {};
      const resultUrl = String(data.resultUrl || '/magica/index.html#/StoryCollection');
      const retireUrl = String(data.retireUrl || resultUrl);

      let mirrorCfg = {
        game_clear: 6,
        game_over: 6,
        voice_list: [],
        bgm: 'bgm22_battle01',
      };
      try {
        const res = await fetch('/_battle/api/prologue?index=mirror', { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (json && json.ok && json.data) {
            mirrorCfg = Object.assign(mirrorCfg, json.data);
          }
        }
      } catch {}

      this._teardownBattle(false);
      this.sessionSeq += 1;
      this.mode = 'mirror';
      this.diagnostics.mode = 'mirror';
      this.diagnostics.questId = 'chapter2_mirror_battle';
      this.diagnostics.sessionsStarted += 1;

      const targetHits = Math.max(1, Number(mirrorCfg.game_clear) || 6);
      this.mirrorState = {
        hits: 0,
        targetHits,
        voices: Array.isArray(mirrorCfg.voice_list) ? mirrorCfg.voice_list : [],
        resultUrl,
        retireUrl,
        callbacks,
      };

      this._setActive(true);
      this.els.arena.classList.add('hidden');
      if (this.els.sdStage) this.els.sdStage.classList.add('hidden');
      this.els.bottomDeck.classList.add('hidden');
      this.els.mirrorEl.classList.remove('hidden');
      this.els.skipPrologueBtn.classList.add('hidden');
      if (this.els.viewToggleBtn) this.els.viewToggleBtn.classList.add('hidden');
      this.els.skillDrawerBtn.classList.add('hidden');
      this.els.autoBtn.classList.add('hidden');
      this.els.speedBtn.classList.add('hidden');
      this.els.title.textContent = '第二部 · 镜界决战回放';
      if (this.els.waveVal) this.els.waveVal.textContent = 'MIRROR';
      if (this.els.turnVal) this.els.turnVal.textContent = `0/${targetHits}`;
      this.els.chargePill.classList.add('hidden');
      this.els.modePill.textContent = '剧情回放';
      this.els.modePill.classList.remove('hidden');

      if (mirrorCfg.bgm && this.mediaRuntime && typeof this.mediaRuntime.playBgm === 'function') {
        void this.mediaRuntime.playBgm(mirrorCfg.bgm);
      }

      this._renderMirrorStage();
      return true;
    }

    _renderMirrorStage() {
      const st = this.mirrorState;
      if (!st || !this.els.mirrorEl) return;
      if (this.els.turnVal) this.els.turnVal.textContent = `${st.hits}/${st.targetHits}`;
      const pct = Math.min(100, Math.round((st.hits / st.targetHits) * 100));
      const done = st.hits >= st.targetHits;

      this.els.mirrorEl.innerHTML =
        '<div class="battle-mirror-emblem">✦</div>' +
        '<div style="font-size:20px;font-weight:700;color:#ffe49f;">无限镜界 · 第二部终局战斗回放</div>' +
        `<div style="font-size:13px;color:#d6c8eb;">击破进度：${st.hits} / ${st.targetHits} (${pct}%)</div>` +
        '<div style="width:420px;height:10px;border-radius:5px;background:rgba(255,255,255,0.12);overflow:hidden;border:1px solid rgba(255,255,255,0.28);">' +
        `  <div style="width:${pct}%;height:100%;background:linear-gradient(90deg,#68c7ff,#f69cff);transition:width 0.2s;"></div>` +
        '</div>' +
        '<div class="battle-modal-actions">' +
        (done
          ? '<button id="battleMirrorDoneBtn" type="button" class="battle-modal-btn primary">完成并返回</button>'
          : '<button id="battleMirrorHitBtn" type="button" class="battle-modal-btn primary">发动连携攻击</button>') +
        '  <button id="battleMirrorSkipBtn" type="button" class="battle-modal-btn secondary">跳过 / 退出</button>' +
        '</div>';

      const finishTo = (url) => {
        this._teardownBattle(true);
        this._setWebViewVisible(true);
        this._navigateGameHash(url);
      };

      const hitBtn = this.els.mirrorEl.querySelector('#battleMirrorHitBtn');
      if (hitBtn) {
        hitBtn.onclick = () => {
          st.hits += 1;
          this._playSeSafe('1004');
          const voice = st.voices[(st.hits - 1) % Math.max(1, st.voices.length)];
          if (voice && this.mediaRuntime && typeof this.mediaRuntime.playVoice === 'function') {
            void this.mediaRuntime.playVoice(voice);
          }
          if (st.hits >= st.targetHits) {
            this._renderMirrorStage();
            this._showBanner('MIRROR CLEAR!', 'combo-PUELLA', 900);
          } else {
            this._renderMirrorStage();
          }
        };
      }
      const doneBtn = this.els.mirrorEl.querySelector('#battleMirrorDoneBtn');
      if (doneBtn) doneBtn.onclick = () => finishTo(st.resultUrl);
      const skipBtn = this.els.mirrorEl.querySelector('#battleMirrorSkipBtn');
      if (skipBtn) skipBtn.onclick = () => finishTo(st.retireUrl);
    }

    // =========================================================================
    // Command 331: Real Prologue Battle (`prologueBattle1..3.json`)
    // =========================================================================

    async startPrologueBattle(index, opts) {
      const idx = Number(index) || 1;
      const onComplete = (opts && opts.onComplete) || (() => {});

      let rawBattle = null;
      try {
        const res = await fetch(`/_battle/api/prologue?index=${encodeURIComponent(String(idx))}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const json = await res.json();
          if (json && json.ok && json.data) {
            rawBattle = json.data;
          }
        }
      } catch {}

      if (!rawBattle || !Array.isArray(rawBattle.waveList) || rawBattle.waveList.length === 0) {
        onComplete({ skipped: true, reason: 'missing_prologue_battle' });
        return false;
      }

      const api = getBattleApi();
      const engine = new api.BattleEngine(rawBattle, {
        seed: 331000 + idx,
        userQuestBattleResultId: `prologue-${idx}`,
      });

      await this._mountBattleSession({
        mode: 'prologue',
        engine,
        meta: {
          questId: `prologue-${idx}`,
          prologueIndex: idx,
          resultUrl: '',
          retireUrl: '',
          isArena: false,
          onCustomFinish: (res) => {
            this._teardownBattle(true);
            onComplete(res || { skipped: false });
          },
        },
        persistStart: false,
      });
      return true;
    }

    skipPrologueBattle() {
      if (!this.active || this.mode !== 'prologue') return false;
      const cb = this.sessionMeta && this.sessionMeta.onCustomFinish;
      this._teardownBattle(true);
      if (typeof cb === 'function') cb({ skipped: true });
      return true;
    }

    // =========================================================================
    // Mount & Teardown Battle Session
    // =========================================================================

    async _mountBattleSession({ mode, engine, meta, persistStart }) {
      this._teardownBattle(false);
      const seq = ++this.sessionSeq;

      this.mode = mode;
      this.engine = engine;
      this.sessionMeta = meta;
      this.autoEnabled = false;
      this.isAnimating = false;
      this.isSettling = false;
      this.skillDrawerOpen = false;
      this.deckMode = 'deck';
      this.subModalKind = null;
      this.unitDetailOpen = false;
      this.unitDetailUid = null;
      this.pauseModalOpen = false;
      this.continueModalOpen = false;
      this.playedStoryIds.clear();
      this.actingUid = null;
      this.hitUids.clear();
      this.chestDropCount = 0;
      if (this.els && this.els.chestVal) {
        this.els.chestVal.textContent = '0';
      }

      this.diagnostics.mode = mode;
      this.diagnostics.questId = meta.questId || null;
      this.diagnostics.lastResult = null;
      this.diagnostics.lastFailedType = null;
      this.diagnostics.sessionsStarted += 1;

      this._setActive(true);
      if (this.rootEl) {
        this.rootEl.classList.remove('modal-only-mode');
      }
      if (this.stageBridge && typeof this.stageBridge.stopNonBattleStage === 'function') {
        this.stageBridge.stopNonBattleStage();
      }
      this._applyStageModeUi();
      this.els.bottomDeck.classList.remove('hidden');
      this.els.mirrorEl.classList.add('hidden');
      this.els.chargePill.classList.remove('hidden');
      if (this.els.viewToggleBtn) this.els.viewToggleBtn.classList.remove('hidden');
      this.els.skillDrawerBtn.classList.remove('hidden');
      this.els.autoBtn.classList.remove('hidden');
      this.els.speedBtn.classList.remove('hidden');
      this.els.skipPrologueBtn.classList.toggle('hidden', mode !== 'prologue');

      if (this.battleClock) {
        this.battleClock.reset();
        this.battleClock.setRapidScale(this.speedLevel);
      }
      this._startStageLoop();

      if (mode === 'prologue') {
        this.els.modePill.textContent = `序章战斗 ${meta.prologueIndex || 1}/3`;
        this.els.modePill.classList.remove('hidden');
      } else if (mode === 'arena') {
        this.els.modePill.textContent = '镜层 ARENA';
        this.els.modePill.classList.remove('hidden');
      } else if (mode === 'replay') {
        this.els.modePill.textContent = '战斗回放';
        this.els.modePill.classList.remove('hidden');
      } else {
        this.els.modePill.classList.add('hidden');
      }

      this._syncShadowsFromLiveModel();
      if (persistStart) {
        this._persistStartSave();
      }
      await Promise.all([this._ensureI18nLoaded(), this._resolveCurrentWaveAssets()]);
      if (seq !== this.sessionSeq) return;

      this._playBgmForCurrentWave();
      this._hideTipsOverlay();
      this._renderAll();

      // Play initial wave story if configured (not on resumed turn > 0)
      const wave = this.engine.model.waves[this.engine.model.currentWaveIndex];
      if (wave && wave.storyId && !meta.resumed && mode !== 'replay') {
        await this._playMidBattleStories([wave.storyId], seq);
      }

      // Battle start voice (VoiceType 1 / 42) by leader or first living ally
      if (seq === this.sessionSeq && !meta.resumed && mode !== 'replay' && !this.engine.isFinished()) {
        const livingAllies = this.engine.model.playerCamp.getLivingBodies();
        const speaker = livingAllies.find((u) => u.leader) || livingAllies[0] || null;
        if (speaker) {
          this._playUnitVoiceType(speaker, 1);
        }
      }

      if (this.engine.isFinished() && seq === this.sessionSeq) {
        await this._handleBattleFinished(seq);
      }
    }

    _teardownBattle(hideLayer) {
      this.sessionSeq += 1;
      this._clearPendingTimers();
      this._stopStageLoop();
      this._stopSkillMovie(false);
      this._hideCutinLayer();
      this._setBgmDucking(false);
      this.activeTicketPlayback = null;
      this.activeSkillDirector = null;
      this.lastVoiceNumByUid.clear();
      this._cancelConnectDrag();
      this._suppressClickUntil = 0;
      this._lastAttackPlayerUid = 0;
      this._hideTooltip();
      this._hideTipsOverlay();
      this._hideActionCutin();
      if (this.rootEl) {
        this.rootEl.classList.remove('modal-only-mode', 'is-connect-dragging');
      }
      this.mirrorState = null;
      this.autoEnabled = false;
      this.isAnimating = false;
      this.isSettling = false;
      this.skillDrawerOpen = false;
      this.deckMode = 'deck';
      this.subModalKind = null;
      this.unitDetailOpen = false;
      this.unitDetailUid = null;
      this.pauseModalOpen = false;
      this.continueModalOpen = false;
      if (this.resumeModalState) {
        this.resumeModalState = null;
      }
      if (this.battleClock) {
        this.battleClock.reset();
      }
      if (this.armatureRenderer) {
        this.armatureRenderer.connectEligiblePosSet.clear();
        this.armatureRenderer.connectHoverPos = null;
        this.armatureRenderer.selectedActorPosSet.clear();
        this.armatureRenderer.clearAvatars();
      }
      this.sdLoadedUids.clear();
      this.sdFallbackUids.clear();
      this.diagnostics.autoEnabled = false;
      this.diagnostics.isAnimating = false;
      this.diagnostics.resumeModalOpen = false;
      this.diagnostics.continueModalOpen = false;
      this.diagnostics.sdLoadedCount = 0;
      this.diagnostics.sdFallbackCount = 0;
      this.engine = null;
      this.sessionMeta = null;
      this.mode = null;
      this.shadowByUid.clear();
      this.actingUid = null;
      this.hitUids.clear();

      if (this.els) {
        this.els.skillDrawer.classList.add('hidden');
        this.els.modalBackdrop.classList.add('hidden');
        this.els.modalBackdrop.innerHTML = '';
        if (this.els.unitDetailOverlay) {
          this.els.unitDetailOverlay.classList.add('hidden');
          this.els.unitDetailOverlay.innerHTML = '';
        }
        if (this.els.selectedQueue) {
          this.els.selectedQueue.classList.add('hidden');
          this.els.selectedQueue.innerHTML = '';
        }
        if (this.els.bossHpBar) {
          this.els.bossHpBar.classList.add('hidden');
          this.els.bossHpBar.innerHTML = '';
        }
        if (this.els.fieldArtBtn) this.els.fieldArtBtn.classList.add('hidden');
        if (this.els.autoBanner) this.els.autoBanner.classList.add('hidden');
        this.els.banner.classList.add('hidden');
        this.els.popupsLayer.innerHTML = '';
        if (this.els.indicateLayer) this.els.indicateLayer.innerHTML = '';
        if (this.els.sdHudLayer) this.els.sdHudLayer.innerHTML = '';
        this._clearFxSvg();
      }
      if (hideLayer) {
        this._setActive(false);
      }
    }

    // =========================================================================
    // Asset Probing (Zero 404 Console Errors)
    // =========================================================================

    _unitArtKey(unit, kind) {
      return `${unit.cardId || ''}:${unit.charId || ''}:${unit.miniCharId || ''}:${kind}`;
    }

    _syncBgImgVisibility() {
      if (!this.els || !this.els.bgImg) return;
      const hasParallaxCanvasBg =
        this.stageMode === 'sd' &&
        Boolean(this.bgLayers && (this.bgLayers.far || this.bgLayers.near || this.bgLayers.ground));
      if (this.bgUrl && !hasParallaxCanvasBg) {
        this.els.bgImg.src = this.bgUrl;
        this.els.bgImg.classList.remove('hidden');
      } else {
        this.els.bgImg.classList.add('hidden');
      }
    }

    async _resolveCurrentWaveAssets() {
      if (!this.engine) return;
      const wave = this.engine.model.waves[this.engine.model.currentWaveIndex];
      const fieldId = wave && wave.field ? String(wave.field) : '';
      const tokens = [];
      for (const u of this.engine.model.playerCamp.getBodyUnits()) {
        tokens.push(this._unitArtKey(u, 'face'));
        tokens.push(this._unitArtKey(u, 'disc'));
        tokens.push(this._unitArtKey(u, 'bust'));
      }
      for (const u of this.engine.model.enemyCamp.getBodyUnits()) {
        tokens.push(this._unitArtKey(u, 'enemy'));
      }
      const qp = new URLSearchParams();
      if (fieldId) qp.set('bg', fieldId);
      if (tokens.length > 0) qp.set('units', tokens.join(','));

      try {
        const res = await fetch(`/_battle/api/resolve-assets?${qp.toString()}`, { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          this.bgUrl = json.bgUrl || null;
          this.bgLayers =
            json.bgLayers && typeof json.bgLayers === 'object'
              ? json.bgLayers
              : { far: this.bgUrl, near: null, ground: null };
          if (json.units && typeof json.units === 'object') {
            for (const [k, v] of Object.entries(json.units)) {
              this.unitArtMap.set(k, v || null);
            }
          }
        }
      } catch {
        this.bgUrl = null;
        this.bgLayers = { far: null, near: null, ground: null };
      }

      if (this.armatureRenderer && typeof this.armatureRenderer.setBackgroundLayers === 'function') {
        await this.armatureRenderer.setBackgroundLayers(this.bgLayers);
      }
      this._syncBgImgVisibility();

      // Load real SD mini armatures in parallel for Stage 2A
      await this._loadSdAvatarsForWave(this.sessionSeq);
    }

    // =========================================================================
    // Shadow State Management
    // =========================================================================

    _syncShadowsFromLiveModel() {
      if (!this.engine) return;
      this.shadowByUid.clear();
      for (const u of this.engine.model.playerCamp.getBodyUnits()) {
        this.shadowByUid.set(u.uniqueId, u.toShadowSnapshot());
      }
      for (const u of this.engine.model.enemyCamp.getBodyUnits()) {
        this.shadowByUid.set(u.uniqueId, u.toShadowSnapshot());
      }
    }

    _applySnapshotsToShadow(snapshots) {
      if (!Array.isArray(snapshots)) return;
      for (const snap of snapshots) {
        if (snap && snap.isBody) {
          this.shadowByUid.set(snap.uniqueId, snap);
        }
      }
    }

    // =========================================================================
    // Rendering (Header, 3x3 Enemy & Player Grids, Disc Hand, Magia, Skill Drawer)
    // =========================================================================

    _renderAll() {
      if (!this.engine) return;
      const tex = getUiTex();
      const st = this.engine.getBattleState();
      const scenario = this.engine.model.rawInput.scenario || {};
      const titleText =
        [scenario.title, scenario.titleExtend].filter(Boolean).map((s) => this._t(s)).join(' · ') ||
        (this.mode === 'arena' ? '镜层对战' : '战术战斗');

      if (this.els.title) this.els.title.textContent = titleText;
      if (this.els.waveVal) {
        this.els.waveVal.textContent = `${st.waveIndex + 1}/${st.totalWaves}`;
      }
      const displayTurn = Math.min(99, st.totalTurn + (this.isAnimating ? 0 : 1));
      const limitTurn = Number(this.engine.model.limitTurn) || 0;
      if (this.els.turnVal) {
        this.els.turnVal.textContent = limitTurn > 0 ? `${displayTurn}/${limitTurn}` : String(displayTurn);
      }
      if (this.els.turnBgImg) {
        const turnFrame =
          limitTurn > 0
            ? displayTurn >= limitTurn
              ? 'hd_turn_ex2.png'
              : 'hd_turn_ex1.png'
            : 'hd_turn.png';
        this.els.turnBgImg.src = tex.uiSpriteUrl(turnFrame);
        if (this.els.turnPill) {
          this.els.turnPill.classList.toggle('is-limit', limitTurn > 0);
        }
      }
      if (this.els.chestVal) {
        this.els.chestVal.textContent = String(this.chestDropCount || 0);
      }

      // Official Charge Counter (`UI_CHARGE_POS` right side; shown only when charge > 0 in SD mode)
      this._renderChargeWidget(st.playerChargeCount);
      this._renderFieldArtButton();
      this._renderSelectedQueue();
      this._renderBossHpBar();

      // Official AUTO & Rapid Speed button states
      this.els.autoBtn.classList.toggle('active', this.autoEnabled);
      if (this.els.autoImg) {
        this.els.autoImg.src = tex.uiSpriteUrl(
          this.autoEnabled ? 'hd_menu_auto_on.png' : 'hd_menu_auto_off.png'
        );
      }
      if (this.els.autoBanner) {
        this.els.autoBanner.classList.toggle('hidden', !(this.autoEnabled && this.stageMode === 'sd'));
      }
      if (this.els.speedImg) {
        this.els.speedImg.src = tex.uiSpriteUrl(
          this.speedLevel > 1 ? 'rapid_button_02.png' : 'rapid_button_01.png'
        );
      }
      if (this.els.speedLabel) {
        this.els.speedLabel.textContent = `x${this.speedLevel}.0`;
      }

      this.diagnostics.waveIndex = st.waveIndex;
      this.diagnostics.totalWaves = st.totalWaves;
      this.diagnostics.totalTurn = st.totalTurn;
      this.diagnostics.autoEnabled = this.autoEnabled;
      this.diagnostics.speedLevel = this.speedLevel;
      this.diagnostics.isAnimating = this.isAnimating;

      this._applyStageModeUi();
      this._syncDeckModeUi();
      this._renderBattlefield();
      this._renderMagiaBar();
      this._renderDiscHand();

      if (this.skillDrawerOpen || this.deckMode === 'skill') {
        this._renderSkillDrawer();
      }
    }

    _renderChargeWidget(chargeCount) {
      const el = this.els && this.els.chargePill;
      if (!el) return;
      const count = Math.max(0, Number(chargeCount) || 0);
      if (this.stageMode === 'card') {
        el.classList.remove('hidden');
        el.classList.add('is-card-pill');
        el.innerHTML = `⚡ Charge ×${count}`;
        return;
      }
      el.classList.remove('is-card-pill');
      if (count <= 0) {
        el.classList.add('hidden');
        el.innerHTML = '';
        return;
      }
      const tex = getUiTex();
      el.classList.remove('hidden');
      el.innerHTML =
        `<img class="battle-charge-bg" src="${tex.uiSpriteUrl('qb_cg_mk_01.png')}" alt="" draggable="false" />` +
        `<img class="battle-charge-tx" src="${tex.uiSpriteUrl('qb_cg_tx.png')}" alt="Charge" draggable="false" />` +
        `<div class="battle-charge-num">${tex.renderSpriteDigitsHtml(count, 'qb_charge_nm', 24)}</div>`;
    }

    _renderFieldArtButton() {
      const btn = this.els && this.els.fieldArtBtn;
      if (!btn || !this.engine) return;
      const fields = this._getActiveFieldArts();
      btn.classList.toggle('hidden', fields.length === 0 || this.stageMode !== 'sd');
    }

    _getActiveFieldArts() {
      if (!this.engine || !this.engine.model) return [];
      const m = this.engine.model;
      const raw =
        (Array.isArray(m.fieldArts) && m.fieldArts) ||
        (Array.isArray(m.activeFieldArts) && m.activeFieldArts) ||
        (m.rawInput && m.rawInput.scenario && Array.isArray(m.rawInput.scenario.fieldArtList) && m.rawInput.scenario.fieldArtList) ||
        [];
      return raw.filter(Boolean);
    }

    _renderSelectedQueue() {
      const el = this.els && this.els.selectedQueue;
      if (!el || !this.engine) return;
      const selected = this.engine.getSelectedCommands();
      if (selected.length === 0 || this.stageMode !== 'sd') {
        el.classList.add('hidden');
        el.innerHTML = '';
        return;
      }
      const tex = getUiTex();
      const hand = this.engine.getHand();
      const playerCamp = this.engine.model.playerCamp;
      const firstCmd = selected[0];
      let firstKind = '';
      if (firstCmd && firstCmd.kind === 'DISC') {
        const d0 = hand.find((d) => d.discId === firstCmd.discId);
        if (d0) firstKind = discMeta(d0.discType).kind;
      }
      let bonusBannerText = '';
      let bonusTagText = '';
      let bonusTagCls = '';
      if (firstKind === 'accele') {
        bonusBannerText = '所有行动盘Magia获得量提升中';
        bonusTagText = 'Magia提升';
        bonusTagCls = 'accele';
      } else if (firstKind.startsWith('blast')) {
        bonusBannerText = '所有行动盘伤害提升中';
        bonusTagText = '伤害提升';
        bonusTagCls = 'blast';
      } else if (firstKind === 'charge') {
        bonusBannerText = '所有行动盘Charge数提升中';
        bonusTagText = 'Charge+';
        bonusTagCls = 'charge';
      }

      const itemsHtml = selected
        .map((cmd, i) => {
          let owner = null;
          let baseFrame = 'ui_command_11.png';
          let txFrame = 'ui_command_tx_01.png';
          let badgeHtml = '';
          if (cmd.kind === 'DISC') {
            const d = hand.find((x) => x.discId === cmd.discId);
            if (d) {
              owner =
                cmd.connectReceiverPos !== undefined
                  ? playerCamp.getUnitByPos(cmd.connectReceiverPos)
                  : playerCamp.getUnitById(d.ownerUniqueId);
              const meta = discMeta(d.discType);
              baseFrame = meta.baseFrame;
              txFrame = meta.txFrame;
            }
          } else if (cmd.kind === 'MAGIA' || cmd.kind === 'DOPPEL') {
            owner = playerCamp.getUnitByPos(cmd.casterPos);
            baseFrame = cmd.kind === 'DOPPEL' ? 'doppel_d_01.png' : 'magia_d_01.png';
            txFrame = cmd.kind === 'DOPPEL' ? 'ui_command_tx_06.png' : 'ui_command_tx_05.png';
          }
          if (i > 0 && bonusTagText) {
            badgeHtml = `<span class="battle-sq-bonus-tag ${bonusTagCls}">${bonusTagText}</span>`;
          }
          const artUrl = owner
            ? this.unitArtMap.get(this._unitArtKey(owner, 'disc')) ||
              this.unitArtMap.get(this._unitArtKey(owner, 'face')) ||
              ''
            : '';
          const arrowHtml =
            i < selected.length - 1
              ? `<img class="battle-sq-arrow" src="${tex.uiSpriteUrl('ui_arrow_cm.png')}" alt="" draggable="false" />`
              : '';
          return (
            `<button type="button" class="battle-sq-disc" data-sel-idx="${i}" title="点击取消该行动盘">` +
            badgeHtml +
            `  <img class="battle-sq-base" src="${tex.uiSpriteUrl(baseFrame)}" alt="" draggable="false" />` +
            (artUrl ? `  <img class="battle-sq-face" src="${escapeHtml(artUrl)}" alt="" draggable="false" />` : '') +
            `  <img class="battle-sq-tx" src="${tex.uiSpriteUrl(txFrame)}" alt="" draggable="false" />` +
            '</button>' +
            arrowHtml
          );
        })
        .join('');

      el.innerHTML =
        `<div class="battle-sq-row">${itemsHtml}</div>` +
        (bonusBannerText
          ? `<div class="battle-sq-banner ${bonusTagCls}">${escapeHtml(bonusBannerText)}</div>`
          : '');
      el.classList.remove('hidden');

      el.querySelectorAll('.battle-sq-disc').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (this.isAnimating || this.autoEnabled) return;
          const idx = Number(btn.dataset.selIdx);
          if (Number.isFinite(idx) && this.engine.cancelDisc(idx)) {
            this._playSeSafe('1003');
            this._renderAll();
          }
        });
      });
    }

    _renderBossHpBar() {
      const el = this.els && this.els.bossHpBar;
      if (!el || !this.engine || this.stageMode !== 'sd') {
        if (el) el.classList.add('hidden');
        return;
      }
      const boss = this.engine.model.enemyCamp
        .getBodyUnits()
        .find((u) => {
          const snap = this.shadowByUid.get(u.uniqueId) || u.toShadowSnapshot();
          return !snap.isDead && (u.bossType >= 2 || (u.partUnits && u.partUnits.length > 0));
        });
      if (!boss) {
        el.classList.add('hidden');
        el.innerHTML = '';
        return;
      }
      const tex = getUiTex();
      const snap = this.shadowByUid.get(boss.uniqueId) || boss.toShadowSnapshot();
      const hpPct = snap.maxHp > 0 ? Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100)) : 0;
      const barrierPct =
        snap.maxHp > 0 && snap.barrierHp > 0
          ? Math.max(2, Math.min(100, (snap.barrierHp / snap.maxHp) * 100))
          : 0;
      const hasMp = snap.maxMp > 0;
      const isDoppelTier = snap.mp >= 1000;
      const mpPct = hasMp
        ? isDoppelTier
          ? Math.min(100, ((snap.mp - 1000) / Math.max(1000, snap.maxMp - 1000)) * 100 || 100)
          : Math.min(100, (snap.mp / 1000) * 100)
        : 0;
      const statusIcons = this._collectUnitStatusIconIds(boss, snap).slice(0, 7);
      const hasSelected = this.engine.getSelectedCommands().length > 0;
      el.classList.toggle('shifted', hasSelected);
      el.innerHTML =
        '<div class="battle-boss-bar-inner">' +
        `  <div class="battle-boss-name-plate"><img src="${tex.uiSpriteUrl('boss_hp_name.png')}" alt="" draggable="false" /><span>${escapeHtml(this._t(boss.name || 'BOSS'))}</span></div>` +
        '  <div class="battle-boss-gauge-wrap">' +
        `    <img class="battle-boss-bg" src="${tex.uiSpriteUrl(hasMp ? 'boss_hp_bg.png' : 'boss_hp_bg_02.png')}" alt="" draggable="false" />` +
        `    <img class="battle-boss-align" src="${tex.alignIconUrl(snap.align)}" alt="" draggable="false" />` +
        '    <div class="battle-boss-hp-clip">' +
        `      <div class="battle-boss-bar-fill" style="width:${hpPct.toFixed(1)}%"><img src="${tex.uiSpriteUrl('boss_hp_bar01.png')}" alt="" draggable="false" /></div>` +
        (barrierPct > 0
          ? `      <div class="battle-boss-bar-fill barrier" style="width:${barrierPct.toFixed(1)}%"><img src="${tex.uiSpriteUrl('boss_hp_bar01_ex.png')}" alt="" draggable="false" /></div>`
          : '') +
        '    </div>' +
        (hasMp
          ? '<div class="battle-boss-mp-clip">' +
            `  <div class="battle-boss-bar-fill" style="width:${mpPct.toFixed(1)}%"><img src="${tex.uiSpriteUrl(isDoppelTier ? 'boss_hp_bar03.png' : 'boss_hp_bar02.png')}" alt="" draggable="false" /></div>` +
            '</div>'
          : '') +
        `    <span class="battle-boss-hp-txt">${formatNum(snap.hp)} / ${formatNum(snap.maxHp)}</span>` +
        '  </div>' +
        (statusIcons.length > 0
          ? `<div class="battle-boss-status-row">${statusIcons.map((id) => `<img src="${tex.statusIconUrl(id, false)}" alt="" draggable="false" />`).join('')}</div>`
          : '') +
        '</div>';
      el.classList.remove('hidden');
    }

    _collectUnitStatusIconIds(unit, snap) {
      const tex = getUiTex();
      const ids = [];
      const seen = new Set();
      if (snap && snap.barrierHp > 0) {
        ids.push(1090);
        seen.add(1090);
      }
      for (const act of (unit && unit.artActs) || []) {
        if (act.isRemoved || act.isInvalid) continue;
        const id = tex.resolveStatusIconId(act);
        if (id > 0 && !seen.has(id)) {
          seen.add(id);
          ids.push(id);
        }
      }
      return ids;
    }

    _renderBattlefield() {
      if (!this.engine) return;
      if (this.stageMode === 'sd') {
        this._renderSdHudLayer();
      } else {
        this._renderEnemyGrid();
        this._renderPlayerGrid();
      }
    }

    _renderSdHudLayer() {
      const hudLayer = this.els && this.els.sdHudLayer;
      const core = root.MagiaArmatureCore;
      if (!hudLayer || !core || !this.engine) return;
      const tex = getUiTex();
      hudLayer.innerHTML = '';

      const lockedPos = this.engine.getLockedTargetPos();
      const selected = this.engine.getSelectedCommands();
      const hand = this.engine.getHand();
      const activePlayerPosSet = new Set();
      for (const cmd of selected) {
        if (cmd.kind === 'DISC') {
          if (cmd.connectReceiverPos !== undefined) {
            activePlayerPosSet.add(cmd.connectReceiverPos);
          } else {
            const d = hand.find((x) => x.discId === cmd.discId);
            if (d) {
              const owner = this.engine.model.playerCamp.getUnitById(d.ownerUniqueId);
              if (owner) activePlayerPosSet.add(owner.pos);
            }
          }
        } else if (cmd.kind === 'MAGIA' || cmd.kind === 'DOPPEL') {
          activePlayerPosSet.add(cmd.casterPos);
        }
      }
      if (this.actingUid) {
        const actor = this.engine.model.playerCamp.getUnitById(this.actingUid);
        if (actor) activePlayerPosSet.add(actor.pos);
      }

      if (this.armatureRenderer) {
        this.armatureRenderer.lockedTargetPos = lockedPos;
        this.armatureRenderer.selectedActorPosSet = activePlayerPosSet;
      }

      let livingEnemy = 0;
      let livingPlayer = 0;
      let multiBossCount = 0;

      const renderCampUnits = (camp, side) => {
        for (const body of camp.getBodyUnits()) {
          const snap = this.shadowByUid.get(body.uniqueId) || body.toShadowSnapshot();
          if (!snap.isDead) {
            if (side === 'enemy') livingEnemy += 1;
            else livingPlayer += 1;
          }
          const allCells = [body, ...(body.partUnits || [])];
          const posList = allCells.map((c) => c.pos);
          const isMultiPart = posList.length > 1;
          if (side === 'enemy' && isMultiPart) multiBossCount += 1;
          const isLocked = side === 'enemy' && lockedPos !== null && posList.includes(lockedPos);
          const isFallback = this.sdFallbackUids.has(body.uniqueId) || !this.sdLoadedUids.has(body.uniqueId);

          const av = this.armatureRenderer && this.armatureRenderer.getAvatar(body.uniqueId);
          let screenPt = null;
          let barPt = null;
          if (av) {
            av.cp = snap.cp || 0;
            screenPt = this.armatureRenderer.worldToScreen(av.homeWorldX, av.homeWorldY);
            barPt = this.armatureRenderer.getAvatarScreenPoint(body.uniqueId, 'point_bar');
            if (!this.isAnimating) {
              this._restoreAvatarIdle(body.uniqueId);
            }
          } else {
            let sumX = 0;
            let sumY = 0;
            for (const p of posList) {
              const gp = core.getGridWorldPos(side, p);
              sumX += gp.worldX;
              sumY += gp.worldY;
            }
            const wx = sumX / posList.length;
            const wy = sumY / posList.length;
            screenPt = this.armatureRenderer
              ? this.armatureRenderer.worldToScreen(wx, wy)
              : core.worldToCanvas(wx, wy);
          }

          const align = ALIGN_META[snap.align] || ALIGN_META[0];
          const hpPct = snap.maxHp > 0 ? Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100)) : 0;
          const barrierPct =
            snap.maxHp > 0 && snap.barrierHp > 0
              ? Math.max(4, Math.min(100, (snap.barrierHp / snap.maxHp) * 100))
              : 0;
          const hasMpBar = side === 'player' || snap.maxMp > 0;
          const mpMax = snap.maxMp > 0 ? snap.maxMp : 1000;
          const isDoppelTier = snap.mp >= 1000;
          const mpPct = isDoppelTier
            ? Math.min(100, ((snap.mp - 1000) / Math.max(1000, mpMax - 1000)) * 100 || 100)
            : Math.min(100, (snap.mp / 1000) * 100);
          const mpDisplayVal = Math.floor(snap.mp / 10);

          const wrap = document.createElement('div');
          wrap.className = `battle-sd-unit-hud side-${side}`;
          wrap.dataset.uid = String(body.uniqueId);
          wrap.dataset.pos = String(body.pos);
          wrap.dataset.side = side;
          if (isLocked) wrap.classList.add('is-locked');
          if (isMultiPart) wrap.classList.add('boss-multi');
          if (snap.isDead) wrap.classList.add('is-dead');
          if (isFallback) wrap.classList.add('is-fallback');
          if (this.actingUid === body.uniqueId) wrap.classList.add('is-acting');
          if (this.hitUids.has(body.uniqueId)) wrap.classList.add('is-hit');

          wrap.style.left = `${screenPt.x.toFixed(1)}px`;
          wrap.style.top = `${(screenPt.y + 8).toFixed(1)}px`;
          wrap.style.zIndex = String(10 + Math.round(screenPt.y));

          const artKind = side === 'enemy' ? 'enemy' : 'face';
          const artUrl = this.unitArtMap.get(this._unitArtKey(body, artKind)) || null;
          const shortInitial = (body.name || '?').slice(0, 2);

          // Official 18x18 status icon row above the angled HP/MP gauge
          const statusIds = this._collectUnitStatusIconIds(body, snap).slice(0, 5);
          const statusIconsHtml =
            statusIds.length > 0
              ? `<div class="battle-sd-status-icons">${statusIds
                  .map((id) => `<img src="${tex.statusIconUrl(id, false)}" alt="" draggable="false" />`)
                  .join('')}</div>`
              : '';

          const fallbackInner = isFallback
            ? `<div class="battle-sd-fallback-badge" style="border-color:${align.color};">` +
              (artUrl ? `<img src="${escapeHtml(artUrl)}" alt="" />` : `<span>${escapeHtml(shortInitial)}</span>`) +
              '</div>'
            : '';

          // Compute relative offset so the official gauge sits cleanly above the head without clipping top HUD
          const headTopOffset = barPt
            ? Math.max(-150, Math.min(-72, barPt.y - screenPt.y - 16))
            : -102;

          // Official Android angled HP/MP gauge (`hp_bg01/02` + `hp_bar01/01_ex/02/03` + `hp_sp_mark` + `hp_jem01/02`)
          const gaugeHtml =
            `<div class="battle-sd-bar-plate battle-official-hp-plate ${hasMpBar ? 'has-mp' : 'hp-only'}" style="transform:translateY(${(headTopOffset + 102).toFixed(1)}px)">` +
            statusIconsHtml +
            '  <div class="battle-hp-frame">' +
            (side === 'player' && body.helper
              ? `    <img class="battle-hp-sp-mark" src="${tex.uiSpriteUrl('hp_sp_mark.png')}" alt="SP" draggable="false" />`
              : '') +
            `    <img class="battle-hp-bg-img" src="${tex.uiSpriteUrl(hasMpBar ? 'hp_bg01.png' : 'hp_bg02.png')}" alt="" draggable="false" />` +
            `    <img class="battle-hp-align-orb" src="${tex.alignIconUrl(snap.align)}" alt="${align.label}" draggable="false" />` +
            '    <div class="battle-hp-bar-clip">' +
            `      <div class="battle-hp-bar-fill" style="width:${hpPct.toFixed(1)}%"><img src="${tex.uiSpriteUrl('hp_bar01.png')}" alt="" draggable="false" /></div>` +
            (barrierPct > 0
              ? `      <div class="battle-hp-bar-fill barrier" style="width:${barrierPct.toFixed(1)}%"><img src="${tex.uiSpriteUrl('hp_bar01_ex.png')}" alt="" draggable="false" /></div>`
              : '') +
            '    </div>' +
            (hasMpBar
              ? '    <div class="battle-mp-bar-clip">' +
                `      <div class="battle-mp-bar-fill" style="width:${mpPct.toFixed(1)}%"><img src="${tex.uiSpriteUrl(isDoppelTier ? 'hp_bar03.png' : 'hp_bar02.png')}" alt="" draggable="false" /></div>` +
                '    </div>' +
                (mpDisplayVal > 0
                  ? `    <div class="battle-mp-digits">${tex.renderSpriteDigitsHtml(mpDisplayVal, 'mp_nm', 12)}</div>`
                  : '') +
                (snap.mp >= 1000
                  ? `    <img class="battle-mp-jem ${snap.mp >= 1500 ? 'doppel' : ''}" src="${tex.uiSpriteUrl(snap.mp >= 1500 ? 'hp_jem01.png' : 'hp_jem02.png')}" alt="" draggable="false" />`
                  : '')
              : '') +
            '  </div>' +
            '</div>';

          wrap.innerHTML =
            '<div class="battle-sd-hitbox">' +
            fallbackInner +
            '</div>' +
            gaugeHtml;

          // Multi-part Boss sub-cell lock buttons inside SD hitbox
          if (side === 'enemy' && isMultiPart) {
            const hitbox = wrap.querySelector('.battle-sd-hitbox');
            const subOverlay = document.createElement('div');
            subOverlay.className = 'battle-boss-cells';
            subOverlay.style.gridTemplateColumns = `repeat(${Math.min(3, posList.length)}, 1fr)`;
            for (const p of posList) {
              const sub = document.createElement('div');
              sub.className = 'battle-boss-subcell';
              if (lockedPos === p) sub.classList.add('is-locked-cell');
              sub.dataset.hitPos = String(p);
              sub.innerHTML = `<span class="battle-boss-subcell-tag">#${p}</span>`;
              sub.addEventListener('click', (ev) => {
                ev.stopPropagation();
                if (!this.engine || this.isAnimating || snap.isDead) return;
                this.engine.setLockedTarget(p);
                this._playSeSafe('1002');
                this._renderSdHudLayer();
              });
              subOverlay.appendChild(sub);
            }
            if (hitbox) hitbox.appendChild(subOverlay);
          }

          const onUnitClick = () => {
            if (performance.now() < this._suppressClickUntil) return;
            if (!this.engine || this.isAnimating || snap.isDead) return;
            if (side === 'enemy') {
              this.engine.setLockedTarget(body.pos);
              this._playSeSafe('1002');
              this._renderSdHudLayer();
            } else if (body.getActiveMemorias().length > 0) {
              this.openSkillDrawer(body.pos);
            }
          };

          const onUnitContextMenu = (ev) => {
            ev.preventDefault();
            if (!this.engine || this.isAnimating) return;
            this.openUnitDetail(body.uniqueId);
          };

          const hitboxEl = wrap.querySelector('.battle-sd-hitbox');
          const plateEl = wrap.querySelector('.battle-sd-bar-plate');
          for (const target of [hitboxEl, plateEl]) {
            if (!target) continue;
            target.addEventListener('click', onUnitClick);
            target.addEventListener('contextmenu', onUnitContextMenu);
            target.addEventListener('mouseenter', (e) => this._showUnitTooltip(body, snap, e));
            target.addEventListener('mousemove', (e) => this._positionTooltip(e));
            target.addEventListener('mouseleave', () => this._hideTooltip());
          }

          hudLayer.appendChild(wrap);
        }
      };

      renderCampUnits(this.engine.model.enemyCamp, 'enemy');
      renderCampUnits(this.engine.model.playerCamp, 'player');

      this.diagnostics.enemyCount = livingEnemy;
      this.diagnostics.playerCount = livingPlayer;
      this.diagnostics.bossMultiPartCount = multiBossCount;
      this._syncAvatarStatusAuras();
    }

    _renderEnemyGrid() {
      const grid = this.els.enemyGrid;
      if (!grid || !this.engine) return;
      grid.innerHTML = '';

      const enemyCamp = this.engine.model.enemyCamp;
      const lockedPos = this.engine.getLockedTargetPos();
      const bodies = enemyCamp.getBodyUnits();
      const occupiedPositions = new Set();

      let livingCount = 0;
      let multiBossCount = 0;

      for (const body of bodies) {
        const snap = this.shadowByUid.get(body.uniqueId) || body.toShadowSnapshot();
        if (!snap.isDead) livingCount += 1;

        const allCells = [body, ...(body.partUnits || [])];
        let minR = 2;
        let maxR = 0;
        let minC = 2;
        let maxC = 0;
        const posList = [];
        for (const cell of allCells) {
          const r = Math.floor((cell.pos - 1) / 3);
          const c = (cell.pos - 1) % 3;
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
          occupiedPositions.add(cell.pos);
          posList.push(cell.pos);
        }
        const isMultiPart = posList.length > 1;
        if (isMultiPart) multiBossCount += 1;
        const isLocked = lockedPos !== null && posList.includes(lockedPos);

        const card = this._createUnitCardEl(body, snap, {
          side: 'enemy',
          isLocked,
          isMultiPart,
          posList,
          minR,
          maxR,
          minC,
          maxC,
          lockedPos,
        });
        card.style.gridRow = `${minR + 1} / ${maxR + 2}`;
        card.style.gridColumn = `${minC + 1} / ${maxC + 2}`;
        grid.appendChild(card);
      }

      // Fill unoccupied enemy cells with subtle 3x3 tactical placeholders
      for (let pos = 1; pos <= 9; pos++) {
        if (occupiedPositions.has(pos)) continue;
        const r = Math.floor((pos - 1) / 3);
        const c = (pos - 1) % 3;
        const empty = document.createElement('div');
        empty.className = 'battle-cell-empty';
        empty.style.gridRow = String(r + 1);
        empty.style.gridColumn = String(c + 1);
        empty.textContent = String(pos);
        grid.appendChild(empty);
      }

      this.els.enemyCountLabel.textContent = `存活 ${livingCount} / ${bodies.length}`;
      this.diagnostics.enemyCount = livingCount;
      this.diagnostics.bossMultiPartCount = multiBossCount;
    }

    _renderPlayerGrid() {
      const grid = this.els.playerGrid;
      if (!grid || !this.engine) return;
      grid.innerHTML = '';

      const playerCamp = this.engine.model.playerCamp;
      const bodies = playerCamp.getBodyUnits();
      const occupiedPositions = new Set();
      let livingCount = 0;

      for (const body of bodies) {
        const snap = this.shadowByUid.get(body.uniqueId) || body.toShadowSnapshot();
        if (!snap.isDead) livingCount += 1;
        occupiedPositions.add(body.pos);

        const r = Math.floor((body.pos - 1) / 3);
        const c = (body.pos - 1) % 3;
        const card = this._createUnitCardEl(body, snap, {
          side: 'player',
          isLocked: false,
          isMultiPart: false,
          posList: [body.pos],
          minR: r,
          maxR: r,
          minC: c,
          maxC: c,
          lockedPos: null,
        });
        card.style.gridRow = String(r + 1);
        card.style.gridColumn = String(c + 1);
        grid.appendChild(card);
      }

      for (let pos = 1; pos <= 9; pos++) {
        if (occupiedPositions.has(pos)) continue;
        const r = Math.floor((pos - 1) / 3);
        const c = (pos - 1) % 3;
        const empty = document.createElement('div');
        empty.className = 'battle-cell-empty';
        empty.style.gridRow = String(r + 1);
        empty.style.gridColumn = String(c + 1);
        empty.textContent = String(pos);
        grid.appendChild(empty);
      }

      this.els.playerCountLabel.textContent = `存活 ${livingCount} / ${bodies.length}`;
      this.diagnostics.playerCount = livingCount;
    }

    _createUnitCardEl(unit, snap, opts) {
      const align = ALIGN_META[snap.align] || ALIGN_META[0];
      const hpPct = snap.maxHp > 0 ? Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100)) : 0;
      const barrierPct =
        snap.maxHp > 0 && snap.barrierHp > 0
          ? Math.max(4, Math.min(100, (snap.barrierHp / snap.maxHp) * 100))
          : 0;
      const mpMax = snap.maxMp > 0 ? snap.maxMp : 1000;
      const isDoppelTier = snap.mp >= 1000;
      const mpPct = isDoppelTier
        ? Math.min(100, ((snap.mp - 1000) / Math.max(1000, mpMax - 1000)) * 100 || 100)
        : Math.min(100, (snap.mp / 1000) * 100);

      const card = document.createElement('div');
      card.className = `battle-unit-card side-${opts.side}`;
      card.dataset.uid = String(unit.uniqueId);
      card.dataset.pos = String(unit.pos);
      card.dataset.side = opts.side;
      if (opts.isLocked) card.classList.add('is-locked');
      if (opts.isMultiPart) card.classList.add('boss-multi');
      if (snap.isDead) card.classList.add('is-dead');
      if (this.actingUid === unit.uniqueId) card.classList.add('is-acting');
      if (this.hitUids.has(unit.uniqueId)) card.classList.add('is-hit');

      const artKind = opts.side === 'enemy' ? 'enemy' : 'face';
      const artUrl = this.unitArtMap.get(this._unitArtKey(unit, artKind)) || null;
      const shortInitial = (unit.name || '?').slice(0, 2);

      const roleTags = [];
      if (opts.side === 'player' && unit.leader) roleTags.push('<span class="battle-role-tag">队长</span>');
      if (opts.side === 'player' && unit.helper) roleTags.push('<span class="battle-role-tag helper">助战</span>');
      if (opts.side === 'enemy' && (unit.bossType > 0 || opts.isMultiPart)) {
        const spanW = opts.maxC - opts.minC + 1;
        const spanH = opts.maxR - opts.minR + 1;
        const tag = opts.isMultiPart ? `BOSS ${spanW}×${spanH}` : 'BOSS';
        roleTags.push(`<span class="battle-role-tag boss">${tag}</span>`);
      }

      // Collect status badges from active ArtActs / barrier / buffs
      const chips = this._buildUnitStatusChips(unit, snap);

      const cpHtml =
        opts.side === 'player'
          ? `<div class="battle-cp-pips ${snap.cp >= 3 ? 'full' : ''}" title="Connect 充能 ${snap.cp}/3">` +
            [1, 2, 3]
              .map((i) => `<span class="battle-cp-pip ${snap.cp >= i ? 'on' : ''}"></span>`)
              .join('') +
            '</div>'
          : '';

      const mpDisplay =
        snap.maxMp > 0
          ? `<div class="battle-bar-row">` +
            `  <div class="battle-bar-track"><div class="battle-bar-fill mp ${isDoppelTier ? 'doppel' : ''}" style="width:${mpPct.toFixed(1)}%"></div></div>` +
            `  <span class="battle-bar-val">MP ${Math.floor(snap.mp / 10)}</span>` +
            `</div>`
          : '';

      card.innerHTML =
        (opts.isLocked ? '<div class="battle-lock-reticle">TARGET</div>' : '') +
        '<div class="battle-unit-top">' +
        `  <div class="battle-unit-avatar" style="background:${align.color}33;border-color:${align.color};">` +
        (artUrl ? `<img src="${escapeHtml(artUrl)}" alt="" />` : `<span>${escapeHtml(shortInitial)}</span>`) +
        `    <span class="battle-align-badge align-${align.key}">${align.label}</span>` +
        '  </div>' +
        '  <div class="battle-unit-meta">' +
        '    <div class="battle-unit-name-row">' +
        `      <span class="battle-unit-name">${escapeHtml(this._t(unit.name || `Unit ${unit.cardId}`))}</span>` +
        roleTags.join('') +
        '    </div>' +
        '    <div class="battle-gauges">' +
        '      <div class="battle-bar-row">' +
        '        <div class="battle-bar-track">' +
        `          <div class="battle-bar-fill hp ${opts.side === 'enemy' ? 'enemy' : ''} ${hpPct <= 25 ? 'low' : ''}" style="width:${hpPct.toFixed(1)}%"></div>` +
        (barrierPct > 0 ? `<div class="battle-bar-fill barrier" style="width:${barrierPct.toFixed(1)}%"></div>` : '') +
        '        </div>' +
        `        <span class="battle-bar-val">${formatNum(snap.hp)} (${Math.round(hpPct)}%)</span>` +
        '      </div>' +
        mpDisplay +
        '    </div>' +
        '  </div>' +
        '</div>' +
        '<div class="battle-unit-bottom">' +
        cpHtml +
        `<div class="battle-status-row">${chips.join('')}</div>` +
        '</div>';

      // Multi-part Boss sub-cell hit zones so players can lock any occupied Blast cell
      if (opts.isMultiPart) {
        const spanW = opts.maxC - opts.minC + 1;
        const spanH = opts.maxR - opts.minR + 1;
        const overlay = document.createElement('div');
        overlay.className = 'battle-boss-cells';
        overlay.style.gridTemplateColumns = `repeat(${spanW}, 1fr)`;
        overlay.style.gridTemplateRows = `repeat(${spanH}, 1fr)`;
        for (let r = opts.minR; r <= opts.maxR; r++) {
          for (let c = opts.minC; c <= opts.maxC; c++) {
            const p = r * 3 + c + 1;
            const sub = document.createElement('div');
            sub.className = 'battle-boss-subcell';
            if (opts.posList.includes(p)) {
              sub.dataset.hitPos = String(p);
              if (opts.lockedPos === p) sub.classList.add('is-locked-cell');
              sub.innerHTML = `<span class="battle-boss-subcell-tag">#${p}</span>`;
              sub.addEventListener('click', (ev) => {
                ev.stopPropagation();
                if (!this.engine || this.isAnimating || snap.isDead) return;
                this.engine.setLockedTarget(p);
                this._playSeSafe('1002');
                this._renderEnemyGrid();
              });
            }
            overlay.appendChild(sub);
          }
        }
        card.appendChild(overlay);
      }

      // Click handlers: lock enemy target OR open player active skills
      card.addEventListener('click', () => {
        if (performance.now() < this._suppressClickUntil) return;
        if (!this.engine || this.isAnimating || snap.isDead) return;
        if (opts.side === 'enemy') {
          this.engine.setLockedTarget(unit.pos);
          this._playSeSafe('1002');
          this._renderEnemyGrid();
        } else if (unit.getActiveMemorias().length > 0) {
          this.openSkillDrawer(unit.pos);
        }
      });

      // Rich Hover Tooltip
      card.addEventListener('mouseenter', (e) => this._showUnitTooltip(unit, snap, e));
      card.addEventListener('mousemove', (e) => this._positionTooltip(e));
      card.addEventListener('mouseleave', () => this._hideTooltip());

      return card;
    }

    _buildUnitStatusChips(unit, snap) {
      const chips = [];
      if (snap.barrierHp > 0) {
        chips.push(`<span class="battle-status-chip barrier">盾${formatNum(snap.barrierHp)}</span>`);
      }
      const seen = new Set();
      for (const act of unit.artActs || []) {
        if (act.isRemoved || act.isInvalid) continue;
        const b = act.artBase;
        let label = '';
        let cls = 'buff';
        if (b.condition && b.condition.name && b.condition.name !== 'NONE') {
          label = CONDITION_LABEL_MAP[b.condition.name] || b.condition.name;
          cls = b.condition.kind === 1 ? 'bad' : 'buff';
        } else if (b.buffObject > 0) {
          label = `${BUFF_LABEL_MAP[b.buffObject] || 'Buff'}↑`;
          cls = 'buff';
        } else if (b.debuffObject > 0) {
          label = `${BUFF_LABEL_MAP[b.debuffObject] || 'Debuff'}↓`;
          cls = 'debuff';
        }
        if (!label || seen.has(`${cls}:${label}`)) continue;
        seen.add(`${cls}:${label}`);
        chips.push(`<span class="battle-status-chip ${cls}">${escapeHtml(label)}</span>`);
        if (chips.length >= 4) break;
      }
      if (seen.size > 4) {
        chips.push(`<span class="battle-status-chip buff">+${seen.size - 4}</span>`);
      }
      return chips;
    }

    _renderMagiaBar() {
      const strip = this.els.magiaBar;
      const cardBar = this.els.cardMagiaBar;
      if (!this.engine) return;
      const tex = getUiTex();
      if (strip) strip.innerHTML = '';
      if (cardBar) cardBar.innerHTML = '';

      const selected = this.engine.getSelectedCommands();
      const consumeDoppelMp = this.engine.model.consumeDoppelMp || 1500;
      let anyReady = false;

      for (const u of this.engine.model.playerCamp.getBodyUnits()) {
        if (u.isDead) continue;
        const canDoppel = u.canCastDoppel(consumeDoppelMp);
        const canMagia = u.canCastMagia();
        if (!canDoppel && !canMagia) continue;
        anyReady = true;

        const isSelected = selected.some(
          (c) => (c.kind === 'MAGIA' || c.kind === 'DOPPEL') && c.casterPos === u.pos
        );
        const skillObj = canDoppel ? u.doppelSkill : u.magiaSkill;
        const skillName = this._t((skillObj && skillObj.name) || (canDoppel ? '魔女化身' : 'Magia'));
        const targetCode =
          (skillObj && skillObj.arts && skillObj.arts[0] && skillObj.arts[0].target) || 'ALL';
        const discArtUrl =
          this.unitArtMap.get(this._unitArtKey(u, 'disc')) ||
          this.unitArtMap.get(this._unitArtKey(u, 'face')) ||
          '';

        const onSelectMagia = () => {
          if (this.isAnimating || this.autoEnabled) return;
          if (isSelected) {
            const idx = selected.findIndex(
              (c) => (c.kind === 'MAGIA' || c.kind === 'DOPPEL') && c.casterPos === u.pos
            );
            if (idx >= 0) this.engine.cancelDisc(idx);
            this._renderAll();
            return;
          }
          const ok = canDoppel
            ? this.engine.selectDoppel(u.pos, this.engine.getLockedTargetPos() ?? undefined)
            : this.engine.selectMagia(u.pos, this.engine.getLockedTargetPos() ?? undefined);
          if (ok) {
            this._playSeSafe('1004');
            this.deckMode = 'deck';
            this._afterCommandSelected();
          }
        };

        // 1. Official Android circular Magia/Doppel disc in bottom `MAGIA` mode (`magia_d_01` / `doppel_d_01`)
        if (strip) {
          const discBtn = document.createElement('button');
          discBtn.type = 'button';
          discBtn.className = `battle-magia-disc ${canDoppel ? 'is-doppel' : 'is-magia'} ${isSelected ? 'is-selected' : ''}`;
          discBtn.title = `${this._t(u.name)} · ${skillName}`;
          discBtn.innerHTML =
            `<img class="battle-mdisc-base" src="${tex.uiSpriteUrl(canDoppel ? 'doppel_d_01.png' : 'magia_d_01.png')}" alt="" draggable="false" />` +
            (discArtUrl ? `<img class="battle-mdisc-face" src="${escapeHtml(discArtUrl)}" alt="" draggable="false" />` : '') +
            `<img class="battle-mdisc-align" src="${tex.alignIconUrl(u.align)}" alt="" draggable="false" />` +
            `<img class="battle-mdisc-tx" src="${tex.uiSpriteUrl(canDoppel ? 'ui_command_tx_06.png' : 'ui_command_tx_05.png')}" alt="${canDoppel ? 'Doppel' : 'Magia'}" draggable="false" />` +
            `<div class="battle-mdisc-range">${tex.renderTargetRangeGridHtml(targetCode, 26)}</div>` +
            (u.helper
              ? `<img class="battle-mdisc-support" src="${tex.uiSpriteUrl('ui_support_icon.png')}" alt="Support" draggable="false" />`
              : '');
          discBtn.onclick = onSelectMagia;
          strip.appendChild(discBtn);
        }

        // 2. Compact pill button for Card Mode top bar
        if (cardBar) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `battle-magia-btn ${canDoppel ? 'doppel' : ''} ${isSelected ? 'selected' : ''}`;
          btn.textContent = `${canDoppel ? '✦ DOPPEL' : '★ MAGIA'} · ${this._t(u.name)} (${skillName})`;
          btn.onclick = onSelectMagia;
          cardBar.appendChild(btn);
        }
      }

      if (!anyReady && cardBar) {
        const hint = document.createElement('span');
        hint.style.cssText = 'font-size:11px;color:#b8a7cc;';
        hint.textContent = '提示：点选 3 枚行动盘出击 · 满 3 格 CP 可拖拽连携 Connect · 按 1-5 快捷选盘';
        cardBar.appendChild(hint);
      }
      this._syncDeckModeUi();
    }

    _renderDiscHand() {
      const row = this.els.discRow;
      if (!row || !this.engine) return;
      this._cancelConnectDrag();
      const tex = getUiTex();
      row.innerHTML = '';

      const hand = this.engine.getHand();
      const selected = this.engine.getSelectedCommands();
      const playerCamp = this.engine.model.playerCamp;
      const usedDonorPositions = new Set(
        selected
          .filter((c) => c.kind === 'DISC' && c.connectDonorPos !== undefined)
          .map((c) => c.connectDonorPos)
      );
      const actionableAllies = playerCamp.getLivingBodies().filter((u) => u.isEnabledArt());

      if (this.els.queueIndicator) {
        this.els.queueIndicator.textContent = `已选 ${selected.length} / 3`;
      }
      const maxSelectable = Math.min(
        3,
        hand.filter((d) => {
          const owner = playerCamp.getUnitById(d.ownerUniqueId);
          return owner && owner.isEnabledArt();
        }).length +
          playerCamp
            .getBodyUnits()
            .filter((u) => u.canCastMagia() || u.canCastDoppel(this.engine.model.consumeDoppelMp || 1500))
            .length
      );
      this.els.commitBtn.classList.toggle('hidden', !(selected.length > 0 && selected.length < 3 && selected.length >= maxSelectable));

      const isSd = this.stageMode === 'sd';

      hand.forEach((disc, idx) => {
        const owner = playerCamp.getUnitById(disc.ownerUniqueId);
        const meta = discMeta(disc.discType);
        const selIdx = selected.findIndex((c) => c.kind === 'DISC' && c.discId === disc.discId);
        const selCmd = selIdx >= 0 ? selected[selIdx] : null;
        const canStartConnectDrag = Boolean(
          owner &&
            owner.canConnect() &&
            !usedDonorPositions.has(owner.pos) &&
            actionableAllies.some((u) => u.uniqueId !== owner.uniqueId)
        );

        const card = document.createElement('div');
        card.className = `battle-disc-card ${meta.cls} ${isSd ? 'is-official-disc' : ''}`;
        card.dataset.discId = String(disc.discId);
        card.dataset.discIdx = String(idx);
        if (selIdx >= 0) card.classList.add('is-selected');
        if (canStartConnectDrag && selIdx < 0) card.classList.add('can-connect');

        const discArtUrl = owner
          ? this.unitArtMap.get(this._unitArtKey(owner, 'disc')) ||
            this.unitArtMap.get(this._unitArtKey(owner, 'face')) ||
            null
          : null;
        const faceArtUrl = owner ? this.unitArtMap.get(this._unitArtKey(owner, 'face')) || discArtUrl : null;
        const align = owner ? ALIGN_META[owner.align] || ALIGN_META[0] : ALIGN_META[0];
        const ownerNameLocal = owner ? this._t(owner.name || 'Unknown') : 'Unknown';
        const shortInitial = ownerNameLocal.slice(0, 2);

        if (isSd) {
          // 8-Layer Official Android Circular Faceted Command Disc
          const cpVal = owner ? Math.max(0, Math.min(3, Number(owner.cp) || 0)) : 0;
          const cpFrame = `connect_0${cpVal}.png`;
          const connectTag =
            selCmd && selCmd.connectDonorPos !== undefined
              ? '<div class="battle-disc-connect-ribbon">CONNECT</div>'
              : '';
          card.innerHTML =
            `<span class="battle-disc-type-label sr-only">${meta.label}</span>` +
            `<img class="battle-odisc-base" src="${tex.uiSpriteUrl(meta.baseFrame)}" alt="" draggable="false" />` +
            '<div class="battle-odisc-face-mask">' +
            (discArtUrl
              ? `<img class="battle-odisc-face" src="${escapeHtml(discArtUrl)}" alt="${escapeHtml(ownerNameLocal)}" draggable="false" />`
              : `<span class="battle-odisc-fallback">${escapeHtml(shortInitial)}</span>`) +
            '</div>' +
            `<img class="battle-odisc-cp" src="${tex.uiSpriteUrl(cpFrame)}" alt="CP ${cpVal}/3" draggable="false" />` +
            `<img class="battle-odisc-align" src="${tex.alignIconUrl(owner ? owner.align : 0)}" alt="${align.label}" draggable="false" />` +
            `<img class="battle-odisc-tx ${meta.kind}" src="${tex.uiSpriteUrl(meta.txFrame)}" alt="${meta.label}" draggable="false" />` +
            (owner && owner.helper
              ? `<img class="battle-odisc-support" src="${tex.uiSpriteUrl('ui_support_icon.png')}" alt="Support" draggable="false" />`
              : '') +
            connectTag +
            (selIdx >= 0 ? `<div class="battle-disc-order-badge">${selIdx + 1}</div>` : '') +
            `<span class="battle-disc-keyhint">${idx + 1}</span>`;
        } else {
          // Card Mode compact rectangular disc
          let connectPill = '';
          if (selCmd && selCmd.connectDonorPos !== undefined) {
            if (selCmd.connectReceiverPos !== undefined) {
              const receiver = playerCamp.getUnitByPos(selCmd.connectReceiverPos);
              connectPill = `<div class="battle-disc-connect-pill">🔗 Connect → ${escapeHtml(receiver ? this._t(receiver.name) : '')}</div>`;
            } else {
              const donor = playerCamp.getUnitByPos(selCmd.connectDonorPos);
              connectPill = `<div class="battle-disc-connect-pill">🔗 Connect ← ${escapeHtml(donor ? this._t(donor.name) : '')}</div>`;
            }
          } else if (canStartConnectDrag) {
            connectPill = '<div class="battle-disc-connect-pill">✦ 拖向队友 Connect</div>';
          }
          card.innerHTML =
            (selIdx >= 0 ? `<div class="battle-disc-order-badge">${selIdx + 1}</div>` : '') +
            '<div class="battle-disc-head">' +
            `  <span class="battle-disc-type-label">${meta.label}</span>` +
            `  <span class="battle-disc-dir">${meta.dir}</span>` +
            '</div>' +
            '<div class="battle-disc-owner">' +
            `  <div class="battle-disc-avatar" style="background:${align.color}44;">` +
            (faceArtUrl ? `<img src="${escapeHtml(faceArtUrl)}" alt="" />` : `<span>${escapeHtml(shortInitial)}</span>`) +
            '  </div>' +
            `  <div class="battle-disc-owner-name">${escapeHtml(ownerNameLocal)}</div>` +
            '</div>' +
            connectPill +
            `<span class="battle-disc-keyhint">[${idx + 1}]</span>`;
        }

        // Capture on the original card so leaving the stage cannot strand a drag.
        // Only suppress the click generated by this pointer, never the next disc.
        let dragged = false;
        card.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || e.isPrimary === false || this.connectDrag) return;
          dragged = false;
          if (!this._canChooseAction() || selIdx >= 0 || !canStartConnectDrag) return;
          const r = this.rootEl.getBoundingClientRect();
          this._hideTooltip();
          this.connectDrag = {
            disc, owner, card, pointerId: e.pointerId,
            startX: (e.clientX - r.left) * 1024 / r.width,
            startY: (e.clientY - r.top) * 576 / r.height,
            moved: false, hoveredPos: null,
            suppressClick: () => { dragged = true; },
          };
          if (e.isTrusted) card.setPointerCapture(e.pointerId);
        });

        card.addEventListener('click', () => {
          if (!dragged && !this.connectDrag) this.selectDiscById(disc.discId);
        });

        row.appendChild(card);
      });
    }

    // =========================================================================
    // Connect gesture in logical stage coordinates
    // =========================================================================

    _canChooseAction() {
      return Boolean(this.active && this.engine && !this.isAnimating && !this.autoEnabled &&
        !this.isSettling && !this.pauseModalOpen && !this.unitDetailOpen && !this.subModalKind &&
        !this.resumeModalState && !this.continueModalOpen);
    }

    _showConnectDragPreview(drag) {
      const tex = getUiTex();
      const skill = drag.owner.connectSkill;
      const preview = document.createElement('div');
      preview.id = 'battleConnectPreview';
      preview.className = 'battle-connect-drag-preview';
      preview.innerHTML =
        `<img class="battle-connect-info-bg" src="${tex.uiSpriteUrl('ui_connect_bg.png')}" alt="" />` +
        '<div class="battle-connect-info-hdr">连携</div>' +
        `<img class="battle-connect-info-icon" src="${tex.skillIconUrl(skill?.icon)}" alt="" />` +
        `<div class="battle-connect-info-desc">${escapeHtml(this._t(skill?.description || skill?.name || '拖至队友身上松手发动连携'))}</div>`;
      this.rootEl.appendChild(preview);
      drag.preview = preview;

      const ghost = drag.card.cloneNode(true);
      ghost.classList.remove('can-connect');
      ghost.classList.add('battle-connect-ghost');
      ghost.setAttribute('aria-hidden', 'true');
      ghost.removeAttribute('data-disc-id');
      ghost.removeAttribute('data-disc-idx');
      this.rootEl.appendChild(ghost);
      drag.ghost = ghost;
      drag.card.classList.add('is-drag-source');
      this.rootEl.classList.add('is-connect-dragging');
      this._hideTooltip();

      const selector = this.stageMode === 'sd' ? '.battle-sd-unit-hud.side-player' : '.battle-unit-card.side-player';
      drag.targets = [];
      for (const el of this.rootEl.querySelectorAll(selector)) {
        const pos = Number(el.dataset.pos);
        const unit = this.engine.model.playerCamp.getUnitByPos(pos);
        if (!unit?.isEnabledArt() || unit.uniqueId === drag.owner.uniqueId || unit.isDead) continue;
        el.classList.add('connect-drop-ready');
        drag.targets.push({ el, pos, hitbox: el.querySelector('.battle-sd-hitbox') || el });
      }
      if (this.armatureRenderer) {
        this.armatureRenderer.connectEligiblePosSet = new Set(drag.targets.map((t) => t.pos));
      }
    }

    _updateConnectDrag(e) {
      const drag = this.connectDrag;
      if (!drag || !this.engine) return;
      const stage = this.rootEl.getBoundingClientRect();
      const x = (e.clientX - stage.left) * 1024 / stage.width;
      const y = (e.clientY - stage.top) * 576 / stage.height;
      if (!drag.moved) {
        if (Math.hypot(x - drag.startX, y - drag.startY) <= 10) return;
        drag.moved = true;
        this._showConnectDragPreview(drag);
      }

      drag.ghost.style.left = x + 'px';
      drag.ghost.style.top = y + 'px';

      // Front and back rows overlap. Choose one nearest eligible body at the
      // actual drop point, independent of DOM order and display scale.
      let best = Infinity;
      let hoveredPos = null;
      if (x >= 0 && x <= 1024 && y >= 0 && y <= 576) {
        for (const { pos, hitbox } of drag.targets) {
          const r = hitbox.getBoundingClientRect();
          const dx = (e.clientX - r.left - r.width / 2) * 1024 / stage.width;
          const dy = (e.clientY - r.top - r.height / 2) * 576 / stage.height;
          if (Math.abs(dx) > r.width * 512 / stage.width + 10 ||
              Math.abs(dy) > r.height * 288 / stage.height + 10) continue;
          const distance = dx * dx + dy * dy;
          if (distance < best) { best = distance; hoveredPos = pos; }
        }
      }
      for (const { el, pos } of drag.targets) el.classList.toggle('connect-drop-hover', pos === hoveredPos);
      if (this.armatureRenderer) this.armatureRenderer.connectHoverPos = hoveredPos;
      drag.hoveredPos = hoveredPos;
    }

    _cancelConnectDrag() {
      const drag = this.connectDrag;
      if (!drag) return;
      this.connectDrag = null;
      drag.suppressClick();
      if (drag.card.hasPointerCapture(drag.pointerId)) drag.card.releasePointerCapture(drag.pointerId);
      drag.preview?.remove();
      drag.ghost?.remove();
      drag.card.classList.remove('is-drag-source');
      this.rootEl.classList.remove('is-connect-dragging');
      for (const { el } of drag.targets || []) el.classList.remove('connect-drop-ready', 'connect-drop-hover');
      if (this.armatureRenderer) {
        this.armatureRenderer.connectEligiblePosSet.clear();
        this.armatureRenderer.connectHoverPos = null;
      }
    }

    _finishConnectDrag(e) {
      const drag = this.connectDrag;
      if (!drag) return;
      this._updateConnectDrag(e);
      if (!drag.moved) {
        this.connectDrag = null;
        return; // let a normal click choose the donor's own action
      }
      this._cancelConnectDrag();
      if (drag.hoveredPos === null || !this._canChooseAction()) return;
      const targetUnit = this.engine.model.playerCamp.getUnitByPos(drag.hoveredPos);
      if (!targetUnit?.isEnabledArt() || targetUnit.isDead || !drag.owner.canConnect()) return;

      // Official rule: transfer donor's dragged disc directly to receiver (no receiver hand disc required!)
      const ok =
        typeof this.engine.connectDonorDisc === 'function'
          ? this.engine.connectDonorDisc(
              drag.disc.discId,
              targetUnit.pos,
              this.engine.getLockedTargetPos() ?? undefined
            )
          : false;

      if (ok) {
        this._playSeSafe('1004');
        this._playUnitVoiceType(drag.owner, 2);
        this._afterCommandSelected();
      }
    }

    // =========================================================================
    // Disc Selection, Active Skill Drawer, Auto & Speed Controls
    // =========================================================================

    selectDiscByIndex(handIndex) {
      if (!this._canChooseAction() || this.deckMode !== 'deck' || this.connectDrag) return false;
      const hand = this.engine.getHand();
      const disc = hand[handIndex];
      if (!disc) return false;
      return this.selectDiscById(disc.discId);
    }

    selectDiscById(discId) {
      if (!this._canChooseAction() || this.deckMode !== 'deck' || this.connectDrag) return false;
      const selected = this.engine.getSelectedCommands();
      const existingIdx = selected.findIndex((c) => c.kind === 'DISC' && c.discId === discId);
      if (existingIdx >= 0) {
        this.engine.cancelDisc(existingIdx);
        this._playSeSafe('1003');
        this._renderAll();
        return true;
      }
      const hand = this.engine.getHand();
      const disc = hand.find((d) => d.discId === discId);
      const ok = this.engine.selectDisc(discId, this.engine.getLockedTargetPos() ?? undefined);
      if (ok) {
        this._playSeSafe('1002');
        if (disc) {
          const owner = this.engine.model.playerCamp.getUnitById(disc.ownerUniqueId);
          if (owner) this._playUnitVoiceType(owner, 2);
        }
        this._afterCommandSelected();
      }
      return ok;
    }

    cancelLastDisc() {
      if (this.connectDrag) { this._cancelConnectDrag(); return true; }
      if (!this._canChooseAction()) return false;
      if (this.engine.cancelDisc()) {
        this._playSeSafe('1003');
        this._renderAll();
        return true;
      }
      return false;
    }

    _afterCommandSelected() {
      if (!this.engine) return;
      this._renderAll();
      if (this.engine.getSelectedCommands().length >= 3) {
        void this._commitManualTurn();
      }
    }

    toggleSkillDrawer() {
      if (this.skillDrawerOpen || this.deckMode === 'skill') {
        this._playSeSafe('1003');
        this.closeSkillDrawer();
      } else {
        this._playSeSafe('1002');
        this.openSkillDrawer();
      }
    }

    openSkillDrawer(focusPos) {
      if (!this._canChooseAction()) return;
      this._cancelConnectDrag();
      this.deckMode = 'skill';
      this.skillDrawerOpen = true;
      this._syncDeckModeUi();
      this._renderSkillDrawer(focusPos);
    }

    closeSkillDrawer() {
      this.skillDrawerOpen = false;
      if (this.deckMode === 'skill') {
        this.deckMode = 'deck';
      }
      this._syncDeckModeUi();
      if (this.subModalKind === 'skillConfirm') {
        this._closeSubModal();
      }
    }

    _renderSkillDrawer(focusPos) {
      const body = this.els.skillDrawerBody;
      if (!body || !this.engine) return;
      const tex = getUiTex();
      body.innerHTML = '';

      const units = this.engine.model.playerCamp.getBodyUnits().filter((u) => !u.isDead);
      if (units.length === 0) {
        body.innerHTML =
          '<div class="battle-skill-empty">当前暂无存活角色。</div>';
        return;
      }

      if (this.stageMode === 'sd') {
        // Official Android Bottom-Anchored Character Bust + Circular Skill Slots (`v6_14_attack_cutin.png`)
        const strip = document.createElement('div');
        strip.className = 'battle-skill-char-strip';
        for (const u of units) {
          const actives = u.getActiveMemorias();
          const bustUrl =
            this.unitArtMap.get(this._unitArtKey(u, 'bust')) ||
            this.unitArtMap.get(this._unitArtKey(u, 'face')) ||
            '';
          const card = document.createElement('div');
          card.className = `battle-skill-char-card ${focusPos && focusPos === u.pos ? 'is-focused' : ''}`;

          const topSlotSk = actives[2] || null;
          const botSlot0 = actives[0] || null;
          const botSlot1 = actives[1] || null;

          const makeSlotBtn = (sk, idx, extraCls) => {
            if (!sk) {
              return (
                `<div class="battle-skill-slot is-locked ${extraCls || ''}">` +
                `  <img class="battle-skill-slot-img" src="${tex.uiSpriteUrl('ui_skill_icon02.png')}" alt="未解放" draggable="false" />` +
                '</div>'
              );
            }
            const canCast = u.canCastActiveSkill(idx);
            const cd = Math.max(0, Number(sk.cooldown) || 0);
            return (
              `<button type="button" class="battle-skill-slot ${canCast ? 'is-ready' : 'is-cd'} ${extraCls || ''}" ` +
              `data-pos="${u.pos}" data-skill-idx="${idx}" title="${escapeHtml(this._t(sk.name || '主动技能'))}">` +
              `  <img class="battle-skill-slot-img" src="${tex.skillIconUrl(sk.icon)}" alt="" draggable="false" />` +
              (!canCast && cd > 0
                ? `  <div class="battle-skill-cd-badge">${tex.renderSpriteDigitsHtml(cd, 'ui_skill_nm', 18)}</div>`
                : '') +
              '</button>'
            );
          };

          card.innerHTML =
            '<div class="battle-skill-char-bust">' +
            (bustUrl ? `<img src="${escapeHtml(bustUrl)}" alt="${escapeHtml(this._t(u.name))}" draggable="false" />` : '') +
            (u.helper
              ? `<img class="battle-skill-char-support" src="${tex.uiSpriteUrl('ui_support_icon.png')}" alt="Support" draggable="false" />`
              : '') +
            '</div>' +
            '<div class="battle-skill-slots-stack">' +
            `  <div class="battle-skill-slots-top">${makeSlotBtn(topSlotSk, 2, 'slot-top')}</div>` +
            `  <div class="battle-skill-slots-bot">${makeSlotBtn(botSlot0, 0, 'slot-bot')}${makeSlotBtn(botSlot1, 1, 'slot-bot')}</div>` +
            '</div>';

          card.querySelectorAll('button.battle-skill-slot').forEach((btn) => {
            btn.addEventListener('click', () => {
              const cPos = Number(btn.dataset.pos);
              const sIdx = Number(btn.dataset.skillIdx);
              const caster = this.engine && this.engine.model.playerCamp.getUnitByPos(cPos);
              const sk = caster && caster.getActiveMemorias()[sIdx];
              if (caster && sk) {
                this._playSeSafe('1002');
                this._openSkillConfirmModal(caster, sk, sIdx);
              }
            });
          });
          strip.appendChild(card);
        }
        body.appendChild(strip);
        return;
      }

      // Card Mode compact list fallback
      let totalSkills = 0;
      for (const u of units) {
        const actives = u.getActiveMemorias();
        if (actives.length === 0) continue;
        totalSkills += actives.length;

        const grp = document.createElement('div');
        grp.className = 'battle-skill-unit-group';
        if (focusPos && focusPos === u.pos) grp.style.borderColor = '#ffe082';
        grp.innerHTML = `<div class="battle-skill-unit-title">${escapeHtml(this._t(u.name))} (格位 #${u.pos})</div>`;

        actives.forEach((sk, idx) => {
          const canCast = u.canCastActiveSkill(idx);
          const item = document.createElement('div');
          item.className = 'battle-skill-item';
          item.innerHTML =
            `<img class="battle-skill-list-ico" src="${tex.skillIconUrl(sk.icon)}" alt="" draggable="false" />` +
            '<div class="battle-skill-info">' +
            `  <div class="battle-skill-name">${escapeHtml(this._t(sk.name || `主动技能 #${sk.id}`))}</div>` +
            `  <div class="battle-skill-desc">${escapeHtml(this._t(sk.description || `冷却 ${sk.cost} 回合`))}</div>` +
            '</div>';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `battle-ctrl-btn ${canCast ? 'active' : ''}`;
          btn.disabled = !canCast || this.isAnimating;
          btn.textContent = canCast ? '发动' : `CD ${sk.cooldown}`;
          btn.onclick = () => void this.castSkillByPos(u.pos, idx);
          item.appendChild(btn);
          grp.appendChild(item);
        });
        body.appendChild(grp);
      }

      if (totalSkills === 0) {
        body.innerHTML =
          '<div style="padding:18px;text-align:center;color:#7a6070;font-size:12px;">当前存活角色暂无可发动的主动技能。</div>';
      }
    }

    _openSkillConfirmModal(unit, skill, skillIndex) {
      if (!this.engine || !this.els.modalBackdrop) return;
      const tex = getUiTex();
      const canCast = unit.canCastActiveSkill(skillIndex) && !this.isAnimating;
      const cdTotal = Math.max(0, Number(skill.cost || skill.cooldown || 0));
      const cdRemain = Math.max(0, Number(skill.cooldown) || 0);
      const cdLabel = cdRemain > 0 ? `${cdRemain} / ${cdTotal}` : String(cdTotal);

      this.subModalKind = 'skillConfirm';
      this.els.modalBackdrop.innerHTML =
        '<div class="battle-modal-card battle-popup-official battle-skill-confirm-modal">' +
        `  <img class="battle-popup-bg-img" src="${tex.uiSpriteUrl('popup_bg03.png')}" alt="" draggable="false" />` +
        '  <div class="battle-popup-content">' +
        '    <div class="battle-popup-header-title">使用技能</div>' +
        '    <div class="battle-skc-body">' +
        `      <div class="battle-skc-icon-wrap"><img src="${tex.skillIconUrl(skill.icon)}" alt="" draggable="false" /></div>` +
        '      <div class="battle-skc-details">' +
        `        <div class="battle-skc-name">${escapeHtml(this._t(skill.name || `主动技能 #${skill.id}`))}</div>` +
        '        <div class="battle-skc-cd-row">' +
        `          <img class="battle-skc-tag-img" src="${tex.uiSpriteUrl('skill_title_02.png')}" alt="冷却回合数" draggable="false" />` +
        `          <span class="battle-skc-cd-val">${escapeHtml(cdLabel)}</span>` +
        '        </div>' +
        `        <img class="battle-skc-tag-img" src="${tex.uiSpriteUrl('skill_title_01.png')}" alt="技能内容" draggable="false" />` +
        `        <div class="battle-skc-desc">${escapeHtml(this._t(skill.description || '发动主动技能效果'))}</div>` +
        '      </div>' +
        '    </div>' +
        '    <div class="battle-modal-actions">' +
        `      <button id="battleSkillConfirmCancelBtn" type="button" class="battle-official-btn"><img src="${tex.uiSpriteUrl('common_btn02_01.png')}" alt="" draggable="false" /><span class="dark">取消</span></button>` +
        `      <button id="battleSkillConfirmCastBtn" type="button" class="battle-official-btn ${canCast ? '' : 'is-disabled'}" ${canCast ? '' : 'disabled'}><img src="${tex.uiSpriteUrl(canCast ? 'common_btn01_01.png' : 'common_btn01_03.png')}" alt="" draggable="false" /><span class="light">发动</span></button>` +
        '    </div>' +
        '  </div>' +
        '</div>';
      this.els.modalBackdrop.classList.remove('hidden');

      this.els.modalBackdrop.querySelector('#battleSkillConfirmCancelBtn').onclick = () => {
        this._playSeSafe('1003');
        this._closeSubModal();
      };
      const castBtn = this.els.modalBackdrop.querySelector('#battleSkillConfirmCastBtn');
      if (castBtn && canCast) {
        castBtn.onclick = () => {
          this._closeSubModal();
          void this.castSkillByPos(unit.pos, skillIndex);
        };
      }
    }

    _closeSubModal() {
      this.subModalKind = null;
      if (this.els && this.els.modalBackdrop && !this.pauseModalOpen && !this.continueModalOpen && !this.resumeModalState) {
        this.els.modalBackdrop.classList.add('hidden');
        this.els.modalBackdrop.innerHTML = '';
      }
    }

    async castSkillByPos(casterPos, skillIndex) {
      if (!this.engine || this.isAnimating) return [];
      const seq = this.sessionSeq;
      const tickets = this.engine.castActiveSkill(
        casterPos,
        skillIndex,
        this.engine.getLockedTargetPos() ?? undefined
      );
      if (!tickets || tickets.length === 0) return [];

      this.closeSkillDrawer();
      this.isAnimating = true;
      this.diagnostics.isAnimating = true;
      this._playSeSafe('1004');
      await this._playTickets(tickets, seq);
      if (seq !== this.sessionSeq) return tickets;

      this._syncShadowsFromLiveModel();
      this.isAnimating = false;
      this.diagnostics.isAnimating = false;
      this._renderAll();

      if (this.engine.isFinished()) {
        await this._handleBattleFinished(seq);
      }
      return tickets;
    }

    toggleAuto() {
      this.setAuto(!this.autoEnabled);
    }

    setAuto(enabled) {
      const tex = getUiTex();
      if (enabled) this._cancelConnectDrag();
      this.autoEnabled = Boolean(enabled);
      this.diagnostics.autoEnabled = this.autoEnabled;
      if (this.els && this.els.autoBtn) {
        this.els.autoBtn.classList.toggle('active', this.autoEnabled);
      }
      if (this.els && this.els.autoImg) {
        this.els.autoImg.src = tex.uiSpriteUrl(
          this.autoEnabled ? 'hd_menu_auto_on.png' : 'hd_menu_auto_off.png'
        );
      }
      if (this.els && this.els.autoBanner) {
        this.els.autoBanner.classList.toggle('hidden', !(this.autoEnabled && this.stageMode === 'sd'));
      }
      if (this.autoEnabled && this.active && this.engine && !this.isAnimating && !this.isSettling && !this.pauseModalOpen) {
        void this._runAutoLoop();
      }
    }

    cycleSpeed() {
      const next = this.speedLevel === 1 ? 2 : this.speedLevel === 2 ? 3 : 1;
      this.setSpeed(next);
    }

    setSpeed(level) {
      const tex = getUiTex();
      this.speedLevel = level === 3 ? 3 : level === 2 ? 2 : 1;
      if (this.battleClock) {
        this.battleClock.setRapidScale(this.speedLevel);
      }
      this.diagnostics.speedLevel = this.speedLevel;
      if (this.els && this.els.speedImg) {
        this.els.speedImg.src = tex.uiSpriteUrl(
          this.speedLevel > 1 ? 'rapid_button_02.png' : 'rapid_button_01.png'
        );
      }
      if (this.els && this.els.speedLabel) {
        this.els.speedLabel.textContent = `x${this.speedLevel}.0`;
      }
    }

    // =========================================================================
    // Turn Execution & Compute-First Animate-Later Playback
    // =========================================================================

    async _commitManualTurn() {
      if (!this.engine || this.isAnimating || this.isSettling) return;
      const seq = this.sessionSeq;
      this.closeSkillDrawer();
      this.isAnimating = true;
      this.diagnostics.isAnimating = true;

      const waveBefore = this.engine.model.currentWaveIndex;
      const reports = this.engine.commitPlayerActions();
      await this._playTurnReports(reports, waveBefore, seq);
    }

    async _runAutoLoop() {
      const seq = this.sessionSeq;
      while (
        this.active &&
        this.autoEnabled &&
        this.engine &&
        !this.engine.isFinished() &&
        !this.isAnimating &&
        !this.isSettling &&
        !this.pauseModalOpen &&
        seq === this.sessionSeq
      ) {
        this.closeSkillDrawer();
        this.isAnimating = true;
        this.diagnostics.isAnimating = true;
        const waveBefore = this.engine.model.currentWaveIndex;
        const reports = this.engine.stepAutoTurn({
          useMagia: this.autoUseMagia,
          useSkill: this.autoUseSkill,
          useConnect: this.autoUseConnect,
        });
        await this._playTurnReports(reports, waveBefore, seq);
        if (seq !== this.sessionSeq || !this.active || !this.engine || this.engine.isFinished()) {
          break;
        }
        await this._sleep(140);
      }
    }

    async _playTurnReports(reports, waveBefore, seq) {
      if (!this.engine || seq !== this.sessionSeq) return;

      for (const report of reports || []) {
        if (seq !== this.sessionSeq) return;

        // 1. Combo Banner (Puella / Accele / Blast / Charge + SE 52 -> 2008)
        if (report.combo && (report.combo.sameColor !== 'NONE' || report.combo.isPuella)) {
          const parts = [];
          const hints = [];
          if (report.combo.isPuella) {
            parts.push('PUELLA COMBO');
            hints.push('同角色伤害UP');
          }
          if (report.combo.sameColor !== 'NONE') {
            parts.push(`${report.combo.sameColor} COMBO`);
            if (report.combo.sameColor === 'ACCELE') hints.push('全队 MP +20');
            else if (report.combo.sameColor === 'CHARGE') hints.push('Charge 增层强化');
            else if (report.combo.sameColor === 'BLAST') hints.push('Blast 伤害UP');
          }
          const cls = report.combo.sameColor !== 'NONE' ? `combo-${report.combo.sameColor}` : 'combo-PUELLA';
          const label = hints.length > 0 ? `${parts.join(' · ')} (${hints.join(' / ')})` : parts.join(' · ');
          this.diagnostics.comboBannerCount += 1;
          this._showBanner(label, cls, 640);
          this._playSeSafe(BATTLE_SE_BY_INDEX[52]);
          await this._sleep(300);
          if (seq !== this.sessionSeq) return;
        }

        // 2. Main action tickets
        await this._playTickets(report.tickets, seq);
        if (seq !== this.sessionSeq) return;

        // 3. Mid-battle triggered Boss HP stories
        if (Array.isArray(report.triggeredStories) && report.triggeredStories.length > 0) {
          await this._playMidBattleStories(report.triggeredStories, seq);
          if (seq !== this.sessionSeq) return;
        }

        // 4. Turn-end tickets (DOT / Auto-Heal / Survive)
        if (Array.isArray(report.turnEndTickets) && report.turnEndTickets.length > 0) {
          await this._playTickets(report.turnEndTickets, seq);
          if (seq !== this.sessionSeq) return;
        }

        // 5. Wave transition if wave cleared and battle continues
        if (report.waveCleared && !report.battleFinished) {
          const nextWave = this.engine.model.currentWaveIndex;
          if (nextWave !== waveBefore) {
            const totalW = this.engine.model.waves.length;
            const waveLabel = nextWave === totalW - 1 ? 'FINAL WAVE' : `WAVE ${nextWave + 1} / ${totalW}`;
            this._showBanner(waveLabel, nextWave === totalW - 1 ? 'combo-PUELLA' : '', 820);
            this._playSeSafe('1005');
            if (this.armatureRenderer && typeof this.armatureRenderer.triggerWaveScroll === 'function') {
              this.armatureRenderer.triggerWaveScroll(440, 0.48);
            }
            this._syncShadowsFromLiveModel();
            await this._resolveCurrentWaveAssets();
            if (seq !== this.sessionSeq) return;
            this._playBgmForCurrentWave();
            this._renderAll();
            await this._sleep(360);
            const waveObj = this.engine.model.waves[nextWave];
            if (waveObj && waveObj.storyId && this.mode !== 'replay') {
              await this._playMidBattleStories([waveObj.storyId], seq);
              if (seq !== this.sessionSeq) return;
            }
          }
        }
      }

      if (seq !== this.sessionSeq || !this.engine) return;
      this._syncShadowsFromLiveModel();
      this.actingUid = null;
      this.hitUids.clear();
      this.isAnimating = false;
      this.diagnostics.isAnimating = false;

      // Persist start.json checkpoint at the end of every non-terminal turn
      if (!this.engine.isFinished()) {
        this._persistStartSave();
      }
      this._renderAll();

      if (this.engine.isFinished()) {
        await this._handleBattleFinished(seq);
      } else if (this.autoEnabled && !this.pauseModalOpen) {
        // Trigger next auto turn if triggered from manual 3rd disc while auto is toggled
        void this._runAutoLoop();
      }
    }

    async _playTickets(tickets, seq) {
      if (!Array.isArray(tickets) || tickets.length === 0) return;
      const api = getBattleApi();
      const TT = api.TicketType;
      const DT = api.DiscType;

      for (const ticket of tickets) {
        if (seq !== this.sessionSeq || !this.active) return;
        this.diagnostics.ticketsPlayed += 1;
        const ar = ticket.actionResult;

        this._applySnapshotsToShadow(ticket.beforeSnapshots);
        this.actingUid = ar && ar.actorUniqueId > 0 ? ar.actorUniqueId : null;
        this.hitUids.clear();
        this._renderBattlefield();

        const actorAv =
          this.armatureRenderer && this.actingUid
            ? this.armatureRenderer.getAvatar(this.actingUid)
            : null;
        const hits = (ar && ar.results) || [];

        // Track active ticket for frame-event-driven segmented damage sync
        this.activeTicketPlayback = {
          ticket,
          actorAvatar: actorAv,
          hits,
          emittedHitIndices: new Set(),
          appliedDamageByHitIdx: new Map(),
        };

        // Emit phased QbUiCutin passive/memoria trigger mini-pills:
        // Phase 1 (pre-attack): IndicateType 1, 7, 8, 9, 10
        const allIndicates = ar && Array.isArray(ar.indicateArts) ? ar.indicateArts : [];
        if (allIndicates.length > 0) {
          const preIndicates = allIndicates.filter(
            (r) => r && (r.indicateType === 1 || r.indicateType === 7 || r.indicateType === 8 || r.indicateType === 9 || r.indicateType === 10)
          );
          if (preIndicates.length > 0) this._emitIndicateCutins(preIndicates);
        }

        // Dispatch Magia/Doppel Director, Connect Director, Skill, or Attack playback
        if (ticket.ticketType === TT.MAGIA || ticket.ticketType === TT.DOPPEL) {
          await this._playMagiaOrDoppelDirector(ticket, actorAv, seq);
        } else if (ticket.ticketType === TT.CONNECT) {
          await this._playConnectDirector(ticket, actorAv, seq);
        } else {
          if (ticket.ticketType === TT.SKILL && ticket.artUnitName) {
            this._showBanner(`SKILL · ${this._t(ticket.artUnitName)}`, 'combo-ACCELE', 440);
            this._playSeSafe(actorAv && actorAv.side === 'enemy' ? BATTLE_SE_BY_INDEX[76] : BATTLE_SE_BY_INDEX[68]);
            const actorUnit = ar && ar.actorUniqueId > 0 ? this._findUnitByUniqueId(ar.actorUniqueId) : null;
            this._playUnitVoiceType(actorUnit, 4);
            if (actorAv && this.vfxPlayer) {
              this.vfxPlayer.playNamedVfx(
                actorAv.side === 'player' ? 'ef_battle1000' : 'ef_battle1002',
                actorAv.worldX,
                -actorAv.worldY - 36,
                'rear',
                actorAv.align
              );
            }
          } else if (ticket.ticketType === TT.ATTACK_COUNTER) {
            this._spawnUnitPopup(ar.actorUniqueId, 'COUNTER!', 'tag');
          } else if (ticket.ticketType === TT.ATTACK_PURSUE) {
            this._spawnUnitPopup(ar.actorUniqueId, 'PURSUE!', 'tag');
          }

          // Play player normal/counter/pursue attack voice in BOTH SD & Card modes
          if (
            ticket.ticketType === TT.ATTACK ||
            ticket.ticketType === TT.ATTACK_COUNTER ||
            ticket.ticketType === TT.ATTACK_PURSUE
          ) {
            const actorUnit = ar && ar.actorUniqueId > 0 ? this._findUnitByUniqueId(ar.actorUniqueId) : null;
            if (actorUnit && actorUnit.side === 0) {
              this._lastAttackPlayerUid = actorUnit.uniqueId;
              const avNum = Number(ar && ar.attackVoice) || 6;
              const atkVoiceType = avNum >= 8 ? 7 : avNum === 7 ? 6 : 3;
              this._playUnitVoiceType(actorUnit, atkVoiceType);
              if (ticket.ticketType === TT.ATTACK) {
                this._showActionCutin(actorUnit, ar ? ar.entryId : 0, ar ? ar.discType : 0);
              }
            }
          }

          // Play SD Armature action sequence when available
          if (actorAv && this.armatureRenderer) {
            actorAv.zBias = 5120;
            if (ticket.ticketType === TT.SKILL) {
              this.armatureRenderer.playClip(actorAv.id, 'activate', { loop: false });
              await this._sleep(260);
            } else if (
              ticket.ticketType === TT.ATTACK ||
              ticket.ticketType === TT.ATTACK_COUNTER ||
              ticket.ticketType === TT.ATTACK_PURSUE
            ) {
              const dType = ar ? ar.discType : 0;
              const isBlastH = dType === DT.BLAST_HORIZONTAL || dType === DT.RANGE_H;
              const isBlastV = dType === DT.BLAST_VERTICAL || dType === DT.RANGE_V;
              const isBlastS = dType === DT.BLAST_SLASH || dType === DT.RANGE_S;
              const isBlastB = dType === DT.BLAST_BACKSLASH || dType === DT.RANGE_B;

              let inClip = 'attack_in';
              let outClip = 'attack_out';
              if (isBlastH) {
                inClip = 'attackh_in';
                outClip = 'attackh_out';
              } else if (isBlastV) {
                inClip = 'attackv_in';
                outClip = 'attackv_out';
              } else if (isBlastS) {
                inClip = 'attacks_in';
                outClip = 'attacks_out';
              } else if (isBlastB) {
                inClip = 'attackb_in';
                outClip = 'attackb_out';
              }

              // Phase 1: attack_in windup (emits vfx_attacks / se_4000 etc.)
              this.armatureRenderer.playClip(actorAv.id, inClip, { loop: false });
              await this._sleep(210);
              if (seq !== this.sessionSeq) return;

              // Melee dash/jump toward target if moveType is 1 or 2
              const moveTypes = actorAv.asset && actorAv.asset.armature && actorAv.asset.armature.attackMoveTypes;
              const mType = isBlastH
                ? moveTypes && moveTypes.horizontal
                : isBlastV
                  ? moveTypes && moveTypes.vertical
                  : moveTypes && moveTypes.normal;
              if (mType === 1 || mType === 2) {
                const targetPos = this._resolvePrimaryHitWorldPos();
                if (targetPos) {
                  const offsetX = actorAv.side === 'player' ? 112 : -112;
                  this.armatureRenderer.moveAvatarTo(
                    actorAv.id,
                    targetPos.x + offsetX,
                    targetPos.y,
                    0.18,
                    mType === 2 ? 120 : 0
                  );
                }
              }

              // Phase 2: attack_out strike (emits vfx_*Out, shake, playUnit/playField, attack* frame events)
              this.armatureRenderer.playClip(actorAv.id, outClip, { loop: false });
              await this._sleep(420);
              if (seq !== this.sessionSeq) return;
            } else {
              await this._sleep(180);
            }
          } else {
            // Card mode or SD fallback unit: draw tactical trajectory + brief beat
            const trajectoryPairs = [];
            for (const hit of hits) {
              if (hit.targetUniqueId > 0) {
                this.hitUids.add(hit.targetUniqueId);
                if (ar && ar.actorUniqueId > 0 && ar.actorUniqueId !== hit.targetUniqueId) {
                  trajectoryPairs.push([ar.actorUniqueId, hit.targetUniqueId]);
                }
              }
            }
            if (trajectoryPairs.length > 0) {
              const dMeta = discMeta(ar.discType);
              this._drawTrajectories(trajectoryPairs, dMeta.color);
              this._playSeSafe('1002');
            }
            await this._sleep(220);
          }
        }

        if (seq !== this.sessionSeq || !this.active) return;

        // =====================================================================
        // AUTHORITATIVE ALIGNMENT RED LINE:
        // Unconditionally flush any un-emitted hit popups & align ALL shadow
        // HP/MP/status/death values to authoritative `ticket.afterSnapshots`.
        // =====================================================================
        // Phase 2 (hit-moment & death-skill): IndicateType 0, 2, 3, 4, 5, 6, 11
        if (allIndicates.length > 0) {
          const postIndicates = allIndicates.filter(
            (r) => r && r.indicateType !== 1 && r.indicateType !== 7 && r.indicateType !== 8 && r.indicateType !== 9 && r.indicateType !== 10
          );
          if (postIndicates.length > 0) this._emitIndicateCutins(postIndicates);
        }

        const pb = this.activeTicketPlayback;
        let hurtVoicePlayed = false;
        for (let i = 0; i < hits.length; i++) {
          const hit = hits[i];
          if (hit && hit.targetUniqueId > 0 && !hit.isHeal && !hit.isMiss && !hit.isEvade && hit.damage > 0 && !hurtVoicePlayed) {
            const victimUnit = this._findUnitByUniqueId(hit.targetUniqueId);
            if (victimUnit && victimUnit.side === 0 && victimUnit.isAlive()) {
              const heavy = victimUnit.maxHp > 0 && hit.damage / victimUnit.maxHp >= 0.25;
              this._playUnitVoiceType(victimUnit, heavy ? 9 : 8);
              hurtVoicePlayed = true;
            }
          }
          if (!pb || !pb.emittedHitIndices.has(i)) {
            if (hit && hit.targetUniqueId > 0) {
              this.hitUids.add(hit.targetUniqueId);
              this._emitHitPopups(hit);
              const tAv = this.armatureRenderer && this.armatureRenderer.getAvatar(hit.targetUniqueId);
              if (tAv && !tAv.dead) {
                if (!hit.isHeal && !hit.isMiss && !hit.isEvade) {
                  this.armatureRenderer.playClip(tAv.id, 'damage', {
                    loop: false,
                    onComplete: () => this._restoreAvatarIdle(tAv.uniqueId),
                  });
                } else if (hit.isHeal) {
                  this.armatureRenderer.playClip(tAv.id, 'reaction', {
                    loop: false,
                    onComplete: () => this._restoreAvatarIdle(tAv.uniqueId),
                  });
                }
                if (this.vfxPlayer) {
                  this.vfxPlayer.playNamedVfx(
                    hit.isHeal ? 'resurrect' : 'hit',
                    tAv.worldX,
                    -tAv.worldY - 52,
                    'front',
                    actorAv ? actorAv.align : tAv.align
                  );
                }
              }
            }
          }
        }

        // Detect newly defeated units to trigger `dead` clip & dissipation VFX
        const prevDeadSet = new Set();
        for (const [uid, s] of this.shadowByUid.entries()) {
          if (s && s.isDead) prevDeadSet.add(uid);
        }

        this._emitBuffDiffPopups(ticket);
        this._applySnapshotsToShadow(ticket.afterSnapshots);

        if (this.armatureRenderer) {
          for (const snap of ticket.afterSnapshots || []) {
            if (!snap || !snap.isBody) continue;
            const tAv = this.armatureRenderer.getAvatar(snap.uniqueId);
            if (snap.isDead && !prevDeadSet.has(snap.uniqueId)) {
              const deadUnit = this._findUnitByUniqueId(snap.uniqueId);
              if (deadUnit && deadUnit.side === 1) {
                this._spawnChestDrop(snap.uniqueId);
              } else if (deadUnit && deadUnit.side === 0) {
                this._playUnitVoiceType(deadUnit, 19);
              }
              if (tAv) {
                tAv.dead = true;
                this.armatureRenderer.playClip(tAv.id, 'dead', { loop: false });
                if (this.vfxPlayer) {
                  this.vfxPlayer.playKeyframe(tAv, 'dead', tAv.align);
                }
              }
            } else if (tAv && !snap.isDead) {
              tAv.dead = false;
            }
          }
          if (actorAv) {
            actorAv.zBias = 0;
            actorAv.vanished = false;
            this.armatureRenderer.returnAvatarHome(actorAv.id, true);
            this._restoreAvatarIdle(actorAv.uniqueId);
          }
          for (const av of this.armatureRenderer.avatars.values()) {
            av.silhouette = false;
          }
          this.armatureRenderer.frozenField = false;
          this.armatureRenderer.resetCamera(0.18, false);
        }
        if (this.battleClock) {
          this.battleClock.cancelSlow();
        }

        this.activeTicketPlayback = null;
        this._renderBattlefield();
        await this._sleep(100);
        this._clearFxSvg();
      }
      this.actingUid = null;
      this.hitUids.clear();
      this._hideActionCutin();
    }

    _showActionCutin(unit, entryId, discType) {
      if (!this.rootEl || !unit) return;
      this._hideActionCutin();
      const orderLabels = ['1st', '2nd', '3rd'];
      const orderStr = orderLabels[Math.max(0, Math.min(2, Number(entryId) || 0))] || '1st';
      const meta = discMeta(discType);
      const artUrl = this._resolveUnitPortraitUrl(unit);
      const el = document.createElement('div');
      el.id = 'battleActionCutin';
      el.className = 'battle-action-cutin';
      el.innerHTML =
        (artUrl ? `<img src="${escapeHtml(artUrl)}" alt="" />` : '') +
        '<div>' +
        `  <div class="battle-action-cutin-order">${orderStr} ${escapeHtml(meta.label)}</div>` +
        `  <div class="battle-action-cutin-label">${escapeHtml(this._t(unit.name || ''))}</div>` +
        '</div>';
      this.rootEl.appendChild(el);
      const tid = window.setTimeout(() => {
        this.pendingTimers.delete(tid);
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 650);
      this.pendingTimers.add(tid);
    }

    _hideActionCutin() {
      if (!this.rootEl) return;
      const el = this.rootEl.querySelector('#battleActionCutin');
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }

    _spawnChestDrop(deadUniqueId) {
      this.chestDropCount += 1;
      if (this.els && this.els.chestVal) {
        this.els.chestVal.textContent = String(this.chestDropCount);
      }
      const center = this._getUnitCenterLogical(deadUniqueId);
      if (!center || !this.els || !this.els.popupsLayer) return;
      const el = document.createElement('div');
      el.className = 'battle-chest-drop';
      el.style.left = `${center.x.toFixed(1)}px`;
      el.style.top = `${center.y.toFixed(1)}px`;
      el.innerHTML = '<img src="/_battle/api/ui-sprite?frame=lb_box01.png" alt="🧰" onerror="this.replaceWith(document.createTextNode(\'🧰\'))" />';
      this.els.popupsLayer.appendChild(el);
      requestAnimationFrame(() => {
        el.style.left = '789px';
        el.style.top = '26px';
        el.style.transform = 'scale(0.55)';
        el.style.opacity = '0.2';
      });
      const tid = window.setTimeout(() => {
        this.pendingTimers.delete(tid);
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 600);
      this.pendingTimers.add(tid);
    }

    _emitBuffDiffPopups(ticket) {
      if (!ticket || !Array.isArray(ticket.beforeSnapshots) || !Array.isArray(ticket.afterSnapshots)) return;
      const api = getBattleApi();
      const TT = api.TicketType;
      if (
        ticket.ticketType !== TT.SKILL &&
        ticket.ticketType !== TT.CONNECT &&
        ticket.ticketType !== TT.MAGIA &&
        ticket.ticketType !== TT.DOPPEL
      ) {
        return;
      }
      const beforeMap = new Map();
      for (const s of ticket.beforeSnapshots) {
        if (s && s.isBody) beforeMap.set(s.uniqueId, s);
      }
      for (const after of ticket.afterSnapshots) {
        if (!after || !after.isBody || after.isDead) continue;
        const before = beforeMap.get(after.uniqueId);
        if (!before) continue;
        const labels = [];
        if (after.barrierHp > before.barrierHp) {
          labels.push({ text: '护盾 UP↑', cls: 'buff-up' });
        }
        const prevConds = new Set(Array.isArray(before.activeConditions) ? before.activeConditions : []);
        for (const c of Array.isArray(after.activeConditions) ? after.activeConditions : []) {
          if (!prevConds.has(c)) {
            const cn = CONDITION_LABEL_MAP[c] || this._t(c);
            const isBad = c === 'POISON' || c === 'BURN' || c === 'CURSE' || c === 'STUN' || c === 'CHARM' || c === 'RESTRAINT' || c === 'DARKNESS' || c === 'FOG' || c === 'SKILL_SEAL' || c === 'MAGIA_SEAL';
            labels.push({ text: isBad ? `${cn}!` : `${cn} UP↑`, cls: isBad ? 'debuff-down' : 'buff-up' });
          }
        }
        if (after.buffCount > before.buffCount && labels.length === 0) {
          labels.push({ text: '能力 UP↑', cls: 'buff-up' });
        }
        if (after.debuffCount > before.debuffCount && labels.length === 0) {
          labels.push({ text: '能力 DOWN↓', cls: 'debuff-down' });
        }
        labels.slice(0, 2).forEach((item, idx) => {
          this._spawnUnitPopup(after.uniqueId, item.text, item.cls, -24 - idx * 18);
        });
      }
    }

    _emitHitPopups(hit) {
      if (!hit || hit.targetUniqueId <= 0) return;
      if (hit.isMiss) {
        this._spawnUnitPopup(hit.targetUniqueId, 'MISS', 'miss');
        return;
      }
      if (hit.isEvade) {
        this._spawnUnitPopup(hit.targetUniqueId, 'EVADE', 'miss');
        return;
      }
      if (hit.isBarrierBlocked && hit.damage <= 0) {
        this._spawnUnitPopup(hit.targetUniqueId, 'BARRIER', 'tag');
        return;
      }
      if (hit.isHeal && hit.damage > 0) {
        this._spawnSpriteNumberPopup(hit.targetUniqueId, hit.damage, 'kai_nm', 'heal', '+', 24);
      } else if (!hit.isHeal && hit.damage > 0) {
        let cls = 'dmg';
        let prefix = '';
        let spritePrefix = 'da_nm';
        let heightPx = 26;
        if (hit.isCritical) {
          cls = 'crit';
          prefix = 'CRIT ';
          heightPx = 32;
        } else if (hit.alignmentRate > 1.05) {
          cls = 'weak';
          prefix = 'WEAK ';
          heightPx = 30;
        } else if (hit.alignmentRate < 0.95) {
          cls = 'resist';
          prefix = 'RESIST ';
          spritePrefix = 'da_b_nm';
          heightPx = 22;
        }
        this._spawnSpriteNumberPopup(hit.targetUniqueId, hit.damage, spritePrefix, cls, prefix, heightPx);
      }

      if (hit.isGuts) this._spawnUnitPopup(hit.targetUniqueId, 'GUTS!', 'tag', 18);
      if (hit.isSurvive) this._spawnUnitPopup(hit.targetUniqueId, 'SURVIVE!', 'tag', 18);
      if (hit.isProtected) this._spawnUnitPopup(hit.targetUniqueId, 'PROTECT', 'tag', -18);
      if (hit.isReflected) this._spawnUnitPopup(hit.targetUniqueId, 'REFLECT', 'tag', -18);
      if (hit.isResisted) this._spawnUnitPopup(hit.targetUniqueId, 'RESIST', 'miss', -18);
      if (hit.healMp > 0) {
        this._spawnSpriteNumberPopup(hit.targetUniqueId, Math.round(hit.healMp / 10), 'da_mp_nm', 'tag', 'MP+', 18, 22);
      }
    }

    _spawnSpriteNumberPopup(uniqueId, value, spritePrefix, cls, badgeText, heightPx, offsetY = 0) {
      const center = this._getUnitCenterLogical(uniqueId);
      if (!center || !this.els.popupsLayer) return;
      const tex = getUiTex();
      const el = document.createElement('div');
      el.className = `battle-float-text battle-float-sprite ${cls || 'dmg'}`;
      el.innerHTML =
        (badgeText ? `<span class="battle-float-badge">${escapeHtml(badgeText)}</span>` : '') +
        tex.renderSpriteDigitsHtml(value, spritePrefix, heightPx);
      el.style.left = `${center.x + (Math.random() * 18 - 9)}px`;
      el.style.top = `${center.y + offsetY}px`;
      this.els.popupsLayer.appendChild(el);
      const tid = window.setTimeout(() => {
        this.pendingTimers.delete(tid);
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 720);
      this.pendingTimers.add(tid);
    }

    _getUnitCenterLogical(uniqueId) {
      if (this.stageMode === 'sd' && this.armatureRenderer) {
        const pt = this.armatureRenderer.getAvatarScreenPoint(uniqueId, 'point_mid');
        if (pt) return pt;
      }
      const selector =
        this.stageMode === 'sd'
          ? `.battle-sd-unit-hud[data-uid="${uniqueId}"]`
          : `.battle-unit-card[data-uid="${uniqueId}"]`;
      const card = this.rootEl.querySelector(selector);
      if (!card) return null;
      const stageRect = this.rootEl.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const scaleX = 1024 / (stageRect.width || 1024);
      const scaleY = 576 / (stageRect.height || 576);
      return {
        x: (cardRect.left + cardRect.width / 2 - stageRect.left) * scaleX,
        y: (cardRect.top + cardRect.height / 2 - stageRect.top) * scaleY,
      };
    }

    _drawTrajectories(pairs, color) {
      const lines = [];
      for (const [srcUid, dstUid] of pairs) {
        const a = this._getUnitCenterLogical(srcUid);
        const b = this._getUnitCenterLogical(dstUid);
        if (!a || !b) continue;
        const midX = (a.x + b.x) / 2;
        const midY = Math.min(a.y, b.y) - 26;
        lines.push(
          `<path d="M ${a.x} ${a.y} Q ${midX} ${midY} ${b.x} ${b.y}" stroke="${color}" stroke-width="4" stroke-linecap="round" fill="none" opacity="0.88" />`,
          `<circle cx="${b.x}" cy="${b.y}" r="14" stroke="${color}" stroke-width="3" fill="${color}" fill-opacity="0.24" />`
        );
      }
      this.els.fxSvg.innerHTML = lines.join('');
    }

    _clearFxSvg() {
      if (this.els && this.els.fxSvg) {
        this.els.fxSvg.innerHTML = '';
      }
    }

    _spawnUnitPopup(uniqueId, text, cls, offsetY = 0) {
      const center = this._getUnitCenterLogical(uniqueId);
      if (!center || !this.els.popupsLayer) return;
      const el = document.createElement('div');
      el.className = `battle-float-text ${cls || 'dmg'}`;
      el.textContent = text;
      el.style.left = `${center.x + (Math.random() * 16 - 8)}px`;
      el.style.top = `${center.y + offsetY}px`;
      this.els.popupsLayer.appendChild(el);
      const tid = window.setTimeout(() => {
        this.pendingTimers.delete(tid);
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 720);
      this.pendingTimers.add(tid);
    }

    _showBanner(text, extraCls, durationMs = 680) {
      if (!this.els.banner) return;
      this.els.banner.className = `battle-banner ${extraCls || ''}`;
      this.els.banner.textContent = text;
      const tid = window.setTimeout(() => {
        this.pendingTimers.delete(tid);
        if (this.els && this.els.banner && this.els.banner.textContent === text) {
          this.els.banner.classList.add('hidden');
        }
      }, durationMs);
      this.pendingTimers.add(tid);
    }

    async _playMidBattleStories(storyIds, seq) {
      if (!this.storyPlayer || !Array.isArray(storyIds)) return;
      for (const sid of storyIds) {
        if (seq !== this.sessionSeq || !this.active) return;
        const cleanId = String(sid || '').trim();
        if (!cleanId || this.playedStoryIds.has(cleanId)) continue;
        this.playedStoryIds.add(cleanId);
        await new Promise((resolve) => {
          void this.storyPlayer.startAdvStory(
            {
              storyId: cleanId,
              userName: (this.engine && this.engine.model.rawInput.userName) || '',
              canSkip: true,
              canAuto: true,
              canOpenLog: true,
              canSave: false,
            },
            null,
            { isQuest: true, onComplete: () => resolve() }
          );
        });
      }
    }

    // =========================================================================
    // Hover Tooltip (Exact Unit Stats + All Active ArtActs)
    // =========================================================================

    _showUnitTooltip(unit, snap, e) {
      if (this.connectDrag || !this._canChooseAction()) return;
      const tip = this.els.tooltip;
      if (!tip) return;
      const align = ALIGN_META[snap.align] || ALIGN_META[0];
      const activeArts = (unit.artActs || []).filter((a) => !a.isRemoved && !a.isInvalid);
      const artRows = activeArts.map((a) => {
        const b = a.artBase;
        let name = b.rawCode;
        if (b.condition && b.condition.name && b.condition.name !== 'NONE') {
          name = CONDITION_LABEL_MAP[b.condition.name] || b.condition.name;
        } else if (b.buffObject > 0) {
          name = `${BUFF_LABEL_MAP[b.buffObject] || b.rawSub} UP`;
        } else if (b.debuffObject > 0) {
          name = `${BUFF_LABEL_MAP[b.debuffObject] || b.rawSub} DOWN`;
        }
        const valStr = b.effect ? `${(b.effect / 10).toFixed(1)}%` : '';
        const remTurn = b.turn > 0 ? `${Math.max(0, b.turn - a.elapsedTurn)}T` : '常驻';
        const usesStr = a.useCount > 0 ? ` (${a.useCount}次)` : '';
        return (
          '<div class="battle-tooltip-art-row">' +
          `  <span>${escapeHtml(name)}</span>` +
          `  <span>${escapeHtml([valStr, remTurn + usesStr].filter(Boolean).join(' · '))}</span>` +
          '</div>'
        );
      });

      tip.innerHTML =
        `<div class="battle-tooltip-head">${escapeHtml(this._t(unit.name))} [${align.label}] Lv.${unit.level || 1} · 格位 #${unit.pos}</div>` +
        '<div class="battle-tooltip-stats">' +
        `  <div>HP: ${formatNum(snap.hp)} / ${formatNum(snap.maxHp)}</div>` +
        `  <div>护盾: ${formatNum(snap.barrierHp)}</div>` +
        `  <div>ATK: ${formatNum(unit.effectiveAttack)} (${formatNum(unit.baseAttack)})</div>` +
        `  <div>DEF: ${formatNum(unit.effectiveDefense)} (${formatNum(unit.baseDefense)})</div>` +
        `  <div>MP: ${snap.mp} / ${snap.maxMp}</div>` +
        `  <div>CP: ${snap.cp} / 3</div>` +
        '</div>' +
        '<div class="battle-tooltip-arts">' +
        (artRows.length > 0
          ? artRows.join('')
          : '<div style="color:#a999be;font-size:10px;">当前无生效中的 Buff / Debuff / 异常状态</div>') +
        '</div>';

      tip.classList.remove('hidden');
      this._positionTooltip(e);
    }

    _positionTooltip(e) {
      const tip = this.els.tooltip;
      if (!tip || tip.classList.contains('hidden')) return;
      const stageRect = this.rootEl.getBoundingClientRect();
      const scaleX = 1024 / (stageRect.width || 1024);
      const scaleY = 576 / (stageRect.height || 576);
      let x = (e.clientX - stageRect.left) * scaleX + 14;
      let y = (e.clientY - stageRect.top) * scaleY + 14;
      if (x + 286 > 1020) x = Math.max(8, x - 306);
      if (y + 220 > 570) y = Math.max(8, 570 - 220);
      tip.style.left = `${x}px`;
      tip.style.top = `${y}px`;
    }

    _hideTooltip() {
      if (this.els && this.els.tooltip) {
        this.els.tooltip.classList.add('hidden');
      }
    }

    // =========================================================================
    // Pause / Missions (252 JP->CN fallback) / Retire Modal
    // =========================================================================

    togglePauseModal() {
      if (!this.active || !this.engine || this.continueModalOpen || this.resumeModalState) return;
      if (this.pauseModalOpen) {
        this.closePauseModal();
      } else {
        this.openPauseModal();
      }
    }

    openPauseModal() {
      if (!this.engine) return;
      const tex = getUiTex();
      this._cancelConnectDrag();
      this._hideTooltip();
      this.pauseModalOpen = true;
      this.subModalKind = 'pause';
      if (this.battleClock) this.battleClock.setPaused(true);

      const scenario = this.engine.model.rawInput.scenario || {};
      const missions = Array.isArray(scenario.missionList) ? scenario.missionList : [];
      const isArena = Boolean(this.sessionMeta && this.sessionMeta.isArena);
      const emblemFrame = tex.questEmblemFrame(scenario.questType, isArena);
      const questTitle = this._t(scenario.title || (isArena ? '镜层对战' : '战斗任务'));
      const diffVal = scenario.difficulty != null ? String(scenario.difficulty) : '-';
      const apVal = scenario.cost != null ? String(scenario.cost) : '-';

      const hasMissions = missions.length > 0;
      const missionRowsHtml = hasMissions
        ? [0, 1, 2]
            .map((i) => {
              const m = missions[i];
              if (!m) return '<div class="battle-pause-mission-row is-empty"></div>';
              const rawDesc = (m && m.description) || '';
              const translated = this._t(rawDesc) || rawDesc || '完成战斗';
              return (
                `<div class="battle-pause-mission-row battle-mission-item">` +
                `  <span class="battle-pause-mission-text">${escapeHtml(translated)}</span>` +
                (m.clear
                  ? `  <img class="battle-pause-mission-clear" src="${tex.uiSpriteUrl('qb_menu_top_12.png')}" alt="CLEAR" draggable="false" />`
                  : '') +
                '</div>'
              );
            })
            .join('')
        : '';

      const viewToggleLabel = this.stageMode === 'sd' ? '视图：SD 骨骼 (V)' : '视图：精简卡片 (V)';

      this.els.modalBackdrop.innerHTML =
        '<div class="battle-modal-card battle-popup-official battle-pause-menu-official">' +
        `  <img class="battle-popup-bg-img" src="${tex.uiSpriteUrl('popup_bg03.png')}" alt="" draggable="false" />` +
        `  <button id="battlePauseResumeBtn" type="button" class="battle-popup-close-x" title="继续战斗 (Esc)"><img src="${tex.uiSpriteUrl('common_window_close_01_01.png')}" alt="×" draggable="false" /></button>` +
        '  <div class="battle-pause-grid">' +
        '    <div class="battle-pause-left">' +
        `      <img class="battle-pause-left-bg" src="${tex.uiSpriteUrl('qb_menu_top_13.png')}" alt="" draggable="false" />` +
        `      <img class="battle-pause-emblem" src="${tex.uiSpriteUrl(emblemFrame)}" alt="" draggable="false" />` +
        `      <div class="battle-pause-quest-title">${escapeHtml(questTitle)}</div>` +
        '      <div class="battle-pause-meta-list">' +
        `        <div class="battle-pause-meta-pill"><img src="${tex.uiSpriteUrl('qb_menu_top_08.png')}" alt="" draggable="false" /><span class="lbl">难度</span><span class="val">${escapeHtml(diffVal)}</span></div>` +
        `        <div class="battle-pause-meta-pill"><img src="${tex.uiSpriteUrl('qb_menu_top_08.png')}" alt="" draggable="false" /><span class="lbl">消耗AP</span><span class="val">${escapeHtml(apVal)}</span></div>` +
        '      </div>' +
        `      <button id="battlePauseViewToggleBtn" type="button" class="battle-pause-view-pill">${viewToggleLabel}</button>` +
        '    </div>' +
        '    <div class="battle-pause-right">' +
        '      <div class="battle-pause-missions-box">' +
        `        <img class="battle-pause-missions-bg" src="${tex.uiSpriteUrl(hasMissions ? 'qb_menu_top_14.png' : 'qb_menu_top_17.png')}" alt="" draggable="false" />` +
        '        <div class="battle-pause-missions-hdr">任务内容</div>' +
        `        <div class="battle-pause-missions-rows">${missionRowsHtml}</div>` +
        '      </div>' +
        '      <div class="battle-pause-btn-bar">' +
        `        <button id="battlePauseRetireBtn" type="button" class="battle-pause-img-btn wide" title="放弃当前战斗"><img src="${tex.uiSpriteUrl('qb_menu_top_09_01.png')}" alt="放弃" draggable="false" /></button>` +
        `        <button id="battlePauseDetailBtn" type="button" class="battle-pause-img-btn wide" title="查看参战角色详细信息"><img src="${tex.uiSpriteUrl('qb_menu_top_10_01.png')}" alt="详细信息" draggable="false" /></button>` +
        `        <button id="battlePauseAutoSetBtn" type="button" class="battle-pause-img-btn round" title="自动战斗设定"><img src="${tex.uiSpriteUrl('qb_menu_top_16.png')}" alt="自动设定" draggable="false" /></button>` +
        `        <button id="battlePauseHelpBtn" type="button" class="battle-pause-img-btn round" title="战斗操作帮助"><img src="${tex.uiSpriteUrl('qb_menu_top_11.png')}" alt="?" draggable="false" /></button>` +
        '      </div>' +
        '    </div>' +
        '  </div>' +
        '</div>';
      this.els.modalBackdrop.classList.remove('hidden');

      this.els.modalBackdrop.querySelector('#battlePauseViewToggleBtn').onclick = () => {
        this.toggleStageMode();
        const btn = this.els.modalBackdrop.querySelector('#battlePauseViewToggleBtn');
        if (btn) btn.textContent = this.stageMode === 'sd' ? '视图：SD 骨骼 (V)' : '视图：精简卡片 (V)';
      };
      this.els.modalBackdrop.querySelector('#battlePauseResumeBtn').onclick = () => {
        this._playSeSafe('1003');
        this.closePauseModal();
      };
      this.els.modalBackdrop.querySelector('#battlePauseDetailBtn').onclick = () => {
        this._playSeSafe('1002');
        this.closePauseModal();
        this.openUnitDetail();
      };
      this.els.modalBackdrop.querySelector('#battlePauseAutoSetBtn').onclick = () => {
        this._playSeSafe('1002');
        this.openAutoSettingsModal();
      };
      this.els.modalBackdrop.querySelector('#battlePauseHelpBtn').onclick = () => {
        this._playSeSafe('1002');
        this.openHelpModal(0);
      };
      this.els.modalBackdrop.querySelector('#battlePauseRetireBtn').onclick = () => {
        this.closePauseModal();
        if (this.mode === 'prologue') {
          this.skipPrologueBattle();
        } else if (this.mode === 'replay') {
          const cb = this.sessionMeta && this.sessionMeta.onCustomFinish;
          if (typeof cb === 'function') cb();
        } else {
          void this.triggerRetire();
        }
      };
    }

    openAutoSettingsModal() {
      if (!this.engine || !this.els.modalBackdrop) return;
      const tex = getUiTex();
      this.subModalKind = 'auto';
      const renderBox = (checked, id, cls) =>
        `<button id="${id}" type="button" class="battle-autoset-check ${cls || ''}" aria-pressed="${checked}">` +
        `  <img class="box" src="${tex.uiSpriteUrl('qb_auto_settings_img04.png')}" alt="" draggable="false" />` +
        (checked ? `  <img class="tick" src="${tex.uiSpriteUrl('qb_auto_settings_img05.png')}" alt="✓" draggable="false" />` : '') +
        '</button>';

      this.els.modalBackdrop.innerHTML =
        '<div class="battle-modal-card battle-popup-official battle-autoset-modal">' +
        `  <img class="battle-popup-bg-img" src="${tex.uiSpriteUrl('popup_bg03.png')}" alt="" draggable="false" />` +
        `  <button id="battleAutoSetCloseBtn" type="button" class="battle-popup-close-x" title="返回菜单"><img src="${tex.uiSpriteUrl('common_window_close_01_01.png')}" alt="×" draggable="false" /></button>` +
        '  <div class="battle-popup-content">' +
        '    <div class="battle-popup-header-title">自动设定</div>' +
        '    <div class="battle-autoset-rows">' +
        '      <div class="battle-autoset-row">' +
        `        <img class="battle-autoset-bar" src="${tex.uiSpriteUrl('qb_auto_settings_img01.png')}" alt="使用Magia" draggable="false" />` +
        renderBox(this.autoUseMagia, 'battleAutoOptMagia', 'pos-left') +
        renderBox(!this.skipMagiaInAuto, 'battleAutoOptMagiaAnim', 'pos-right') +
        '      </div>' +
        '      <div class="battle-autoset-row">' +
        `        <img class="battle-autoset-bar" src="${tex.uiSpriteUrl('qb_auto_settings_img02.png')}" alt="使用技能" draggable="false" />` +
        renderBox(this.autoUseSkill, 'battleAutoOptSkill', 'pos-left') +
        '      </div>' +
        '      <div class="battle-autoset-row">' +
        `        <img class="battle-autoset-bar" src="${tex.uiSpriteUrl('qb_auto_settings_img03.png')}" alt="使用Connect" draggable="false" />` +
        renderBox(this.autoUseConnect, 'battleAutoOptConnect', 'pos-left') +
        '      </div>' +
        '    </div>' +
        '    <div class="battle-modal-actions">' +
        `      <button id="battleAutoSetOkBtn" type="button" class="battle-official-btn"><img src="${tex.uiSpriteUrl('common_btn01_01.png')}" alt="" draggable="false" /><span class="light">确定</span></button>` +
        '    </div>' +
        '  </div>' +
        '</div>';
      this.els.modalBackdrop.classList.remove('hidden');

      this.els.modalBackdrop.querySelector('#battleAutoOptMagia').onclick = () => {
        this._playSeSafe('1002');
        this.updateAutoSettings({ autoUseMagia: !this.autoUseMagia });
        this.openAutoSettingsModal();
      };
      this.els.modalBackdrop.querySelector('#battleAutoOptMagiaAnim').onclick = () => {
        this._playSeSafe('1002');
        this.updateAutoSettings({ skipMagiaInAuto: !this.skipMagiaInAuto });
        this.openAutoSettingsModal();
      };
      this.els.modalBackdrop.querySelector('#battleAutoOptSkill').onclick = () => {
        this._playSeSafe('1002');
        this.updateAutoSettings({ autoUseSkill: !this.autoUseSkill });
        this.openAutoSettingsModal();
      };
      this.els.modalBackdrop.querySelector('#battleAutoOptConnect').onclick = () => {
        this._playSeSafe('1002');
        this.updateAutoSettings({ autoUseConnect: !this.autoUseConnect });
        this.openAutoSettingsModal();
      };
      const backToPause = () => {
        this._playSeSafe('1003');
        this.openPauseModal();
      };
      this.els.modalBackdrop.querySelector('#battleAutoSetCloseBtn').onclick = backToPause;
      this.els.modalBackdrop.querySelector('#battleAutoSetOkBtn').onclick = backToPause;
    }

    openHelpModal(tabIndex = 0) {
      if (!this.engine || !this.els.modalBackdrop) return;
      const tex = getUiTex();
      this.subModalKind = 'help';
      const activeTab = Math.max(0, Math.min(3, Number(tabIndex) || 0));
      const tabs = [
        { on: 'qb_help_02_01.png', off: 'qb_help_02_02.png', page: 'qb_help_06.png', label: '关于行动盘' },
        { on: 'qb_help_03_01.png', off: 'qb_help_03_02.png', page: 'qb_help_07.png', label: '技能的使用方法' },
        { on: 'qb_help_04_01.png', off: 'qb_help_04_02.png', page: 'qb_help_08.png', label: 'Connect的使用方法' },
        { on: 'qb_help_05_01.png', off: 'qb_help_05_02.png', page: 'qb_help_09.png', label: 'Magia的使用方法' },
      ];
      const tabsHtml = tabs
        .map(
          (t, i) =>
            `<button type="button" class="battle-help-tab-btn" data-tab="${i}"><img src="${tex.uiSpriteUrl(i === activeTab ? t.on : t.off)}" alt="${t.label}" draggable="false" /></button>`
        )
        .join('');

      this.els.modalBackdrop.innerHTML =
        '<div class="battle-modal-card battle-popup-official battle-help-modal">' +
        `  <img class="battle-popup-bg-img" src="${tex.uiSpriteUrl('popup_bg03.png')}" alt="" draggable="false" />` +
        '  <div class="battle-help-layout">' +
        '    <div class="battle-help-sidebar">' +
        tabsHtml +
        `      <button id="battleHelpBackBtn" type="button" class="battle-help-back-btn"><img src="${tex.uiSpriteUrl('qb_help_01_01.png')}" alt="返回" draggable="false" /></button>` +
        '    </div>' +
        '    <div class="battle-help-page-wrap">' +
        `      <img class="battle-help-page-img" src="${tex.uiSpriteUrl(tabs[activeTab].page)}" alt="${tabs[activeTab].label}" draggable="false" />` +
        '    </div>' +
        '  </div>' +
        '</div>';
      this.els.modalBackdrop.classList.remove('hidden');

      this.els.modalBackdrop.querySelectorAll('.battle-help-tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this._playSeSafe('1002');
          this.openHelpModal(Number(btn.dataset.tab));
        });
      });
      this.els.modalBackdrop.querySelector('#battleHelpBackBtn').onclick = () => {
        this._playSeSafe('1003');
        this.openPauseModal();
      };
    }

    openFieldArtModal() {
      if (!this.engine || !this.els.modalBackdrop) return;
      const tex = getUiTex();
      const fields = this._getActiveFieldArts();
      this.subModalKind = 'fieldArt';
      const rowsHtml =
        fields.length > 0
          ? fields
              .map((fa) => {
                const name = this._t((fa && (fa.name || fa.title)) || '场地效果');
                const desc = this._t((fa && fa.description) || '当前关卡生效中的场地环境效果');
                return `<div class="battle-field-art-row"><div class="fa-name">${escapeHtml(name)}</div><div class="fa-desc">${escapeHtml(desc)}</div></div>`;
              })
              .join('')
          : '<div class="battle-field-art-empty">当前没有生效中的场地效果。</div>';
      this.els.modalBackdrop.innerHTML =
        '<div class="battle-field-art-modal">' +
        `  <img class="battle-fa-bg" src="${tex.uiSpriteUrl('field_art_window.png')}" alt="" draggable="false" />` +
        `  <button id="battleFieldArtCloseBtn" type="button" class="battle-fa-close"><img src="${tex.uiSpriteUrl('field_art_close.png')}" alt="关闭" draggable="false" /></button>` +
        `  <div class="battle-fa-body">${rowsHtml}</div>` +
        '</div>';
      this.els.modalBackdrop.classList.remove('hidden');
      this.els.modalBackdrop.querySelector('#battleFieldArtCloseBtn').onclick = () => {
        this._playSeSafe('1003');
        this._closeSubModal();
      };
    }

    openUnitDetail(initialUid) {
      if (!this.engine || !this.els.unitDetailOverlay) return;
      const allUnits = [
        ...this.engine.model.playerCamp.getBodyUnits(),
        ...this.engine.model.enemyCamp.getBodyUnits(),
      ];
      if (allUnits.length === 0) return;
      let target = allUnits.find((u) => u.uniqueId === initialUid) || allUnits.find((u) => !u.isDead) || allUnits[0];
      this._cancelConnectDrag();
      this._hideTooltip();
      this.unitDetailOpen = true;
      this.unitDetailUid = target.uniqueId;
      if (this.battleClock) this.battleClock.setPaused(true);
      this._renderUnitDetailOverlay(allUnits, target);
    }

    closeUnitDetail() {
      this.unitDetailOpen = false;
      this.unitDetailUid = null;
      if (this.els && this.els.unitDetailOverlay) {
        this.els.unitDetailOverlay.classList.add('hidden');
        this.els.unitDetailOverlay.innerHTML = '';
      }
      if (!this.pauseModalOpen && this.battleClock) {
        this.battleClock.setPaused(false);
      }
    }

    _renderUnitDetailOverlay(allUnits, unit) {
      const overlay = this.els && this.els.unitDetailOverlay;
      if (!overlay || !unit) return;
      const tex = getUiTex();
      const idx = allUnits.findIndex((u) => u.uniqueId === unit.uniqueId);
      const snap = this.shadowByUid.get(unit.uniqueId) || unit.toShadowSnapshot();
      const isEnemy = unit.side === 1;
      const hpPct = snap.maxHp > 0 ? Math.max(0, Math.min(100, (snap.hp / snap.maxHp) * 100)) : 0;
      const bustUrl = isEnemy
        ? this.unitArtMap.get(this._unitArtKey(unit, 'enemy')) || ''
        : this.unitArtMap.get(this._unitArtKey(unit, 'bust')) ||
          this.unitArtMap.get(this._unitArtKey(unit, 'face')) ||
          '';
      const rank = Math.max(1, Math.min(5, Number(unit.rank || unit.rarity) || 4));
      const starsHtml = Array.from({ length: rank })
        .map(() => `<img class="battle-qus-star" src="${tex.uiSpriteUrl('qus_rarity.png')}" alt="★" draggable="false" />`)
        .join('');

      const discs = Array.isArray(unit.discList) ? unit.discList : [];
      const discsHtml = discs
        .slice(0, 5)
        .map((dt) => `<img class="battle-qus-disc-ico" src="${tex.uiSpriteUrl(discMeta(dt).qusFrame)}" alt="" draggable="false" />`)
        .join('');

      const cSkill = unit.connectSkill;
      const mSkill = unit.magiaSkill;
      const dSkill = unit.doppelSkill;
      const memorias = [
        ...(Array.isArray(unit.activeMemorias) ? unit.activeMemorias : []),
        ...(Array.isArray(unit.passiveMemorias) ? unit.passiveMemorias : []),
      ];
      const formationName = this._t(
        (this.engine.model.rawInput && this.engine.model.rawInput.scenario && this.engine.model.rawInput.scenario.formationName) ||
          '队伍阵形'
      );
      const mTarget = (mSkill && mSkill.arts && mSkill.arts[0] && mSkill.arts[0].target) || 'ALL';
      const statusIds = this._collectUnitStatusIconIds(unit, snap).slice(0, 8);

      const memSlotsHtml = [0, 1, 2, 3]
        .map((si) => {
          const mem = memorias[si];
          if (!mem) {
            return (
              '<div class="battle-qus-card is-locked">' +
              `  <img class="battle-qus-card-bg" src="${tex.uiSpriteUrl('qus_memoria_notrelease.png')}" alt="未解放" draggable="false" />` +
              '</div>'
            );
          }
          return (
            '<div class="battle-qus-card">' +
            `  <img class="battle-qus-card-bg" src="${tex.uiSpriteUrl('qus_skill_base.png')}" alt="" draggable="false" />` +
            '  <div class="battle-qus-card-inner">' +
            `    <img class="battle-qus-skill-ico" src="${tex.skillIconUrl(mem.icon)}" alt="" draggable="false" />` +
            `    <div class="battle-qus-card-name">${escapeHtml(this._t(mem.name || '记忆结晶'))}</div>` +
            '  </div>' +
            '</div>'
          );
        })
        .join('');

      overlay.innerHTML =
        `<button id="battleQusBackBtn" type="button" class="battle-qus-back-btn"><img src="${tex.uiSpriteUrl('qus_btn_back.png')}" alt="返回" draggable="false" /></button>` +
        '<div class="battle-qus-layout">' +
        '  <div class="battle-qus-left">' +
        (bustUrl ? `    <img class="battle-qus-portrait" src="${escapeHtml(bustUrl)}" alt="" draggable="false" />` : '') +
        `    <button id="battleQusPrevBtn" type="button" class="battle-qus-arrow left"><img src="${tex.uiSpriteUrl('qus_chara_arrow_l.png')}" alt="◀" draggable="false" /></button>` +
        `    <button id="battleQusNextBtn" type="button" class="battle-qus-arrow right"><img src="${tex.uiSpriteUrl('qus_chara_arrow_r.png')}" alt="▶" draggable="false" /></button>` +
        '    <div class="battle-qus-nameplate">' +
        `      <img class="battle-qus-base-img" src="${tex.uiSpriteUrl(isEnemy ? 'qus_enemy_base.png' : 'qus_chara_base.png')}" alt="" draggable="false" />` +
        `      <img class="battle-qus-att-ico" src="${tex.qusAttUrl(snap.align)}" alt="" draggable="false" />` +
        `      <div class="battle-qus-stars">${isEnemy ? '' : starsHtml}</div>` +
        `      <div class="battle-qus-lv">Lv ${unit.level || 1}</div>` +
        `      <div class="battle-qus-name">${escapeHtml(this._t(unit.name || `Unit ${unit.cardId}`))}</div>` +
        '      <div class="battle-qus-hp-row">' +
        `        <span class="battle-qus-hp-num">${formatNum(snap.hp)} / ${formatNum(snap.maxHp)}</span>` +
        '        <div class="battle-qus-hp-track">' +
        `          <div class="battle-qus-hp-fill" style="width:${hpPct.toFixed(1)}%"></div>` +
        '        </div>' +
        '      </div>' +
        '    </div>' +
        '  </div>' +
        '  <div class="battle-qus-right">' +
        '    <div class="battle-qus-section-hdr">' +
        `      <img src="${tex.uiSpriteUrl('qus_header_base.png')}" alt="" draggable="false" /><span>行动盘·技能</span>` +
        '      <span class="battle-qus-stats-inline">' +
        `ATK ${formatNum(unit.effectiveAttack)} · DEF ${formatNum(unit.effectiveDefense)} · MP ${Math.floor(snap.mp / 10)}/${Math.floor((snap.maxMp || 1000) / 10)}` +
        '      </span>' +
        '    </div>' +
        '    <div class="battle-qus-cards-grid">' +
        '      <div class="battle-qus-card">' +
        `        <img class="battle-qus-card-bg" src="${tex.uiSpriteUrl('qus_disk_base.png')}" alt="" draggable="false" />` +
        `        <div class="battle-qus-discs-row">${discsHtml || '<span class="battle-qus-none">敌方行动模式</span>'}</div>` +
        '      </div>' +
        '      <div class="battle-qus-card">' +
        `        <img class="battle-qus-card-bg" src="${tex.uiSpriteUrl('qus_connect_base.png')}" alt="" draggable="false" />` +
        '        <div class="battle-qus-card-inner">' +
        (cSkill
          ? `<img class="battle-qus-skill-ico" src="${tex.skillIconUrl(cSkill.icon)}" alt="" draggable="false" /><div class="battle-qus-card-name">${escapeHtml(this._t(cSkill.name || 'Connect'))}</div>`
          : '<div class="battle-qus-none">无 Connect</div>') +
        '        </div>' +
        '      </div>' +
        '      <div class="battle-qus-card">' +
        `        <img class="battle-qus-card-bg" src="${tex.uiSpriteUrl('qus_magia_base.png')}" alt="" draggable="false" />` +
        '        <div class="battle-qus-card-inner">' +
        (mSkill
          ? `${tex.renderTargetRangeGridHtml(mTarget, 34)}<div class="battle-qus-card-name">${escapeHtml(this._t(mSkill.name || 'Magia'))}${dSkill ? ` / ${escapeHtml(this._t(dSkill.name || 'Doppel'))}` : ''}</div>`
          : '<div class="battle-qus-none">无 Magia</div>') +
        '        </div>' +
        '      </div>' +
        '      <div class="battle-qus-card">' +
        `        <img class="battle-qus-card-bg" src="${tex.uiSpriteUrl('qus_formation_base.png')}" alt="" draggable="false" />` +
        '        <div class="battle-qus-card-inner">' +
        `          <div class="battle-qus-card-name">${escapeHtml(formationName)} · 格位 #${unit.pos}</div>` +
        (statusIds.length > 0
          ? `<div class="battle-qus-status-strip">${statusIds.map((id) => `<img src="${tex.statusIconUrl(id, true)}" alt="" draggable="false" />`).join('')}</div>`
          : '') +
        '        </div>' +
        '      </div>' +
        memSlotsHtml +
        '    </div>' +
        '  </div>' +
        '</div>';
      overlay.classList.remove('hidden');

      overlay.querySelector('#battleQusBackBtn').onclick = () => {
        this._playSeSafe('1003');
        this.closeUnitDetail();
      };
      overlay.querySelector('#battleQusPrevBtn').onclick = () => {
        this._playSeSafe('1002');
        const nextIdx = (idx - 1 + allUnits.length) % allUnits.length;
        this.unitDetailUid = allUnits[nextIdx].uniqueId;
        this._renderUnitDetailOverlay(allUnits, allUnits[nextIdx]);
      };
      overlay.querySelector('#battleQusNextBtn').onclick = () => {
        this._playSeSafe('1002');
        const nextIdx = (idx + 1) % allUnits.length;
        this.unitDetailUid = allUnits[nextIdx].uniqueId;
        this._renderUnitDetailOverlay(allUnits, allUnits[nextIdx]);
      };
    }

    closePauseModal() {
      this.pauseModalOpen = false;
      this.subModalKind = null;
      if (this.battleClock) this.battleClock.setPaused(false);
      this.els.modalBackdrop.classList.add('hidden');
      this.els.modalBackdrop.innerHTML = '';
      if (this.autoEnabled && this.active && this.engine && !this.isAnimating && !this.isSettling) {
        void this._runAutoLoop();
      }
    }

    async triggerRetire() {
      if (!this.engine || this.isSettling) return false;
      this.autoEnabled = false;
      this.pauseModalOpen = false;
      this.els.modalBackdrop.classList.add('hidden');
      const seq = this.sessionSeq;
      this.engine.retire();
      await this._handleBattleFinished(seq);
      return true;
    }

    // =========================================================================
    // Battle Finish, Paid Continue (/magica/api/money/process), and Settlement
    // =========================================================================

    async _handleBattleFinished(seq) {
      if (!this.engine || this.isSettling || seq !== this.sessionSeq) return;
      const api = getBattleApi();
      const st = this.engine.getBattleState();

      // Custom local modes (Prologue / Replay)
      if (this.mode === 'prologue' || this.mode === 'replay') {
        this.isSettling = true;
        this.diagnostics.lastResult = st.result;
        this.diagnostics.lastFailedType = st.failedType;
        if (st.result === 'SUCCESSFUL') {
          this._showBanner('BATTLE CLEAR!', 'combo-ACCELE', 700);
          await this._sleep(360);
        } else if (this.mode === 'prologue') {
          // Allow prologue retry or skip gracefully without softlock
          this._showBanner('序章战斗结束', '', 500);
          await this._sleep(260);
        }
        if (seq !== this.sessionSeq) return;
        const cb = this.sessionMeta && this.sessionMeta.onCustomFinish;
        this._teardownBattle(true);
        if (typeof cb === 'function') cb({ skipped: false, result: st.result });
        return;
      }

      // Paid Continue flow: strictly obey offline-core two-phase form protocol!
      if (
        st.result === 'FAILED' &&
        st.failedType === api.FailedType.GAMEOVER &&
        this.engine.model.continuable === true &&
        this.mode === 'quest'
      ) {
        const continued = await this._runPaidContinueFlow(seq);
        if (seq !== this.sessionSeq) return;
        if (continued) {
          this._syncShadowsFromLiveModel();
          this._persistStartSave();
          this._renderAll();
          if (this.autoEnabled) void this._runAutoLoop();
          return;
        }
      }

      // Final Settlement
      this.isSettling = true;
      this.autoEnabled = false;
      const payload = this.engine.getResultPayload();
      const isRetire = payload.failedType === 'RETIRE';
      const isArena = Boolean(this.sessionMeta && this.sessionMeta.isArena);
      this.diagnostics.lastResult = payload.result;
      this.diagnostics.lastFailedType = payload.failedType || null;

      if (payload.result === 'SUCCESSFUL') {
        this._showBanner('BATTLE CLEAR!', 'victory-clear', 850);
        this._playSeSafe('1006');
        const livingAllies = this.engine.model.playerCamp.getLivingBodies();
        const winSpeaker =
          livingAllies.find((u) => u.uniqueId === this._lastAttackPlayerUid) ||
          livingAllies.find((u) => u.leader) ||
          livingAllies[0] ||
          null;
        if (winSpeaker) {
          this._playUnitVoiceType(winSpeaker, 14);
        }
      } else if (isRetire) {
        this._showBanner('RETIRE', 'combo-CHARGE', 450);
      } else {
        this._showBanner('GAME OVER', 'combo-CHARGE', 650);
      }
      await this._sleep(260);
      if (seq !== this.sessionSeq) return;

      // 1. Persist send.json BEFORE posting result/send (crash safety)
      this._writeSendSave(payload);

      // 2. Dispatch POST /magica/api/quest/native/result/send
      const sendReply = dispatchOfflineSync('POST', '/magica/api/quest/native/result/send', payload);
      const sendResp = sendReply && sendReply.body ? sendReply.body : null;

      if (sendReply && sendReply.status === 200 && sendResp && sendResp.resultCode !== 'error') {
        this._clearStartSave();
        this._clearSendSave();
      } else {
        this.showToast(`战斗结算提交异常 (${(sendResp && sendResp.errorCode) || sendReply?.status})`, true);
      }

      // 3. Ensure #/QuestBackground is mounted before emitting nativeCallback(sendResp)
      await this._waitForQuestBackground(3500);
      if (seq !== this.sessionSeq) return;

      if (sendResp) {
        this._emitGameCallback('nativeCallback', true, sendResp);
      }
      if (isRetire) {
        this._triggerQuestRetireEvent();
      }
      await this._sleepRaw(80);
      if (seq !== this.sessionSeq) return;

      // 4. Determine destination route (Win or Arena natural end -> resultUrl; Retire or Quest defeat -> retireUrl)
      const targetUrl =
        payload.result === 'SUCCESSFUL' || (isArena && !isRetire)
          ? this.sessionMeta.resultUrl
          : this.sessionMeta.retireUrl;

      this._teardownBattle(true);
      this._setWebViewVisible(true);
      this._navigateGameHash(targetUrl);
    }

    async _runPaidContinueFlow(seq) {
      // Phase 1: Quote balance via raw form string "COMMAND_TYPE=1" (NOT JSON!)
      const quoteReply = dispatchOfflineSync('POST', '/magica/api/money/process', 'COMMAND_TYPE=1');
      const quoteBody = quoteReply && quoteReply.body ? quoteReply.body : null;
      let freeStones = 0;
      if (quoteBody && Array.isArray(quoteBody.userItemList)) {
        const row = quoteBody.userItemList.find(
          (r) => r && r.itemId === 'PRESENTED_MONEY' && (!r.environmentId || r.environmentId === 'COMMON')
        );
        if (row && typeof row.quantity === 'number') freeStones = row.quantity;
      }
      const canAfford = quoteReply && quoteReply.status === 200 && freeStones >= 5;

      const tex = getUiTex();
      this.continueModalOpen = true;
      this.diagnostics.continueModalOpen = true;

      const choice = await new Promise((resolve) => {
        this.els.modalBackdrop.innerHTML =
          '<div class="battle-modal-card battle-popup-official battle-continue-official">' +
          `  <img class="battle-popup-bg-img" src="${tex.uiSpriteUrl('popup_bg03.png')}" alt="" draggable="false" />` +
          '  <div class="battle-popup-content">' +
          '    <div class="battle-popup-header-title">续关确认</div>' +
          '    <div class="battle-continue-stone-bar">' +
          `      <img src="${tex.uiSpriteUrl('magiastone_info.png')}" alt="" draggable="false" />` +
          `      <span class="st-total">${freeStones}</span><span class="st-paid">0</span><span class="st-free">${freeStones}</span>` +
          '    </div>' +
          '    <div class="battle-continue-card">' +
          `      <img src="${tex.uiSpriteUrl('qb_continue_01.png')}" alt="" draggable="false" />` +
          '      <div class="battle-continue-card-txt">消耗 5 魔法石<br/>全员满血复活</div>' +
          '    </div>' +
          (canAfford
            ? '    <div class="battle-continue-note">续关后全员满血复活，并保留当前敌方进度继续战斗。</div>'
            : '    <div class="battle-continue-note warn">免费魔法石不足，无法续关。</div>') +
          '    <div class="battle-modal-actions">' +
          `      <button id="battleContinueGiveUpBtn" type="button" class="battle-pause-img-btn wide"><img src="${tex.uiSpriteUrl('qb_continue_03_01.png')}" alt="退出" draggable="false" /></button>` +
          `      <button id="battleContinueConfirmBtn" type="button" class="battle-pause-img-btn wide ${canAfford ? '' : 'is-disabled'}" ${canAfford ? '' : 'disabled'}><img src="${tex.uiSpriteUrl(canAfford ? 'qb_continue_02_01.png' : 'qb_continue_02_03.png')}" alt="回复" draggable="false" /></button>` +
          '    </div>' +
          '  </div>' +
          '</div>';
        this.els.modalBackdrop.classList.remove('hidden');

        this.els.modalBackdrop.querySelector('#battleContinueGiveUpBtn').onclick = () => resolve(false);
        const confirmBtn = this.els.modalBackdrop.querySelector('#battleContinueConfirmBtn');
        if (confirmBtn && canAfford) {
          confirmBtn.onclick = () => resolve(true);
        }
      });

      this.continueModalOpen = false;
      this.diagnostics.continueModalOpen = false;
      this.els.modalBackdrop.classList.add('hidden');
      this.els.modalBackdrop.innerHTML = '';

      if (!choice || seq !== this.sessionSeq) return false;

      // Phase 2: Charge via raw form string "COMMAND_TYPE=2&ITEM_TYPE=3&ITEM_NUMBER=1"
      const chargeReply = dispatchOfflineSync(
        'POST',
        '/magica/api/money/process',
        'COMMAND_TYPE=2&ITEM_TYPE=3&ITEM_NUMBER=1'
      );
      const chargeBody = chargeReply && chargeReply.body ? chargeReply.body : null;
      if (!chargeReply || chargeReply.status !== 200 || !chargeBody || chargeBody.resultCode === 'error') {
        this.showToast('续关扣石失败，将进入战败结算。', true);
        return false;
      }

      // Sync updated stone balance to #/QuestBackground
      await this._waitForQuestBackground(1500);
      this._emitGameCallback('nativeCallback', true, chargeBody);
      this.engine.applyPaidContinue();
      this._showBanner('CONTINUE · FULL REVIVE!', 'combo-ACCELE', 700);
      this._playSeSafe('1006');
      return true;
    }

    // =========================================================================
    // Diagnostics (for automated smoke tests & DevTools)
    // =========================================================================

    getDiagnostics() {
      const st = this.engine ? this.engine.getBattleState() : null;
      const renderedEnemyCards = this.els
        ? this.stageMode === 'sd'
          ? this.els.sdHudLayer.querySelectorAll('.battle-sd-unit-hud.side-enemy').length
          : this.els.enemyGrid.querySelectorAll('.battle-unit-card').length
        : 0;
      const renderedPlayerCards = this.els
        ? this.stageMode === 'sd'
          ? this.els.sdHudLayer.querySelectorAll('.battle-sd-unit-hud.side-player').length
          : this.els.playerGrid.querySelectorAll('.battle-unit-card').length
        : 0;
      return Object.assign({}, this.diagnostics, {
        active: this.active,
        mode: this.mode,
        stageMode: this.stageMode,
        skipMagiaInAuto: this.skipMagiaInAuto,
        waveIndex: st ? st.waveIndex : this.diagnostics.waveIndex,
        totalWaves: st ? st.totalWaves : this.diagnostics.totalWaves,
        totalTurn: st ? st.totalTurn : this.diagnostics.totalTurn,
        battleFinished: st ? st.battleFinished : false,
        result: st ? st.result : this.diagnostics.lastResult,
        handCount: st ? st.hand.length : 0,
        selectedCount: st ? st.selectedCommands.length : 0,
        lockedTargetPos: st ? st.lockedTargetPos : null,
        hasBgUrl: Boolean(this.bgUrl),
        sdLoadedCount: this.sdLoadedUids.size,
        sdFallbackCount: this.sdFallbackUids.size,
        armatureFramesRendered: this.armatureRenderer
          ? this.armatureRenderer.framesRendered
          : this.diagnostics.armatureFramesRendered,
        frameEventsProcessed: this.frameEventInterpreter
          ? this.frameEventInterpreter.processedCount
          : this.diagnostics.frameEventsProcessed,
        vfxTriggeredCount: this.vfxPlayer
          ? this.vfxPlayer.triggeredCount
          : this.diagnostics.vfxTriggeredCount,
        bgmDuckingActive:
          this.mediaRuntime && typeof this.mediaRuntime.isBgmDucked === 'function'
            ? this.mediaRuntime.isBgmDucked()
            : this.diagnostics.bgmDuckingActive,
        renderedEnemyCards,
        renderedPlayerCards,
        renderedDiscCards: this.els ? this.els.discRow.querySelectorAll('.battle-disc-card').length : 0,
      });
    }
  }

  root.DesktopBattleStage = DesktopBattleStage;
})(window);
