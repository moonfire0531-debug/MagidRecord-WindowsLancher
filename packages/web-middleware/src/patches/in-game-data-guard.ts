/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNInGameDataGuard.java (including 1.7.6 CN_CONFIG_BULK_BUTTONS_V1).
 * Protects against destructive in-game cache-clear / transfer / delete-account actions
 * and permanently disables ConfigTop bulk download buttons on offline WebViews.
 */

export const IN_GAME_DATA_GUARD_MARKER = 'CN_IN_GAME_DATA_GUARD_V3_DOWNLOADS_RESTORED';
const BULK_LOCK = 'CN_CONFIG_BULK_BUTTONS_V1';
const DENY =
  'var __cnEvent=arguments[0];if(__cnEvent&&__cnEvent.preventDefault)__cnEvent.preventDefault();if(__cnEvent&&__cnEvent.stopImmediatePropagation)__cnEvent.stopImmediatePropagation();return false;';

const TARGET_PATHS = new Set<string>([
  'js/view/config/ConfigTopView.js',
  'js/top/TopPage.js',
  'js/config/DeleteUserData.js',
  'js/_common/ajaxControl.js',
  'js/_common/nativeCommand.js',
  'template/config/ConfigTop.html',
  'template/top/TopPage.html',
]);

export function handlesInGameDataGuard(relPath: string): boolean {
  return TARGET_PATHS.has(relPath);
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertGuard(ok: boolean, relPath: string, detail: string): void {
  if (!ok) {
    throw new Error(`CN_IN_GAME_DATA_GUARD_UNSUPPORTED_SOURCE ${relPath}: ${detail}`);
  }
}

function guardFunction(
  source: string,
  name: string,
  injection: string,
  mandatory: boolean,
  relPath: string
): string {
  const re = new RegExp(`(?<![A-Za-z0-9_$])${escapeRegExp(name)}\\s*[:=]\\s*function\\s*\\([^)]*\\)\\s*\\{`, 'g');
  let count = 0;
  let end = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    count += 1;
    end = match.index + match[0].length;
  }
  assertGuard(count === 1 || (!mandatory && count === 0), relPath, `${name} anchors=${count}`);
  return count === 0 ? source : source.slice(0, end) + injection + source.slice(end);
}

function transformExisting(relPath: string, source: string): string {
  if (!handlesInGameDataGuard(relPath)) return source;
  if (source.includes(IN_GAME_DATA_GUARD_MARKER)) return source;

  let out = source;
  if (relPath === 'js/view/config/ConfigTopView.js') {
    assertGuard(source.includes('ConfigTop.html') && source.includes('.slider'), relPath, 'ConfigTop module');
    for (const name of ['transferHandler', 'cacheClear']) {
      out = guardFunction(out, name, DENY, true, relPath);
    }
    out = guardFunction(out, 'deleteUserData', DENY, source.includes('DeleteUserData'), relPath);
    out = guardFunction(out, 'deleteAccount', DENY, source.includes('deleteAccountCache'), relPath);
    out = guardFunction(
      out,
      'switchShow',
      `var __cnType=arguments[0]&&arguments[0].currentTarget&&arguments[0].currentTarget.dataset&&arguments[0].currentTarget.dataset.type;if(__cnType==='transfer'||__cnType==='deleteUserData'){${DENY}}`,
      true,
      relPath
    );
  } else if (relPath === 'js/top/TopPage.js') {
    assertGuard(source.includes('TopPage.html'), relPath, 'TopPage module');
    out = guardFunction(out, 'cacheClear', DENY, true, relPath);
    out = guardFunction(out, 'transfer', DENY, false, relPath);
    out = guardFunction(out, 'transferHandler', DENY, false, relPath);
    out = guardFunction(out, 'transferPopup', DENY, false, relPath);
    out = guardFunction(out, 'transferPop', DENY, source.includes('userTransfer'), relPath);
    out = guardFunction(out, 'transferSubmit', DENY, source.includes('userTransfer'), relPath);
  } else if (relPath === 'js/config/DeleteUserData.js') {
    assertGuard(
      source.includes('linkList.deleteUser') && source.includes('userDataInitilize'),
      relPath,
      'delete module'
    );
    out = guardFunction(out, 'init', DENY, true, relPath);
  } else if (relPath === 'js/_common/ajaxControl.js') {
    const jqMatch = /define\(\["jquery".*?\],\s*function\(([A-Za-z_$][A-Za-z0-9_$]*)[,)]/s.exec(source);
    assertGuard(Boolean(jqMatch), relPath, 'jquery dependency alias');
    const jq = jqMatch![1];
    out = guardFunction(
      out,
      'ajaxPost',
      `var __cnUrl=String(arguments[0]||'').split(/[?#]/)[0];if(/\\/(?:user\\/(?:transfer|setPassword|delete)|gameUser\\/cacheClear)$/.test(__cnUrl)){return ${jq}.Deferred().reject({resultCode:'error',errorCode:'CN_IN_GAME_DATA_LOCKED'}).promise();}`,
      true,
      relPath
    );
  } else if (relPath === 'js/_common/nativeCommand.js') {
    assertGuard(
      source.includes('DATA_CLEAR_WEB_CACHE') && source.includes('DATA_REMOVE_ASSET'),
      relPath,
      'native constants'
    );
    out = guardFunction(out, 'clearWebCache', DENY, true, relPath);
    out = guardFunction(out, 'deleteAccountCache', DENY, source.includes('deleteAccountCache'), relPath);
    out = guardFunction(
      out,
      'sendCommand',
      "var __cnRaw=String(arguments[0]),__cnSep=__cnRaw.indexOf(','),__cnOp=__cnSep<0?__cnRaw:__cnRaw.slice(0,__cnSep),__cnPayload=__cnSep<0?'':__cnRaw.slice(__cnSep+1),__cnArg=null;try{__cnArg=JSON.parse(__cnPayload);}catch(__cnIgnored){}if(__cnOp===String(this.DATA_CLEAR_WEB_CACHE)||(typeof this.DATA_UNREGISTER_USER!=='undefined'&&__cnOp===String(this.DATA_UNREGISTER_USER)))return false;",
      true,
      relPath
    );
  } else {
    const isConfig = relPath.includes('/config/');
    assertGuard(source.includes(isConfig ? 'id="ConfigTop"' : 'id="TopPage"'), relPath, 'template root');
    for (const id of isConfig ? ['cacheClear', 'transfer'] : ['clearBtn']) {
      assertGuard(source.includes(`id="${id}"`), relPath, `template target ${id}`);
    }
    if (isConfig) {
      assertGuard(
        source.includes('id="deleteUserDataBtn"') || source.includes('id="deleteAccount"'),
        relPath,
        'player deletion entry'
      );
    }
    const rootSel = isConfig ? '#ConfigTop ' : '#TopPage ';
    const selectors = isConfig
      ? ['#cacheClear', '#transfer', '#deleteUserDataBtn', '#deleteAccount', '[data-type="transfer"]', '[data-type="deleteUserData"]']
      : ['#clearBtn', '#transferBtn'];
    const css = selectors.map((s) => `${rootSel}${s}`).join(',');
    for (const id of isConfig ? ['cacheClear', 'transfer', 'deleteUserDataBtn', 'deleteAccount'] : ['clearBtn', 'transferBtn']) {
      out = out.split(`id="${id}"`).join(`id="${id}" aria-disabled="true" tabindex="-1"`);
    }
    if (isConfig) {
      for (const type of ['transfer', 'deleteUserData']) {
        out = out.split(`data-type="${type}"`).join(`data-type="${type}" aria-disabled="true" tabindex="-1"`);
      }
    }
    out += `\n<style data-cn-game-data-guard="1">${css}{filter:grayscale(1)!important;-webkit-filter:grayscale(1)!important;opacity:.45!important;pointer-events:none!important;cursor:default!important;}</style>`;
    return `<!-- ${IN_GAME_DATA_GUARD_MARKER} -->\n${out}`;
  }
  return `/* ${IN_GAME_DATA_GUARD_MARKER} */\n${out}`;
}

export function applyInGameDataGuard(relPath: string, source: string): string {
  if (!handlesInGameDataGuard(relPath)) return source;
  let out = transformExisting(relPath, source);
  const isView = relPath === 'js/view/config/ConfigTopView.js';
  const isTpl = relPath === 'template/config/ConfigTop.html';
  if ((!isView && !isTpl) || out.includes(BULK_LOCK)) return out;

  if (isView) {
    for (const fn of ['fullVoiceDownload', 'fullMovieDownload', 'allDownloadPopHandler', 'allDataDownload']) {
      out = guardFunction(out, fn, DENY, true, relPath);
    }
    return `/* ${BULK_LOCK} */\n${out}`;
  }

  let selectors = '';
  for (const id of ['fullVoiceBtn', 'fullMovieBtn', 'allDownload']) {
    const attr = `id="${id}"`;
    const at = out.indexOf(attr);
    assertGuard(at >= 0 && out.indexOf(attr, at + attr.length) < 0, relPath, `bulk control ${id}`);
    out = out.split(attr).join(`${attr} aria-disabled="true" tabindex="-1"`);
    selectors += `#ConfigTop #${id},`;
  }
  const hook = '<style data-cn-game-data-guard="1">';
  assertGuard(out.indexOf(hook) >= 0 && out.indexOf(hook) === out.lastIndexOf(hook), relPath, 'disabled control style');
  return out.split(hook).join(`${hook}/* ${BULK_LOCK} */${selectors}`);
}
