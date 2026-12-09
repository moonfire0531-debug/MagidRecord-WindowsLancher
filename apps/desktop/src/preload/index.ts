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
};

const desktopHostApi = {
  getStatus: () => ipcRenderer.invoke('magia:status'),
  listSlots: () => ipcRenderer.invoke('magia:listSlots'),
  switchSession: (opts: { slotId?: string; profileId?: string; clockMode?: string; date?: string }) =>
    ipcRenderer.invoke('magia:switchSession', opts),
  openLauncher: () => ipcRenderer.invoke('magia:openLauncher'),
  openSaveEditor: (slotId?: string) => ipcRenderer.invoke('magia:openSaveEditor', slotId),
  getLauncherState: () => ipcRenderer.invoke('magia:launcher:state'),
  launcherCommand: (rawJson: string) => ipcRenderer.invoke('magia:launcher:command', rawJson),
  importLocalPack: (filePath?: string) => ipcRenderer.invoke('magia:launcher:importPack', filePath || ''),
  onLauncherState: (cb: (snap: unknown) => void) => {
    const handler = (_event: unknown, snap: unknown) => cb(snap);
    ipcRenderer.on('magia:launcher:statePush', handler);
    return () => ipcRenderer.removeListener('magia:launcher:statePush', handler);
  },
  toggleDevTools: () => ipcRenderer.invoke('magia:toggleDevTools'),
  clipboardSet: (text: string) => Boolean(syncCall('clipboardSet', { text })),
  clipboardGet: () => String(syncCall('clipboardGet') ?? ''),
  logCommand: (rawCmd: string) => ipcRenderer.send('magia:logCommand', rawCmd),
  notifySmokeResult: (result: unknown) => ipcRenderer.send('magia:smokeResult', result),
};

contextBridge.exposeInMainWorld('CNOfflineHost', offlineHostBridge);
contextBridge.exposeInMainWorld('MagiaDesktop', desktopHostApi);
contextBridge.exposeInMainWorld('magiaDesktop', desktopHostApi);
