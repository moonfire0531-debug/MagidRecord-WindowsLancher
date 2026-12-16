/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNOfflineSoloPartyView.java.
 * Enables 1-5 owned solo party formations without mandatory support slot.
 */
import { sha256Hex } from '../hash';

const TARGETS = new Set<string>([
  'js/quest/SupportSelect.js',
  'js/formation/DeckFormation.js',
  'js/formation/DeckFormationUtil.js',
]);

const HASH_MAP: Record<string, { kind: 0 | 1 | 2; want: string }> = {
  '248b0d4256c8950b52854b634e059f8e1ef1253290214aff7e00c7adce435094': {
    kind: 0,
    want: '945a831bc0ec0d931ea4cc35f7eff21f51ce12f5ef8682aaa6c0630a4aff279e',
  },
  'e5d8e0370db2e00869fc75924bab861c8fe7b47d7247e2f040610bc2e4e533e1': {
    kind: 1,
    want: 'bb1d0d0abd010af5e134d3d8e9df9adef3540e376e539463cdb55fbcbb4a61fb',
  },
  '70db238c184530f7c1a71f87febabfad79bb13837efa027df209d735386c303e': {
    kind: 2,
    want: '9995daa322d4acb82f8431158a5ebf29a89fd6f6807d08cd3b352b50eeca02e3',
  },
  '4bd97432063eafcc7a3fe9f13cf3f677757e8649334fd4691aa2a3427a0e8454': {
    kind: 1,
    want: 'f80fa0f357a6fae37be4e2fcd6c283bd4195199efbf4e97bf00455331099c9cb',
  },
  '925cdf625e81a8fd347408f7ac866a498878676e4f95881f3a068dc9bfd13ade': {
    kind: 2,
    want: '3d8038be88fabd48b6da69e6d47d16a5bda19e6fdca78f93c0ae3057b1660fb0',
  },
  '6eb6c739623e1cdccdb45e0c52b40cf19ba3d0f8d0b10b836514ec7d14493c4c': {
    kind: 2,
    want: '7f590674f15cf3671b43ca7f7175864d396e9d15b3dd05f9f79aab7699c79445',
  },
};

export function handlesSoloPartyView(relPath: string): boolean {
  return TARGETS.has(relPath);
}

export function applySoloPartyView(input: Buffer): Buffer {
  const entry = HASH_MAP[sha256Hex(input)];
  if (!entry) return input;

  let s = input.toString('utf8');
  if (entry.kind === 0) {
    s = s
      .split('if(this.selectModel||this.selectPos){if(e)')
      .join(
        "if(!e&&r&&r.userCardId&&r.userCardId===t.cnFiveOwnedHidden(g)){new a.PopupClass({title:'队伍编成',content:'这名魔法少女已在本队的支援位置。请切换为不使用支援后再调整她的位置。',closeBtnText:'确定'});return;}if(this.selectModel||this.selectPos){if(e)"
      )
      .split('m.length=c();var F=f.model.toJSON(),p=')
      .join(
        'var F=f.model.toJSON(),cnBenchCard=t.cnFiveOwnedHidden(F);if(cnBenchCard)m=m.filter(function(row){return row.userCardId!==cnBenchCard;});m.length=("quest"===d&&t.cnFiveOwnedSolo(F))?Math.min(m.length,5):c();var p='
      )
      .split('b=a.storage.userPieceList.toJSON();var y=[],A=[]')
      .join(
        "b=a.storage.userPieceList.toJSON();if(cnBenchCard&&a.questSupportModel&&!a.questSupportModel.isNpc){var cnOwnedPieces=[];for(var cnSlot=1;cnSlot<=5;cnSlot++){if(F['userCardId'+cnSlot]!==cnBenchCard)continue;for(var cnPi=1;cnPi<=4;cnPi++){var cnPiece=F['userPieceId0'+cnSlot+cnPi];if(cnPiece)cnOwnedPieces.push(cnPiece);}break;}if(cnOwnedPieces.length)b=b.filter(function(piece){return cnOwnedPieces.indexOf(piece.id)<0;});}var y=[],A=[]"
      )
      .split('if(F.questPositionHelper!==b){')
      .join('if(t.cnFiveOwnedSolo(F)||F.questPositionHelper!==b){')
      .split('g.userCardObj=h;g.userPieceObj=n;20!==g.deckType')
      .join('g.userCardObj=h;g.userPieceObj=n;g=t.cnFiveOwnedRestore(g,this.model.toJSON());20!==g.deckType')
      .split('20!==p.deckType&&(p=Q(p));')
      .join('p=t.cnFiveOwnedRestore(p,F);20!==p.deckType&&(p=Q(p));')
      .split('Q=function(a){var b=k.clone(a),e=!1;')
      .join('Q=function(a){var b=k.clone(a),e=t.cnFiveOwnedLeader(a);');
  } else if (entry.kind === 1) {
    s = s
      .split('t=function(a){')
      .join(
        "\nfunction cnFiveOwnedDeck(c){return window.__MAGIA_OFFLINE_DOCUMENT__===true&&!a.tutorialId&&c&&Number.isInteger(c.deckType)&&c.deckType>=11&&c.deckType<=19;}\nfunction cnFiveOwnedSolo(c,t){if(!cnFiveOwnedDeck(c))return false;\nif(!t)return location.hash==='#/DeckFormation';\nvar m=a.questBattleModel,v=m&&m.questBattle,f=a.cnFiveOwnedQuest;\nreturn t==='quest'&&location.hash==='#/DeckFormation/quest'&&!a.questSupportModel&&v&&!m.previewOnly&&!v.previewOnly&&!m.offlineDazeSupportPreview&&f&&f.model===m&&f.id===v.questBattleId;}\nfunction cnFiveOwnedBench(c,t){if(!cnFiveOwnedDeck(c)||t!=='quest'||!a.questSupportModel||location.hash!=='#/DeckFormation/quest'||!a.questBattleModel||a.questBattleModel.offlineDazeSupportPreview||a.questBattleModel.previewOnly||a.questBattleModel.questBattle.previewOnly)return 0;\nfor(var i=1;i<=5;i++)if(c['userCardId'+i]&&+c['questPositionId'+i]===+c.questPositionHelper)return i;return 0;}\nfunction cnFiveOwnedKeys(i){return ['userCardId'+i,'questPositionId'+i,'switchNpcFlag'+i,'rentalPieceSetId'+i].concat([1,2,3,4].map(function(n){return 'userPieceId0'+i+n;}));}\nfunction cnFiveOwnedStart(c,t){var i=cnFiveOwnedBench(c,t);if(!i)return c;var out=_.clone(c);cnFiveOwnedKeys(i).forEach(function(k){delete out[k];});return out;}\nt=function(a){"
      )
      .split('t.prototype.setCurrentDeckType=')
      .join(
        "\nt.prototype.cnFiveOwnedSolo=function(c){return cnFiveOwnedSolo(c,this.deckCatType);};\nt.prototype.cnFiveOwnedRestore=function(next,prev){var i=cnFiveOwnedBench(prev,this.deckCatType);if(!i)return next;\nvar old=prev['userCardId'+i],dest=0;for(var j=1;j<=5;j++){if(next['userCardId'+j]===old)return next;if(!next['userCardId'+j]&&(!dest||j===i))dest=j;}\nif(!dest)return next;var src=cnFiveOwnedKeys(i);cnFiveOwnedKeys(dest).forEach(function(k,n){if(prev[src[n]]!=null)next[k]=prev[src[n]];else delete next[k];});return next;};\nt.prototype.cnFiveOwnedHidden=function(c){var i=cnFiveOwnedBench(c,this.deckCatType);return i?c['userCardId'+i]:null;};\nt.prototype.cnFiveOwnedLeader=function(c){var i=cnFiveOwnedBench(c,this.deckCatType);return !!i&&c.questEpisodeUserCardId===c['userCardId'+i];};\nt.prototype.setCurrentDeckType="
      )
      .split('"support"!==this.deckCatType&&d.questPositionHelper==b')
      .join('"support"!==this.deckCatType&&!cnFiveOwnedSolo(d,this.deckCatType)&&d.questPositionHelper==b')
      .split('}.bind(this));d.userCardObj=r;var p={};')
      .join(
        '}.bind(this));var cnFiveBench=cnFiveOwnedBench(d,this.deckCatType);if(cnFiveBench)r["place"+d.questPositionHelper]=Object.assign({},a.questSupportModel,{support:true});d.userCardObj=r;var p={};'
      )
      .split('if(c["questPositionId"+(e+1)]){b="place"')
      .join('if(c["questPositionId"+(e+1)]&&e+1!==cnFiveBench){b="place"')
      .split('if(a.userPieceObj[q]&&a.userPieceObj[q][r]&&!a.userPieceObj[q][r].invalidFlag)')
      .join(
        'if(cnFiveOwnedBench(a,this.deckCatType)===f+1||a.userPieceObj[q]&&a.userPieceObj[q][r]&&!a.userPieceObj[q][r].invalidFlag)'
      )
      .split('questFunc=function(c){if(!this.questDisableFlg){')
      .join('questFunc=function(c){if(!this.questDisableFlg){c=cnFiveOwnedStart(c,this.deckCatType);');
  } else {
    s = s
      .split('b.questSupportModel=null;x.createCardList()')
      .join('b.cnFiveOwnedQuest=null;b.questSupportModel=null;x.createCardList()')
      .split('b.questSupportModel=null;b.questHelperId=null;if(Array.isArray')
      .join(
        'b.cnFiveOwnedQuest={model:p,id:e.cnSoloQuestBattleId};b.questSupportModel=null;b.questHelperId=null;if(Array.isArray'
      )
      .split('b.questSupportModel=this.model.toJSON(),')
      .join('b.cnFiveOwnedQuest=null,b.questSupportModel=this.model.toJSON(),');
  }

  const result = Buffer.from(s, 'utf8');
  if (sha256Hex(result) !== entry.want) return input;
  if (entry.kind !== 1) return result;
  // The four visible positions are rebuilt first. The hidden card must
  // follow the support when the player moves it; keep its gear and leader.
  const end = 'else delete next[k];});return next;};';
  const at = s.indexOf(end);
  if (at < 0 || at !== s.lastIndexOf(end)) return input;
  return Buffer.from(
    s
      .split(end)
      .join(
        "else delete next[k];});if(Number.isInteger(next.questPositionHelper))next['questPositionId'+dest]=next.questPositionHelper;return next;};"
      ),
    'utf8'
  );
}
