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

  // The floating captions in quest_v2/ef_art* are separate from iconStatus.
  // Some conditions share an icon but use different captions and arrows.
  const ART_BUFF = {
    1: 1100, 2: 1101, 3: 1102, 4: 1105, 5: 1107, 6: 1106, 7: 1103, 8: 1104,
    9: 1108, 10: 1109, 11: 1110, 12: 1111,
    21: 1119, 22: 1120, 23: 1121, 24: 1122, 25: 1123,
  };
  const ART_DEBUFF = {
    1: 1200, 2: 1201, 3: 1202, 4: 1205, 5: 1207, 6: 1206, 7: 1203, 8: 1204,
    9: 1208, 10: 1209, 13: 1211, 14: 1213, 15: 1214, 16: 1218, 17: 1217,
    18: 1215, 19: 1216, 26: 1220,
  };
  const ART_CONDITION = {
    DAMAGE_UP: 1102, DAMAGE_DOWN: 1300, CRITICAL: 1301, COUNTER: 1302, PURSUE: 1303,
    AVOID: 1304, DEFENSE_IGNORED: 1307, SKILL_QUICK: 1308, SKILL_QUICK_WEAKED: 1308,
    AUTO_HEAL: 1309, GUTS: 1310, PROVOKE: 1311, CHARM: 1312, STUN: 1313,
    RESTRAINT: 1314, POISON: 1315, BURN: 1316, CURSE: 1317, FOG: 1318,
    DARKNESS: 1319, BLINDNESS: 1320, BAN_SKILL: 1321, BAN_MAGIA: 1322, PROTECT: 1323,
    DAMAGE_UP_BAD: 1324, SURVIVE: 1325, INVALID_HEAL_HP: 1327, INVALID_HEAL_MP: 1328,
    C_COMBO_PLUS: 1336, MP_PLUS_BLAST: 1339, IMITATE_ATTRIBUTE: 1340,
    NO_COST_CHARGE: 1342, BARRIER: 1345, REFLECT_DEBUFF: 1346,
  };
  const ART_IGNORE = {
    AVOID: 1305, COUNTER: 1306, DAMAGE_DOWN: 1329, CRITICAL: 1335,
    DEBUFF: 1337, PROVOKE: 1338, CONDITION_BAD: 1341,
  };

  function artCaptionId(effect) {
    const name = effect.condition?.name;
    if (effect.rawCode === 'IGNORE') return ART_IGNORE[name] || 0;
    if (effect.rawCode === 'BUFF_DYING') return ({ 1: 1125, 2: 1126 })[effect.buffObject] || 0;
    if (effect.buffObject) return ART_BUFF[effect.buffObject] || 0;
    if (effect.debuffObject) return ART_DEBUFF[effect.debuffObject] || 0;
    if (name === 'AUTO_HEAL' && effect.param === 1) return 1326;
    return ART_CONDITION[name] || 0;
  }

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

  // Stable language keys from engine_i18n.tsv. The large status cards
  // describe individual effects, even if their small HUD icons overlap.
  const STATUS_DETAIL_TEXT = {
    1001: ['攻撃力Up'],
    1002: ['防御力Up'],
    1003: ['伤害提升'],
    1004: ['マギアUp', 'マギアによるダメージが上昇'],
    1005: ['状態異常耐性Up', '悪い状態にかかる確率が減少'],
    1006: ['アクセルUp', 'アクセルディスク使用時のマギアゲージ獲得量が上昇'],
    1007: ['チャージUp', 'チャージを消費した際のダメージが上昇'],
    1008: ['ブラストUp', 'ブラストディスクのダメージが上昇'],
    1009: ['MPブーストUp'],
    1010: ['攻撃力Down', '攻撃力が減少'],
    1011: ['防御力Down', '防御力が減少'],
    1012: ['与えるダメージを減少'],
    1013: ['マギアDown', 'マギアによるダメージが減少'],
    1014: ['状態異常耐性Down', '悪い状態にかかる確率が上昇'],
    1015: ['アクセルDown', 'アクセルディスク使用時のマギアゲージ獲得量が減少'],
    1016: ['チャージDown', 'チャージを消費した際のダメージが減少'],
    1017: ['ブラストDown', 'ブラストディスクのダメージが減少'],
    1018: ['MPゲージダウン'],
    1019: ['魅惑', '行動不能'],
    1020: ['スタン', '行動不能＋弱点属性からのダメージが上昇'],
    1021: ['拘束', '行動不能＋弱点属性からのダメージが上昇＋HP回復不能'],
    1022: ['中毒', '毎ターンダメージ'],
    1023: ['やけど', '毎ターンダメージ＋弱点属性からのダメージが上昇'],
    1024: ['呪い', '毎ターンダメージ＋弱点からのダメージが上昇＋HP回復不能'],
    1025: ['雾', '確率で攻撃が失敗'],
    1026: ['黑暗', '確率で攻撃が失敗＋弱点属性からのダメージが上昇'],
    1027: ['幻惑', '確率で攻撃が失敗＋弱点属性からのダメージが上昇＋HP回復不能'],
    1028: ['スキル不可', 'スキルが使用不能'],
    1029: ['マギア不可', 'マギアが使用不能'],
    1030: ['HP回復禁止', '无法回复HP'],
    1031: ['MP回復禁止', 'MP回復不能'],
    1032: ['クリティカル', '確率で与えるダメージが大きく上昇'],
    1033: ['伤害提升'],
    1034: ['伤害削减', '受けるダメージが減少'],
    1035: ['回避', '確率で攻撃を回避'],
    1036: ['回避無効', '攻撃対象の回避を無効化'],
    1037: ['HP自動回復', '毎ターンHP回復'],
    1038: ['スキルクイック', 'スキルの発動待ちターンが減少'],
    1039: ['防御無視', '確率で攻撃対象の防御力を無視して攻撃'],
    1040: ['カウンター', '確率で敵の攻撃後に反撃'],
    1041: ['追击', '確率で味方の攻撃後に攻撃'],
    1042: ['カウンター無効', '攻撃対象のカウンターを無効化'],
    1043: ['HP連動マギアアップ', '残HPが低いほどマギアのダメージが上昇'],
    1044: ['耐える', '致死ダメージを受けてもHP1で生存'],
    1045: ['挑衅', '敵の攻撃時、ターゲットを自分に変更'],
    1046: ['かばう', '仲間の代わりに攻撃を受ける'],
    1047: ['状態異常ダメージアップ', '攻撃対象が悪い状態時に与えるダメージが上昇'],
    1048: ['サヴァイヴ', '致死ダメージを受けても1ターン生存、次ターンにHP回復'],
    1049: ['MP自動回復', '毎ターンMP回復'],
    1050: ['ダメージカット無視', '攻撃対象のダメージカットを無効化'],
    1051: ['Acceleダメージカット', 'Acceleによるダメージが減少'],
    1052: ['Blastダメージカット', 'Blastによるダメージが減少'],
    1053: ['Chargeダメージカット', 'Chargeによるダメージが減少'],
    1054: ['Charge後ダメージカット', 'チャージ後のみダメージを減少'],
    1055: ['マギアダメージカット', 'Magia攻击造成的伤害减少'],
    1056: ['火属性ダメージカット ', '火属性からのダメージが減少'],
    1057: ['水属性ダメージカット', '水属性からのダメージが減少'],
    1058: ['木属性ダメージカット', '木属性からのダメージが減少'],
    1059: ['光属性ダメージカット', '光属性からのダメージが減少'],
    1060: ['闇属性ダメージカット', '闇属性からのダメージが減少'],
    1061: ['無属性ダメージカット', '無属性からのダメージが減少'],
    1062: ['クリティカル無効', '受けたクリティカルを1回無効にする'],
    1063: ['対魔女ダメージアップ', '魔女へのダメージが上昇'],
    1064: ['CディスクダメージUp', 'チャージディスクのダメージが上昇'],
    1065: ['CディスクダメージDown', 'チャージディスクのダメージが減少'],
    1066: ['MP100以上の際にMPゲージアップ'],
    1067: ['チャージコンボプラス', 'チャージコンボ時のコンボ数UP'],
    1068: ['デバフ無効', '1回デバフを無効化する'],
    1069: ['挑発無視', '敵陣の挑発を無視する'],
    1070: ['ドッペルUp', 'ドッペルによるダメージが上昇'],
    1071: ['弱体[アクセル]', 'アクセルディスクによる被ダメージが上昇'],
    1072: ['弱体[ブラスト]', 'ブラストディスクによる被ダメージが上昇'],
    1073: ['弱体[チャージ]', 'チャージを消費した攻撃による被ダメージが上昇'],
    1074: ['弱体[チャージＤ]', 'チャージディスクによる被ダメージが上昇'],
    1075: ['ブラスト時MPゲージUp', 'ブラストディスクでの攻撃時にMPゲージUp'],
    1076: ['水属性耐性Down', '水属性攻撃による被ダメージが上昇'],
    1077: ['被攻撃時MPゲージUp', '通常攻撃を受けた時にMPゲージUp'],
    1078: ['光属性耐性Down', '光属性攻撃による被ダメージが上昇'],
    1079: ['ヴァリアブル', '敵の属性を問わず、自身の攻撃を属性有利として扱う'],
    1080: ['闇属性耐性Down', '闇属性攻撃による被ダメージが上昇'],
    1081: ['状態異常無効', '受けた状態異常を1回無効にする'],
    1082: ['Charge消費なし', '自身の攻撃時、確率でチャージを消費せずに攻撃を行う'],
    1083: ['火属性攻撃力UP', '火属性の攻撃力が上昇'],
    1084: ['闇属性攻撃力UP', '闇属性の攻撃力が上昇'],
    1085: ['光属性攻撃力UP', '光属性の攻撃力が上昇'],
    1086: ['水属性攻撃力UP', '水属性の攻撃力が上昇'],
    1087: ['木属性攻撃力UP', '木属性の攻撃力が上昇'],
    1088: ['木属性耐性Down', '木属性攻撃による被ダメージが上昇'],
    1089: ['受到伤害提升', '状態異常の種類数に応じて被ダメージが上昇'],
    1090: ['バリア', '敵からのダメージを '],
    1091: ['瀕死時攻撃力UP', '瀕死時に攻撃力が上昇'],
    1092: ['瀕死時防御力UP', '瀕死時に防御力が上昇'],
    1093: ['火属性耐性Down', '火属性攻撃による被ダメージが上昇'],
    1094: ['デバフ反射', 'デバフを反射します'],
    1095: ['被ダメージ上昇', '敵から受けるダメージが '],
  };

  function statusDetails(snap, translate) {
    const rows = [];
    for (const effect of snap.statusEffects || []) {
      const id = resolveStatusIconId(effect);
      const words = STATUS_DETAIL_TEXT[id];
      if (!words) continue;
      const name = translate(words[0]);
      let description = words[1] ? translate(words[1]) : name;
      if (id === 1090) description += snap.barrierHp + translate('だけ無効化する');
      if (id === 1094 && effect.useCount > 0) description += translate('（あと') + effect.useCount + '）';
      if (id === 1095) description += effect.effect;
      const duration = effect.turnsLeft == null
        ? translate('残ターン ∞')
        : translate('残ターン') + ' ' + effect.turnsLeft;
      rows.push({ id, name, description, duration });
    }
    return rows;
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
    statusDetails,
    resolveStatusIconId,
    artCaptionId,
    statusIconGroups,
    getDiscTextureSpec,
    questEmblemFrame,
    renderSpriteDigitsHtml,
    renderTargetRangeGridHtml,
  };
})(window);
