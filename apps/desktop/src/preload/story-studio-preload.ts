/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Preload bridge for the standalone「映写台 · 剧情编辑器」(story-studio) Electron window.
 * Exposes window.StudioDocument matching Android CNStoryStudio.Export @JavascriptInterface.
 * Completely decoupled from save slots and active game sessions.
 */
import { contextBridge, ipcRenderer } from 'electron';

const studioDocumentBridge = {
  hasModelEngine(): boolean {
    return Boolean(ipcRenderer.sendSync('magia:studio:hasModelEngine'));
  },
  back(): void {
    ipcRenderer.send('magia:studio:back');
  },
  start(): boolean {
    return Boolean(ipcRenderer.sendSync('magia:studio:start'));
  },
  add(part: string): boolean {
    return Boolean(ipcRenderer.sendSync('magia:studio:add', String(part ?? '')));
  },
  choose(name: string): void {
    ipcRenderer.send('magia:studio:choose', String(name ?? 'story-export.json'));
  },
};

contextBridge.exposeInMainWorld('StudioDocument', studioDocumentBridge);
