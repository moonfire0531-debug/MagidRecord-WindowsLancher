/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Official Android Battle UI Sprite & Texture Helpers (`window.MagiaBattleUiTextures`).
 * Maps battle engine enums (DiscType, Align, Buff/Debuff/Condition, QuestType, SkillTarget)
 * to verified official Cocos2d plist frames served via `/_battle/api/ui-sprite` & `/_battle/api/skill-icon`.
 */
(function (root) {
  'use strict';

  function uiSpriteUrl(frameName) {
    return `/_battle/api/ui-sprite?frame=${encodeURIComponent(String(frameName || ''))}`;
  }

  function skillIconUrl(iconId) {
    const clean = String(iconId || '').replace(/\D/g, '');
    return `/_battle/api/skill-icon?id=${encodeURIComponent(clean || '0000')}`;
  }

  function tipsBgUrl(id) {
    const clean = String(id || '').replace(/\D/g, '');
    return clean ? `/_battle/api/tips-bg?id=${encodeURIComponent(clean)}` : '/_battle/api/tips-bg';
  }

  // Verified against `package/quest/quest_image0.plist` & `presentation_extra.json`
  const ALIGN_ICON_FRAME = {
    0: 'icon_void.png',
    1: 'icon_fire.png',
    2: 'icon_water.png',
    3: 'icon_green.png',
    4: 'icon_light.png',
    5: 'icon_dark.png',
  };

  const QUS_ATT_FRAME = {
    0: 'qus_att_void.png',
    1: 'qus_att_fire.png',
    2: 'qus_att_water.png',
    3: 'qus_att_timber.png',
    4: 'qus_att_light.png',
    5: 'qus_att_dark.png',
  };

  function alignIconUrl(align) {
    return uiSpriteUrl(ALIGN_ICON_FRAME[Number(align)] || 'icon_void.png');
  }

  function qusAttUrl(align) {
    return uiSpriteUrl(QUS_ATT_FRAME[Number(align)] || 'qus_att_void.png');
  }

  // Verified against `package/quest/iconStatus.png` (192 frames: 1000..1095)
  const BUFF_STATUS_ICON_ID = {
    1: 1001, // ATK UP
    2: 1002, // DEF UP
    3: 1003, // DAMAGE UP
    4: 1006, // ACCELE UP
    5: 1008, // BLAST UP
    6: 1007, // CHARGE UP
    7: 1004, // MAGIA UP
    8: 1005, // RESIST UP
    9: 1009, // MP GAIN UP
    10: 1064, // CHARGE DISC DMG UP
    11: 1066, // MP100+ GAIN UP
    12: 1070, // DOPPEL UP
    21: 1083, // FIRE ATK UP
    22: 1084, // DARK ATK UP
    23: 1085, // LIGHT ATK UP
    24: 1086, // WATER ATK UP
    25: 1087, // TIMBER ATK UP
  };

  const DEBUFF_STATUS_ICON_ID = {
    1: 1010, // ATK DOWN
    2: 1011, // DEF DOWN
    3: 1012, // DAMAGE DOWN
    4: 1015, // ACCELE DOWN
    5: 1017, // BLAST DOWN
    6: 1016, // CHARGE DOWN
    7: 1013, // MAGIA DOWN
    8: 1014, // RESIST DOWN
    9: 1018, // MP GAIN DOWN
    10: 1065, // CHARGE DMG DOWN
    13: 1072, // BLAST VULN
    14: 1073, // CHARGE VULN
    15: 1076, // WATER VULN
    16: 1093, // FIRE VULN
    17: 1088, // TIMBER VULN
    18: 1078, // LIGHT VULN
    19: 1080, // DARK VULN
    20: 1076, // VOID VULN
    26: 1095, // ADDITIONAL DAMAGE
  };

  const CONDITION_STATUS_ICON_ID = {
    // Bad conditions (purple)
    CHARM: 1019,
    STUN: 1020,
    RESTRAINT: 1021,
    POISON: 1022,
    BURN: 1023,
    CURSE: 1024,
    FOG: 1025,
    DARKNESS: 1026,
    BLINDNESS: 1027,
    BAN_SKILL: 1028,
    SKILL_SEAL: 1028,
    BAN_MAGIA: 1029,
    MAGIA_SEAL: 1029,
    INVALID_HEAL_HP: 1030,
    INVALID_HEAL_MP: 1031,
    DAMAGE_UP_BAD_NUM: 1089,
    // Good conditions (gold/green)
    CRITICAL: 1032,
    DAMAGE_UP: 1033,
    DAMAGE_DOWN: 1034,
    AVOID: 1035,
    AUTO_HEAL: 1037,
    SKILL_QUICK: 1038,
    SKILL_QUICK_WEAKED: 1038,
    DEFENSE_IGNORED: 1039,
    COUNTER: 1040,
    PURSUE: 1041,
    LINKED_MAGIA: 1043,
    GUTS: 1044,
    PROVOKE: 1045,
    PROTECT: 1046,
    DAMAGE_UP_BAD: 1047,
    SURVIVE: 1048,
    C_COMBO_PLUS: 1067,
    MP_PLUS_BLAST: 1075,
    MP_PLUS_DAMAGED: 1077,
    IMITATE_ATTRIBUTE: 1079,
    NO_COST_CHARGE: 1082,
    BARRIER: 1090,
    REFLECT_DEBUFF: 1094,
  };

  // QbArtBehaviorIgnore has its own icons. An immunity must never look
  // like the condition it prevents, e.g. Ignore Critical and Critical.
  const IGNORE_STATUS_ICON_ID = {
    DAMAGE_DOWN: 1050, CRITICAL: 1062, AVOID: 1036, COUNTER: 1042,
    PROVOKE: 1069, DEBUFF: 1068, CONDITION_BAD: 1081,
  };

  function resolveStatusIconId(b) {
    if (!b) return 0;
    const name = b.condition?.name;
    if (b.rawCode === 'IGNORE') return IGNORE_STATUS_ICON_ID[name] || 0;
    if (b.rawCode === 'ENCHANT') return 0;
    if (b.rawCode === 'BUFF_DYING') return ({ 1: 1091, 2: 1092 })[b.buffObject] || 0;
    if (name && name !== 'NONE') {
      if (name === 'AUTO_HEAL' && b.param === 1) return 1049;
      if (name.startsWith('DAMAGE_DOWN_') && b.condition.id >= 19 && b.condition.id <= 29) {
        return 1032 + b.condition.id;
      }
      return CONDITION_STATUS_ICON_ID[name] || 0;
    }
    if (b.buffObject > 0) return BUFF_STATUS_ICON_ID[b.buffObject] || 0;
    if (b.debuffObject > 0) return DEBUFF_STATUS_ICON_ID[b.debuffObject] || 0;
    return 0;
  }

  // QbUtility::correctStatusIcon groups the net buff table (including
  // passives), positive effects and ailments into independent rotating slots.
  function statusIconGroups(snap) {
    const stats = new Set(), good = new Set(), bad = new Set();
    const bonuses = snap.dyingBuffs || {};
    for (let i = 1; i <= 26; i++) {
      const value = (snap.buffs?.[i] || 0) - (bonuses[i] || 0);
      const id = value > 0 ? BUFF_STATUS_ICON_ID[i] : value < 0 ? DEBUFF_STATUS_ICON_ID[i] : 0;
      if (id) stats.add(id);
    }
    if (bonuses[1]) stats.add(1091);
    if (bonuses[2]) stats.add(1092);
    for (const effect of snap.statusEffects || []) {
      if (effect.buffObject || effect.debuffObject) continue;
      const id = resolveStatusIconId(effect);
      if (id) (effect.rawCode === 'CONDITION_BAD' ? bad : good).add(id);
    }
    if (snap.barrierHp > 0) good.add(1090);
    return [[...stats], [...good], [...bad]];
  }

  function statusIconUrl(iconId, large) {
    const id = Number(iconId) || 1000;
    const clamped = id >= 1000 && id <= 1095 ? id : 1000;
    return uiSpriteUrl(large ? `icon_status_l_${clamped}.png` : `icon_status_${clamped}.png`);
  }

  /**
   * Maps DiscType to official Android circular disc textures:
   * - `baseFrame`: faceted circle with lower-left attribute socket (`ui_command_11..14.png`)
   * - `txFrame`: glowing official typography + directional arrows (`ui_command_tx_01..08.png`)
   * - `qusFrame`: compact disc badge for Unit Detail screen (`qus_command_*.png`)
   */
  function getDiscTextureSpec(discType, DT) {
    const dt = DT || {};
    if (discType === dt.ACCELE || discType === dt.MPUP || discType === 6) {
      return {
        kind: 'accele',
        cls: 'type-accele',
        label: 'Accele',
        dir: 'MP+',
        color: '#45a8ff',
        baseFrame: 'ui_command_13.png',
        txFrame: 'ui_command_tx_03.png',
        qusFrame: 'qus_command_accele.png',
      };
    }
    if (discType === dt.CHARGE || discType === 7) {
      return {
        kind: 'charge',
        cls: 'type-charge',
        label: 'Charge',
        dir: '⚡+1',
        color: '#ff9638',
        baseFrame: 'ui_command_14.png',
        txFrame: 'ui_command_tx_04.png',
        qusFrame: 'qus_command_charge.png',
      };
    }
    if (discType === dt.BLAST_HORIZONTAL || discType === dt.RANGE_H || discType === 2) {
      return {
        kind: 'blast_h',
        cls: 'type-blast',
        label: 'Blast',
        dir: '↔ 横',
        color: '#ff5d96',
        baseFrame: 'ui_command_11.png',
        txFrame: 'ui_command_tx_01.png',
        qusFrame: 'qus_command_blast_h.png',
      };
    }
    if (discType === dt.BLAST_VERTICAL || discType === dt.RANGE_V || discType === 3) {
      return {
        kind: 'blast_v',
        cls: 'type-blast',
        label: 'Blast',
        dir: '↕ 纵',
        color: '#ff5d96',
        baseFrame: 'ui_command_12.png',
        txFrame: 'ui_command_tx_02.png',
        qusFrame: 'qus_command_blast_v.png',
      };
    }
    if (discType === dt.BLAST_SLASH || discType === dt.RANGE_S || discType === 4) {
      return {
        kind: 'blast_s',
        cls: 'type-blast',
        label: 'Blast',
        dir: '⤢ 斜',
        color: '#ff5d96',
        baseFrame: 'ui_command_11.png',
        txFrame: 'ui_command_tx_08.png',
        qusFrame: 'qus_command_blast_s.png',
      };
    }
    if (discType === dt.BLAST_BACKSLASH || discType === dt.RANGE_B || discType === 5) {
      return {
        kind: 'blast_b',
        cls: 'type-blast',
        label: 'Blast',
        dir: '⤡ 反斜',
        color: '#ff5d96',
        baseFrame: 'ui_command_12.png',
        txFrame: 'ui_command_tx_07.png',
        qusFrame: 'qus_command_blast_b.png',
      };
    }
    return {
      kind: 'blast_h',
      cls: 'type-blast',
      label: 'Blast',
      dir: '•',
      color: '#ff5d96',
      baseFrame: 'ui_command_11.png',
      txFrame: 'ui_command_tx_01.png',
      qusFrame: 'qus_command_blast_h.png',
    };
  }

  /**
   * Maps quest type strings to official `qb_menu_top_01..06.png` circular quest emblems:
   * 01=Chara Story, 02=Event Quest, 03=Another Story, 04=Main Story, 05=Event Mirrors, 06=Costume Story
   */
  function questEmblemFrame(questType, isArena) {
    const qt = String(questType || '').toUpperCase();
    if (isArena || qt.includes('ARENA')) return 'qb_menu_top_05.png';
    if (qt.includes('COSTUME')) return 'qb_menu_top_06.png';
    if (qt.includes('CHARA') || qt.includes('DOPPEL')) return 'qb_menu_top_01.png';
    if (qt.includes('SUB') || qt.includes('ANOTHER')) return 'qb_menu_top_03.png';
    if (qt.includes('MAIN')) return 'qb_menu_top_04.png';
    return 'qb_menu_top_02.png';
  }

  /**
   * Renders an integer as official sprite digits (`mp_nm00..09`, `ui_skill_nm00..09`,
   * `da_nm00..09`, `da_b_nm00..09`, `kai_nm00..09`, `da_mp_nm00..09`, `qb_charge_nm00..09`).
   */
  function renderSpriteDigitsHtml(value, prefix, heightPx, extraCls) {
    const str = String(Math.max(0, Math.round(Number(value) || 0)));
    const h = Math.max(8, Number(heightPx) || 18);
    let html = `<span class="battle-sprite-digits ${extraCls || ''}" style="height:${h}px">`;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch < '0' || ch > '9') continue;
      const frame = `${prefix}0${ch}.png`;
      html += `<img class="battle-sprite-digit" src="${uiSpriteUrl(frame)}" style="height:${h}px" alt="${ch}" draggable="false" />`;
    }
    html += '</span>';
    return html;
  }

  /**
   * Renders a crisp 3x3 target range mini-grid icon matching Android Magia/Doppel discs & Unit Detail.
   */
  function renderTargetRangeGridHtml(targetStr, sizePx) {
    const t = String(targetStr || '').toUpperCase();
    // 9 cells indexed 0..8 (row-major 3x3)
    let lit = [1, 1, 1, 1, 1, 1, 1, 1, 1]; // default ALL
    if (t === 'ONE' || t === 'SELF' || t === 'DYING' || t === 'TARGET') {
      lit = [0, 0, 0, 0, 1, 0, 0, 0, 0];
    } else if (t === 'HORIZONTAL' || t === 'RANGE_H') {
      lit = [0, 0, 0, 1, 1, 1, 0, 0, 0];
    } else if (t === 'VERTICAL' || t === 'RANGE_V') {
      lit = [0, 1, 0, 0, 1, 0, 0, 1, 0];
    } else if (t === 'CROSS' || t === 'CONNECT') {
      lit = [0, 1, 0, 1, 1, 1, 0, 1, 0];
    } else if (t === 'X' || t.startsWith('RANDOM')) {
      lit = [1, 0, 1, 0, 1, 0, 1, 0, 1];
    }
    const sz = Math.max(18, Number(sizePx) || 24);
    const cells = lit
      .map((on) => `<span class="battle-range-dot ${on ? 'on' : ''}"></span>`)
      .join('');
    return `<span class="battle-range-grid" style="width:${sz}px;height:${sz}px">${cells}</span>`;
  }

  root.MagiaBattleUiTextures = {
    uiSpriteUrl,
    skillIconUrl,
    tipsBgUrl,
    alignIconUrl,
    qusAttUrl,
    statusIconUrl,
    resolveStatusIconId,
    statusIconGroups,
    getDiscTextureSpec,
    questEmblemFrame,
    renderSpriteDigitsHtml,
    renderTargetRangeGridHtml,
  };
})(window);
