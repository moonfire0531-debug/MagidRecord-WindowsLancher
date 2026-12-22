/* SPDX-License-Identifier: GPL-3.0-only */
import { contextBridge, ipcRenderer } from 'electron';

function syncCall(op: string, payload?: unknown): unknown {
  return ipcRenderer.sendSync('magia:sync', { op, payload });
}

/**
 * Synchronous CNOfflineHost bridge matching Android @JavascriptInterface semantics.
 * Shared with the same-origin #gameFrame iframe via window.parent.CNOfflineHost.
 */
const offlineHostBridge = {
  active(): boolean {
    return true;
  },
  config(): string {
    return String(syncCall('config'));
  },
  describe(): string {
    return String(syncCall('describe'));
  },
  dispatch(method: string, url: string, body?: unknown): string {
    return String(syncCall('dispatch', { method, url, body }));
  },
  dayControlHidden(): boolean {
    return Boolean(syncCall('dayControlHidden'));
  },
  hideDayControl(): void {
    syncCall('hideDayControl');
  },
  openLicenses(): void {
    syncCall('openLicenses');
  },
  reportFailure(code: string): void {
    syncCall('reportFailure', { code: String(code || '') });
  },
  galleryVoices(owner: number): string {
    return String(syncCall('galleryVoices', { owner: Number(owner) }) || '{}');
  },
};

const desktopHostApi = {
  getStatus: () => ipcRenderer.invoke('magia:status'),
  listSlots: () => ipcRenderer.invoke('magia:listSlots'),
  switchSession: (opts: { slotId?: string; profileId?: string; clockMode?: string; date?: string }) =>
    ipcRenderer.invoke('magia:switchSession', opts),
  openLauncher: () => ipcRenderer.invoke('magia:openLauncher'),
  openSaveEditor: (slotId?: string) => ipcRenderer.invoke('magia:openSaveEditor', slotId),
  openStoryStudio: () => ipcRenderer.invoke('magia:openStoryStudio'),
  getLauncherState: () => ipcRenderer.invoke('magia:launcher:state'),
  launcherCommand: (rawJson: string) => ipcRenderer.invoke('magia:launcher:command', rawJson),
  importLocalPack: (filePath?: string) => ipcRenderer.invoke('magia:launcher:importPack', filePath || ''),
  downloadAction: (payload: unknown) => ipcRenderer.invoke('magia:launcher:downloadAction', payload),
  onLauncherState: (cb: (snap: unknown) => void) => {
    const handler = (_event: unknown, snap: unknown) => cb(snap);
    ipcRenderer.on('magia:launcher:statePush', handler);
    return () => ipcRenderer.removeListener('magia:launcher:statePush', handler);
  },
  toggleDevTools: () => ipcRenderer.invoke('magia:toggleDevTools'),
  clipboardSet: (text: string) => Boolean(syncCall('clipboardSet', { text })),
  clipboardGet: () => String(syncCall('clipboardGet') ?? ''),
  assetExists: (paths: readonly string[]) => Boolean(syncCall('assetExists', { paths })),
  resolveBase64Paths: (map: Record<string, string>) => {
    try {
      return JSON.parse(String(syncCall('resolveBase64Paths', { map }) || '{}')) as Record<string, string>;
    } catch {
      return {};
    }
  },
  getDownloadConfig: () => {
    try {
      return JSON.parse(String(syncCall('getDownloadConfig') || '{"voice":1,"movie":1}')) as {
        voice: number;
        movie: number;
      };
    } catch {
      return { voice: 1, movie: 1 };
    }
  },
  setDownloadConfig: (patch: { movie?: number; voice?: number }) => {
    try {
      return JSON.parse(String(syncCall('setDownloadConfig', patch) || '{"voice":1,"movie":1}')) as {
        voice: number;
        movie: number;
      };
    } catch {
      return { voice: 1, movie: 1 };
    }
  },
  getSoundConfig: () => {
    try {
      return JSON.parse(String(syncCall('getSoundConfig') || '{"bgm":0.8,"se":0.8,"voice":1.0}')) as {
        bgm: number;
        se: number;
        voice: number;
      };
    } catch {
      return { bgm: 0.8, se: 0.8, voice: 1.0 };
    }
  },
  setSoundConfig: (patch: { bgm?: number; se?: number; voice?: number }) => {
    try {
      return JSON.parse(String(syncCall('setSoundConfig', patch) || '{"bgm":0.8,"se":0.8,"voice":1.0}')) as {
        bgm: number;
        se: number;
        voice: number;
      };
    } catch {
      return { bgm: 0.8, se: 0.8, voice: 1.0 };
    }
  },
  getBattleStageConfig: () => {
    try {
      return JSON.parse(
        String(
          syncCall('getBattleStageConfig') ||
            '{"battleStageMode":"sd","skipMagiaInAuto":false,"autoUseMagia":true,"autoUseSkill":true,"autoUseConnect":true}'
        )
      ) as {
        battleStageMode: 'sd' | 'card';
        skipMagiaInAuto: boolean;
        autoUseMagia: boolean;
        autoUseSkill: boolean;
        autoUseConnect: boolean;
      };
    } catch {
      return {
        battleStageMode: 'sd' as const,
        skipMagiaInAuto: false,
        autoUseMagia: true,
        autoUseSkill: true,
        autoUseConnect: true,
      };
    }
  },
  setBattleStageConfig: (patch: {
    battleStageMode?: 'sd' | 'card';
    skipMagiaInAuto?: boolean;
    autoUseMagia?: boolean;
    autoUseSkill?: boolean;
    autoUseConnect?: boolean;
  }) => {
    try {
      return JSON.parse(
        String(
          syncCall('setBattleStageConfig', patch) ||
            '{"battleStageMode":"sd","skipMagiaInAuto":false,"autoUseMagia":true,"autoUseSkill":true,"autoUseConnect":true}'
        )
      ) as {
        battleStageMode: 'sd' | 'card';
        skipMagiaInAuto: boolean;
        autoUseMagia: boolean;
        autoUseSkill: boolean;
        autoUseConnect: boolean;
      };
    } catch {
      return {
        battleStageMode: 'sd' as const,
        skipMagiaInAuto: false,
        autoUseMagia: true,
        autoUseSkill: true,
        autoUseConnect: true,
      };
    }
  },
  getFontCharWhitelist: () => String(syncCall('getFontCharWhitelist') ?? ''),
  getStorySaveData: () => {
    try {
      const raw = syncCall('getStorySaveData');
      return raw ? JSON.parse(String(raw)) : null;
    } catch {
      return null;
    }
  },
  writeStorySaveData: (data: unknown) => Boolean(syncCall('writeStorySaveData', { data })),
  consumeStorySaveData: () => {
    try {
      const raw = syncCall('consumeStorySaveData');
      return raw ? JSON.parse(String(raw)) : null;
    } catch {
      return null;
    }
  },
  getBattleStartSave: () => {
    try {
      const raw = syncCall('getBattleStartSave');
      return raw ? JSON.parse(String(raw)) : null;
    } catch {
      return null;
    }
  },
  writeBattleStartSave: (data: unknown) => Boolean(syncCall('writeBattleStartSave', { data })),
  clearBattleStartSave: () => Boolean(syncCall('clearBattleStartSave')),
  getBattleSendSave: () => {
    try {
      const raw = syncCall('getBattleSendSave');
      return raw ? JSON.parse(String(raw)) : null;
    } catch {
      return null;
    }
  },
  writeBattleSendSave: (data: unknown) => Boolean(syncCall('writeBattleSendSave', { data })),
  clearBattleSendSave: () => Boolean(syncCall('clearBattleSendSave')),
  hasVoice: (voiceName: string) => Boolean(syncCall('hasVoice', { voiceName: String(voiceName || '') })),
  logCommand: (rawCmd: string) => ipcRenderer.send('magia:logCommand', rawCmd),
  notifySmokeResult: (result: unknown) => ipcRenderer.send('magia:smokeResult', result),
  diagnostics: {
    getState: () => ipcRenderer.invoke('magia:diag:getState'),
    toggleWindow: (mode?: 'open' | 'toggle' | 'close') =>
      ipcRenderer.invoke('magia:diag:toggleWindow', mode || 'toggle'),
    updateSettings: (patch: Record<string, unknown>) =>
      ipcRenderer.invoke('magia:diag:updateSettings', patch || {}),
    readView: (opts: { view: 'current' | 'last-error' | 'previous'; maxBytes?: number }) =>
      ipcRenderer.invoke('magia:diag:readView', opts),
    clearUnreadErrors: () => ipcRenderer.invoke('magia:diag:clearUnreadErrors'),
    captureScreenshot: (opts?: { fullWindow?: boolean; reason?: 'manual' | 'auto-error' }) =>
      ipcRenderer.invoke('magia:diag:captureScreenshot', opts || {}),
    reportEvent: (ev: { level?: string; source?: string; message?: string; detail?: string }) =>
      ipcRenderer.send('magia:diag:event', ev),
    reportRouteChange: (route: string) => ipcRenderer.send('magia:diag:route', route),
    startRecordingFile: (opts?: { audio?: boolean; route?: string }) =>
      ipcRenderer.invoke('magia:diag:recStart', opts || {}),
    appendRecordingChunk: (sessionId: string, chunk: Uint8Array) =>
      ipcRenderer.invoke('magia:diag:recChunk', { sessionId, chunk }),
    finishRecordingFile: (sessionId: string, opts?: { durationMs?: number }) =>
      ipcRenderer.invoke('magia:diag:recFinish', { sessionId, ...(opts || {}) }),
    saveReplayChunk: (segIndex: number, data: Uint8Array) =>
      ipcRenderer.invoke('magia:diag:replayChunk', { segIndex, data }),
    commitReplayBuffer: (opts?: { route?: string }) =>
      ipcRenderer.invoke('magia:diag:replayCommit', opts || {}),
    clearReplayBuffer: () => ipcRenderer.invoke('magia:diag:replayClear'),
    exportLogText: (opts?: { stageSnapshot?: unknown; targetPath?: string }) =>
      ipcRenderer.invoke('magia:diag:exportLogText', opts || {}),
    exportDebugBundle: (opts?: { stageSnapshot?: unknown; targetPath?: string }) =>
      ipcRenderer.invoke('magia:diag:exportDebugBundle', opts || {}),
    openDiagnosticsDir: (subPath?: string) =>
      ipcRenderer.invoke('magia:diag:openDir', subPath || ''),
    onState: (cb: (state: unknown) => void) => {
      const handler = (_event: unknown, state: unknown) => cb(state);
      ipcRenderer.on('magia:diag:statePush', handler);
      return () => ipcRenderer.removeListener('magia:diag:statePush', handler);
    },
    onHotkey: (cb: (key: string) => void) => {
      const handler = (_event: unknown, key: string) => cb(key);
      ipcRenderer.on('magia:diag:hotkey', handler);
      return () => ipcRenderer.removeListener('magia:diag:hotkey', handler);
    },
  },
};

contextBridge.exposeInMainWorld('CNOfflineHost', offlineHostBridge);
contextBridge.exposeInMainWorld('MagiaDesktop', desktopHostApi);
contextBridge.exposeInMainWorld('magiaDesktop', desktopHostApi);
