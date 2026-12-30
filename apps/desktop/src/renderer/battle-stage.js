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
    1: '攻击力',
    2: '防御力',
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
    21: '火属性攻击力',
    22: '暗属性攻击力',
    23: '光属性攻击力',
    24: '水属性攻击力',
    25: '木属性攻击力',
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
    C_COMBO_PLUS: 'Charge连击加成',
    LINKED_MAGIA: 'Magia联动',
    SKILL_QUICK: '技能快速冷却',
    SKILL_QUICK_WEAKED: '受克制时冷却加速',
    MP_PLUS_WEAKED: '受克制时MP获得',
    DAMAGED_SKILL_CHARGE: '受伤时技能冷却',
    DAMAGE_UP_BAD: '异常状态伤害UP',
    IMITATE_ATTRIBUTE: '属性模仿',
  };

  function describeEffect(effect) {
    const { condition, buffObject, debuffObject } = effect;
    if (buffObject || debuffObject) {
      const name = BUFF_LABEL_MAP[buffObject || debuffObject] || '能力';
      return debuffObject
        ? { name: name + ' DOWN↓', cls: 'debuff' }
        : { name: name + ' UP↑', cls: 'buff' };
    }
    if (!condition || condition.name === 'NONE') return null;
    const name = CONDITION_LABEL_MAP[condition.name] || condition.name;
    if (effect.rawCode === 'IGNORE') return { name: '无视' + name, cls: 'buff' };
    if (effect.rawCode === 'ENCHANT') return { name: '赋予' + name, cls: 'buff' };
    return { name, cls: condition.kind === 1 ? 'bad' : 'buff' };
  }

  // native-continue.js accepts five common free stones for this protocol.
  const CONTINUE_COST = 5;

  // Exact SeNumberTable mapping for battle presentation spec §6.3 SE indices
  const BATTLE_SE_BY_INDEX = {
    46: '2001', // wave / title banner
    52: '2008', // Combo trigger
    53: '2010', // Charge +1
    54: '2011', // Charge release
    56: '2014', // Treasure drop
    57: '2015', // Boss warning
    58: '2016', // Battle clear
    59: '2017', // Game over
    68: '3003', // Girl active skill
    69: '3004', // Connect start
    70: '3005', // Magia cut-in
    71: '3006', // Magia white flash release
    76: '3103', // Enemy/witch skill
    78: '3202', // Resurrect
    79: '3203', // Dead buff
    80: '3204', // Dead debuff
    91: '3215', // Passive invocation
    92: '3220', // Ignored effect
    93: '3221', // Avoid / miss
  };

  // QbDef::IndicateType buckets for action start, contact and resolution.
  const INDICATE_BEFORE = new Set([1, 7, 8, 9, 10]);
  const INDICATE_ON_HIT = new Set([2, 3, 4]);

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
      statusIconGroups: () => [[], [], []],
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
      this.isAnimating = false;
      this.isSettling = false;
      this.skillDrawerOpen = false;
      this.pauseModalOpen = false;
      this.continueModalOpen = false;
      this.resumeModalState = null;

      // Shadow presentation state keyed by unit uniqueId
      this.shadowByUid = new Map();
      this.actingUid = null;
      this.turnView = null;
      this.hitUids = new Set();
      this.playedStoryIds = new Set();

      // Resolved asset URLs for current wave (prevents 404 console errors)
      this.bgUrl = null;
      this.bgLayers = { far: null, near: null, ground: null };
      this.chestDropCount = 0;
      this.chestRarity = 0;
      this.unitArtMap = new Map(); // "cardId:charId:miniCharId:kind" -> url | null

      // Connect drag-and-drop state
      this.discGesture = null;
      this.pendingHold = null;
      this._lastAttackPlayerUid = 0;
      this.pendingTimers = new Set();
      this.presentationTimers = new Set();
      this.presentationPaused = false;
      this.autoLoopSeq = null;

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
      this.preferredSpeed = [2, 3].includes(persistedCfg?.battleSpeed) ? persistedCfg.battleSpeed : 1;
      this.speedLevel = this.preferredSpeed;
      this.skipMagiaInAuto = Boolean(persistedCfg && persistedCfg.skipMagiaInAuto);
      for (const key of ['autoUseMagia', 'autoUseConnect', 'autoUseSkill']) {
        this[key] = persistedCfg?.[key] ?? true;
      }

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
        `    <span id="battleChestPill" class="battle-pill chest battle-tex-chest"><img class="battle-plate-bg" src="${tex.uiSpriteUrl('hd_treasure.png')}" alt="" draggable="false" /><img class="battle-chest-ico" src="${tex.uiSpriteUrl('hd_treasure_box0.png')}" alt="" draggable="false" /><span id="battleChestVal" class="battle-chest-val">0</span></span>` +
        '    <button id="battleSkipPrologueBtn" type="button" class="battle-ctrl-btn danger hidden">跳过序章战斗</button>' +
        '    <button id="battleViewToggleBtn" type="button" class="battle-ctrl-btn battle-desktop-only-btn" title="切换 SD 骨骼 / 精简卡片视图 (V)">SD 骨骼</button>' +
        '    <button id="battleSkipMagiaBtn" type="button" class="battle-ctrl-btn battle-desktop-only-btn" title="切换 Auto 模式下是否使用轻量必杀过场">Auto略必杀</button>' +
        `    <button id="battleAutoBtn" type="button" class="battle-ctrl-btn battle-tex-auto-btn" title="切换自动战斗 (A / Space)" aria-label="AUTO"><img id="battleAutoImg" class="battle-btn-bg" src="${tex.uiSpriteUrl('hd_menu_auto_off.png')}" alt="AUTO" draggable="false" /><span class="battle-card-only-label">AUTO</span></button>` +
        `    <button id="battleSpeedBtn" type="button" class="battle-ctrl-btn battle-tex-speed-btn" title="切换倍速 (S)" aria-label="倍速"><img id="battleSpeedImg" class="battle-btn-bg" src="${tex.uiSpriteUrl('rapid_button_01.png')}" alt="" draggable="false" /><span id="battleSpeedLabel" class="battle-speed-label">x1.0</span></button>` +
        '  </div>' +
        '</header>' +
        // Top-Center Selected 3-Disc Queue + Lead Disc Bonus Banner (Android `entryMngr`)
        '<div id="battleSelectedQueue" class="battle-selected-queue hidden"></div>' +
        '<canvas id="battleHudEffects" class="battle-hud-effects" width="1024" height="576" aria-hidden="true"></canvas>' +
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
        '  <div class="battle-skill-movie-skip-hint">点击战场空白处跳过必杀演出</div>' +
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
        chestIcon: this.rootEl.querySelector('.battle-chest-ico'),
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
        hudEffects: this.rootEl.querySelector('#battleHudEffects'),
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
      this.rootEl.addEventListener('pointerup', (event) => {
        if (!this._canSkipSkillAt(event)) return;
        this.skipActiveSkillPresentation();
      });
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
          this._cancelDiscGesture();
          this._cancelHold();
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

    _cancelHold(suppress = true) {
      const hold = this.pendingHold;
      if (!hold) return;
      clearTimeout(hold.timer);
      if (suppress) hold.suppressClick();
      this.pendingHold = null;
    }

    _bindHold(el, onHold) {
      // Consume only the click from this press, including on boss subcells.
      let consumed = false;
      el.addEventListener('click', (e) => {
        if (consumed && e.detail) {
          e.stopImmediatePropagation();
          e.preventDefault();
        }
        consumed = false;
      }, true);
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.isPrimary === false || this.discGesture) return;
        this._cancelHold();
        consumed = false;
        const hold = {
          pointerId: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          suppressClick: () => { consumed = true; },
        };
        this.pendingHold = hold;
        hold.timer = setTimeout(() => {
          if (hold !== this.pendingHold) return;
          this._cancelHold();
          if (el.isConnected && !el.closest('[inert]')) onHold();
        }, 420);
      });
    }

    _bindUnitDetailGesture(el, unit) {
      const inspect = () => {
        if (!this._canChooseAction() || this.discGesture || unit.isDead) return;
        this._playSeSafe('1002');
        this.openUnitDetail(unit.uniqueId);
      };
      this._bindHold(el, inspect);
      el.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        this._cancelHold();
        inspect();
      });
    }

    _bindGlobalEvents() {
      // The stage isolates pointer events from the web game. Observe releases
      // in capture phase, including releases outside the logical stage.
      const checkHoldMovement = (e) => {
        const hold = this.pendingHold;
        if (hold?.pointerId === e.pointerId) {
          const scale = this.rootEl.getBoundingClientRect().width / 1024;
          if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 9 * scale) this._cancelHold();
        }
      };
      window.addEventListener('pointerrawupdate', checkHoldMovement, true);
      window.addEventListener('pointermove', (e) => {
        checkHoldMovement(e);
        if (this.discGesture?.pointerId === e.pointerId) this._updateConnectDrag(e);
      }, true);
      window.addEventListener('pointerup', (e) => {
        checkHoldMovement(e);
        if (this.pendingHold?.pointerId === e.pointerId) this._cancelHold(false);
        if (this.discGesture?.pointerId === e.pointerId) this._finishDiscGesture(e);
      }, true);
      const cancelGesture = (e) => {
        if (this.pendingHold?.pointerId === e.pointerId) this._cancelHold();
        if (this.discGesture?.pointerId === e.pointerId) this._cancelDiscGesture();
      };
      const cancelAll = () => {
        this.els.unitDetailOverlay?.querySelector('.battle-qus-description')?.remove();
        this._cancelHold();
        this._cancelDiscGesture();
      };
      window.addEventListener('pointercancel', cancelGesture, true);
      window.addEventListener('lostpointercapture', cancelGesture, true);
      window.addEventListener('blur', cancelAll);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) cancelAll();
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
          if (this.discGesture) {
            this._cancelDiscGesture();
          } else if (this.unitDetailOpen) {
            this.closeUnitDetail();
          } else if (['auto', 'help', 'retire'].includes(this.subModalKind)) {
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
        if (this.pauseModalOpen || this.unitDetailOpen || this.subModalKind || this.discGesture || this.isSettling) return;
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
          onFrameEvent: (evt, av, boneName, frameIndex, overlay) => {
            this._handleArmatureFrameEvent(evt, av, boneName, frameIndex, overlay);
          },
        });
        this.hudEffects = new root.BattleHudEffects(this.els.hudEffects, this.armatureRenderer);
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
            if (dir.skillAsset && this.armatureRenderer) {
              const nameClip = dir.side === 'l' ? 'name_l' : 'name_r';
              if (dir.skillAsset.armature.movements.has(nameClip)) {
                this.armatureRenderer.playSkillOverlay(dir.skillAsset, nameClip, {
                  zOrder: 240,
                  sourceAvatar: dir.actorAv,
                  loop: false,
                });
                return;
              }
            }
            this._showSkillNameBanner(dir.unit, dir.skillName, dir.kind);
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
          onFade: (cmd, ctx) => {
            // Avatar masks are below the full-screen animation. Applying them
            // to the top of the scene hides the skill and its name animation.
            const cinematic = !!ctx?.overlay;
            if (cinematic && cmd.args.some((arg) => /^(ava|bot)/.test(arg))) return;
            if (this.armatureRenderer && cmd.color) {
              this.armatureRenderer.triggerFade(
                cmd.color.r,
                cmd.color.g,
                cmd.color.b,
                cmd.fadeDirection || 'out',
                cmd.frames ?? 15,
                cinematic ? 100 : cmd.fadeOpacity || 75,
                cinematic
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
            if (cmd.cmd === 'zoomSelf' && this.armatureRenderer.setSkillCamera(ctx?.overlay, cmd)) return;
            const dur = Math.max(0, cmd.durationSec ?? .25);
            if (this.armatureRenderer.attackView && (cmd.cmd === 'zoomUnit' || cmd.cmd === 'zoomUnitCancel')) {
              this.armatureRenderer.zoomAttack(cmd.cmd === 'zoomUnitCancel' ? 100 : cmd.scalePct, dur, cmd.easeOff);
              return;
            }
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
            if (ctx?.overlay?.asset.effects?.dispatch(ctx.overlay, cmd, ctx.frameIndex)) return;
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

    _handleArmatureFrameEvent(rawEvt, avatar, boneName, frameIndex, overlay) {
      if (!this.frameEventInterpreter || !rawEvt) return;
      this.frameEventInterpreter.dispatch(rawEvt, {
        actorUniqueId: avatar ? avatar.uniqueId : 0,
        avatar,
        overlay,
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
      const source = ctx.overlay?.asset;
      const skillClip = source?.armature.movements.has(cmd.clip);
      const fixed = isField && cmd.spatialMode === 'f';
      if (isField && (cmd.spatialMode === 'c' || cmd.spatialMode === 'd')) {
        points.push({ x: 0, y: 0 });
      } else if (isField && cmd.spatialMode === 'p') {
        points.push({ x: av.worldX, y: av.worldY });
      } else if (fixed && cmd.spatialIndex >= 0 && cmd.spatialIndex <= 8) {
        // f4 is the center of the targeted formation, even on an empty tile.
        const gp = core.getGridWorldPos(targetSide, cmd.spatialIndex + 1);
        points.push({ x: gp.worldX, y: gp.worldY });
      } else if (pb && Array.isArray(pb.hits) && pb.hits.length > 0) {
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
        if (skillClip && this.armatureRenderer) {
          // Spawn from the emitter's atlas. A Doppel subclip such as Out01
          // does not exist in the ordinary SD avatar's armature.
          const useCamera = !this.armatureRenderer.skillIntro && cmd.spatialMode !== 'c' && cmd.spatialMode !== 'd';
          this.armatureRenderer.playSkillOverlay(source, cmd.clip, {
            sourceAvatar: av, x: pt.x, y: pt.y, zOrder: cmd.zOrder, useCamera,
            scale: useCamera ? core.FIELD_UNIT_SCALE : 1,
          });
          continue;
        }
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
      const grid = (hit) => {
        const ally = this.engine?.model.playerCamp.getUnitById(hit.targetUniqueId);
        return core.posToGridXY(hit.targetPos || 5, ally ? 'player' : 'enemy');
      };
      if (m === 'n') {
        const item = hits[idx];
        return item ? [item] : [];
      }
      if (m === 'f') {
        const targetGx = idx % 3;
        const targetGy = Math.floor(idx / 3);
        return hits.filter((h) => {
          const g = grid(h);
          return g.gx === targetGx && g.gy === targetGy;
        });
      }
      if (m === 'h' || m === 'hb') {
        return hits.filter((h) => grid(h).gy === idx);
      }
      if (m === 'v' || m === 'vb') {
        return hits.filter((h) => grid(h).gx === idx);
      }
      if (m === 's' || m === 'b') {
        return hits.filter((h) => {
          const g = grid(h);
          return m === 's' ? g.gx + g.gy === idx : g.gx - g.gy + 2 === idx;
        });
      }
      if (m === 'w' || m === 'r') {
        const primary = hits[0];
        if (!primary) return [];
        if (idx === 0) return [primary];
        const pCoord = grid(primary);
        if (m === 'w') {
          const ring = idx <= 1 ? core.GRID_RANGE_BIAS_TABLE_1 : core.GRID_RANGE_BIAS_TABLE_2;
          return hits.filter((h) => {
            const g = grid(h);
            return ring.some(([dx, dy]) => pCoord.gx + dx === g.gx && pCoord.gy + dy === g.gy);
          });
        }
        const table = idx <= 8 ? core.GRID_RANGE_BIAS_TABLE_1 : core.GRID_RANGE_BIAS_TABLE_2;
        const entry = table[idx <= 8 ? idx - 1 : idx - 9];
        if (!entry) return [];
        return hits.filter((h) => {
          const g = grid(h);
          return pCoord.gx + entry[0] === g.gx && pCoord.gy + entry[1] === g.gy;
        });
      }
      return hits;
    }

    _handleAttackFrameEvent(cmd, ctx) {
      const pb = this.activeTicketPlayback;
      if (!pb || !Array.isArray(pb.hits) || pb.hits.length === 0) return;

      const mode = cmd.attackMode || 'all';
      // Empty cells consume their own frame. Never show damage on another
      // cell early. Unmatched results are flushed once at the ticket boundary.
      const matched = this._filterHitsBySpatial(pb.hits, mode, cmd.index || 0);
      if (matched.length === 0) return;

      for (const hit of matched) {
        this._presentHitSegment(pb, pb.hits.indexOf(hit), cmd, ctx?.avatar);
      }
      if (cmd.daOn !== false) {
        this._renderBossHpBar();
        this._renderBattlefield();
      }
    }

    // Both frame events and the ticket-boundary flush use the same ledger.
    // A daOff frame (e.g. the lead-in to a Doppel impact) only emits effects.
    _presentHitSegment(pb, idx, cmd, actor) {
      const hit = pb.hits[idx];
      const uid = hit?.targetUniqueId;
      if (!(uid > 0) || pb.emittedHitIndices.has(idx)) return;
      const target = this.armatureRenderer?.getAvatar(uid);
      const flags = getBattleApi().ResultOption;
      const animate = !(hit.options & flags.NO_DAMAGE_ANIME) && !hit.isMiss && !hit.isEvade &&
        !hit.isProtected && !hit.isResisted && !hit.isReflected && !hit.isBarrierBlocked &&
        (!hit.isHeal || hit.damage > 0 || hit.healMp > 0);
      if (animate && !(hit.options & flags.NO_NUMBER_NO_HITFX) &&
          target && !target.dead && this.vfxPlayer && cmd.efOn !== false) {
        this.vfxPlayer.playNamedVfx(
          hit.isHeal ? (hit.damage > 0 ? 'ef_art2000' : 'ef_art2001') : 'hit',
          target.worldX, -target.worldY - 52,
          'front', actor ? actor.align : target.align
        );
      }
      const cues = pb.hitCues?.get(hit) || this._hitCues(hit, pb.ticket?.actionResult, idx);
      if (cues.length && (cmd.efOn !== false || cmd.daOn !== false)) {
        const shown = pb.shownCues ??= new Set();
        if (!shown.has(idx)) {
          for (const cue of cues) if (!cue.finish) this._playHitCue(pb, cue);
          shown.add(idx);
        }
      }
      if (cmd.daOn === false) return;
      if (pb.hitIndicates?.length) {
        this._emitIndicateCutins(pb.hitIndicates);
        pb.hitIndicates = [];
      }

      if (animate) this.hitUids.add(uid);
      if (animate && target && !target.dead) {
        this.armatureRenderer.playClip(target.id, hit.isHeal ? 'reaction' : 'damage', {
          loop: false, onComplete: () => this._restoreAvatarIdle(uid),
        });
      }
      const shadow = this.shadowByUid.get(uid);
      let amount = hit.damage;
      let complete = true;
      if (shadow && !hit.isMiss && !hit.isEvade && hit.damage > 0) {
        const previous = pb.appliedDamageByHitIdx.get(idx) || 0;
        const rate = Math.max(1, Math.min(100, cmd.hitRatePct || 100));
        amount = Math.min(hit.damage - previous, Math.max(1, Math.round(hit.damage * rate / 100)));
        pb.appliedDamageByHitIdx.set(idx, previous + amount);
        complete = previous + amount >= hit.damage;
        const hp = hit.isHeal
          ? Math.min(shadow.maxHp, shadow.hp + amount)
          : Math.max(hit.gaugeHp, shadow.hp - amount);
        this.shadowByUid.set(uid, { ...shadow, hp });
      }
      this._emitHitPopups(amount === hit.damage ? hit : { ...hit, damage: amount }, !complete);
      if (!complete) return;
      pb.emittedHitIndices.add(idx);
      for (const cue of cues) if (cue.finish) this._playHitCue(pb, cue);

      // Zero HP can be followed by guts, a bar break or a revive in this ticket.
      // Only a confirmed defeat may retire the actor before the end of the cut.
      if (shadow && !shadow.isDead && !hit.isHeal && !hit.isEvade && !hit.isMiss && hit.gaugeHp === 0) {
        const after = pb.ticket.afterSnapshots?.find((s) => s?.isBody && s.uniqueId === uid);
        if (after?.isDead) {
          this.shadowByUid.set(uid, after);
          this._presentDefeat(uid);
        }
      }
    }

    _presentDefeat(uid) {
      const unit = this._findUnitByUniqueId(uid);
      const api = getBattleApi();
      if (unit?.side === api.CampSide.ENEMY && !this.engine.model.isArena()) {
        for (const part of [unit, ...(unit.partUnits || [])]) {
          if (part.raw?.dropItemType) this._spawnChestDrop(uid, part.raw.dropItemType);
        }
      } else if (unit?.side === api.CampSide.PLAYER) {
        this._playUnitVoiceType(unit, 19);
      }
      const av = this.armatureRenderer?.getAvatar(uid);
      if (!av) return;
      av.dead = true;
      this.armatureRenderer.playClip(av.id, 'dead', {
        loop: false,
        onComplete: () => { if (av.dead) av.vanished = true; },
      });
      this.vfxPlayer?.playKeyframe(av, 'dead', av.align);
    }

    _resolvePrimaryHitWorldPos() {
      const pb = this.activeTicketPlayback;
      if (pb && Array.isArray(pb.hits) && pb.hits.length > 0) {
        const uid = pb.ticket.actionResult?.targetUniqueId || pb.hits[0].targetUniqueId;
        const tAv = this.armatureRenderer && this.armatureRenderer.getAvatar(uid);
        if (tAv) return { x: tAv.worldX, y: tAv.worldY };
      }
      return null;
    }

    _visibleEnemyCamp() {
      // The engine replaces enemyCamp as soon as the last enemy dies.
      // Keep rendering the original wave until its last hit is presented.
      return this.turnView?.enemyCamp || this.engine.model.enemyCamp;
    }

    _findUnitByUniqueId(uniqueId) {
      if (!this.engine) return null;
      return (
        this.engine.model.playerCamp.getUnitById(uniqueId) ||
        this._visibleEnemyCamp().getUnitById(uniqueId) ||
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
      if (!this.active || !this.engine || this.presentationPaused) return;
      const scaledDt = this.battleClock ? this.battleClock.step(rawDt) : Math.min(rawDt, 0.1) * this.speedLevel;
      // Use the same clock for the director and its skeletons. Movie guards
      // and CSS effect lifetimes are real-time but also stop while paused.
      for (const timer of this.presentationTimers) {
        const elapsed = (timer.scaled ? scaledDt : rawDt) * 1000;
        timer.remaining -= elapsed;
        if (timer.animations) {
          timer.position += elapsed;
          for (const animation of timer.animations) animation.currentTime = timer.position;
        }
        if (timer.remaining <= 0) {
          this.presentationTimers.delete(timer);
          timer.callback();
        }
      }
      if (!this.armatureRenderer) return;
      if (scaledDt > 0) {
        this.armatureRenderer.update(scaledDt);
        this.hudEffects?.tick(scaledDt);
      }
      if (this.stageMode === 'sd') {
        this.armatureRenderer.render();
        this._syncSdHudPositions();
        this._rotateStatusIcons(rawDt);
        this.hudEffects?.tickDiscLoops(rawDt);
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
      this._cancelDiscGesture();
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
      for (const key of ['autoUseMagia', 'autoUseConnect', 'autoUseSkill']) {
        if (typeof patch[key] === 'boolean' || patch[key] === 'boss') this[key] = patch[key];
      }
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
      this._cancelDiscGesture();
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
          if (this.engine.canCastActiveSkill(u.pos, i)) return true;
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
        if (isSd) this.hudEffects?.setOrb(this.els.magiaOrbBtn, 'magiaButton',
          mode === 'magia' ? 'return' : anyMagia ? 'active' : 'disable');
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
        if (isSd) this.hudEffects?.setOrb(this.els.skillDrawerBtn, 'skillButton',
          mode === 'skill' ? 'return' : anySkill ? 'active' : 'stay');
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
      return this._playUnitVoiceNumber(unit, chosen);
    }

    _playUnitVoiceNumber(unit, chosen) {
      if (!unit?.charId || !this.mediaRuntime?.playVoice || !Number.isInteger(chosen) || chosen < 1) return null;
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
      const kind = unit.side === getBattleApi().CampSide.ENEMY ? 'enemy' : 'face';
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
      const color = String(colorKey || '').toLowerCase();
      if (unit && this._playHud('special', 'ef_m_cutin_' + color, { card: this._cutinCard(unit) })) return;
      const accent = CUTIN_COLOR_MAP[color] || CUTIN_COLOR_MAP.default;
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
      this.hudEffects?.stop('special');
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
      const maxDurationMs = Math.max(400, Number(o.maxDurationMs) || 30000);
      const mirrorX = Boolean(movieInfo.mirrorX);

      this._stopSkillMovie(false);
      this.skillMovieState = {
        active: true,
        mirrorX,
        queue: movieInfo.parts.slice(),
        resolveDone: null,
        skipped: false,
      };
      const playback = this.skillMovieState;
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
            this.presentationTimers.delete(guardTimer);
            video.onended = null;
            video.onerror = null;
            video.onplaying = null;
            resolve(skipped);
          };
          playback.resolveDone = (skipped) => finish(Boolean(skipped));
          const guardTimer = this._schedulePresentation(() => finish(false), maxDurationMs);
          video.onplaying = () => {
            if (this.presentationPaused) video.pause();
            if (freeze) freeze.classList.add('hidden');
          };
          video.onended = () => {
            this._captureSkillMovieFreezeFrame();
            finish(false);
          };
          video.onerror = () => finish(false);
          video.src = part.url;
          video.playbackRate = this.speedLevel || 1;
          video.currentTime = 0;
          const p = video.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              // An interrupted play() can reject after the next clip has
              // taken ownership of this same video element.
              if (settled || this.skillMovieState !== playback || !playback.active || this.presentationPaused) return;
              // Retry muted if autoplay policy blocked unmuted play in headless window
              video.muted = true;
              const p2 = video.play();
              if (p2 && typeof p2.catch === 'function') {
                p2.catch(() => finish(false));
              }
            });
          }
        });

      for (const part of playback.queue) {
        if (!playback.active || this.skillMovieState !== playback) break;
        await playSinglePart(part);
      }

      // Brief 1-frame hold on freeze canvas to prevent black flash when returning to skeleton
      if (playback.active && this.skillMovieState === playback) {
        this._captureSkillMovieFreezeFrame();
        await this._sleepRaw(45);
      }
      if (this.skillMovieState === playback) this._stopSkillMovie(false);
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
        dir.moviePromise = this.playSkillMovie(dir.movieInfo);
      }
    }

    _handleSkillStopMovieEvent() {
      if (this.skillMovieState.active) {
        this._stopSkillMovie(false);
      }
    }

    _canSkipSkillAt(event) {
      if (this.presentationPaused || this.pauseModalOpen || this.unitDetailOpen ||
          event.button !== 0 || !event.isPrimary) return false;
      if (!this.activeSkillDirector?.allowTapSkip && !this.skillMovieState.active) return false;
      return !event.target.closest('button, input, select, a, .battle-top-bar, .battle-modal-backdrop');
    }

    skipActiveSkillPresentation() {
      const dir = this.activeSkillDirector;
      if (this.skillMovieState.active) {
        this._stopSkillMovie(true);
      }
      if (dir && !dir.skipped) {
        dir.skipped = true;
        if (dir.inOverlay) dir.inOverlay.stop();
        if (dir.outOverlay) dir.outOverlay.stop();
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
      if (unit?.side === api.CampSide.PLAYER) this._lastAttackPlayerUid = unit.uniqueId;
      const side = unit && unit.side === getBattleApi().CampSide.ENEMY ? 'l' : 'r';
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
          if (actorAv && this.armatureRenderer && !(this.autoEnabled && this.skipMagiaInAuto)) {
            const field = this.armatureRenderer;
            field.focusAttack(actorAv.side, actorAv.worldX, actorAv.worldY + 50, new Set(), actorAv, .2);
            field.attackView.solo = true;
            await this._sleep(200);
            if (seq !== this.sessionSeq || !this.active) return;
            const clip = field.playClip(actorAv.id, 'meta', { loop: false });
            const movement = actorAv.asset.armature.movements.get(clip);
            const duration = movement && clip === 'meta'
              ? 1000 * movement.durationFrames / (60 * movement.speedScale) : 260;
            await this._sleep(duration);
            if (seq !== this.sessionSeq || !this.active) return;
            this._restoreAvatarIdle(actorAv.uniqueId);
            field.attackView = null;
          }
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
          if (skipAsset && this.armatureRenderer) {
            // The short clip has an empty name animation. Its attack marker
            // and recovery frames already define the light presentation.
            for (const clip of ['action_in', 'action_out']) {
              const movement = skipAsset.armature.movements.get(clip);
              if (!movement) continue;
              this.armatureRenderer.playSkillOverlay(skipAsset, clip, {
                zOrder: clip === 'action_in' ? 200 : 210,
                sourceAvatar: actorAv,
                loop: false,
              });
              await this._sleep(1000 * movement.durationFrames / (60 * movement.speedScale));
              if (seq !== this.sessionSeq || !this.active || this.activeSkillDirector?.skipped) return;
            }
          } else {
            this._showSkillNameBanner(unit, skillName, kind);
            await this._sleep(460);
          }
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
              this.presentationTimers.delete(capTimer);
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
            const capTimer = this._schedulePresentation(finish, Math.max(220, maxMs), true);
          });

        if (skillAsset && this.armatureRenderer && skillAsset.armature.movements.has('action_in')) {
          this.rootEl.classList.add('is-skill-intro');
          this.armatureRenderer.beginSkillIntro(skillAsset);
          const inOv = this.armatureRenderer.playSkillOverlay(skillAsset, 'action_in', {
            zOrder: 200,
            sourceAvatar: actorAv,
            loop: false,
          });
          dir.inOverlay = inOv;
          const movDef = skillAsset.armature.movements.get('action_in');
          const rawMs = movDef ? 1000 * movDef.durationFrames / (60 * movDef.speedScale) : 900;
          // Automatic play only uses the short sequence when explicitly
          // enabled. The timeout is a watchdog for missing completion events.
          await waitOverlayOrCap(inOv, Math.max(1200, rawMs + 800));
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
            await this.playSkillMovie(movieInfo);
          } else {
            await this._sleep(460);
          }
        }
        if (seq !== this.sessionSeq || !this.active || dir.skipped) return;

        this.rootEl.classList.remove('is-skill-intro');
        if (this.armatureRenderer) {
          const field = this.armatureRenderer;
          field.clearSkillOverlays();
          const targetSide = side === 'r' ? 'enemy' : 'player';
          field.focusAttack(targetSide, targetSide === 'enemy' ? -258 : 258, 20,
            new Set(this.activeTicketPlayback.hits.map((hit) => hit.targetUniqueId)), null, 0);
        }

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
          dir.outOverlay = outOv;
          const movDef = skillAsset.armature.movements.get('action_out');
          const rawMs = movDef ? 1000 * movDef.durationFrames / (60 * movDef.speedScale) : 750;
          await waitOverlayOrCap(outOv, Math.max(900, rawMs + 600));
          if (outOv) outOv.stop();
        } else if (actorAv && this.armatureRenderer) {
          this.armatureRenderer.playClip(actorAv.id, 'attack_out', { loop: false });
          await this._sleep(380);
        } else {
          await this._sleep(260);
        }
      } finally {
        if (seq === this.sessionSeq) this._finishSkillPresentation();
      }
    }

    _finishSkillPresentation() {
      if (this.skillMovieState.active) this._stopSkillMovie(false);
      this.rootEl.classList.remove('is-skill-intro');
      if (this.armatureRenderer) {
        this.armatureRenderer.clearSkillOverlays();
        this.armatureRenderer.attackView = null;
        this.armatureRenderer.fade.active = false;
        this.armatureRenderer.fade.alpha = 0;
      }
      this._hideCutinLayer();
      this.activeSkillDirector = null;
      this._setBgmDucking(false);
    }

    async _playConnectDirector(ticket, actorAv, seq) {
      this.diagnostics.connectCutinCount += 1;
      const ar = ticket.actionResult;
      const donorUnit = ar && ar.actorUniqueId > 0 ? this._findUnitByUniqueId(ar.actorUniqueId) : null;
      // Some Connect effects target the donor or the whole party before
      // the receiver. The engine records the selected receiver separately.
      const firstTarget = ar?.targetUniqueId || ar?.results?.[0]?.targetUniqueId || 0;
      const recvUnit = firstTarget > 0 ? this._findUnitByUniqueId(firstTarget) : null;
      const recvAv = this.armatureRenderer && firstTarget > 0 ? this.armatureRenderer.getAvatar(firstTarget) : null;

      const field = this.stageMode === 'sd' && this.armatureRenderer;
      this._playUnitVoiceType(donorUnit, 12);
      if (!field || !actorAv || !recvAv) {
        this._playSeSafe(BATTLE_SE_BY_INDEX[69]);
        this._showBanner(this._t(ticket.artUnitName || 'Connect'), 'combo-ACCELE', 620);
        if (donorUnit && recvUnit) this._drawTrajectories([[donorUnit.uniqueId, recvUnit.uniqueId]], '#ffd666');
        await this._sleep(620);
        return;
      }

      // QbAutoPlayUnitConnect zooms to the camp before the two sides of
      // the handoff run in parallel. Project the anchors after the zoom.
      field.moveCamera(actorAv.side === 'player' ? 258 : -258, 20, 1.5, .2, false);
      await this._sleep(200);
      if (seq !== this.sessionSeq || !this.active) return;
      const from = field.getAvatarScreenPoint(actorAv.id, 'point_mid');
      const to = field.getAvatarScreenPoint(recvAv.id, 'point_mid');
      this._playSeSafe(BATTLE_SE_BY_INDEX[69]);
      if (actorAv.side === 'player') field.connectPairPosSet = new Set([actorAv.pos, recvAv.pos]);
      const caption = this._playHud('connect', 'ef_qb_connect_03', {
        channel: 'connect-title', delay: .5,
        pair: [this._cutinCard(donorUnit, true), this._cutinCard(recvUnit)],
      });
      if (!caption) this._showBanner(this._t(ticket.artUnitName || 'Connect'), 'combo-ACCELE', 1100);
      if (from && to) {
        this._playHud('connect', 'ef_qb_connect_02', {
          channel: 'connect-from', x: from.x, y: from.y - 80,
        });
        const flight = this._playHud('connect', 'ef_qb_connect_01', {
          channel: 'connect-orb', x: from.x, y: from.y, delay: .5, flight: to,
        });
        if (!flight) {
          field.triggerConnectOrb(actorAv.worldX, actorAv.worldY + 46,
            recvAv.worldX, recvAv.worldY + 46, '#ffd666', .5);
        }
        this._playHud('connect', 'ef_qb_connect_02', {
          channel: 'connect-to', x: to.x, y: to.y - 80, delay: 1.2,
        });
      }

      await this._sleep(3200);
      if (seq !== this.sessionSeq || !this.active) return;
      field.connectPairPosSet.clear();
      field.playClip(actorAv.id, 'activate', { loop: false });
      this.vfxPlayer?.playNamedVfx('ef_battle1001', actorAv.worldX, -actorAv.worldY - 40, 'front', actorAv.align);
      await this._sleep(1000);
      if (seq !== this.sessionSeq || !this.active) return;

      this._playUnitVoiceType(recvUnit, 13);
      field.playClip(recvAv.id, 'reaction', {
        loop: false,
        onComplete: () => this._restoreAvatarIdle(recvAv.uniqueId),
      });
      this.vfxPlayer?.playNamedVfx('ef_battle1000', recvAv.worldX, -recvAv.worldY - 40, 'front', recvAv.align);
      await this._sleep(1100);
    }

    _indicateCards(indicateArts) {
      const sides = { left: [], right: [] };
      const seen = new Set();
      for (const rec of indicateArts) {
        if (!rec?.artUnitName) continue;
        if (this.stageMode === 'sd' && rec.indicateType === 10 && !rec.artUnitId &&
            / Combo$/i.test(rec.artUnitName)) continue;
        const key = `${rec.unitUniqueId}:${rec.artUnitId || rec.artUnitName}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const unit = rec.unitUniqueId > 0 ? this._findUnitByUniqueId(rec.unitUniqueId) : null;
        const items = unit?.side === getBattleApi().CampSide.ENEMY ? sides.left : sides.right;
        if (items.length >= 3) continue;
        const skill = rec.artUnitId && unit && [
          ...unit.memorias, ...unit.formationSkills, unit.connectSkill, unit.magiaSkill, unit.doppelSkill,
          ...unit.artActs.map((act) => act.artUnit),
        ].find((m) => m?.id === rec.artUnitId);
        items.push({
          name: this._t(skill?.name || rec.artUnitName),
          description: this._t(skill?.description || '').replace(/@|\\n/g, ' '),
        });
      }
      return sides;
    }

    _emitIndicateCutins(indicateArts) {
      const layer = this.els?.indicateLayer;
      if (!layer || !indicateArts?.length) return;
      for (const [side, cards] of Object.entries(this._indicateCards(indicateArts))) {
        if (!cards.length) continue;
        const group = document.createElement('div');
        group.className = `battle-indicate-group side-${side}`;
        group.style.setProperty('--panel-image', `url("${getUiTex().uiSpriteUrl('ui_skill_bg.png')}")`);
        for (const { name, description } of cards) {
          const el = document.createElement('div');
          el.className = 'battle-indicate-item';
          el.innerHTML = `<div class="battle-indicate-title">${escapeHtml(name)}</div>` +
            `<div class="battle-indicate-description">${escapeHtml(description)}</div>`;
          group.appendChild(el);
          this.diagnostics.indicateCutinCount += 1;
        }
        layer.querySelector('.side-' + side)?.remove();
        layer.appendChild(group);
        this._playTimedEffect(group, 1000);
      }
    }

    _queuedStance(unit) {
      if (!this.engine || this.turnView || unit.side !== getBattleApi().CampSide.PLAYER) return null;
      // A full Connect gauge only enables dragging. Poses depend on queued
      // actions: the receiver attacks and the donor channels the skill.
      const drag = this.discGesture;
      let stance = drag?.hoveredPos != null && drag.owner === unit ? 'connect' : null;
      if (drag?.hoveredPos === unit.pos) stance = 'attack';
      const hand = this.engine.getHand();
      for (const cmd of this.engine.getSelectedCommands()) {
        if (cmd.kind === 'DISC') {
          const owner = hand.find((d) => d.discId === cmd.discId);
          if ((cmd.connectReceiverPos ?? owner?.ownerPos) === unit.pos) stance = 'attack';
          else if (cmd.connectDonorPos === unit.pos && !stance) stance = 'connect';
        } else if (cmd.casterPos === unit.pos) {
          return cmd.kind === 'DOPPEL' ? 'doppel' : 'magia';
        }
      }
      return stance;
    }

    _chooseIdleClip(unit, snap, stance) {
      if (!unit || !snap) return 'wait';
      if (snap.isDead) return 'dead';
      if (stance === 'attack') return 'stance';
      if (stance) return 'stance_con';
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
      av.queuedStance = this._queuedStance(unit);
      const clip = this._chooseIdleClip(unit, snap, av.queuedStance);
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
        const statusTags = (snap.activeConditions || []).filter((name) =>
          ['STUN', 'CHARM', 'RESTRAINT', 'POISON', 'CURSE', 'BURN', 'PROVOKE'].includes(name));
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

    _setPresentationPaused(paused) {
      if (this.presentationPaused === paused) return;
      this.presentationPaused = paused;
      this.rootEl.classList.toggle('is-paused', paused);
      if (this.battleClock) this.battleClock.setPaused(paused);
      this._lastTickMs = performance.now();
      const video = this.els.skillMovieVideo;
      if (this.skillMovieState.active && video?.src) {
        if (paused) video.pause();
        else {
          const playback = this.skillMovieState;
          void video.play().catch(() => {
            if (this.skillMovieState === playback && playback.active && !this.presentationPaused) {
              this._stopSkillMovie(false);
            }
          });
        }
      }
    }

    _schedulePresentation(callback, ms, scaled = false) {
      const timer = { callback, remaining: ms, scaled };
      this.presentationTimers.add(timer);
      return timer;
    }

    // CSS defines the motion. The battle clock drives it even when rapid
    // mode changes during an effect or Chromium throttles the window.
    _playTimedEffect(el, ms) {
      const timer = this._schedulePresentation(() => el.remove(), ms, true);
      timer.animations = el.getAnimations();
      timer.position = 0;
      for (const animation of timer.animations) {
        animation.pause();
        animation.currentTime = 0;
      }
    }

    _sleep(ms) {
      return new Promise((resolve) => this._schedulePresentation(resolve, ms, true));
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
      this.presentationTimers.clear();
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
      const el = this.els?.tipsOverlay;
      if (!el || (!this.isOpening && !tips)) return;
      const tex = getUiTex();
      const title = this._t(String(tips?.title || ''));
      const message = this._t(String(tips?.text || '')).replace(/@/g, '\n');
      // nativeCommand.js chooses either a text tip or a named 724×352
      // illustration. Keep the caller's choice and the native window rim.
      const graphic = /^tips_(\d+)\.png$/.exec(tips?.image || '');
      const card = graphic
        ? `<img class="battle-tips-graphic" src="${tex.tipsBgUrl(graphic[1])}" alt="${escapeHtml(title)}" draggable="false" />`
        : title || message
          ? `<div class="battle-tips-title">${escapeHtml(title)}</div>` +
            `<div class="battle-tips-text">${escapeHtml(message)}</div>` : '';
      el.style.backgroundImage = `url("${tex.uiSpriteUrl('tips_bg.png')}")`;
      el.innerHTML =
        (card ? `<div class="battle-tips-card" style="background-image:url('${tex.uiSpriteUrl('tips_window.png')}')">${card}</div>` : '') +
        `<span class="battle-tips-loading" role="status" aria-label="数据加载中" style="background-image:url('${tex.uiSpriteUrl('loading_icon.png')}')"></span>` +
        `<span class="battle-tips-runner" aria-hidden="true" style="background-image:url('${tex.uiSpriteUrl('loading_char.png')}')"></span>`;
      el.classList.remove('hidden');
    }

    _hudImage(url) {
      if (!url) return null;
      if (!this.hudImages.has(url)) {
        const img = new Image();
        img.src = url;
        this.hudImages.set(url, img);
      }
      return this.hudImages.get(url);
    }

    _cutinCard(unit, left = false) {
      const tex = getUiTex();
      const art = unit && (this.unitArtMap.get(this._unitArtKey(unit, 'portrait')) ||
        this.unitArtMap.get(this._unitArtKey(unit, 'bust')) || this._discPortrait(unit));
      return {
        art: this._hudImage(art),
        name: this._t(unit?.name || ''),
        plate: this._hudImage(tex.uiSpriteUrl(left ? 'ui_name_bg_l.png' : 'ui_name_bg_r.png')),
      };
    }

    async _preloadSessionHud() {
      const tex = getUiTex();
      const urls = new Set([tex.uiSpriteUrl('ui_connect_bg.png'), tex.uiSpriteUrl('ui_name_bg_l.png'), tex.uiSpriteUrl('ui_support_icon.png')]);
      for (const unit of this.engine.model.playerCamp.getBodyUnits()) {
        this._cutinCard(unit);
        urls.add(this._discPortrait(unit));
        urls.add(tex.alignIconUrl(unit.align));
        if (unit.connectSkill) urls.add(tex.skillIconUrl(unit.connectSkill.icon));
        for (const skill of unit.getActiveMemorias()) urls.add(tex.skillIconUrl(skill.icon));
        for (const type of unit.discs) {
          const meta = discMeta(type);
          urls.add(tex.uiSpriteUrl(meta.baseFrame));
          urls.add(tex.uiSpriteUrl(meta.txFrame));
        }
      }
      for (const url of urls) this._hudImage(url);
      await Promise.all(Array.from(this.hudImages.values(), (img) => img.decode().catch(() => {})));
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
        tips: data.tips,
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

      const snap = startJson.snapshot;
      const cost = startJson.isArena ? 'BP' : 'AP';
      const decision = await this._promptResume({
        title: '未完成的战斗',
        lines: [
          `继续这场战斗不会再次扣除 ${cost}。`,
          '选择退出本场不记录通关、不发放奖励，已消耗的',
          `${cost} 和活动道具不返还。其他存档进度保留。`,
        ],
        cancel: '退出本场',
        confirm: '继续战斗',
      });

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

    async _promptResume({ title, lines, cancel, confirm }) {
      const tex = getUiTex();
      this._setActive(true);
      this.rootEl.classList.add('modal-only-mode');
      const backdrop = this.els.modalBackdrop;
      this.diagnostics.resumeModalOpen = true;
      const decision = await new Promise((resolve) => {
        this.resumeModalState = { resolve };
        const button = (id, label, frame, tone) =>
          `<button id="${id}" type="button" class="battle-official-btn">` +
          `<img src="${tex.uiSpriteUrl(frame)}" alt="" draggable="false" />` +
          `<span class="${tone}">${escapeHtml(label)}</span></button>`;
        backdrop.innerHTML =
          '<div class="battle-modal-card battle-popup-official battle-resume-dialog" role="dialog" aria-modal="true" aria-labelledby="battleResumeTitle">' +
          `  <div class="battle-popup-header-title" id="battleResumeTitle">${escapeHtml(title)}</div>` +
          `  <div class="battle-resume-prompt">${lines.map(escapeHtml).join('<br>')}</div>` +
          '  <div class="battle-modal-actions">' +
          button('battleResumeAbandonBtn', cancel, 'common_btn02_01.png', 'dark') +
          (confirm ? button('battleResumeContinueBtn', confirm, 'common_btn01_01.png', 'light') : '') +
          '  </div>' +
          '</div>';
        backdrop.classList.remove('hidden');
        backdrop.querySelector('#battleResumeAbandonBtn').onclick = () => this.chooseResume('abandon');
        const continueBtn = backdrop.querySelector('#battleResumeContinueBtn');
        if (continueBtn) continueBtn.onclick = () => this.chooseResume('continue');
      });
      this.diagnostics.resumeModalOpen = false;
      this.rootEl.classList.remove('modal-only-mode');
      backdrop.classList.add('hidden');
      backdrop.innerHTML = '';
      return decision;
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

      // A server-side reservation is different from a local turn checkpoint.
      // Keep its available actions and resource implications explicit.
      const decision = await this._promptResume({
        title: isPreparationOnly ? '尚未开始的战斗' : '未完成的战斗',
        lines: isPreparationOnly
          ? ['本次出击尚未消耗 AP 或 BP。', '可以继续进入战斗，或取消本次出击。']
          : [
              '本地没有可供续战的回合记录。',
              canRestart ? '可以从头开始这场战斗，或退出本场。' : '这场战斗无法重新开始，请退出本场。',
              '退出后不记录通关、不发放奖励。',
            ],
        cancel: isGroupBattle ? '放弃心魔战' : isPreparationOnly ? '取消出击' : '退出本场',
        confirm: canRestart ? (isPreparationOnly ? '继续出击' : '重新开始') : null,
      });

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

    async _mountBattleSession({ mode, engine, meta, persistStart, tips }) {
      this._teardownBattle(false);
      const seq = ++this.sessionSeq;
      this.statusIconTime = 0;

      this.mode = mode;
      this.engine = engine;
      this.sessionMeta = meta;
      this.autoEnabled = false;
      this.isOpening = !meta.resumed && (mode === 'quest' || mode === 'arena') && !engine.isFinished();
      this.isAnimating = this.isOpening;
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
      this.chestRarity = 0;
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

      this.battleClock?.reset();
      this.setSpeed(this.preferredSpeed);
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
      this.hudImages = new Map();
      this._showTipsOverlay(tips);
      await Promise.all([
        this._ensureI18nLoaded(),
        this._resolveCurrentWaveAssets(),
        this.hudEffects?.preload(),
        this.vfxPlayer?.preloadStances?.(),
      ]);
      if (seq !== this.sessionSeq) return;

      this._playBgmForCurrentWave();
      if (this.isOpening) this.rootEl.classList.add('is-playing-turn', 'is-entering-wave');
      this._hideTipsOverlay();
      this._renderAll();

      // Play initial wave story if configured (not on resumed turn > 0)
      const wave = this.engine.model.waves[this.engine.model.currentWaveIndex];
      if (wave && wave.storyId && !meta.resumed && mode !== 'replay') {
        await this._playMidBattleStories([wave.storyId], seq);
        if (seq !== this.sessionSeq) return;
      }

      if (this.isOpening) {
        const start = this._playHud('battle', 'battle_start');
        if (start) {
          this.armatureRenderer.focusEnemyFormation();
          this.armatureRenderer.formationAlpha = 0;
          this.rootEl.classList.add('is-start-banner');
          await this._sleep(start);
          if (seq !== this.sessionSeq) return;
          this.rootEl.classList.remove('is-start-banner');
          this.armatureRenderer.formationAlpha = .01;
          await this._sleep(1190);
          if (seq !== this.sessionSeq) return;
          this.rootEl.classList.remove('is-entering-wave');
          this.armatureRenderer.resetCamera(.86);
          await this._sleep(720);
          if (seq !== this.sessionSeq) return;
        }
        this.isOpening = false;
        this.isAnimating = false;
        this.rootEl.classList.remove('is-playing-turn', 'is-entering-wave');
        this._renderAll();
        this._playTurnCue();
        if (this.autoEnabled) void this._runAutoLoop();
      }

      // Battle start voice (VoiceType 1 / 42) by leader or first living ally
      if (seq === this.sessionSeq && !meta.resumed && mode !== 'replay' && !this.engine.isFinished()) {
        const livingAllies = this.engine.model.playerCamp.getLivingBodies();
        const speaker = livingAllies.find((u) => u.leader) || livingAllies[0] || null;
        if (speaker) {
          this._playUnitVoiceType(speaker, 1);
        }
      }

      if (seq === this.sessionSeq && !this.isAnimating && this.engine.isFinished()) {
        await this._handleBattleFinished(seq);
      }
    }

    _playTurnCue() {
      const turn = Math.min(99, this.engine.model.totalTurn + 1);
      this._playHud('command', 'turn_start', { turn, speed: 1.18 });
    }

    _teardownBattle(hideLayer) {
      this.isOpening = false;
      this.hudImages = new Map();
      this.sessionSeq += 1;
      this._clearPendingTimers();
      this._stopStageLoop();
      this._stopSkillMovie(false);
      this._setPresentationPaused(false);
      this._hideCutinLayer();
      this._setBgmDucking(false);
      this.activeTicketPlayback = null;
      this.activeSkillDirector = null;
      this.lastVoiceNumByUid.clear();
      this._cancelDiscGesture();
      this._cancelHold();
      this.hudEffects?.clear(true);
      this.turnView = null;
      this._lastAttackPlayerUid = 0;
      this._hideTooltip();
      this._hideTipsOverlay();
      this._hideActionCutin();
      if (this.rootEl) {
        this.rootEl.classList.remove('modal-only-mode', 'is-connect-dragging', 'is-playing-turn', 'is-confirming-picks',
          'is-start-banner', 'is-entering-wave', 'is-casting-skill', 'is-skill-intro', 'is-battle-result');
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
      this.armatureRenderer?.resetBattlefield();
      this.bgUrl = null;
      this.bgLayers = null;
      this.els.bgImg.classList.add('hidden');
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
        this.els.discRow.replaceChildren();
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
      const mini = kind === 'doppel' ? unit.raw?.miniDoppelId || unit.raw?.doppelId : unit.miniCharId;
      // Full detail art uses the battle card. The skill bust follows the
      // profile display card and command discs have their own setting.
      const visual = kind === 'disc' ? unit.raw?.diskId :
        kind === 'bust' ? unit.raw?._offlineDisplayCardId : 0;
      const key = `${unit.cardId || ''}:${unit.charId || ''}:${mini || ''}:${kind}`;
      return Number.isSafeInteger(visual) && visual > 0 ? `${key}:${visual}` : key;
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
      const seq = this.sessionSeq;
      const wave = this.engine.model.waves[this.engine.model.currentWaveIndex];
      const fieldId = wave && wave.field ? String(wave.field) : '';
      const tokens = [];
      for (const u of this.engine.model.playerCamp.getBodyUnits()) {
        tokens.push(this._unitArtKey(u, 'face'));
        tokens.push(this._unitArtKey(u, 'disc'));
        tokens.push(this._unitArtKey(u, 'bust'));
        tokens.push(this._unitArtKey(u, 'portrait'));
        if (u.doppelSkill) tokens.push(this._unitArtKey(u, 'doppel'));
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
          if (seq !== this.sessionSeq) return;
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
        if (seq !== this.sessionSeq) return;
        this.bgUrl = null;
        this.bgLayers = { far: null, near: null, ground: null };
      }

      if (seq !== this.sessionSeq) return;
      if (this.armatureRenderer && typeof this.armatureRenderer.setBackgroundLayers === 'function') {
        await this.armatureRenderer.setBackgroundLayers(this.bgLayers);
      }
      if (seq !== this.sessionSeq) return;
      this._syncBgImgVisibility();

      // Load real SD mini armatures in parallel for Stage 2A
      await Promise.all([this._loadSdAvatarsForWave(seq), this._preloadSessionHud()]);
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
      const st = this.turnView?.state || this.engine.getBattleState();
      const scenario = this.engine.model.rawInput.scenario || {};
      const titleText =
        [scenario.title, scenario.titleExtend].filter(Boolean).map((s) => this._t(s)).join(' · ') ||
        (this.mode === 'arena' ? '镜层对战' : '战术战斗');

      if (this.els.title) this.els.title.textContent = titleText;
      if (this.els.waveVal) {
        this._renderPlateValue(this.els.waveVal, st.waveIndex + 1, st.totalWaves);
      }
      const displayTurn = Math.min(99, st.totalTurn + (this.engine.isFinished() && !this.turnView ? 0 : 1));
      const limitTurn = Number(this.engine.model.limitTurn) || 0;
      if (this.els.turnVal) {
        this._renderPlateValue(this.els.turnVal, displayTurn, limitTurn);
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
      this._renderTreasure();

      // Official Charge Counter (`UI_CHARGE_POS` right side; shown only when charge > 0 in SD mode)
      this._renderChargeWidget(st.playerChargeCount);
      this._renderFieldArtButton();
      this._renderSelectedQueue();
      this._renderBossHpBar();

      // Official AUTO & Rapid Speed button states
      this._syncAutoControls();
      this._syncSpeedControl();

      this.diagnostics.waveIndex = st.waveIndex;
      this.diagnostics.totalWaves = st.totalWaves;
      this.diagnostics.totalTurn = st.totalTurn;
      this.diagnostics.autoEnabled = this.autoEnabled;
      this.diagnostics.speedLevel = this.speedLevel;
      this.diagnostics.isAnimating = this.isAnimating;

      this._applyStageModeUi();
      this._syncDeckModeUi();
      this._renderBattlefield();
      if (this.isOpening) return;
      this._renderMagiaBar();
      this._renderDiscHand();

      if (this.skillDrawerOpen || this.deckMode === 'skill') {
        this._renderSkillDrawer();
      }
    }

    _renderPlateValue(el, value, total) {
      // Both plates already contain a slash in the native background.
      if (!total || this.stageMode !== 'sd') {
        el.textContent = total ? `${value}/${total}` : String(value);
        return;
      }
      el.innerHTML = `<span>${Number(value)}</span><span class="sr-only">/</span><span>${Number(total)}</span>`;
    }

    _renderTreasure() {
      if (!this.els?.chestVal) return;
      this.els.chestVal.textContent = String(this.chestDropCount);
      this.els.chestIcon.src = getUiTex().uiSpriteUrl(`hd_treasure_box${this.chestRarity}.png`);
    }

    _renderChargeWidget(chargeCount, animate = false) {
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
      if (this.hudEffects?.setCharge(count, animate) || count <= 0) {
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

    _discPortrait(unit) {
      return unit && (this.unitArtMap.get(this._unitArtKey(unit, 'disc')) ||
        this.unitArtMap.get(this._unitArtKey(unit, 'face')));
    }

    _skillRange(skill, size) {
      // The engine stores the numeric ArtTarget enum. The texture helper
      // expects its symbolic name (otherwise even ONE is drawn as ALL).
      const target = skill?.arts?.[0]?.target;
      return getUiTex().renderTargetRangeGridHtml(getBattleApi().ArtTarget[target] || target || 'ALL', size);
    }

    _discAlignmentMark(unit) {
      if (!unit || this.turnView) return '';
      const pos = this.engine.getLockedTargetPos();
      const target = pos != null && this.engine.model.enemyCamp.getUnitByPos(pos);
      if (!target) return '';
      const rate = this.engine.damageCalc.computeAlignmentRate(unit, target.getBody(), false, false);
      if (rate === 1) return '';
      const clip = rate > 1 ? 'z_mark_up' : 'z_mark_down';
      return `<canvas class="battle-odisc-vs" data-disc-loop="${clip}" width="88" height="88" aria-hidden="true"></canvas>`;
    }

    _discLayers(unit, { meta, doppel = false, cp, receiver, ready = false, showAlignment = false } = {}) {
      const tex = getUiTex();
      const skill = !meta && (doppel ? unit?.doppelSkill : unit?.magiaSkill);
      const base = meta ? meta.baseFrame : doppel ? 'doppel_d_01.png' : 'magia_d_01.png';
      const label = meta ? meta.txFrame : doppel ? 'ui_command_tx_06.png' : 'ui_command_tx_05.png';
      const art = (doppel && unit && this.unitArtMap.get(this._unitArtKey(unit, 'doppel'))) ||
        this._discPortrait(unit);
      const receiverArt = this._discPortrait(receiver);
      const img = (cls, url) => `<img class="battle-odisc-${cls}" src="${escapeHtml(url)}" alt="" draggable="false" />`;
      const sprite = (cls, frame) => img(cls, tex.uiSpriteUrl(frame));
      return (
        sprite(meta ? 'base' : 'base magia', base) +
        (art ? img('face', art) : `<span class="battle-odisc-fallback">${escapeHtml(this._t(unit?.name || '').slice(0, 2))}</span>`) +
        (cp != null ? sprite('cp', `connect_0${cp}.png`) : '') +
        img('align', tex.alignIconUrl(unit?.align || 0)) +
        sprite('tx ' + (meta?.kind || 'magia'), label) +
        (skill ? `<span class="battle-odisc-range">${this._skillRange(skill, 31)}</span>` : '') +
        (unit?.helper ? sprite('support', 'ui_support_icon.png') : '') +
        (showAlignment ? this._discAlignmentMark(unit) : '') +
        (ready ? '<span class="battle-odisc-arrow" data-disc-loop="action" aria-hidden="true"></span>' : '') +
        (receiverArt ? `<span class="battle-odisc-receiver">${img('receiver-face', receiverArt)}${img('receiver-align', tex.alignIconUrl(receiver.align))}</span>` : '')
      );
    }

    _commandArt(cmd, hand) {
      const camp = this.engine.model.playerCamp;
      const disc = cmd.kind === 'DISC' && hand.find((d) => d.discId === cmd.discId);
      const unit = disc
        ? cmd.connectReceiverPos != null ? camp.getUnitByPos(cmd.connectReceiverPos) : camp.getUnitById(disc.ownerUniqueId)
        : camp.getUnitByPos(cmd.casterPos);
      return {
        unit,
        meta: disc ? discMeta(disc.discType) : null,
        doppel: cmd.kind === 'DOPPEL',
        donor: cmd.connectDonorPos != null && camp.getUnitByPos(cmd.connectDonorPos),
      };
    }

    _renderSelectedQueue() {
      const el = this.els && this.els.selectedQueue;
      if (!el || !this.engine) return;
      const selected = this.turnView?.state.selectedCommands || this.engine.getSelectedCommands();
      if (!selected.length || this.stageMode !== 'sd' || this.turnView?.queueDone) {
        el.classList.add('hidden');
        el.innerHTML = '';
        return;
      }
      const hand = this.turnView?.state.hand || this.engine.getHand();
      const first = selected[0];
      // Only an Accele opener sets TicketManager.isFirstAccele.
      const accele = first.kind === 'DISC' &&
        hand.find((d) => d.discId === first.discId)?.discType === getBattleApi().DiscType.ACCELE;
      const items = selected.map((cmd, i) => {
        const art = this._commandArt(cmd, hand);
        // The queue keeps the dragged disc as the large image and badges
        // the ally executing it. The attack cue still belongs to the receiver.
        // Order bonuses follow the current disc, even after a Magia or
        // Connect opener. The localized atlas has these two names reversed.
        const bonus = i && art.meta?.kind === 'accele' ? ['plate_damage_up.png', 'Magia提升']
          : i && art.meta?.kind.startsWith('blast_') ? ['plate_magia_up.png', '伤害提升'] : null;
        const layers = art.donor
          ? this._discLayers(art.donor, { meta: art.meta, receiver: art.unit })
          : this._discLayers(art.unit, art);
        return (
          `<button type="button" class="battle-sq-disc" data-sel-idx="${i}" aria-label="取消第 ${i + 1} 个行动盘">` +
          `<span class="battle-sq-layers">${layers}</span>` +
          (bonus ? `<img class="battle-sq-bonus-tag" src="${getUiTex().uiSpriteUrl(bonus[0])}" alt="${bonus[1]}" draggable="false" />` : '') +
          (i ? `<img class="battle-sq-arrow" src="${getUiTex().uiSpriteUrl('ui_cm_yaji.png')}" alt="" draggable="false" />` : '') +
          '</button>'
        );
      }).join('');
      el.innerHTML =
        `<div class="battle-sq-row">${items}</div>` +
        (accele ? `<img class="battle-sq-banner" src="${getUiTex().uiSpriteUrl('plate_first_mp_bonus.png')}" alt="所有行动盘Magia获得量提升中" />` : '');
      el.classList.remove('hidden');

      this._markPlayedCommands();
      el.querySelectorAll('.battle-sq-disc').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!this._canChooseAction() || this.discGesture) return;
          if (this.engine.cancelDisc(Number(btn.dataset.selIdx))) {
            this._playSeSafe('1003');
            this.hudEffects?.clear();
            this._renderAll();
          }
        });
      });
    }

    _markPlayedCommands() {
      const queue = this.els.selectedQueue;
      if (!queue || !this.turnView) return;
      if (this.turnView.queueDone) queue.classList.add('hidden');
      const current = this.turnView.currentEntry;
      queue.querySelectorAll('.battle-sq-disc').forEach((btn, idx) => {
        btn.disabled = true;
        btn.classList.toggle('is-spent', idx < current);
        btn.classList.toggle('is-current', idx === current);
      });
    }

    _mpLayers(snap, boss = false) {
      const cls = boss ? 'battle-boss-bar-fill' : 'battle-mp-bar-fill';
      const prefix = boss ? 'boss_hp_bar' : 'hp_bar';
      const layer = (value, capacity, frame) => {
        const pct = Math.max(0, Math.min(100, value * 100 / capacity));
        const url = getUiTex().uiSpriteUrl(prefix + frame + '.png');
        return `<div class="${cls}" style="width:${pct.toFixed(1)}%"><img src="${url}" alt="" draggable="false" /></div>`;
      };
      // The purple layer spans the actual overcharge capacity (typically 50 MP).
      return layer(snap.mp, 1000, '02') +
        (snap.mp > 1000 ? layer(snap.mp - 1000, Math.max(1, snap.maxMp - 1000), '03') : '');
    }

    _bossForGauge() {
      return this._visibleEnemyCamp().getBodyUnits().find((unit) => {
        if (unit.bossType < 2 && !unit.partUnits?.length) return false;
        const snap = this.shadowByUid.get(unit.uniqueId) || unit.toShadowSnapshot();
        return !snap.isDead;
      });
    }

    _renderBossHpBar() {
      const el = this.els && this.els.bossHpBar;
      if (!el || !this.engine || this.stageMode !== 'sd') {
        if (el) el.classList.add('hidden');
        return;
      }
      const boss = this._bossForGauge();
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
      const hasMp = snap.maxMp > 0 && (boss.magiaSkill || boss.doppelSkill);
      const statusIcons = this._collectUnitStatusIconIds(snap).slice(0, 7);
      el.setAttribute('role', 'meter');
      el.setAttribute('aria-label', this._t(boss.name || 'BOSS'));
      el.setAttribute('aria-valuemax', String(snap.maxHp));
      el.setAttribute('aria-valuenow', String(snap.hp));
      el.innerHTML =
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
            this._mpLayers(snap, true) +
            '</div>'
          : '') +
        '  </div>' +
        (statusIcons.length > 0
          ? `<div class="battle-boss-status-row">${statusIcons.map((id) => `<img src="${tex.statusIconUrl(id, false)}" alt="" draggable="false" />`).join('')}</div>`
          : '');
      el.classList.remove('hidden');
    }

    _collectUnitStatusIconIds(snap) {
      return getUiTex().statusIconGroups(snap).flat();
    }

    _statusSlots(snap) {
      const tex = getUiTex();
      const page = Math.floor(this.statusIconTime / 2);
      return tex.statusIconGroups(snap).map((ids, slot) => {
        if (!ids.length) return '';
        const icons = ids.map((id, i) =>
          `<img class="${i === page % ids.length ? 'is-current' : ''}" src="${tex.statusIconUrl(id, false)}" alt="" draggable="false" />`).join('');
        return `<div class="battle-sd-status-slot" style="left:${34 + 19 * slot}px">${icons}</div>`;
      }).join('');
    }

    _rotateStatusIcons(dt) {
      // Independent pages every 2s. Re-rendering a hand must not restart the cycle.
      const previous = Math.floor(this.statusIconTime / 2);
      this.statusIconTime += dt;
      const page = Math.floor(this.statusIconTime / 2);
      if (page === previous || !this.els?.sdHudLayer) return;
      for (const slot of this.els.sdHudLayer.querySelectorAll('.battle-sd-status-slot')) {
        const icons = slot.children;
        if (icons.length < 2) continue;
        icons[previous % icons.length].classList.remove('is-current');
        icons[page % icons.length].classList.add('is-current');
      }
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

    _syncSdHudPositions() {
      if (!this.armatureRenderer || !this.els.sdHudLayer) return;
      for (const wrap of this.els.sdHudLayer.children) {
        const av = this.armatureRenderer.getAvatar(wrap.dataset.uid);
        if (!av) continue;
        const pt = this.armatureRenderer.getHudPlacement(av);
        const key = [pt.x.toFixed(1), pt.y.toFixed(1), pt.barOffset.toFixed(1), pt.scale.toFixed(2)].join(',');
        if (wrap.dataset.placement !== key) this._positionSdUnit(wrap, pt, key);
        wrap.classList.toggle('is-hidden-avatar', !this.armatureRenderer.isInShot(av));
      }
    }

    _positionSdUnit(wrap, pt, key) {
      wrap.dataset.placement = key || '';
      wrap.style.left = `${pt.x.toFixed(1)}px`;
      wrap.style.top = `${pt.y.toFixed(1)}px`;
      wrap.style.setProperty('--bar-offset', `${(pt.barOffset ?? 139).toFixed(1)}px`);
      wrap.style.setProperty('--gauge-scale', (pt.scale ?? 1).toFixed(2));
      wrap.style.zIndex = String(10 + Math.round(pt.y));
    }

    _renderSdHudLayer() {
      const hudLayer = this.els && this.els.sdHudLayer;
      const core = root.MagiaArmatureCore;
      if (!hudLayer || !core || !this.engine) return;
      const tex = getUiTex();
      hudLayer.innerHTML = '';

      const lockedPos = this.turnView ? null : this.engine.getLockedTargetPos();
      if (this.armatureRenderer) this.armatureRenderer.lockedTargetPos = lockedPos;

      let livingEnemy = 0;
      let livingPlayer = 0;
      let multiBossCount = 0;

      const bossForGauge = this._bossForGauge();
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
          if (av) {
            av.cp = snap.cp || 0;
            screenPt = this.armatureRenderer.getHudPlacement(av);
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
          // Non-playable familiars also get a default maxMp from the engine.
          // Only show an MP track for units that can actually spend it.
          const hasMpBar = snap.maxMp > 0 &&
            (side === 'player' || this.engine.model.isArena() || body.magiaSkill || body.doppelSkill);
          const mpDisplayVal = snap.mp > 0 ? Math.max(1, Math.floor(snap.mp / 10)) : 0;
          const showJem = body.doppelSkill && snap.mp > 1000 && snap.maxMp === this.engine.model.limitMp;
          const fullJem = snap.mp >= snap.maxMp;

          const wrap = document.createElement('div');
          wrap.className = `battle-sd-unit-hud side-${side}`;
          wrap.dataset.uid = String(body.uniqueId);
          wrap.dataset.pos = String(body.pos);
          wrap.dataset.side = side;
          if (isLocked) wrap.classList.add('is-locked');
          if (isMultiPart) wrap.classList.add('boss-multi');
          if (snap.isDead) wrap.classList.add('is-dead');
          if (isFallback) wrap.classList.add('is-fallback');
          // The donor keeps her gauges throughout the Connect hand-off.
          if (this.actingUid === body.uniqueId &&
              this.activeTicketPlayback?.ticket.ticketType !== getBattleApi().TicketType.CONNECT) {
            wrap.classList.add('is-acting');
          }
          if (this.hitUids.has(body.uniqueId)) wrap.classList.add('is-hit');

          this._positionSdUnit(wrap, screenPt);

          const artKind = side === 'enemy' ? 'enemy' : 'face';
          const artUrl = this.unitArtMap.get(this._unitArtKey(body, artKind)) || null;
          const shortInitial = (body.name || '?').slice(0, 2);

          const statusIconsHtml = this._statusSlots(snap);

          const fallbackInner = isFallback
            ? `<div class="battle-sd-fallback-badge" style="border-color:${align.color};">` +
              (artUrl ? `<img src="${escapeHtml(artUrl)}" alt="" />` : `<span>${escapeHtml(shortInitial)}</span>`) +
              '</div>'
            : '';

          const gaugeHtml =
            `<div class="battle-sd-bar-plate ${hasMpBar ? 'has-mp' : 'hp-only'}">` +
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
                this._mpLayers(snap) +
                '    </div>' +
                (mpDisplayVal > 0
                  ? `    <div class="battle-mp-digits">${tex.renderSpriteDigitsHtml(mpDisplayVal, 'mp_nm', 12)}</div>`
                  : '') +
                (showJem
                  ? `    <img class="battle-mp-jem ${fullJem ? 'doppel' : ''}" src="${tex.uiSpriteUrl(fullJem ? 'hp_jem01.png' : 'hp_jem02.png')}" alt="" draggable="false" />`
                  : '')
              : '') +
            '  </div>' +
            '</div>';

          wrap.innerHTML =
            '<div class="battle-sd-hitbox">' +
            fallbackInner +
            '</div>' +
            (body === bossForGauge ? '' : gaugeHtml);

          // A multi-cell enemy is one rig, but each occupied magic circle is
          // independently targetable. Use local offsets from the rig anchor
          // so the hit areas move and scale with the field camera.
          if (side === 'enemy' && isMultiPart) {
            const hitbox = wrap.querySelector('.battle-sd-hitbox');
            const cells = posList.map((pos) => core.getGridWorldPos(side, pos));
            const cx = cells.reduce((sum, cell) => sum + cell.canvasX, 0) / cells.length;
            const cy = cells.reduce((sum, cell) => sum + cell.canvasY, 0) / cells.length;
            cells.forEach((cell, index) => {
              const sub = document.createElement('div');
              const pos = posList[index];
              sub.className = 'battle-sd-boss-cell';
              sub.dataset.hitPos = String(pos);
              sub.setAttribute('aria-label', `${body.name || 'BOSS'} ${pos}`);
              sub.style.left = `${cell.canvasX - cx}px`;
              sub.style.top = `${cell.canvasY - cy}px`;
              hitbox.appendChild(sub);
            });
          }

          const onUnitClick = (event) => {
            if (!this._canChooseAction() || this.discGesture || snap.isDead) return;
            this._playSeSafe('1002');
            if (side === 'enemy') {
              const cell = event.target.closest('[data-hit-pos]');
              this.engine.setLockedTarget(cell ? Number(cell.dataset.hitPos) : body.pos);
              this._renderSdHudLayer();
              if (this.deckMode === 'magia') this._renderMagiaBar();
              else if (this.deckMode === 'deck') this._renderDiscHand();
            } else {
              this.openUnitDetail(body.uniqueId);
            }
          };

          const hitboxEl = wrap.querySelector('.battle-sd-hitbox');
          const plateEl = wrap.querySelector('.battle-sd-bar-plate');
          for (const target of [hitboxEl, plateEl]) {
            if (!target) continue;
            target.addEventListener('click', onUnitClick);
            this._bindUnitDetailGesture(target, body);
          }

          hudLayer.appendChild(wrap);
        }
      };

      renderCampUnits(this._visibleEnemyCamp(), 'enemy');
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

      const enemyCamp = this._visibleEnemyCamp();
      const lockedPos = this.turnView ? null : this.engine.getLockedTargetPos();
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
          const { row: r, col: c } = cell.getGridCoord();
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
      const api = getBattleApi();
      for (let pos = 1; pos <= 9; pos++) {
        if (occupiedPositions.has(pos)) continue;
        const { row: r, col: c } = api.battleGridCoord(pos, api.CampSide.ENEMY);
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

        const { row: r, col: c } = body.getGridCoord();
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

      const api = getBattleApi();
      for (let pos = 1; pos <= 9; pos++) {
        if (occupiedPositions.has(pos)) continue;
        const { row: r, col: c } = api.battleGridCoord(pos, api.CampSide.PLAYER);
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
      const isDoppelTier = snap.mp > 1000;
      const mpPct = Math.min(100, (isDoppelTier ? snap.mp - 1000 : snap.mp) / 10);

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
      const chips = this._buildUnitStatusChips(snap);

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
        const api = getBattleApi();
        for (const pos of opts.posList) {
          const { row, col } = api.battleGridCoord(pos, unit.side);
          const sub = document.createElement('div');
          sub.className = 'battle-boss-subcell';
          sub.style.gridRow = String(row - opts.minR + 1);
          sub.style.gridColumn = String(col - opts.minC + 1);
          sub.dataset.hitPos = String(pos);
          if (opts.lockedPos === pos) sub.classList.add('is-locked-cell');
          sub.innerHTML = `<span class="battle-boss-subcell-tag">#${pos}</span>`;
          sub.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (!this._canChooseAction() || snap.isDead) return;
            this.engine.setLockedTarget(pos);
            this._playSeSafe('1002');
            this._renderEnemyGrid();
          });
          overlay.appendChild(sub);
        }
        card.appendChild(overlay);
      }

      this._bindUnitDetailGesture(card, unit);
      card.addEventListener('click', () => {
        if (!this._canChooseAction() || this.discGesture || snap.isDead) return;
        if (opts.side === 'enemy') {
          this.engine.setLockedTarget(unit.pos);
          this._playSeSafe('1002');
          this._renderEnemyGrid();
        } else {
          this._playSeSafe('1002');
          this.openUnitDetail(unit.uniqueId);
        }
      });

      // Rich Hover Tooltip
      card.addEventListener('mouseenter', (e) => this._showUnitTooltip(unit, snap, e));
      card.addEventListener('mousemove', (e) => this._positionTooltip(e));
      card.addEventListener('mouseleave', () => this._hideTooltip());

      return card;
    }

    _buildUnitStatusChips(snap) {
      const chips = [];
      if (snap.barrierHp > 0) {
        chips.push(`<span class="battle-status-chip barrier">盾${formatNum(snap.barrierHp)}</span>`);
      }
      const seen = new Set();
      for (const effect of snap.statusEffects) {
        const label = describeEffect(effect);
        if (!label || seen.has(label.name) || effect.condition.name === 'BARRIER') continue;
        seen.add(label.name);
        chips.push(`<span class="battle-status-chip ${label.cls}">${escapeHtml(label.name)}</span>`);
      }
      if (chips.length > 4) {
        const extra = chips.length - 3;
        chips.length = 3;
        chips.push(`<span class="battle-status-chip buff">+${extra}</span>`);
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
        const onSelectMagia = () => {
          if (!this._canChooseAction() || this.discGesture) return;
          if (isSelected) {
            const idx = selected.findIndex(
              (c) => (c.kind === 'MAGIA' || c.kind === 'DOPPEL') && c.casterPos === u.pos
            );
            if (idx >= 0) this.engine.cancelDisc(idx);
            this.hudEffects?.clear();
            this._renderAll();
            return;
          }
          const ok = canDoppel
            ? this.engine.selectDoppel(u.pos, this.engine.getLockedTargetPos() ?? undefined)
            : this.engine.selectMagia(u.pos, this.engine.getLockedTargetPos() ?? undefined);
          if (ok) {
            this._playSeSafe('1004');
            this._afterCommandSelected();
          }
        };

        // 1. Official Android circular Magia/Doppel disc in bottom `MAGIA` mode (`magia_d_01` / `doppel_d_01`)
        if (strip) {
          const discBtn = document.createElement('button');
          discBtn.type = 'button';
          discBtn.className = `battle-magia-disc ${canDoppel ? 'is-doppel' : 'is-magia'} ${isSelected ? 'is-selected' : ''}`;
          discBtn.title = `${this._t(u.name)} · ${skillName}`;
          discBtn.setAttribute('aria-pressed', String(isSelected));
          discBtn.setAttribute('aria-label', discBtn.title);
          discBtn.innerHTML = this._discLayers(u, { doppel: canDoppel, showAlignment: !isSelected });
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

      if (strip && this.stageMode === 'sd') this.hudEffects?.attachDiscLoops(strip);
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
      this._cancelDiscGesture();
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
      this.els.commitBtn.textContent = maxSelectable ? '执行回合' : '跳过行动';
      this.els.commitBtn.classList.toggle('hidden', selected.length >= 3 || selected.length < maxSelectable);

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

        const ownerNameLocal = owner ? this._t(owner.name || 'Unknown') : 'Unknown';
        if (isSd) {
          const cp = Math.max(0, Math.min(3, Math.floor(Number(owner?.cp) || 0)));
          card.setAttribute('role', 'button');
          card.setAttribute('aria-pressed', String(selIdx >= 0));
          card.setAttribute('aria-label', `${idx + 1} ${ownerNameLocal} ${meta.label} ${meta.dir} CP ${cp}/3`);
          card.setAttribute('aria-keyshortcuts', String(idx + 1));
          if (!owner?.isEnabledArt()) card.classList.add('is-disabled');
          card.innerHTML =
            `<span class="battle-disc-type-label sr-only">${meta.label}</span>` +
            this._discLayers(owner, { meta, cp, ready: canStartConnectDrag && selIdx < 0, showAlignment: selIdx < 0 });
        } else {
          const faceArtUrl = owner && (this.unitArtMap.get(this._unitArtKey(owner, 'face')) || this._discPortrait(owner));
          const align = (owner && ALIGN_META[owner.align]) || ALIGN_META[0];
          const shortInitial = ownerNameLocal.slice(0, 2);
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
        let consumeClick = false;
        card.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || e.isPrimary === false || this.discGesture) return;
          consumeClick = false;
          if (!this._canChooseAction() || selIdx >= 0) return;
          // Releasing a normal disc over the field still selects it. Only a
          // Connect-ready disc can turn that pointer sequence into a transfer.
          if (e.isTrusted) card.setPointerCapture(e.pointerId);
          const r = this.rootEl.getBoundingClientRect();
          this._hideTooltip();
          this.discGesture = {
            disc, owner, card, canStartConnectDrag, pointerId: e.pointerId,
            startX: (e.clientX - r.left) * 1024 / r.width,
            startY: (e.clientY - r.top) * 576 / r.height,
            moved: false, hoveredPos: null,
            suppressClick: () => { consumeClick = true; },
          };
        });

        card.addEventListener('click', (event) => {
          if ((!consumeClick || event.detail === 0) && !this.discGesture) this.selectDiscById(disc.discId);
          consumeClick = false;
        });

        row.appendChild(card);
      });
      if (isSd) this.hudEffects?.attachDiscLoops(row);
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
      const drag = this.discGesture;
      if (!drag?.canStartConnectDrag || !this.engine) return;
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
      if (drag.hoveredPos !== hoveredPos) {
        const previous = drag.hoveredPos;
        drag.hoveredPos = hoveredPos;
        if (this.armatureRenderer) {
          this.armatureRenderer.connectHoverPos = hoveredPos;
          this._restoreAvatarIdle(drag.owner.uniqueId);
          for (const pos of [previous, hoveredPos]) {
            if (pos != null) this._restoreAvatarIdle(this.engine.model.playerCamp.getUnitByPos(pos).uniqueId);
          }
        }
      }
    }

    _cancelDiscGesture() {
      const drag = this.discGesture;
      if (!drag) return;
      this.discGesture = null;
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
        if (this.engine && drag.hoveredPos != null) {
          this._restoreAvatarIdle(drag.owner.uniqueId);
          const receiver = this.engine.model.playerCamp.getUnitByPos(drag.hoveredPos);
          if (receiver) this._restoreAvatarIdle(receiver.uniqueId);
        }
      }
    }

    _finishDiscGesture(e) {
      const drag = this.discGesture;
      if (!drag) return;
      this._updateConnectDrag(e);
      if (!drag.moved) {
        this.discGesture = null;
        drag.suppressClick();
        // Chromium can deliver the subsequent click to the common ancestor
        // of the card and the release point. Resolve the original press here.
        const bounds = this.rootEl.getBoundingClientRect();
        if (e.clientX >= bounds.left && e.clientX < bounds.right &&
            e.clientY >= bounds.top && e.clientY < bounds.bottom) {
          this.selectDiscById(drag.disc.discId);
        }
        return;
      }
      this._cancelDiscGesture();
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
      if (!this._canChooseAction() || this.deckMode !== 'deck' || this.discGesture) return false;
      const hand = this.engine.getHand();
      const disc = hand[handIndex];
      if (!disc) return false;
      return this.selectDiscById(disc.discId);
    }

    selectDiscById(discId) {
      if (!this._canChooseAction() || this.deckMode !== 'deck' || this.discGesture) return false;
      const selected = this.engine.getSelectedCommands();
      const existingIdx = selected.findIndex((c) => c.kind === 'DISC' && c.discId === discId);
      if (existingIdx >= 0) {
        this.engine.cancelDisc(existingIdx);
        this._playSeSafe('1003');
        this.hudEffects?.clear();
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
      if (this.discGesture) { this._cancelDiscGesture(); return true; }
      if (!this._canChooseAction()) return false;
      if (this.engine.cancelDisc()) {
        this._playSeSafe('1003');
        this.hudEffects?.clear();
        this._renderAll();
        return true;
      }
      return false;
    }

    _playHud(key, clip, options) {
      return this.stageMode === 'sd' ? this.hudEffects?.play(key, clip, options) || 0 : 0;
    }

    _playCommandCue(meta, order, x, y, special) {
      const kind = meta?.kind.split('_')[0];
      const clip = kind ? 'command_' + kind + order : 'command_' + special.toLowerCase();
      return this._playHud('command', clip, {
        x, y, scale: .85, speed: 1.12, charge: 1,
      });
    }

    _afterCommandSelected() {
      if (!this.engine) return;
      this.hudEffects?.clear();
      this._renderAll();
      const selected = this.engine.getSelectedCommands();
      const cmd = selected[selected.length - 1];
      const { unit, meta, donor } = this._commandArt(cmd, this.engine.getHand());
      const pt = unit && this._getUnitCenterLogical(unit.uniqueId);
      const cue = pt && this._playCommandCue(meta, selected.length,
        Math.max(200, Math.min(815, pt.x)), Math.max(154, Math.min(380, pt.y)), cmd.kind);
      let duration = cue || 0;
      if (donor) {
        const from = this._getUnitCenterLogical(donor.uniqueId);
        if (from) duration = Math.max(duration, this._playHud('command', 'connect_cutin', {
          channel: 'connect', x: from.x, y: from.y, scale: .85, delay: .55, speed: 1.12,
        }));
      }
      if (selected.length >= 3) void this._commitManualTurn(duration);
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
      this._cancelDiscGesture();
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
            // Cooldown greys out an icon. A ready cleanse with no valid
            // target keeps its colour but does not pulse or allow activation.
            const canCast = u.canCastActiveSkill(idx);
            const playable = canCast && this.engine.canCastActiveSkill(u.pos, idx);
            const cd = Math.max(0, Number(sk.cooldown) || 0);
            return (
              `<button type="button" class="battle-skill-slot ${canCast ? 'is-ready' : 'is-cd'} ${extraCls || ''}" ` +
              `data-pos="${u.pos}" data-skill-idx="${idx}" title="${escapeHtml(this._t(sk.name || '主动技能'))}">` +
              `  <img class="battle-skill-slot-img" src="${tex.skillIconUrl(sk.icon)}" alt="" draggable="false" />` +
              (playable ? '<canvas class="battle-skill-pulse" data-disc-loop="skill_action_loop" width="104" height="104" aria-hidden="true"></canvas>' : '') +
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
        this.hudEffects?.attachDiscLoops(strip);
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
          const canCast = this.engine.canCastActiveSkill(u.pos, idx);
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
          btn.textContent = canCast ? '发动' : sk.cooldown > 0 ? `CD ${sk.cooldown}` : '不可使用';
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
      if (!this._canChooseAction()) return;
      const canCast = this.engine.canCastActiveSkill(unit.pos, skillIndex);
      // The drawer badge shows remaining turns. The confirmation shows the skill's base cooldown.
      const cdLabel = String(Math.max(0, Number(skill.cost || skill.cooldown || 0)));

      this.subModalKind = 'skillConfirm';
      this.els.modalBackdrop.innerHTML =
        '<div class="battle-modal-card battle-popup-official battle-skill-confirm-modal">' +
        '  <div class="battle-popup-content">' +
        '    <div class="battle-popup-header-title">使用技能</div>' +
        '    <div class="battle-skc-body">' +
        `      <div class="battle-skc-icon-wrap"><img src="${tex.skillIconUrl(skill.icon)}" alt="" draggable="false" /></div>` +
        '      <div class="battle-skc-details">' +
        `        <div class="battle-skc-name">${escapeHtml(this._t(skill.name || `主动技能 #${skill.id}`))}</div>` +
        '        <div class="battle-skc-cd-row">' +
        `          <img class="battle-skc-tag-img" src="${tex.uiSpriteUrl('skill_title_03.png')}" alt="冷却回合数" draggable="false" />` +
        `          <span class="battle-skc-cd-val">${escapeHtml(cdLabel)}</span>` +
        '        </div>' +
        `        <img class="battle-skc-tag-img" src="${tex.uiSpriteUrl('skill_title_02.png')}" alt="技能内容" draggable="false" />` +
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
      if (!this._canChooseAction()) return [];
      const seq = this.sessionSeq;
      const keepSkillsOpen = this.stageMode === 'sd' && this.skillDrawerOpen;
      const before = this._captureTurnView();
      const tickets = this.engine.castActiveSkill(casterPos, skillIndex);
      if (!tickets || tickets.length === 0) return [];

      this.hudEffects?.clear();
      this._beginPlayback(before, keepSkillsOpen);
      this._playSeSafe('1004');
      await this._playTickets(tickets, seq);
      if (seq !== this.sessionSeq) return tickets;
      await this._finishPlayback(seq, keepSkillsOpen);
      if (seq === this.sessionSeq && this.autoEnabled) void this._runAutoLoop();
      return tickets;
    }

    _autoAllowed() {
      // Only quest data describes availability of the manual AUTO switch.
      // Replays drive the simulation themselves regardless of the source quest.
      return this.mode !== 'quest' || this.engine?.model.rawInput.scenario?.auto !== false;
    }

    _syncAutoControls() {
      const allowed = this._autoAllowed();
      if (this.els?.autoBtn) {
        this.els.autoBtn.disabled = !allowed;
        this.els.autoBtn.classList.toggle('active', this.autoEnabled);
      }
      if (this.els?.autoImg) {
        const frame = !allowed ? 'disable' : this.autoEnabled ? 'on' : 'off';
        this.els.autoImg.src = getUiTex().uiSpriteUrl(`hd_menu_auto_${frame}.png`);
      }
      this.els?.autoBanner?.classList.toggle('hidden', !(this.autoEnabled && this.stageMode === 'sd'));
    }

    toggleAuto() {
      if (this.isSettling) return;
      this.setAuto(!this.autoEnabled);
    }

    setAuto(enabled) {
      if (enabled && !this._autoAllowed()) return;
      if (enabled) this._cancelDiscGesture();
      this.autoEnabled = Boolean(enabled);
      this.diagnostics.autoEnabled = this.autoEnabled;
      this._syncAutoControls();
      if (this.autoEnabled && this.active && this.engine && !this.isAnimating && !this.isSettling && !this.pauseModalOpen) {
        void this._runAutoLoop();
      }
    }

    _speedLimit() {
      // Older quest and event payloads can omit this flag. Only an explicit
      // restriction removes the third rapid mode for this battle.
      return this.engine?.model?.rawInput?.canTripleSpeed === false ? 2 : 3;
    }

    cycleSpeed() {
      if (this.isSettling) return;
      this.setSpeed(this.speedLevel >= this._speedLimit() ? 1 : this.speedLevel + 1);
      // Applying a quest's cap on entry must not overwrite the user's choice.
      this.preferredSpeed = this.speedLevel;
      root.MagiaDesktop?.setBattleStageConfig?.({ battleSpeed: this.preferredSpeed });
    }

    setSpeed(level) {
      this.speedLevel = level === 3 ? this._speedLimit() : level === 2 ? 2 : 1;
      if (this.battleClock) {
        this.battleClock.setRapidScale(this.speedLevel);
      }
      this.diagnostics.speedLevel = this.speedLevel;
      if (this.skillMovieState?.active && this.els?.skillMovieVideo) {
        this.els.skillMovieVideo.playbackRate = this.speedLevel;
      }
      this._syncSpeedControl();
    }

    _syncSpeedControl() {
      const tex = getUiTex();
      if (this.els?.speedBtn) {
        this.els.speedBtn.setAttribute('aria-label', `战斗倍速 ×${this.speedLevel}，最高 ×${this._speedLimit()}`);
      }
      if (this.els?.speedImg) {
        this.els.speedImg.src = tex.uiSpriteUrl(
          this.speedLevel > 1 ? 'rapid_button_02.png' : 'rapid_button_01.png'
        );
      }
      if (this.els?.speedLabel) {
        this.els.speedLabel.textContent = `×${this.speedLevel}.0`;
      }
    }

    // =========================================================================
    // Turn Execution & Compute-First Animate-Later Playback
    // =========================================================================

    _captureTurnView() {
      return {
        state: this.engine.getBattleState(),
        enemyCamp: this.engine.model.enemyCamp,
        currentEntry: -1,
        queueDone: false,
      };
    }

    _beginPlayback(view, keepSkillsOpen = false) {
      this._cancelHold();
      this._cancelDiscGesture();
      this.turnView = view;
      if (this.armatureRenderer) {
        this.armatureRenderer.lockedTargetPos = null;
        this.armatureRenderer.attackMarkerPos = null;
        this.armatureRenderer.connectPairPosSet.clear();
      }
      if (keepSkillsOpen) this.rootEl.classList.add('is-casting-skill');
      else this.closeSkillDrawer();
      this.isAnimating = true;
      this.diagnostics.isAnimating = true;
      this.rootEl.classList.add('is-playing-turn');
      this._markPlayedCommands();
    }

    async _commitManualTurn(cue = 0) {
      if (!this._canChooseAction()) return;
      if (!this.engine.getSelectedCommands().length && this.els.commitBtn.classList.contains('hidden')) return;
      const seq = this.sessionSeq;
      this._beginPlayback(this._captureTurnView());
      if (cue) {
        // Leave the third disc and its bonus visible for the confirmation beat.
        this.rootEl.classList.add('is-confirming-picks');
        await this._sleep(cue * .66);
        if (seq !== this.sessionSeq) return;
        this.rootEl.classList.remove('is-confirming-picks');
        this.hudEffects?.clear();
      }
      const reports = this.engine.commitPlayerActions();
      await this._playTurnReports(reports, seq);
      if (this.sessionSeq === seq && this.autoEnabled) void this._runAutoLoop();
    }

    _autoOptionsForWave() {
      const model = this.engine.model;
      const boss = Boolean(model.waves[model.currentWaveIndex]?.boss);
      const enabled = (value) => value === true || (value === 'boss' && boss);
      return {
        useMagia: enabled(this.autoUseMagia),
        useSkill: enabled(this.autoUseSkill),
        useConnect: enabled(this.autoUseConnect),
      };
    }

    async _runAutoLoop() {
      const seq = this.sessionSeq;
      if (this.autoLoopSeq === seq) return;
      this.autoLoopSeq = seq;
      try {
        while (this.active && this.autoEnabled && this.engine && !this.engine.isFinished() &&
               !this.isAnimating && !this.isSettling && !this.pauseModalOpen && !this.unitDetailOpen &&
               !this.subModalKind && seq === this.sessionSeq) {
          const view = this._captureTurnView();
          this.hudEffects?.clear();
          this._beginPlayback(view);
          const skills = this.engine.prepareAutoTurn(this._autoOptionsForWave());
          view.state.selectedCommands = [];
          this._renderSelectedQueue();
          if (skills.length) await this._playTickets(skills, seq);
          if (seq !== this.sessionSeq || !this.engine) return;
          if (this.engine.isFinished() || this.engine.model.currentWaveIndex !== view.state.waveIndex) {
            await this._finishPlayback(seq);
          } else {
            // A DRAW skill can replace all five discs before Auto commits.
            view.state = this.engine.getBattleState();
            this._renderSelectedQueue();
            await this._playTurnReports(this.engine.commitPlayerActions(), seq);
          }
          if (seq !== this.sessionSeq || !this.active || !this.engine || this.engine.isFinished()) break;
          await this._sleep(140);
        }
      } finally {
        if (this.autoLoopSeq === seq) this.autoLoopSeq = null;
      }
    }

    _comboSlots(combo) {
      const tex = getUiTex();
      const state = this.turnView.state;
      const slots = {};
      const focus = combo.isPuella && this.engine.model.playerCamp.getUnitById(combo.puellaUnitUniqueId);
      state.selectedCommands.forEach((cmd, i) => {
        const { unit, donor, meta } = this._commandArt(cmd, state.hand);
        if (focus) slots['sp_chara_0' + (i + 1)] = this._cutinCard(focus).art;
        const owner = donor || unit;
        if (!owner || !meta) return;
        const key = 'sp_cd_0' + (i + 1);
        slots[key + '_01'] = this._hudImage(tex.alignIconUrl(owner.align));
        slots[key + '_02'] = this._hudImage(tex.uiSpriteUrl(meta.txFrame));
        slots[key + '_03'] = this._hudImage(this._discPortrait(owner));
        slots[key + '_04'] = this._hudImage(tex.uiSpriteUrl(meta.baseFrame));
        if (owner.helper) slots[key + '_support'] = this._hudImage(tex.uiSpriteUrl('ui_support_icon.png'));
        if (donor) {
          slots[key + '_receiver'] = this._hudImage(this._discPortrait(unit));
          slots[key + '_receiverAtt'] = this._hudImage(tex.alignIconUrl(unit.align));
        }
      });
      return slots;
    }

    async _playComboCue(combo, side) {
      const color = combo.sameColor;
      const chain = { BLAST: 'chain_range', ACCELE: 'chain_cpup', CHARGE: 'chain_support' }[color];
      if (!combo.isPuella && !chain) return;
      this.diagnostics.comboBannerCount += 1;
      this._playSeSafe(BATTLE_SE_BY_INDEX[52]);
      // A same-colour Puella combo has a single combined animation. A chain
      // from different girls uses the horizontal command strip instead.
      const clip = combo.isPuella ? (chain ? 'sp_' + color.toLowerCase() + '_combo' : 'chara_combo') : chain;
      const duration = side === getBattleApi().CampSide.PLAYER &&
        this._playHud(combo.isPuella ? 'combo' : 'command', clip, {
          slots: this._comboSlots(combo), charge: combo.chargeAdded,
        });
      const label = chain ? color : 'PUELLA';
      if (!duration) this._showBanner(label + ' COMBO', 'combo-' + label, 640);
      await this._sleep(duration || 640);
    }

    async _playTurnReports(reports, seq) {
      if (!this.engine || seq !== this.sessionSeq) return;

      for (const report of reports || []) {
        if (seq !== this.sessionSeq) return;

        if (report.side === getBattleApi().CampSide.ENEMY) {
          this.turnView.queueDone = true;
          this._markPlayedCommands();
        }

        if (report.combo) {
          await this._playComboCue(report.combo, report.side);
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

      }
      await this._finishPlayback(seq);
    }

    async _finishPlayback(seq, keepSkillsOpen = false) {
      if (seq !== this.sessionSeq || !this.engine) return;
      const nextWave = this.engine.model.currentWaveIndex;
      const waveChanged = nextWave !== this.turnView.state.waveIndex;
      const newTurn = this.engine.model.totalTurn > this.turnView.state.totalTurn;
      this.rootEl.classList.remove('is-casting-skill');
      if (this.skillDrawerOpen && (waveChanged || this.autoEnabled || this.engine.isFinished())) {
        this.closeSkillDrawer();
      }
      this.actingUid = null;
      this.hitUids.clear();
      this.turnView = null;
      this.deckMode = 'deck';
      this._syncShadowsFromLiveModel();
      if (waveChanged && !this.engine.isFinished()) {
        const total = this.engine.model.waves.length;
        const final = nextWave === total - 1;
        this._playSeSafe('1005');
        this.els.selectedQueue.classList.add('hidden');
        await this._resolveCurrentWaveAssets();
        if (seq !== this.sessionSeq) return;
        this._playBgmForCurrentWave();
        this._renderAll();
        this.armatureRenderer?.triggerWaveScroll(440, .6);
        const duration = this._playHud('command', final ? 'final_wave' : 'cut_wave', {
          wave: nextWave + 1, total, speed: 1.2,
        });
        if (!duration) this._showBanner(final ? 'FINAL WAVE' : `WAVE ${nextWave + 1} / ${total}`, final ? 'combo-PUELLA' : '', 820);
        await this._sleep(duration || 360);
        if (seq !== this.sessionSeq) return;
        const wave = this.engine.model.waves[nextWave];
        if (wave?.storyId && this.mode !== 'replay') {
          await this._playMidBattleStories([wave.storyId], seq);
          if (seq !== this.sessionSeq) return;
        }
      }
      this.isAnimating = false;
      this.diagnostics.isAnimating = false;
      if (!this.engine.isFinished()) {
        if (keepSkillsOpen && !waveChanged && !this.autoEnabled) {
          this.deckMode = 'skill';
          this.skillDrawerOpen = true;
        }
        this.rootEl.classList.remove('is-playing-turn');
        this._persistStartSave();
      }
      this._renderAll();
      if (this.engine.isFinished()) await this._handleBattleFinished(seq);
      else if (newTurn || waveChanged) this._playTurnCue();
    }

    _playAttackClip(avatar, clip, fallback) {
      const resolved = this.armatureRenderer.playClip(avatar.id, clip, { loop: false });
      const movement = avatar.asset.armature.movements.get(resolved);
      if (!movement || !resolved.startsWith('attack')) return this._sleep(fallback);
      // A fixed 420ms strike discarded late attackH, SE and jumpHome events.
      // Each ExportJson duration is measured in 60Hz frames, before rapid mode.
      const rate = 60 * movement.speedScale * avatar.instance.speedMultiplier;
      const duration = rate > 0 ? (movement.durationFrames / rate) * 1000 : fallback;
      return this._sleep(Math.min(5000, Math.max(100, duration)));
    }

    // A result can have an impact and a separate last-hit survival reaction.
    // The recipient of a reflected debuff is the caster. The preceding
    // resisted result identifies the unit that actually reflected it.
    _hitCues(hit, action, index) {
      const cues = [];
      const add = (id, text, sound = 91, uid = hit.targetUniqueId, effect) =>
        cues.push({ id, text, sound, uid, effect });
      if (hit.isMiss) add('miss', 'MISS', 93);
      else if (hit.isEvade) add(1304, 'EVADE', 93);
      else if (hit.isProtected) add(1323, 'PROTECT', 0, action?.protectUnitUniqueId ?? hit.targetUniqueId);
      else if (hit.isBarrierBlocked) add(1345, 'BARRIER', 91, hit.targetUniqueId, 'barrier');
      else if (hit.isResisted) {
        const next = action?.results?.[index + 1];
        const code = getBattleApi().SkillCode;
        if (next?.isReflected && next.artId === hit.artId) {
          add(1346, 'REFLECT', 91, hit.targetUniqueId, 'reflect');
        } else if (hit.artIdIgnored && hit.artCode === code.CONDITION_BAD) {
          add(1341, '状态异常无效', 92);
        } else if (hit.artIdIgnored && hit.artCode === code.DEBUFF) {
          add(1337, '减益无效', 92);
        } else add(0, '抵抗', 92);
      } else if (hit.isReflected) {
        const prev = action?.results?.[index - 1];
        if (!prev?.isResisted || prev.artId !== hit.artId) add(1346, 'REFLECT');
      } else if (hit.isCritical && hit.damage > 0) add(1301, 'CRIT');
      if (hit.isGuts) cues.push({ uid: hit.targetUniqueId, id: 1310, text: 'GUTS!', sound: 91, finish: true });
      if (hit.isSurvive) cues.push({ uid: hit.targetUniqueId, id: 1325, text: 'SURVIVE!', sound: 91, finish: true });
      return cues;
    }

    async _prepareHitCues(tickets) {
      const TT = getBattleApi().TicketType;
      const labels = new Map();
      const loads = new Map();
      const remember = (key, cues) => {
        labels.set(key, cues);
        if (this.stageMode !== 'sd' || !this.hudEffects) return;
        for (const { id } of cues) {
          if (id && !loads.has(id)) loads.set(id, this.hudEffects.loadCaption(id));
        }
      };
      for (const ticket of tickets) {
        const action = ticket.actionResult;
        if (action?.actorUniqueId && [TT.ATTACK_COUNTER, TT.ATTACK_PURSUE].includes(ticket.ticketType)) {
          const counter = ticket.ticketType === TT.ATTACK_COUNTER;
          remember(ticket, [{ uid: action.actorUniqueId, id: counter ? 1302 : 1303, text: counter ? 'COUNTER!' : 'PURSUE!' }]);
        }
        action?.results?.forEach((hit, index) => {
          if (hit?.targetUniqueId > 0) remember(hit, this._hitCues(hit, action, index));
        });
      }
      // Load only labels that occur in this batch. Frame callbacks stay
      // synchronous, even if a virtual impact precedes the damage frame.
      await Promise.all([...loads].map(async ([id, promise]) => loads.set(id, await promise)));
      for (const cues of labels.values()) {
        for (const cue of cues) cue.asset = loads.get(cue.id);
      }
      return labels;
    }

    _playHitCue(pb, cue) {
      const { uid, sound, effect, asset, text } = cue;
      const played = pb.playedSounds ??= new Set();
      if (sound && !played.has(sound)) {
        played.add(sound);
        this._playSeSafe(BATTLE_SE_BY_INDEX[sound]);
      }
      const avatar = effect && this.armatureRenderer?.getAvatar(uid);
      if (avatar && !avatar.dead) {
        const name = effect === 'barrier' ? 'ef_hit0017' : avatar.side === 'player' ? 'ef_hit0018' : 'ef_hit0019';
        const x = avatar.worldX + (avatar.side === 'player' ? -46 : 46);
        this.vfxPlayer?.playNamedVfx(name, x, -avatar.worldY - 52, 'front', avatar.align);
      }
      if (this.stageMode === 'sd' && asset && this.hudEffects?.playCaption(uid, asset)) return;
      // The compact card-mode damage badge already includes CRIT.
      if (cue.id === 1301 && this.stageMode !== 'sd') return;
      this._spawnUnitPopup(uid, text, sound === 93 || sound === 92 ? 'miss' : 'tag', cue.finish ? 18 : 0);
    }

    async _playSkillCue(ticket, avatar, hasCaptions, seq) {
      const name = this._t(ticket.artUnitName);
      const duration = this._playHud('skill', 'action', { name });
      const lead = Math.min(1000, duration);
      if (lead) {
        // QbAutoPlayUnitSkill shows the name one second before the cast.
        // Both the actor and the HUD have to stop on the same pause frame.
        await this._sleep(lead);
        if (seq !== this.sessionSeq || !this.active) return 0;
      } else {
        this._showBanner('SKILL · ' + name, 'combo-ACCELE', 440);
      }

      const uid = ticket.actionResult?.actorUniqueId;
      const unit = uid > 0 ? this._findUnitByUniqueId(uid) : null;
      const enemy = avatar?.side === 'enemy' || unit?.side === getBattleApi().CampSide.ENEMY;
      this._playSeSafe(BATTLE_SE_BY_INDEX[enemy ? 76 : 68]);
      this._playUnitVoiceType(unit, 4);
      if (avatar) {
        this.vfxPlayer?.playNamedVfx(enemy ? 'ef_battle1002' : 'ef_battle1000',
          avatar.worldX, -avatar.worldY - 36, 'front', avatar.align);
      }
      // Cast for .5s and return to the idle pose over .2s. Reactions can
      // overlap the exit of the skill name, which runs for 151 frames.
      return hasCaptions && lead ? 700 : duration - lead;
    }

    async _playTickets(tickets, seq) {
      if (!Array.isArray(tickets) || tickets.length === 0) return;
      const api = getBattleApi();
      const TT = api.TicketType;
      const DT = api.DiscType;
      const hitCues = await this._prepareHitCues(tickets);

      for (const ticket of tickets) {
        if (seq !== this.sessionSeq || !this.active) return;
        if (this.els.indicateLayer) this.els.indicateLayer.replaceChildren();
        this.diagnostics.ticketsPlayed += 1;
        const ar = ticket.actionResult;

        if (this.turnView && ar?.actorSide === api.CampSide.PLAYER &&
            (ticket.flags & api.TicketFlag.IS_COMMAND_ENTRY)) {
          this.turnView.currentEntry = ar.entryId;
          this._markPlayedCommands();
        }
        this._applySnapshotsToShadow(ticket.beforeSnapshots);
        this.actingUid = ar && ar.actorUniqueId > 0 ? ar.actorUniqueId : null;
        this.hitUids.clear();
        this._renderBattlefield();

        const actorAv =
          this.armatureRenderer && this.actingUid
            ? this.armatureRenderer.getAvatar(this.actingUid)
            : null;
        const hits = (ar && ar.results) || [];

        // Keep each indication on the same clock as the action it describes.
        const allIndicates = (ar?.indicateArts || []).filter(Boolean);
        const pb = this.activeTicketPlayback = {
          hitIndicates: allIndicates.filter((r) => INDICATE_ON_HIT.has(r.indicateType)),
          hitCues,
          ticket,
          actorAvatar: actorAv,
          hits,
          emittedHitIndices: new Set(),
          appliedDamageByHitIdx: new Map(),
        };

        const captions = this._prepareArtCaptions(ticket);
        this._emitIndicateCutins(allIndicates.filter((r) => INDICATE_BEFORE.has(r.indicateType)));

        // Dispatch Magia/Doppel Director, Connect Director, Skill, or Attack playback
        if (ticket.ticketType === TT.MAGIA || ticket.ticketType === TT.DOPPEL) {
          await this._playMagiaOrDoppelDirector(ticket, actorAv, seq);
        } else if (ticket.ticketType === TT.CONNECT) {
          await this._playConnectDirector(ticket, actorAv, seq);
        } else {
          let skillDuration = 0;
          if (ticket.ticketType === TT.SKILL && ticket.artUnitName) {
            skillDuration = await this._playSkillCue(ticket, actorAv, captions.length > 0, seq);
            if (seq !== this.sessionSeq || !this.active) return;
          } else if (hitCues.has(ticket)) {
            for (const cue of hitCues.get(ticket)) this._playHitCue(pb, cue);
          }

          // Play player normal/counter/pursue attack voice in BOTH SD & Card modes
          if (
            ticket.ticketType === TT.ATTACK ||
            ticket.ticketType === TT.ATTACK_COUNTER ||
            ticket.ticketType === TT.ATTACK_PURSUE
          ) {
            const actorUnit = ar && ar.actorUniqueId > 0 ? this._findUnitByUniqueId(ar.actorUniqueId) : null;
            if (actorUnit && actorUnit.side === getBattleApi().CampSide.PLAYER) {
              this._lastAttackPlayerUid = actorUnit.uniqueId;
              const avNum = Number(ar && ar.attackVoice) || 6;
              const atkVoiceType = avNum >= 8 ? 7 : avNum === 7 ? 6 : 3;
              this._playUnitVoiceType(actorUnit, atkVoiceType);
              if (ticket.ticketType === TT.ATTACK) {
                if (this.turnView && Number.isFinite(ar.chargeCountAfter)) {
                  const before = this.turnView.state.playerChargeCount;
                  const after = ar.chargeCountAfter;
                  if (after !== before) {
                    this.turnView.state.playerChargeCount = after;
                    this._playSeSafe(BATTLE_SE_BY_INDEX[after > before ? 53 : 54]);
                    this._renderChargeWidget(after, true);
                  }
                }
                this._showActionCutin(actorUnit);
                if (ar.entryId >= 0 && ar.entryId < 3) {
                  this._playCommandCue(discMeta(ar.discType), ar.entryId + 1, 210, 483);
                  if (ar.entryId === 0 && ar.discType === DT.ACCELE) {
                    this._playHud('mp', 'ef_qb_mpup01', { x: 426, y: 213, speed: 1.08 });
                  }
                }
              }
            }
          }

          // Play SD Armature action sequence when available
          if (actorAv && this.armatureRenderer && this.stageMode === 'sd') {
            actorAv.zBias = 5120;
            if (ticket.ticketType === TT.SKILL) {
              this.armatureRenderer.playClip(actorAv.id, 'activate', { loop: false });
              await this._sleep(skillDuration || 260);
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

              const friendly = actorAv.side === 'player';
              const field = this.armatureRenderer;
              field.focusAttack(actorAv.side, actorAv.worldX + (friendly ? 60 : -60),
                actorAv.worldY + 50, new Set(), actorAv, .2);
              if (friendly) field.attackMarkerPos = actorAv.pos;
              await this._playAttackClip(actorAv, inClip, 210);
              if (seq !== this.sessionSeq) return;

              // Melee dash/jump toward target if moveType is 1 or 2
              const moveTypes = actorAv.asset && actorAv.asset.armature && actorAv.asset.armature.attackMoveTypes;
              const mType = isBlastH
                ? moveTypes && moveTypes.horizontal
                : isBlastV
                  ? moveTypes && moveTypes.vertical
                  : moveTypes && moveTypes.normal;
              const targetPos = this._resolvePrimaryHitWorldPos();
              if (targetPos) {
                if (mType === 1 || mType === 2) {
                  const offsetX = friendly ? 112 : -112;
                  const x = targetPos.x + offsetX;
                  if (!actorAv.moveTween && Math.abs(actorAv.worldX - x) > 4) {
                    this.armatureRenderer.moveAvatarTo(actorAv.id, x, targetPos.y, 0.18, mType === 2 ? 120 : 0);
                  }
                }
                const melee = mType === 1 || mType === 2;
                const subjects = new Set(hits.map((hit) => hit.targetUniqueId));
                const side = friendly ? 'enemy' : 'player';
                const pattern = isBlastH ? 'h' : isBlastV ? 'v' : isBlastS ? 's' : isBlastB ? 'b' : 'unit';
                const pos = ar?.targetPos ?? hits[0]?.targetPos ?? 5;
                const shot = root.MagiaArmatureCore.getAttackCameraTarget(side, pos, pattern);
                field.attackMarkerPos = null;
                field.focusAttack(side, shot.x, shot.y, subjects, melee ? actorAv : null, 0);
              }
              await this._playAttackClip(actorAv, outClip, 420);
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
            await this._sleep(skillDuration || 220);
          }
        }

        if (seq !== this.sessionSeq || !this.active) return;

        // =====================================================================
        // AUTHORITATIVE ALIGNMENT RED LINE:
        // Unconditionally flush any un-emitted hit popups & align ALL shadow
        // HP/MP/status/death values to authoritative `ticket.afterSnapshots`.
        // =====================================================================
        if (this.activeTicketPlayback !== pb) return;
        let hurtVoicePlayed = false;
        for (let i = 0; i < hits.length; i++) {
          const hit = hits[i];
          if (hit && hit.targetUniqueId > 0 && !hit.isHeal && !hit.isMiss && !hit.isEvade && hit.damage > 0 && !hurtVoicePlayed) {
            const victimUnit = this._findUnitByUniqueId(hit.targetUniqueId);
            if (victimUnit && victimUnit.side === getBattleApi().CampSide.PLAYER && victimUnit.isAlive()) {
              const heavy = victimUnit.maxHp > 0 && hit.damage / victimUnit.maxHp >= 0.25;
              this._playUnitVoiceType(victimUnit, heavy ? 9 : 8);
              hurtVoicePlayed = true;
            }
          }
          if (pb) this._presentHitSegment(pb, i, {}, actorAv);
        }

        this._emitIndicateCutins([
          ...pb.hitIndicates,
          ...allIndicates.filter((r) => !INDICATE_BEFORE.has(r.indicateType) && !INDICATE_ON_HIT.has(r.indicateType)),
        ]);

        // Detect newly defeated units to trigger `dead` clip & dissipation VFX
        const prevDeadSet = new Set();
        for (const [uid, s] of this.shadowByUid.entries()) {
          if (s && s.isDead) prevDeadSet.add(uid);
        }

        this._applySnapshotsToShadow(ticket.afterSnapshots);

        for (const snap of ticket.afterSnapshots || []) {
          if (!snap?.isBody) continue;
          if (snap.isDead && !prevDeadSet.has(snap.uniqueId)) {
            this._presentDefeat(snap.uniqueId);
          } else if (!snap.isDead && prevDeadSet.has(snap.uniqueId)) {
            const av = this.armatureRenderer?.getAvatar(snap.uniqueId);
            if (av) {
              av.dead = false;
              av.vanished = false;
              this.vfxPlayer?.playNamedVfx('ef_art2002', av.worldX, -av.worldY - 45, 'front', av.align);
              this._restoreAvatarIdle(snap.uniqueId);
            }
          }
        }
        if (this.armatureRenderer) {
          if (actorAv) {
            actorAv.zBias = 0;
            if (!actorAv.dead) actorAv.vanished = false;
            this.armatureRenderer.returnAvatarHome(actorAv.id, true);
            this._restoreAvatarIdle(actorAv.uniqueId);
          }
          for (const av of this.armatureRenderer.avatars.values()) {
            av.silhouette = false;
          }
          this.armatureRenderer.frozenField = false;
          this.armatureRenderer.attackView = null;
          if (!captions.length) this.armatureRenderer.resetCamera(0.18, false);
        }
        if (this.battleClock) {
          this.battleClock.cancelSlow();
        }

        this.activeTicketPlayback = null;
        if (captions.length) this.actingUid = null;
        this._hideActionCutin();
        if (this.turnView && ar?.actorSide === api.CampSide.PLAYER && Number.isFinite(ar.chargeCountAfter)) {
          this.turnView.state.playerChargeCount = ar.chargeCountAfter;
          this._renderChargeWidget(ar.chargeCountAfter);
        }
        this._renderBossHpBar();
        this._renderBattlefield();
        if (captions.length) {
          await this._emitBuffDiffPopups(ticket, captions, seq);
          if (seq !== this.sessionSeq || !this.active) return;
          this.armatureRenderer?.resetCamera(0.18, false);
        }
        await this._sleep(100);
        this._clearFxSvg();
      }
      this.actingUid = null;
      this.hitUids.clear();
      this._hideActionCutin();
    }

    _showActionCutin(unit) {
      if (this.stageMode === 'sd' && unit) this._playHud('cutin', 'action', { card: this._cutinCard(unit) });
    }

    _hideActionCutin() {
      this.hudEffects?.stop('cutin');
    }

    _spawnChestDrop(deadUniqueId, dropType) {
      const rarity = ['BOX_BRONZE', 'BOX_SILVER', 'BOX_GOLD'].indexOf(dropType);
      if (rarity < 0) return;
      this.chestRarity = Math.max(this.chestRarity, rarity);
      this.chestDropCount += 1;
      this._renderTreasure();
      this._playSeSafe(BATTLE_SE_BY_INDEX[56]);
      if (this.stageMode === 'sd' && this.hudEffects?.playTreasure(deadUniqueId, rarity)) return;
      const center = this._getUnitCenterLogical(deadUniqueId);
      if (!center || !this.els || !this.els.popupsLayer) return;
      const el = document.createElement('div');
      el.className = 'battle-chest-drop';
      el.style.left = `${center.x.toFixed(1)}px`;
      el.style.top = `${center.y.toFixed(1)}px`;
      el.innerHTML = `<img src="${getUiTex().uiSpriteUrl(`lb_box0${3 - rarity}.png`)}" alt="宝箱" draggable="false" />`;
      this.els.popupsLayer.appendChild(el);
      this._playTimedEffect(el, 1000);
    }

    _prepareArtCaptions(ticket) {
      const TT = getBattleApi().TicketType;
      if (![TT.SKILL, TT.CONNECT, TT.MAGIA, TT.DOPPEL].includes(ticket.ticketType)) return [];
      const rows = [];
      const tex = getUiTex();
      const beforeMap = new Map(ticket.beforeSnapshots.map((snap) => [snap.uniqueId, snap]));
      for (const after of ticket.afterSnapshots) {
        if (!after.isBody || after.isDead) continue;
        const before = beforeMap.get(after.uniqueId);
        if (!before) continue;
        const existing = new Set(before.statusEffects.map((effect) => effect.instanceId));
        const labels = new Map();
        const add = (id, text, cls) => {
          const asset = this.stageMode === 'sd' ? this.hudEffects?.loadCaption(id) : null;
          labels.set(id || text, { text, cls, asset });
        };
        if (after.barrierHp > before.barrierHp) add(1345, '护盾 UP↑', 'buff-up');
        for (const effect of after.statusEffects) {
          if (existing.has(effect.instanceId) || effect.condition.name === 'BARRIER') continue;
          const label = describeEffect(effect);
          if (label) add(tex.artCaptionId(effect), label.name, label.cls === 'buff' ? 'buff-up' : 'debuff-down');
        }
        if (before.statusEffects.some((b) => b.rawCode === 'CONDITION_BAD' &&
            !after.activeConditions.includes(b.condition.name))) {
          add(0, '异常解除', 'buff-up');
        }
        if (labels.size) rows.push({ uid: after.uniqueId, side: after.side, labels: [...labels.values()] });
      }
      return rows;
    }

    async _emitBuffDiffPopups(ticket, rows, seq) {
      const api = getBattleApi();
      const field = this.stageMode === 'sd' && this.armatureRenderer;
      const focus = field && ticket.ticketType !== api.TicketType.SKILL;
      const actorSide = ticket.actionResult.actorSide;
      const groups = focus
        ? [rows.filter((r) => r.side !== actorSide), rows.filter((r) => r.side === actorSide)]
        : [rows];
      // Dispatch one column of labels at a time. Units affected by the
      // same art react together. Finish before a new ticket or wave begins.
      for (const group of groups) {
        if (!group.length) continue;
        if (focus) {
          const ally = group[0].side === api.CampSide.PLAYER;
          const x = ally ? 258 : -258;
          const shift = Math.abs(field.camera.x - x) > 1 || Math.abs(field.camera.scale - 1.5) > .01;
          // Support reactions keep the rest of the camp at full brightness.
          // The darkening used to indicate attack targets belongs to strikes.
          const camp = new Set((ticket.afterSnapshots || []).filter((s) => s.side === group[0].side)
            .map((s) => s.uniqueId));
          field.focusAttack(ally ? 'player' : 'enemy', x, 20, camp, null, shift ? .2 : 0);
          if (shift) await this._sleep(200);
          if (seq !== this.sessionSeq || !this.active) return;
        }
        const count = Math.max(...group.map((r) => r.labels.length));
        for (let index = 0; index < count; index++) {
          const assets = await Promise.all(group.map((r) => r.labels[index]?.asset));
          if (seq !== this.sessionSeq || !this.active) return;
          group.forEach(({ uid, labels }, i) => {
            const label = labels[index];
            if (!label) return;
            const avatar = field && field.getAvatar(uid);
            if (avatar && !avatar.dead && index === 0) {
              const clip = label.cls === 'buff-up' ? 'reaction' : 'flatline';
              field.playClip(avatar.id, clip, { loop: false, onComplete: () => this._restoreAvatarIdle(uid) });
            }
            if (avatar && !avatar.dead && this.vfxPlayer) {
              this.vfxPlayer.playNamedVfx(label.cls === 'buff-up' ? 'ef_battle1003' : 'ef_battle1004',
                avatar.worldX, -avatar.worldY - 42, 'front', avatar.align);
            }
            if (!assets[i] || !this.hudEffects?.playCaption(uid, assets[i])) {
              this._spawnUnitPopup(uid, label.text, label.cls, -16);
            }
          });
          await this._sleep(1000 * 40 / 60);
          if (seq !== this.sessionSeq || !this.active) return;
        }
      }
      if (field) field.attackView = null;
    }

    _emitHitPopups(hit, partial = false) {
      if (!hit || hit.targetUniqueId <= 0) return;
      if (hit.isMiss || hit.isEvade || hit.isProtected || (hit.isBarrierBlocked && hit.damage <= 0)) return;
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

      if (partial) return;
      if (hit.healMp > 0) {
        this._spawnSpriteNumberPopup(hit.targetUniqueId, Math.round(hit.healMp / 10), 'da_mp_nm', 'tag', 'MP+', 18, 22);
      }
    }

    _spawnSpriteNumberPopup(uniqueId, value, spritePrefix, cls, badgeText, heightPx, offsetY = 0) {
      if (this.stageMode === 'sd' && this.hudEffects?.playNumber(uniqueId, value, spritePrefix, cls, offsetY)) return;
      const center = this._getUnitCenterLogical(uniqueId);
      if (!center || !this.els.popupsLayer) return;
      const tex = getUiTex();
      const el = document.createElement('div');
      el.className = `battle-float-text battle-float-sprite ${cls || 'dmg'}`;
      el.innerHTML =
        (badgeText ? `<span class="battle-float-badge">${escapeHtml(badgeText)}</span>` : '') +
        tex.renderSpriteDigitsHtml(value, spritePrefix, heightPx);
      el.style.left = `${center.x}px`;
      el.style.top = `${center.y + offsetY}px`;
      this.els.popupsLayer.appendChild(el);
      this._playTimedEffect(el, 720);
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
      el.style.left = `${Math.min(955, Math.max(69, center.x))}px`;
      el.style.top = `${center.y + offsetY}px`;
      this.els.popupsLayer.appendChild(el);
      this._playTimedEffect(el, 900);
    }

    _showBanner(text, extraCls, durationMs = 680) {
      if (!this.els.banner) return;
      this.els.banner.className = `battle-banner ${extraCls || ''}`;
      this.els.banner.textContent = text;
      this._schedulePresentation(() => {
        if (this.els.banner.textContent === text) this.els.banner.classList.add('hidden');
      }, durationMs, true);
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
      if (this.discGesture || !this._canChooseAction()) return;
      const tip = this.els.tooltip;
      if (!tip) return;
      const align = ALIGN_META[snap.align] || ALIGN_META[0];
      const artRows = snap.statusEffects.map((b) => {
        const name = describeEffect(b)?.name || b.rawCode;
        const valStr = b.effect ? `${(b.effect / 10).toFixed(1)}%` : '';
        const remTurn = b.turnsLeft === null ? '常驻' : `${b.turnsLeft}T`;
        const usesStr = b.useCount > 0 ? ` (${b.useCount}次)` : '';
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
      if (!this.active || !this.engine || this.continueModalOpen || this.resumeModalState || this.isSettling) return;
      if (this.pauseModalOpen) {
        this.closePauseModal();
      } else {
        this.openPauseModal();
      }
    }

    _battleResumeButton(id) {
      const src = getUiTex().uiSpriteUrl('common_window_close_01_01.png');
      return `<button id="${id}" type="button" class="battle-popup-close-x" aria-label="继续战斗"><img src="${src}" alt="" draggable="false" /></button>`;
    }

    _bindBattleResumeButton() {
      this.els.modalBackdrop.querySelector('.battle-popup-close-x').onclick = () => {
        this._playSeSafe('1003');
        this.closePauseModal();
      };
    }

    openPauseModal() {
      if (!this.engine) return;
      const tex = getUiTex();
      this._cancelDiscGesture();
      this._hideTooltip();
      this.pauseModalOpen = true;
      this.subModalKind = 'pause';
      this._setPresentationPaused(true);

      const scenario = this.engine.model.rawInput.scenario || {};
      const missions = Array.isArray(scenario.missionList) ? scenario.missionList : [];
      const isArena = Boolean(this.sessionMeta && this.sessionMeta.isArena);
      const emblemFrame = tex.questEmblemFrame(scenario.questType, isArena);
      const title = scenario.title || (isArena ? '镜层对战' : '战斗任务');
      const questTitle = [scenario.titleExtend, title]
        .filter(Boolean).map((line) => `<span>${escapeHtml(this._t(line))}</span>`).join('');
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
        this._battleResumeButton('battlePauseResumeBtn') +
        '  <div class="battle-pause-grid">' +
        '    <div class="battle-pause-left">' +
        `      <img class="battle-pause-left-bg" src="${tex.uiSpriteUrl('qb_menu_top_13.png')}" alt="" draggable="false" />` +
        `      <img class="battle-pause-emblem" src="${tex.uiSpriteUrl(emblemFrame)}" alt="" draggable="false" />` +
        `      <div class="battle-pause-quest-title">${questTitle}</div>` +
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
      this._bindBattleResumeButton();
      this.els.modalBackdrop.querySelector('#battlePauseDetailBtn').onclick = () => {
        this._playSeSafe('1002');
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
        if (this.mode === 'prologue') {
          this.skipPrologueBattle();
        } else if (this.mode === 'replay') {
          const cb = this.sessionMeta?.onCustomFinish;
          this._teardownBattle(true);
          if (typeof cb === 'function') cb();
        } else {
          this._confirmRetire();
        }
      };
    }

    _confirmRetire() {
      const tex = getUiTex();
      const backdrop = this.els.modalBackdrop;
      this.subModalKind = 'retire';
      backdrop.innerHTML =
        '<div class="battle-modal-card battle-popup-official battle-retire-dialog" role="dialog" aria-modal="true" aria-label="确认要放弃吗？">' +
        this._battleResumeButton('battleRetireCloseBtn') +
        '  <div class="battle-popup-header-title">确认要放弃吗？</div>' +
        '  <div class="battle-retire-prompt">' +
        (this.engine.model.isArena() ? '放弃战斗将视为败北。' : '得到的EXP·诅咒晶片（CC）·宝箱将<br>无法获取。') +
        '</div>' +
        '  <div class="battle-modal-actions">' +
        `    <button id="battleRetireCancelBtn" type="button" class="battle-official-btn"><img src="${tex.uiSpriteUrl('common_btn02_01.png')}" alt=""><span class="dark">返回</span></button>` +
        `    <button id="battleRetireConfirmBtn" type="button" class="battle-official-btn"><img src="${tex.uiSpriteUrl('common_btn01_01.png')}" alt=""><span class="light">放弃</span></button>` +
        '  </div>' +
        '</div>';
      this._bindBattleResumeButton();
      backdrop.querySelector('#battleRetireCancelBtn').onclick = () => this.openPauseModal();
      backdrop.querySelector('#battleRetireConfirmBtn').onclick = () => void this.triggerRetire();
    }

    openAutoSettingsModal() {
      if (!this.engine || !this.els.modalBackdrop) return;
      const tex = getUiTex();
      this.subModalKind = 'auto';
      const rows = [
        ['Magia', '使用 Magia', '01'],
        ['Connect', '使用 Connect', '03'],
        ['Skill', '使用技能', '02'],
      ];
      const choices = [
        [true, '所有战斗均开启'],
        ['boss', '仅首领战时开启'],
        [false, '所有战斗均关闭'],
      ];
      const check = (id, label, checked, text = '') =>
        `<button type="button" id="${id}" class="battle-autoset-check" aria-label="${label}" aria-pressed="${checked}">` +
        `<img class="box" src="${tex.uiSpriteUrl('qb_auto_settings_img04.png')}" alt="" />` +
        `<img class="tick" src="${tex.uiSpriteUrl('qb_auto_settings_img05.png')}" alt="" />${text}</button>`;
      const backdrop = this.els.modalBackdrop;
      backdrop.innerHTML =
        '<div class="battle-modal-card battle-popup-official battle-autoset-modal">' +
        this._battleResumeButton('battleAutoSetCloseBtn') +
        '  <div class="battle-popup-content">' +
        '    <div class="battle-popup-header-title">自动设定</div>' +
        '    <div class="battle-autoset-rows">' +
        rows.map(([name, title, frame]) => {
          const selected = this['autoUse' + name];
          return `<div class="battle-autoset-row" role="group" aria-label="${title}">` +
            `<img class="battle-autoset-bar" src="${tex.uiSpriteUrl('qb_auto_settings_img' + frame + '.png')}" alt="${title}" />` +
            (name === 'Magia' ? check('battleAutoOptMagiaAnim', '自动时 Magia 演出', !this.skipMagiaInAuto) : '') +
            '<div class="battle-autoset-options">' +
            choices.map(([value, text], i) => check('battleAutoOpt' + name + (i || ''), title + ' ' + text, value === selected, text)).join('') +
            '</div></div>';
        }).join('') +
        '</div></div></div>';
      backdrop.classList.remove('hidden');
      const set = (patch) => {
        this._playSeSafe('1002');
        this.updateAutoSettings(patch);
        this.openAutoSettingsModal();
      };
      for (const [name] of rows) {
        choices.forEach(([value], i) => {
          backdrop.querySelector('#battleAutoOpt' + name + (i || '')).onclick = () => set({ ['autoUse' + name]: value });
        });
      }
      backdrop.querySelector('#battleAutoOptMagiaAnim').onclick = () => set({ skipMagiaInAuto: !this.skipMagiaInAuto });
      this._bindBattleResumeButton();
    }

    openHelpModal(tabIndex = 0) {
      if (!this.engine || !this.els.modalBackdrop) return;
      const tex = getUiTex();
      this.subModalKind = 'help';
      const activeTab = Math.max(0, Math.min(3, Number(tabIndex) || 0));
      const tabs = ['关于行动盘', '技能的使用方法', 'Connect的使用方法', 'Magia的使用方法'];
      const tabsHtml = tabs.map((label, i) => {
        const selected = i === activeTab;
        const sprite = `qb_help_0${i + 2}_0${selected ? 2 : 1}.png`;
        return `<button type="button" class="battle-help-tab-btn" data-tab="${i}" aria-pressed="${selected}"><img src="${tex.uiSpriteUrl(sprite)}" alt="${label}" draggable="false" /></button>`;
      }).join('');

      this.els.modalBackdrop.innerHTML =
        '<div class="battle-modal-card battle-popup-official battle-help-modal">' +
        this._battleResumeButton('battleHelpCloseBtn') +
        '  <div class="battle-popup-header-title">帮助</div>' +
        '  <div class="battle-help-layout">' +
        '    <div class="battle-help-sidebar">' +
        tabsHtml +
        `      <button id="battleHelpBackBtn" type="button" class="battle-help-back-btn"><img src="${tex.uiSpriteUrl('qb_help_01_01.png')}" alt="返回" draggable="false" /></button>` +
        '    </div>' +
        '    <div class="battle-help-page-wrap">' +
        `      <img class="battle-help-page-img" src="${tex.uiSpriteUrl('qb_help_0' + (6 + activeTab) + '.png')}" alt="${tabs[activeTab]}" draggable="false" />` +
        '    </div>' +
        '  </div>' +
        '</div>';
      this.els.modalBackdrop.classList.remove('hidden');

      this._bindBattleResumeButton();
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
      const allies = this.engine.model.playerCamp.getBodyUnits();
      const target = (initialUid != null && this._findUnitByUniqueId(initialUid)) ||
        allies.find((u) => !u.isDead) || allies[0];
      if (!target) return;
      this._cancelDiscGesture();
      this._hideTooltip();
      this.unitDetailOpen = true;
      this.unitDetailUid = target.uniqueId;
      this._setPresentationPaused(true);
      this._renderUnitDetailOverlay(allies, target);
    }

    closeUnitDetail() {
      this._cancelHold();
      this.unitDetailOpen = false;
      this.unitDetailUid = null;
      if (this.els && this.els.unitDetailOverlay) {
        this.els.unitDetailOverlay.classList.add('hidden');
        this.els.unitDetailOverlay.innerHTML = '';
      }
      if (!this.pauseModalOpen) this._setPresentationPaused(false);
    }

    _renderUnitDetailOverlay(allies, unit) {
      const overlay = this.els.unitDetailOverlay;
      const api = getBattleApi();
      const tex = getUiTex();
      const snap = this.shadowByUid.get(unit.uniqueId) || unit.toShadowSnapshot();
      const isEnemy = unit.side === api.CampSide.ENEMY;
      const idx = allies.indexOf(unit);
      const pct = snap.maxHp > 0 ? Math.max(0, Math.min(100, snap.hp / snap.maxHp * 100)) : 0;
      const image = (cls, url, alt = '') =>
        `<img class="battle-qus-${cls}" src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" draggable="false" />`;
      const frame = (cls, sprite, alt) => image(cls, tex.uiSpriteUrl('qus_' + sprite + '.png'), alt);
      const back = `<button id="battleQusBackBtn" class="battle-qus-back-btn" type="button">${frame('back', 'btn_back', '返回')}</button>`;
      const gauge = '<div class="battle-qus-gauge">' + frame('gauge-base', 'chara_hp_gauge') +
        `<div class="battle-qus-hp-fill" style="width:${(pct * 1.22).toFixed(1)}px">${frame('fill', 'chara_hp_gauge_base')}</div></div>`;
      const name = escapeHtml(this._t(unit.name));
      const att = image('att-ico', tex.qusAttUrl(unit.align));
      const hp = `<span class="battle-qus-hp-num"><span>${snap.hp}</span><span>${snap.maxHp}</span></span>`;
      const effects = this._collectUnitStatusIconIds(snap).map((id) =>
        image('status', tex.statusIconUrl(id, false))).join('');
      this._cancelHold();
      this.unitDetailUid = unit.uniqueId;
      overlay.classList.toggle('enemy-detail', isEnemy);
      overlay.classList.remove('hidden');
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-label', this._t(unit.name));

      if (isEnemy) {
        overlay.innerHTML = back +
          '<canvas class="battle-qus-focus" width="1024" height="576"></canvas>' +
          '<div class="battle-qus-enemy">' + frame('base-img', 'enemy_base') + att +
          `<div class="battle-qus-name">${name}</div>${hp}${gauge}` +
          `<div class="battle-qus-effects">${effects}</div></div>`;
        if (this.stageMode === 'sd') {
          this.armatureRenderer?.drawFocusedAvatar(overlay.querySelector('canvas'), unit.uniqueId);
        }
      } else {
        const portrait = this.unitArtMap.get(this._unitArtKey(unit, 'portrait')) ||
          this.unitArtMap.get(this._unitArtKey(unit, 'bust')) || this._discPortrait(unit);
        const rank = Math.max(1, Math.min(5, Number(unit.rank) || 1));
        const arrow = (left) => allies.length < 2 ? '' :
          `<button type="button" id="battleQus${left ? 'Prev' : 'Next'}Btn" class="battle-qus-arrow ${left ? 'left' : 'right'}">` +
          frame('nav', left ? 'chara_arrow_l' : 'chara_arrow_r', left ? '上一位' : '下一位') + '</button>';
        overlay.innerHTML = back +
          (portrait ? image('portrait', portrait) : '') + arrow(true) + arrow(false) +
          '<div class="battle-qus-nameplate">' + frame('base-img', 'chara_base') + att +
          `<div class="battle-qus-stars">${frame('star', 'rarity', '★').repeat(rank)}</div>` +
          `<div class="battle-qus-lv">Lv ${unit.level}</div>` +
          `<div class="battle-qus-name">${name}</div>${hp}${gauge}</div>` +
          '<section class="battle-qus-right">' +
          `<header>${frame('header-img', 'header_base')}<b>行动盘·技能</b><span>※长按技能显示详情</span></header>` +
          '<div class="battle-qus-cards-grid"></div></section>';
        const switchTo = (offset) => {
          this._playSeSafe('1002');
          this._renderUnitDetailOverlay(allies, allies[(idx + offset + allies.length) % allies.length]);
        };
        if (allies.length > 1) {
          overlay.querySelector('#battleQusPrevBtn').onclick = () => switchTo(-1);
          overlay.querySelector('#battleQusNextBtn').onclick = () => switchTo(1);
        }
        this._renderDetailSkills(overlay, unit, snap, frame, image);
      }
      overlay.querySelector('#battleQusBackBtn').onclick = () => {
        this._playSeSafe('1003');
        this.closeUnitDetail();
      };
    }

    _renderDetailSkills(overlay, unit, snap, frame, image) {
      const { MemoriaDisplayType: display, MemoriaType: type } = getBattleApi();
      const tex = getUiTex();
      const grid = overlay.querySelector('.battle-qus-cards-grid');
      const actives = unit.getActiveMemorias();
      const card = (bg, content = '', skill = null) => {
        const el = document.createElement(skill ? 'button' : 'div');
        el.className = 'battle-qus-card';
        if (skill) {
          el.type = 'button';
          const label = this._t(skill.name || '');
          const description = this._t(skill.description || skill.name || '');
          el.setAttribute('aria-label', label + ' ' + description);
          const show = () => this._showDetailDescription(overlay, el, description);
          this._bindHold(el, show);
          // Pointer hints last through the press. Keyboard activation toggles
          // the same description for users navigating with Tab and Enter.
          el.onclick = (event) => { if (event.detail === 0) show(); };
          content += `<span class="battle-qus-card-name">${escapeHtml(label)}</span>`;
        }
        el.innerHTML = frame('card-bg', bg) + content;
        grid.appendChild(el);
      };
      const ready = (canCast) => canCast ? frame('ready', 'skill_standby') : '';
      const skillCard = (bg, skill) => {
        if (!skill) return;
        const active = actives.indexOf(skill);
        const state = ready(active >= 0 && this.engine.canCastActiveSkill(unit.pos, active));
        card(bg, image('skill-ico', tex.skillIconUrl(skill.icon)) + state, skill);
      };
      card('disk_base', '<div class="battle-qus-discs-row">' + unit.discs.slice(0, 5)
        .map((dt) => image('disc-ico', tex.uiSpriteUrl(discMeta(dt).qusFrame), discMeta(dt).label)).join('') + '</div>');
      if (unit.connectSkill) skillCard('connect_base', unit.connectSkill);
      else card('connect_base', '<span class="battle-qus-card-name">无</span>');
      const magia = unit.magiaSkill;
      if (magia) {
        card('magia_base', `<span class="battle-qus-magialv">${magia.level}</span>` +
          `<span class="battle-qus-range">${this._skillRange(magia, 58)}</span>` + ready(unit.canCastMagia()), magia);
      } else card('magia_base', '<span class="battle-qus-card-name">未解放</span>');
      const formation = unit.formationSkills[0];
      if (unit.doppelSkill) {
        card('doppel_base', `<span class="battle-qus-doppel">${this._discLayers(unit, { doppel: true })}</span>` +
          ready(unit.canCastDoppel(this.engine.model.consumeDoppelMp)), unit.doppelSkill);
      } else if (formation) skillCard('formation_base', formation);
      else card('doppel_base_none');

      if (unit.doppelSkill && formation) skillCard('formation_base', formation);
      // A support's equipped memoria may precede its EX and spirit skills.
      // Keep that order and fill only the unoccupied equipment slots.
      let equipped = 0;
      for (const m of unit.memorias) {
        if (m.memoriaDisplay === display.EMOTION) {
          skillCard(m.memoriaType === type.SKILL ? 'emotion_skill_base' : 'emotion_ability_base', m);
        } else if (m.memoriaDisplay === display.EXTRA) skillCard('ex_ability_base', m);
        else if (m.memoriaDisplay === display.MEMORIA) {
          equipped++;
          skillCard(m.memoriaType === type.SKILL ? 'skill_base' : 'ability_base', m);
        }
      }
      const slots = Number(unit.raw.memoriaMax) || 1;
      for (let i = equipped; i < 4; i++) card(i < slots ? 'skill_none' : 'memoria_notrelease');

      const pane = grid.parentElement;
      const statuses = tex.statusDetails(snap, (key) => this._t(key));
      if (statuses.length) {
        const cards = statuses.map(({ id, name, duration, description }) =>
          '<div class="battle-qus-condition">' + frame('condition-title', 'status_name_base') +
          `<b>${escapeHtml(name)}</b><span>${escapeHtml(duration)}</span>` +
          image('condition-icon', tex.statusIconUrl(id, true)) +
          `<p>${escapeHtml(description)}</p></div>`).join('');
        pane.insertAdjacentHTML('beforeend',
          `<header>${frame('header-img', 'header_base')}<b>${escapeHtml(this._t('ステータス変化'))}</b></header>` +
          `<div class="battle-qus-conditions">${cards}</div>`);
      }
      let drag = null;
      const hide = () => overlay.querySelector('.battle-qus-description')?.remove();
      pane.addEventListener('scroll', () => {
        this._cancelHold();
        hide();
      });
      // Touch scrolls natively. For a mouse, drag the list as on a phone
      // while retaining a stationary long press on the skill underneath.
      pane.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        hide();
        if (event.isTrusted) pane.setPointerCapture(event.pointerId);
        if (event.pointerType !== 'touch') {
          drag = { y: event.clientY, top: pane.scrollTop, id: event.pointerId };
        }
      });
      pane.addEventListener('pointermove', (event) => {
        if (drag?.id !== event.pointerId) return;
        const dy = (event.clientY - drag.y) * 576 / this.rootEl.getBoundingClientRect().height;
        if (drag.moved || Math.abs(dy) > 9) {
          drag.moved = true;
          pane.scrollTop = drag.top - dy;
        }
      });
      const release = () => {
        drag = null;
        hide();
      };
      pane.addEventListener('pointerup', release);
      pane.addEventListener('pointercancel', release);
      pane.addEventListener('lostpointercapture', release);
    }

    _showDetailDescription(overlay, el, text) {
      const old = overlay.querySelector('.battle-qus-description');
      old?.remove();
      if (old?.anchor === el) return;
      const tip = document.createElement('div');
      tip.className = 'battle-qus-description';
      tip.anchor = el;
      tip.textContent = text;
      const bounds = el.getBoundingClientRect();
      const stage = this.rootEl.getBoundingClientRect();
      const x = (bounds.x + bounds.width / 2 - stage.x) * 1024 / stage.width;
      const y = (bounds.y + bounds.height / 2 - stage.y) * 576 / stage.height;
      tip.style.left = Math.min(x - 242, 618) + 'px';
      tip.classList.toggle('below', y < 116);
      tip.style.top = (y >= 116 ? y - 109 : y + 4) + 'px';
      if (text.length > 65) tip.classList.add('long');
      overlay.appendChild(tip);
    }

    closePauseModal() {
      this.pauseModalOpen = false;
      this.subModalKind = null;
      this._setPresentationPaused(false);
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
      this.subModalKind = null;
      this.els.modalBackdrop.classList.add('hidden');
      this._setPresentationPaused(false);
      const seq = ++this.sessionSeq;
      this._clearPendingTimers();
      this._finishSkillPresentation();
      this._hideActionCutin();
      this.hudEffects?.clear(true);
      this.engine.retire();
      await this._handleBattleFinished(seq);
      return true;
    }

    // =========================================================================
    // Battle Finish, Paid Continue (/magica/api/money/process), and Settlement
    // =========================================================================

    async _playBattleClear(seq, isArena) {
      const allies = this.engine.model.playerCamp.getLivingBodies();
      const speaker = allies.find((u) => u.uniqueId === this._lastAttackPlayerUid) ||
        allies.find((u) => u.leader) || allies[0];
      const field = this.stageMode === 'sd' && this.armatureRenderer;
      // QbScenePlayGame::onWin resets rapid mode for the pose and cut-in
      // only. The HUD and the player's next battle retain their selection.
      this.battleClock?.setRapidScale(1);
      this.rootEl.classList.add('is-battle-result');
      this.els.selectedQueue.classList.add('hidden');
      if (field) {
        field.moveCamera(258, 20, 1.5, .2, false);
        for (const unit of allies) {
          const avatar = field.getAvatar(unit.uniqueId);
          if (avatar?.asset.armature.movements.has('reaction')) {
            field.playClip(avatar.id, 'reaction', { loop: false });
          }
        }
        await this._sleep(1000);
        if (seq !== this.sessionSeq) return;
      }
      const base = isArena ? 'battle_a_win' : 'battle_clear';
      const duration = this._playHud('battle', base + '_in', { stay: base + '_stay' });
      this._playSeSafe(BATTLE_SE_BY_INDEX[58]);
      if (!duration) this._showBanner('BATTLE CLEAR!', 'victory-clear', 850);
      const message = this._t(speaker?.raw?.endMessage || '').replace(/@|\\n/g, '\n').trim();
      const portrait = duration && speaker && this._playHud('winner', 'action', {
        card: { ...this._cutinCard(speaker, true), message },
      });
      // The offline battle payload pairs a line with one specific voice.
      // Never reroll that number when presenting it or resuming a fight.
      if (portrait) {
        await this._sleep(2800);
        if (seq !== this.sessionSeq) return;
      }
      if (speaker) {
        const id = Number(speaker.raw?.endMessageId);
        if (id > 0) this._playUnitVoiceNumber(speaker, id);
        else if (!message) this._playUnitVoiceType(speaker, 2);
      }
      const typing = Array.from(message).length * 20;
      await this._sleep(portrait ? Math.max(duration - 2800, 1800 + typing) : duration || 850);
    }

    async _playGameOver(isArena) {
      this.battleClock?.setRapidScale(1);
      this.rootEl.classList.add('is-battle-result');
      this.els.selectedQueue.classList.add('hidden');
      if (isArena) this.hudEffects?.stop('charge');
      const duration = this._playHud('defeat', isArena ? 'arena_lose' : 'game_over');
      if (!duration) this._showBanner('GAME OVER', 'combo-CHARGE', 1100);
      this._playSeSafe(BATTLE_SE_BY_INDEX[59]);
      await this._sleep((duration || 700) + 650);
    }

    _restoreContinuedParty() {
      this.hudEffects?.stop('defeat');
      this.rootEl.classList.remove('is-playing-turn', 'is-battle-result');
      this.battleClock?.setRapidScale(this.speedLevel);
      this.isSettling = false;
      this._syncShadowsFromLiveModel();
      for (const unit of this.engine.model.playerCamp.getLivingBodies()) {
        const av = this.armatureRenderer?.getAvatar(unit.uniqueId);
        if (!av) continue;
        // The dead clip may have finished (and hidden the avatar) long
        // before the player replied. A new idle clip alone won't unhide it.
        av.dead = false;
        av.vanished = false;
        this._restoreAvatarIdle(unit.uniqueId);
        this.vfxPlayer?.playNamedVfx('ef_art2002', av.worldX, -av.worldY - 45, 'front', av.align);
      }
      this._persistStartSave();
      this._renderAll();
      this._playTurnCue();
    }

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

      this.isSettling = true;
      const canContinue = st.result === 'FAILED' && st.failedType === api.FailedType.GAMEOVER &&
        this.engine.model.continuable === true && this.mode === 'quest';
      if (canContinue) {
        await this._playGameOver(false);
        if (seq !== this.sessionSeq) return;
        const continued = await this._runPaidContinueFlow(seq);
        if (seq !== this.sessionSeq) return;
        if (continued) {
          this._restoreContinuedParty();
          if (this.autoEnabled) void this._runAutoLoop();
          return;
        }
      }

      // Final settlement. A declined continue already has the loss frame up.
      this.autoEnabled = false;
      const payload = this.engine.getResultPayload();
      const isRetire = payload.failedType === 'RETIRE';
      const isArena = Boolean(this.sessionMeta && this.sessionMeta.isArena);
      this.diagnostics.lastResult = payload.result;
      this.diagnostics.lastFailedType = payload.failedType || null;

      // A window close during the end animation must recover the result,
      // even before the offline result/send callback is dispatched.
      this._writeSendSave(payload);
      if (payload.result === 'SUCCESSFUL') {
        await this._playBattleClear(seq, isArena);
      } else if (isRetire || canContinue) {
        if (isRetire) this._showBanner('RETIRE', 'combo-CHARGE', 450);
        await this._sleep(260);
      } else {
        await this._playGameOver(isArena);
      }
      if (seq !== this.sessionSeq) return;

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

    _continueQuote(reply) {
      const body = reply?.body;
      const rows = Array.isArray(body?.userItemList) ? body.userItemList : [];
      const balance = (id) => {
        const item = rows.find((r) => r?.itemId === id && (!r.environmentId || r.environmentId === 'COMMON'));
        return Number.isSafeInteger(item?.quantity) && item.quantity >= 0 ? item.quantity : 0;
      };
      const paid = balance('MONEY');
      const free = balance('PRESENTED_MONEY');
      const valid = reply?.status === 200 && body?.resultCode === 'success' && Array.isArray(body.userItemList);
      // The current offline contract can only debit the common free balance.
      return { paid, free, valid, canAfford: valid && free >= CONTINUE_COST };
    }

    _continueBalances({ paid, free, canAfford }) {
      const tex = getUiTex();
      const cost = canAfford ? CONTINUE_COST : 0;
      const pair = (key, value, delta) => {
        const arrow = tex.uiSpriteUrl(delta ? 'arrow_pink.png' : 'arrow_gray.png');
        return `<span class="st-${key}"><span>${value}</span>` +
          `<img src="${arrow}" alt="变为" draggable="false" />` +
          `<span${delta ? ' class="changed"' : ''}>${value - delta}</span></span>`;
      };
      return '<div class="battle-continue-stone-bar">' +
        `<img src="${tex.uiSpriteUrl('magiastone_info.png')}" alt="" draggable="false" />` +
        pair('total', paid + free, cost) + pair('paid', paid, 0) + pair('free', free, cost) + '</div>';
    }

    async _runPaidContinueFlow(seq) {
      // Phase 1: Quote balance via raw form string "COMMAND_TYPE=1" (NOT JSON!)
      const quoteReply = dispatchOfflineSync('POST', '/magica/api/money/process', 'COMMAND_TYPE=1');
      const quote = this._continueQuote(quoteReply);
      const { canAfford } = quote;
      const note = canAfford
        ? '确定后将立即购买道具并消耗魔法石。<br/>魔法石优先消耗免费部分，确定后无法取消。'
        : quote.valid ? '免费魔法石不足，无法续关。' : '未能取得魔法石余额，无法续关。';
      const tex = getUiTex();
      this.continueModalOpen = true;
      this.diagnostics.continueModalOpen = true;

      const choice = await new Promise((resolve) => {
        this.els.modalBackdrop.innerHTML =
          '<div class="battle-modal-card battle-popup-official battle-continue-official" role="dialog" aria-modal="true" aria-labelledby="battleContinueTitle">' +
          '  <div class="battle-popup-header-title" id="battleContinueTitle">回到战斗确认</div>' +
          `  <div class="battle-continue-prompt">消耗${CONTINUE_COST}个魔法石，<br/>要全部回复魔法少女的HP吗？</div>` +
          `  <div class="battle-continue-note">${note}</div>` +
          this._continueBalances(quote) +
          '  <div class="battle-modal-actions">' +
          `    <button id="battleContinueGiveUpBtn" class="battle-pause-img-btn"><img src="${tex.uiSpriteUrl('qb_continue_03_01.png')}" alt="退出" draggable="false" /></button>` +
          `    <button id="battleContinueConfirmBtn" class="battle-pause-img-btn" ${canAfford ? '' : 'disabled'}><img src="${tex.uiSpriteUrl(canAfford ? 'qb_continue_02_01.png' : 'qb_continue_02_03.png')}" alt="回复" draggable="false" /></button>` +
          '  </div>' +
          '</div>';
        this.els.modalBackdrop.classList.remove('hidden');

        this.els.modalBackdrop.querySelector('#battleContinueGiveUpBtn').onclick = () => resolve(false);
        const confirmBtn = this.els.modalBackdrop.querySelector('#battleContinueConfirmBtn');
        if (confirmBtn && canAfford) {
          confirmBtn.onclick = () => resolve(true);
        }
      });

      if (seq !== this.sessionSeq) return false;
      this.continueModalOpen = false;
      this.diagnostics.continueModalOpen = false;
      this.els.modalBackdrop.classList.add('hidden');
      this.els.modalBackdrop.innerHTML = '';

      if (!choice) return false;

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
      if (seq !== this.sessionSeq) return false;
      this._emitGameCallback('nativeCallback', true, chargeBody);
      this.engine.applyPaidContinue();
      this._playSeSafe(BATTLE_SE_BY_INDEX[78]);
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
        chestCount: this.chestDropCount,
        chestRarity: this.chestRarity,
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
