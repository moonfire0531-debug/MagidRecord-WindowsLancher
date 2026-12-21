/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Complete WebView middleware pipeline migrated from Android CNOfflineFiles.java (v1.8.2).
 * Order of transforms strictly mirrors CNOfflineFiles.intercept() lines 279-539.
 */
import { sha256Hex } from '../hash';
import { applyAccomplishOriginal } from './accomplish-original';
import { applyActivitySimulationTemplates, handlesActivitySimulationTemplates } from './activity-simulation';
import { applyAmbientClockHome, applyAmbientClockPatrol } from './ambient-clock';
import {
  applyResilientBannerScript,
  applyTutorialTitleLocalization,
  type TextLocalizationMapping,
} from './announcements';
import { applyCharaResultCompat, handlesCharaResultCompat } from './chara-result-compat';
import { applyGachaSimulationTemplates, handlesGachaSimulationTemplates } from './gacha-simulation';
import { applyGalleryCaptionMarkup } from './gallery-caption-markup';
import { applyInGameDataGuard, handlesInGameDataGuard } from './in-game-data-guard';
import { applyLocalFriendUi, handlesLocalFriendUi } from './local-friend-ui';
import { applyMemoriaImages, handlesMemoriaImages } from './memoria-images';
import {
  applyRaid1129HeldStart,
  applyRaid1129SelectionText,
  applyRaid1129SingleRaidTop,
} from './raid-1129-opening';
import {
  applyRemainingDisplayTransform,
  handlesRemainingDisplay,
  isKnownTruncatedImage,
  repairArrowImage,
} from './remaining-display';
import { applySoloPartyView, handlesSoloPartyView } from './solo-party-view';
import {
  archivePanelCompat,
  arenaMissionResultScript,
  arenaMissionStageScript,
  backboneCommonCompat,
  dailyTowerShopLink,
  deckFormationScript,
  feedbackRepairScript,
  formationQuestScript,
  gachaProbabilityScript,
  gachaResultScript,
  gachaTopScript,
  gachaTopStyle,
  groupBattle,
  handlesFeedbackRepair,
  handlesGroupBattle,
  handlesLostRecordBranch,
  handlesManualModeTime,
  helpLicenses,
  limitedMissionJumpScript,
  limitedMissionMemoriaScript,
  lostRecordBranch,
  mainQuestPage,
  manualModeTimeScript,
  materialQuestEntry,
  museumPeriodHelpScript,
  myPageScript,
  profileLifecycleAndWarmScript,
  puellaHistoriaLastBattleModelScript,
  questResultScript,
  questResultTemplate,
  recoveryFormationScript,
  recoveryTopScript,
  scene0QuestList,
  scene0TopScript,
  sumoMainScript,
  supportSelectHtml,
  supportSelectScriptFull,
  towerTopScript,
  trainingQuestRouteScript,
  tutorialCharaListScript,
  witchMapScript,
} from './template-compat';

export interface PipelineContext {
  readonly textLocalization: TextLocalizationMapping;
  readonly loadCanonicalArrow: () => Buffer | null;
}

export interface PipelineOutcome {
  readonly status: 200 | 404 | 503;
  readonly body: Buffer;
  readonly patched: boolean;
  readonly appliedPatches: string[];
  readonly errorCode?: string;
}

const ARCHIVE_UNLOCK_SOURCE_SIZE = 32393;
const ARCHIVE_UNLOCK_SOURCE_HASH =
  '6d568a4ceb09d599062d0938a18c4f875c256ef17f8ef97e3fae52f373e8d323';
const ARCHIVE_UNLOCK_RESULT_HASH =
  '906f1d3026bbc2aca5cb70809ab264b21521efdffac589bfcfe632678ed0ddfb';

/**
 * Migrated from CNOfflineFiles.archiveUnlockLabels() (v1.8.2).
 * Fixes StoryCollection.js past-tense unlock popup titles and duplicate missing-fragment line.
 */
export function archiveUnlockLabels(original: Buffer): Buffer {
  if (original.length !== ARCHIVE_UNLOCK_SOURCE_SIZE) return original;
  if (sha256Hex(original) !== ARCHIVE_UNLOCK_SOURCE_HASH) return original;
  let script = original.toString('utf8');
  script = script.split('title:"剧情已解锁",content:"将消耗').join('title:"解锁剧情",content:"将消耗');
  script = script.split('title:"剧情已解锁",content:f,itemNum:u').join('title:"剧情未解锁",content:f,itemNum:u');
  script = script
    .split("l&&(f+=\"还缺少<span class='c_pink'>1</span>个<span class='c_pink'>\"+A+\"\\x3c/span\\x3e.\"),h=null")
    .join('h=null');
  const result = Buffer.from(script, 'utf8');
  return sha256Hex(result) === ARCHIVE_UNLOCK_RESULT_HASH ? result : original;
}

const EXACT_PIPELINE_PATHS = new Set<string>([
  'resource/image_web/page/quest/secondPartLast/efe_change02.png',
  'resource/image_web/announce/announce_event_11985.png',
  'js/collection/StoryCollection.js',
  'js/view/user/MyProfilePopup.js',
  'js/_common/ajaxControl.js',
  'js/event/arenaMission/EventArenaMissionResult.js',
  'js/event/arenaMission/EventArenaMissionStage.js',
  'js/event/singleraid/RetainedSelectionEntry.js',
  'template/event/dailytower/EventDailyTowerTop.html',
  'template/event/singleraid/EventSingleRaidSelect.html',
  'js/event/singleraid/EventSingleRaidTop.js',
  'js/view/user/BannerView.js',
  'js/view/system/AnnounceView.js',
  'js/view/tutorial/TutorialPopupView.js',
  'js/event/training/EventTrainingTop.js',
  'js/formation/FormationQuest.js',
  'template/etc/Help.html',
  'template/quest/QuestResult.html',
  'template/quest/SupportSelect.html',
  'css/quest/QuestBattleSelect.css',
  'js/event/accomplish/EventAccomplishTop.js',
  'js/regularEvent/accomplish/RegularEventAccomplishTop.js',
  'js/event/tower/EventTowerTop.js',
  'js/view/quest/MainQuestView.js',
  'js/view/quest/QuestListPartsView.js',
  'js/quest/scene0/Top.js',
  'template/quest/scene0/QuestList.html',
  'js/campaign/sumo/CampaignSumoMain.js',
  'js/campaign/sumo/CampaignSumoCharaSelect.js',
  'js/_common/backboneCommon.js',
  'js/view/chara/CharaListView.js',
  'js/util/CardUtil.js',
  'js/view/mission/MissionTopView.js',
  'js/view/mission/MissionTopListView.js',
  'js/top/TopPage.js',
  'js/user/MyPage.js',
  'js/patrol/PatrolTop.js',
  'js/formation/DeckFormation.js',
  'js/formation/DeckFormationUtil.js',
  'js/quest/SupportSelect.js',
  'js/view/quest/QuestResultView.js',
  'js/event/EventWitch/Model.js',
  'js/quest/puellaHistoria/lastBattle/Model.js',
  'js/view/gacha/GachaTopView2.js',
  'css/gacha/GachaTop.css',
  'js/gacha/GachaProbability.js',
  'js/gacha/GachaResult.js',
]);

/** Fast pre-check so 85k+ static binary images bypass SHA-256 transform caching entirely. */
export function mightTransformPath(relPath: string): boolean {
  return (
    EXACT_PIPELINE_PATHS.has(relPath) ||
    handlesFeedbackRepair(relPath) ||
    handlesActivitySimulationTemplates(relPath) ||
    handlesGachaSimulationTemplates(relPath) ||
    handlesLostRecordBranch(relPath) ||
    handlesManualModeTime(relPath) ||
    handlesGroupBattle(relPath) ||
    handlesSoloPartyView(relPath) ||
    handlesLocalFriendUi(relPath) ||
    handlesCharaResultCompat(relPath) ||
    handlesMemoriaImages(relPath) ||
    handlesRemainingDisplay(relPath) ||
    handlesInGameDataGuard(relPath)
  );
}

export function runWebMiddlewarePipeline(
  relPath: string,
  sourceBytes: Buffer,
  ctx: PipelineContext
): PipelineOutcome {
  let bytes = sourceBytes;
  const appliedPatches: string[] = [];

  const applyText = (name: string, fn: (s: string) => string): void => {
    const before = bytes.toString('utf8');
    const after = fn(before);
    if (after !== before) {
      bytes = Buffer.from(after, 'utf8');
      appliedPatches.push(name);
    }
  };

  const applyBin = (name: string, fn: (b: Buffer) => Buffer): void => {
    const after = fn(bytes);
    if (after !== bytes && !after.equals(bytes)) {
      bytes = after;
      appliedPatches.push(name);
    }
  };

  // 1. Corrupt arrow repair & known truncated image rejection (CNOfflineRemainingDisplay)
  if (relPath === 'resource/image_web/page/quest/secondPartLast/efe_change02.png') {
    applyBin('remaining-display:arrow', (b) => repairArrowImage(relPath, b, ctx.loadCanonicalArrow));
  }
  if (isKnownTruncatedImage(relPath, bytes)) {
    return {
      status: 404,
      body: Buffer.from('{"resultCode":"error","errorCode":"offline_known_truncated_image"}', 'utf8'),
      patched: true,
      appliedPatches: ['remaining-display:truncated-reject'],
      errorCode: 'offline_known_truncated_image',
    };
  }

  // 1b. StoryCollection archive unlock labels (v1.8.2 CNOfflineFiles.archiveUnlockLabels)
  if (relPath === 'js/collection/StoryCollection.js') {
    applyBin('story-collection:archive-unlock-labels', archiveUnlockLabels);
  }

  // 2. Feedback repair
  if (handlesFeedbackRepair(relPath)) {
    applyText('template-compat:feedback', (s) => feedbackRepairScript(relPath, s));
  }

  // 3. Profile lifecycle + warm page projection + Raid 1129 held start
  if (relPath === 'js/view/user/MyProfilePopup.js' || relPath === 'js/_common/ajaxControl.js') {
    applyText('template-compat:profile-warm', (s) => profileLifecycleAndWarmScript(relPath, s));
  }
  if (relPath === 'js/_common/ajaxControl.js') {
    applyText('raid-1129:held-start', applyRaid1129HeldStart);
  }

  // 4. Arena Mission 1006
  if (relPath === 'js/event/arenaMission/EventArenaMissionResult.js') {
    applyText('template-compat:arena-mission-result', arenaMissionResultScript);
  }
  if (relPath === 'js/event/arenaMission/EventArenaMissionStage.js') {
    applyText('template-compat:arena-mission-stage', arenaMissionStageScript);
  }

  // 5. Activity simulation byte-offset templates (61 rules / 23 paths)
  if (handlesActivitySimulationTemplates(relPath)) {
    const res = applyActivitySimulationTemplates(relPath, bytes);
    if (res.status === 'APPLIED') {
      bytes = res.bytes;
      appliedPatches.push('activity-simulation');
    }
  }

  // 6. 1.7.6/1.7.7 Retired module stub & daily tower shop link
  if (relPath === 'js/event/singleraid/RetainedSelectionEntry.js') {
    applyBin('template-compat:archive-panel', archivePanelCompat);
  }
  if (relPath === 'template/event/dailytower/EventDailyTowerTop.html') {
    applyText('template-compat:daily-tower-shop', dailyTowerShopLink);
  }

  // 7. Gacha simulation templates
  if (handlesGachaSimulationTemplates(relPath)) {
    applyText('gacha-simulation', (s) => applyGachaSimulationTemplates(relPath, s));
  }

  // 8. Raid 1129 selection text & single raid top (v1.8.2 CNRaid1129Opening)
  if (relPath === 'template/event/singleraid/EventSingleRaidSelect.html') {
    applyBin('raid-1129:selection-text', applyRaid1129SelectionText);
  }
  if (relPath === 'js/event/singleraid/EventSingleRaidTop.js') {
    applyBin('raid-1129:single-raid-top', applyRaid1129SingleRaidTop);
  }

  // 9. Resilient banners & tutorial title localization
  if (relPath === 'js/view/user/BannerView.js' || relPath === 'js/view/system/AnnounceView.js') {
    applyText('announcements:resilient-banners', (s) => applyResilientBannerScript(relPath, s));
  }
  if (relPath === 'js/view/tutorial/TutorialPopupView.js') {
    applyText('text-localization:tutorial-title', (s) =>
      applyTutorialTitleLocalization(relPath, s, ctx.textLocalization)
    );
  }

  // 10. Lost record branch, manual mode time, group battle
  if (handlesLostRecordBranch(relPath)) {
    applyText('template-compat:lost-record-branch', (s) => lostRecordBranch(relPath, s));
  }
  if (handlesManualModeTime(relPath)) {
    applyText('template-compat:manual-mode-time', (s) => manualModeTimeScript(relPath, s));
  }
  if (handlesGroupBattle(relPath)) {
    applyText('template-compat:group-battle', (s) => groupBattle(relPath, s));
  }

  // 11. Training, formation, help, quest result, support select, quest css, museum, tower, main quest, scene0, sumo
  if (relPath === 'js/event/training/EventTrainingTop.js') {
    applyText('template-compat:training-route', trainingQuestRouteScript);
  }
  if (relPath === 'js/formation/FormationQuest.js') {
    applyText('template-compat:formation-quest', formationQuestScript);
  }
  if (relPath === 'template/etc/Help.html') {
    applyText('template-compat:help-licenses', helpLicenses);
  }
  if (relPath === 'template/quest/QuestResult.html') {
    applyText('template-compat:quest-result-html', questResultTemplate);
  }
  if (relPath === 'template/quest/SupportSelect.html') {
    applyText('template-compat:support-select-html', supportSelectHtml);
  }
  if (relPath === 'css/quest/QuestBattleSelect.css') {
    applyText('template-compat:quest-battle-css', (css) =>
      css
        .split('#QuestBattleSelect #settingBtnWrap{background:-webkit-linear-gradient(270deg,#0000 0%,#0000004d 30%,#00000080 100%);')
        .join('#QuestBattleSelect #settingBtnWrap{background:-webkit-linear-gradient(left,rgba(0,0,0,0) 0,rgba(0,0,0,.3) 30%,rgba(0,0,0,.5) 100%);')
    );
  }
  if (relPath === 'js/event/accomplish/EventAccomplishTop.js') {
    applyBin('accomplish-original', applyAccomplishOriginal);
  }
  if (relPath === 'js/regularEvent/accomplish/RegularEventAccomplishTop.js') {
    applyText('template-compat:museum-period-help', museumPeriodHelpScript);
  }
  if (relPath === 'js/event/tower/EventTowerTop.js') {
    applyText('template-compat:tower-top', towerTopScript);
  }
  if (relPath === 'js/view/quest/MainQuestView.js') {
    applyText('template-compat:main-quest-page', mainQuestPage);
  }
  if (relPath === 'js/view/quest/QuestListPartsView.js') {
    applyText('template-compat:material-quest-entry', materialQuestEntry);
  }
  if (relPath === 'js/quest/scene0/Top.js') {
    applyText('template-compat:scene0-top', scene0TopScript);
  }
  if (relPath === 'template/quest/scene0/QuestList.html') {
    applyText('template-compat:scene0-quest-list', scene0QuestList);
  }
  if (relPath === 'js/campaign/sumo/CampaignSumoMain.js' || relPath === 'js/campaign/sumo/CampaignSumoCharaSelect.js') {
    applyText('template-compat:sumo', sumoMainScript);
  }

  // 12. Backbone common, chara list, card util, mission, top page, my page, patrol, deck, support, solo party
  if (relPath === 'js/_common/backboneCommon.js') {
    applyText('template-compat:backbone-common', backboneCommonCompat);
  }
  if (relPath === 'js/view/chara/CharaListView.js') {
    applyText('template-compat:tutorial-chara-list', tutorialCharaListScript);
  }
  if (relPath === 'js/util/CardUtil.js') {
    applyText('template-compat:limited-mission-memoria', limitedMissionMemoriaScript);
  }
  if (relPath === 'js/view/mission/MissionTopListView.js') {
    applyText('template-compat:limited-mission-jump', limitedMissionJumpScript);
  }
  if (relPath === 'js/top/TopPage.js') {
    applyText('template-compat:recovery-top', recoveryTopScript);
  }
  if (relPath === 'js/user/MyPage.js') {
    applyText('template-compat:my-page', myPageScript);
    applyText('ambient-clock:home', applyAmbientClockHome);
  } else if (relPath === 'js/patrol/PatrolTop.js') {
    applyText('ambient-clock:patrol', applyAmbientClockPatrol);
  }
  if (relPath === 'js/formation/DeckFormation.js') {
    applyBin('template-compat:deck-formation', deckFormationScript);
  }
  if (relPath === 'js/formation/DeckFormationUtil.js') {
    applyText('template-compat:recovery-formation', recoveryFormationScript);
  }
  if (relPath === 'js/quest/SupportSelect.js') {
    applyText('template-compat:support-select', supportSelectScriptFull);
  }
  if (handlesSoloPartyView(relPath)) {
    applyBin('solo-party-view', applySoloPartyView);
  }

  // 13. Quest result, witch map, gacha, local friend UI, chara result, memoria images, remaining display
  if (relPath === 'js/view/quest/QuestResultView.js') {
    applyText('template-compat:quest-result-js', questResultScript);
  }
  if (relPath === 'js/event/EventWitch/Model.js') {
    applyText('template-compat:witch-map', witchMapScript);
  }
  if (relPath === 'js/quest/puellaHistoria/lastBattle/Model.js') {
    applyText('template-compat:puella-historia-last-battle-model', puellaHistoriaLastBattleModelScript);
  }
  if (relPath === 'js/view/gacha/GachaTopView2.js') {
    applyText('template-compat:gacha-top-js', gachaTopScript);
  }
  if (relPath === 'css/gacha/GachaTop.css') {
    applyText('template-compat:gacha-top-css', gachaTopStyle);
  }
  if (relPath === 'js/gacha/GachaProbability.js') {
    applyText('template-compat:gacha-probability', gachaProbabilityScript);
  }
  if (relPath === 'js/gacha/GachaResult.js') {
    applyText('template-compat:gacha-result', gachaResultScript);
  }
  if (handlesLocalFriendUi(relPath)) {
    applyText('local-friend-ui', (s) => applyLocalFriendUi(relPath, s));
  }
  if (handlesCharaResultCompat(relPath)) {
    applyText('chara-result-compat', (s) => applyCharaResultCompat(relPath, s));
  }
  if (handlesMemoriaImages(relPath)) {
    applyText('memoria-images', (s) => applyMemoriaImages(relPath, s));
  }
  if (handlesRemainingDisplay(relPath)) {
    applyText('remaining-display:transform', (s) => applyRemainingDisplayTransform(relPath, s));
  }

  // 14. In-game data guard & gallery caption markup (MUST run last, matching CNOfflineFiles.java:477-483)
  if (handlesInGameDataGuard(relPath)) {
    try {
      applyText('in-game-data-guard', (s) => applyInGameDataGuard(relPath, s));
      applyText('gallery-caption-markup', (s) => applyGalleryCaptionMarkup(relPath, s));
    } catch (err) {
      return {
        status: 503,
        body: Buffer.from(
          JSON.stringify({
            resultCode: 'error',
            errorCode: 'CN_IN_GAME_DATA_GUARD_UNAVAILABLE',
            detail: err instanceof Error ? err.message : String(err),
          }),
          'utf8'
        ),
        patched: false,
        appliedPatches,
        errorCode: 'CN_IN_GAME_DATA_GUARD_UNAVAILABLE',
      };
    }
  }

  return {
    status: 200,
    body: bytes,
    patched: appliedPatches.length > 0,
    appliedPatches,
  };
}
