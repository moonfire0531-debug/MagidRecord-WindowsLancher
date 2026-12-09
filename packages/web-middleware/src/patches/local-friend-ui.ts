/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNOfflineLocalFriendUi.java.
 * Adapts follow counters and popup UI for automatic local save-support peers.
 */
import { countOccurrences } from '../hash';

const TOP = 'js/view/follow/FollowTopView.js';
const ROW = 'js/view/follow/FollowTopListView.js';
const POP = 'js/follow/FollowPopup.js';
const COUNT = 'a.storage.userFollowList.length';
const MANUAL = 'cnOfflineManualFollowCount()';
const FN =
  "function cnOfflineManualFollowCount(){return a.storage.userFollowList.filter(function(row){return String(row.get('followUserId')||'').indexOf('save-support:peer:')!==0;}).length;}";
const COUNT_LABEL = 'getElementById("countFollowWrap").textContent=';
const BIND =
  'c.getElementsByClassName("follow")[0].addEventListener(a.cgti,y);c.getElementsByClassName("disFollow")[0].addEventListener(a.cgti,z);';
const PEER_LABEL =
  "if(typeof b.userId==='string'&&b.userId===g&&b.userId.indexOf('save-support:peer:')===0){c.textContent='';var cnPeerLabel=a.doc.createElement('li');cnPeerLabel.className='c_gold';cnPeerLabel.textContent='存档好友 · 自动互关';c.appendChild(cnPeerLabel);}else{" +
  BIND +
  '}';

export function handlesLocalFriendUi(relPath: string): boolean {
  return relPath === TOP || relPath === ROW || relPath === POP;
}

export function applyLocalFriendUi(relPath: string, source: string): string {
  if (!handlesLocalFriendUi(relPath) || source.includes('function cnOfflineManualFollowCount(')) return source;
  const marker =
    relPath === TOP
      ? 'var q,g,k,v,A,l,t,w=y.Model.extend()'
      : relPath === ROW
        ? 'var d=!1;return l.View.extend('
        : 'var w=u.template(v),h,e,m,g,n,d=!1';
  if (countOccurrences(source, marker) !== 1) return source;
  if (relPath === TOP) {
    if (countOccurrences(source, COUNT_LABEL + COUNT) !== 3) return source;
    return source
      .split(COUNT_LABEL + COUNT)
      .join(COUNT_LABEL + MANUAL)
      .split(marker)
      .join(FN + marker);
  }
  if (countOccurrences(source, COUNT) !== (relPath === ROW ? 3 : 4)) return source;
  if (relPath === POP && countOccurrences(source, BIND) !== 1) return source;
  const out = source.split(COUNT).join(MANUAL).split(marker).join(FN + marker);
  return relPath === POP ? out.split(BIND).join(PEER_LABEL) : out;
}
