/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  ipcMain,
  nativeImage,
  session,
  shell,
} from 'electron';
import { CommandBus, getCommandDescriptor } from '@magia/command-bus';
import { LauncherController, type LaunchRequest } from '@magia/launcher-ui';
import { MediaDecoderService } from '@magia/media-runtime';
import { buildContentClock, OfflineRuntimeManager } from '@magia/offline-core';
import { SaveEditorHost } from '@magia/save-editor';
import { SlotLibrary, type SlotWriterLease } from '@magia/slot-store';
import { FileStorySaveStore, validateStorySaveData } from '@magia/story-engine';
import { createAssetResolver } from '@magia/web-middleware';
import {
  BattleSaveFileStore,
  normalizeBattleStageSettings,
  type BattleStageSettings,
} from './battle-api';
import {
  DEFAULT_DIAGNOSTIC_SETTINGS,
  DiagnosticLogService,
  formatFileTimestamp,
  normalizeDiagnosticSettings,
  readDiagnosticZipEntries,
  scrubDiagnosticText,
  type DiagnosticLevel,
  type DiagnosticSettings,
} from './diagnostic-log';
import { startDesktopAssetServer, type RunningDesktopServer } from './server';
import { createStorySpriteAtlas } from './story-sprite-atlas';
import { createStoryStudioHandler } from './story-studio';

interface CliOptions {
  profile: string;
  date: string;
  clockMode: 'historical' | 'system';
  route: string;
  port: number;
  smokeTest: boolean;
  smokeM1: boolean;
  smokeM2: boolean;
  smokeM3: boolean;
  smokeM4a: boolean;
  smokeM4b: boolean;
  smokeM5a: boolean;
  smokeM5b: boolean;
  smokeDiag: boolean;
  direct: boolean;
}

function parseCli(argv: string[]): CliOptions {
  const opts: CliOptions = {
    profile: 'full',
    date: '2024-07-20',
    clockMode: 'historical',
    route: '#/MyPage',
    port: 0,
    smokeTest: false,
    smokeM1: false,
    smokeM2: false,
    smokeM3: false,
    smokeM4a: false,
    smokeM4b: false,
    smokeM5a: false,
    smokeM5b: false,
    smokeDiag: false,
    direct: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--profile' && argv[i + 1]) opts.profile = argv[++i];
    else if (a === '--date' && argv[i + 1]) {
      const val = argv[++i];
      if (val === 'system') opts.clockMode = 'system';
      else {
        opts.clockMode = 'historical';
        opts.date = val;
      }
    } else if (a === '--route' && argv[i + 1]) {
      opts.route = argv[++i];
      opts.direct = true;
    } else if (a === '--port' && argv[i + 1]) opts.port = Number(argv[++i]) || 0;
    else if (a === '--smoke-test') {
      opts.smokeTest = true;
      opts.direct = true;
    } else if (a === '--smoke-m1') {
      opts.smokeM1 = true;
    } else if (a === '--smoke-m2') {
      opts.smokeM2 = true;
    } else if (a === '--smoke-m3') {
      opts.smokeM3 = true;
    } else if (a === '--smoke-m4a') {
      opts.smokeM4a = true;
    } else if (a === '--smoke-m4b') {
      opts.smokeM4b = true;
    } else if (a === '--smoke-m5a') {
      opts.smokeM5a = true;
    } else if (a === '--smoke-m5b') {
      opts.smokeM5b = true;
    } else if (a === '--smoke-diag') {
      opts.smokeDiag = true;
    } else if (a === '--direct') {
      opts.direct = true;
    }
  }
  return opts;
}

function resolveRepoRoot(): string {
  const candidate = path.resolve(__dirname, '..', '..', '..', '..');
  if (fs.existsSync(path.join(candidate, 'runtime-assets'))) {
    return candidate;
  }
  return process.cwd();
}

let mainWindow: BrowserWindow | null = null;
let saveEditorWindow: BrowserWindow | null = null;
let storyStudioWindow: BrowserWindow | null = null;
let diagnosticWindow: BrowserWindow | null = null;
let runningServer: RunningDesktopServer | null = null;
let activeDiagService: DiagnosticLogService | null = null;

async function bootstrap(): Promise<void> {
  const opts = parseCli(process.argv.slice(1));
  const isAutomatedSmoke =
    opts.smokeTest ||
    opts.smokeM1 ||
    opts.smokeM2 ||
    opts.smokeM3 ||
    opts.smokeM4a ||
    opts.smokeM4b ||
    opts.smokeM5a ||
    opts.smokeM5b ||
    opts.smokeDiag;
  const repoRoot = resolveRepoRoot();
  const runtimeAssetsDir = path.join(repoRoot, 'runtime-assets');
  const userDataDir = path.join(repoRoot, 'user-data');
  app.setName('MagiaRecordLauncher');

  // Load persisted desktop-settings.json (isolated in smoke mode so automated runs never mutate user settings)
  const userSettingsPath = isAutomatedSmoke
    ? path.join(userDataDir, 'desktop-settings-smoke.json')
    : path.join(userDataDir, 'desktop-settings.json');
  interface DesktopUserSettings extends BattleStageSettings {
    downloadConfig: { voice: number; movie: number };
    soundConfig: { bgm: number; se: number; voice: number };
    diagnostics: DiagnosticSettings;
  }
  function loadUserSettings(): DesktopUserSettings {
    const defaults: DesktopUserSettings = {
      downloadConfig: { voice: 1, movie: 1 },
      soundConfig: { bgm: 0.8, se: 0.8, voice: 1.0 },
      battleStageMode: 'sd',
      skipMagiaInAuto: false,
      autoUseMagia: true,
      autoUseSkill: true,
      autoUseConnect: true,
      diagnostics: { ...DEFAULT_DIAGNOSTIC_SETTINGS },
    };
    if (isAutomatedSmoke) return defaults;
    try {
      if (fs.existsSync(userSettingsPath)) {
        const raw = JSON.parse(fs.readFileSync(userSettingsPath, 'utf8')) as Partial<DesktopUserSettings>;
        const battleCfg = normalizeBattleStageSettings(raw);
        return {
          downloadConfig: {
            voice: raw.downloadConfig?.voice === 0 ? 0 : 1,
            movie: raw.downloadConfig?.movie === 0 ? 0 : 1,
          },
          soundConfig: {
            bgm: typeof raw.soundConfig?.bgm === 'number' ? Math.max(0, Math.min(1, raw.soundConfig.bgm)) : 0.8,
            se: typeof raw.soundConfig?.se === 'number' ? Math.max(0, Math.min(1, raw.soundConfig.se)) : 0.8,
            voice: typeof raw.soundConfig?.voice === 'number' ? Math.max(0, Math.min(1, raw.soundConfig.voice)) : 1.0,
          },
          battleStageMode: battleCfg.battleStageMode,
          skipMagiaInAuto: battleCfg.skipMagiaInAuto,
          autoUseMagia: battleCfg.autoUseMagia,
          autoUseSkill: battleCfg.autoUseSkill,
          autoUseConnect: battleCfg.autoUseConnect,
          diagnostics: normalizeDiagnosticSettings(raw.diagnostics),
        };
      }
    } catch {
      // ignore corrupted settings
    }
    return defaults;
  }
  const userSettings = loadUserSettings();
  function saveUserSettings(): void {
    if (isAutomatedSmoke) return;
    try {
      fs.mkdirSync(path.dirname(userSettingsPath), { recursive: true });
      const tmp = `${userSettingsPath}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(userSettings, null, 2), 'utf8');
      fs.renameSync(tmp, userSettingsPath);
    } catch (err) {
      console.warn('[Desktop] Failed to save user settings:', err);
    }
  }

  const diagnosticsDir = isAutomatedSmoke
    ? path.join(userDataDir, 'diagnostics-smoke')
    : path.join(userDataDir, 'diagnostics');
  if (isAutomatedSmoke && fs.existsSync(diagnosticsDir)) {
    fs.rmSync(diagnosticsDir, { recursive: true, force: true });
  }

  let currentGameRoute = 'launcher';
  let autoScreenshotInFlight = false;
  let diagPushTimer: NodeJS.Timeout | null = null;

  const diagService = new DiagnosticLogService({
    diagnosticsDir,
    initialSettings: userSettings.diagnostics,
    onSettingsChanged: (next) => {
      userSettings.diagnostics = next;
      saveUserSettings();
    },
    onStateChanged: () => {
      scheduleDiagStatePush();
    },
    onAutoScreenshotRequested: (info) => {
      if (isAutomatedSmoke && !opts.smokeDiag) return;
      if (autoScreenshotInFlight) return;
      if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || mainWindow.isMinimized()) {
        return;
      }
      autoScreenshotInFlight = true;
      void captureGameScreenshot({ reason: 'auto-error' })
        .catch((err) => {
          diagService.log(
            'WARN',
            'CAPTURE',
            `Auto-screenshot failed (${info.source}): ${err instanceof Error ? err.message : String(err)}`,
            { skipAutoScreenshot: true }
          );
        })
        .finally(() => {
          autoScreenshotInFlight = false;
        });
    },
  });
  activeDiagService = diagService;
  if (isAutomatedSmoke && !opts.smokeDiag) {
    diagService.setSuppressAutoScreenshot(true);
  }

  process.on('uncaughtException', (err) => {
    diagService.log(
      'FATAL',
      'MAIN',
      `uncaughtException: ${err instanceof Error ? err.stack || err.message : String(err)}`,
      { skipAutoScreenshot: true }
    );
    diagService.flushSync();
  });
  process.on('unhandledRejection', (reason) => {
    diagService.log(
      'ERROR',
      'MAIN',
      `unhandledRejection: ${reason instanceof Error ? reason.stack || reason.message : String(reason)}`
    );
  });

  const appIconPath = [
    path.join(runtimeAssetsDir, 'apk-extracted', 'res', 'mipmap-xxxhdpi', 'ic_launcher.png'),
    path.join(runtimeAssetsDir, 'apk-extracted', 'res', 'mipmap-xxxhdpi', 'ic_launcher_background.png'),
  ].find((p) => fs.existsSync(p));
  const appIcon = appIconPath ? nativeImage.createFromPath(appIconPath) : undefined;
  const GAME_TOP_BAR_HEIGHT = 40;
  let isGameShellActive = false;
  let isAdjustingAspect = false;
  let lastGameContentSize: [number, number] = [1280, 760];

  function buildDiagStatePayload() {
    return {
      settings: diagService.getSettings(),
      unreadErrorCount: diagService.getUnreadErrorCount(),
      stats: diagService.getStats(),
      recentScreenshots: diagService.listScreenshots(12).map((s) => ({
        fileName: s.fileName,
        bytes: s.bytes,
        mtimeMs: s.mtimeMs,
        reason: s.reason || 'manual',
        url: `/_diag/screenshot/${encodeURIComponent(s.fileName)}`,
      })),
      recentRecordings: diagService.listRecordings(10).map((r) => ({
        fileName: r.fileName,
        bytes: r.bytes,
        mtimeMs: r.mtimeMs,
        reason: r.reason || 'manual',
      })),
      activeRoute: currentGameRoute,
      isGameShellActive,
      windowOpen: Boolean(diagnosticWindow && !diagnosticWindow.isDestroyed()),
      diagnosticsDir: scrubDiagnosticText(diagService.diagnosticsDir),
    };
  }

  function scheduleDiagStatePush(): void {
    if (diagPushTimer) return;
    diagPushTimer = setTimeout(() => {
      diagPushTimer = null;
      const payload = buildDiagStatePayload();
      if (mainWindow && !mainWindow.isDestroyed()) {
        try {
          mainWindow.webContents.send('magia:diag:statePush', payload);
        } catch {
          // ignore
        }
      }
      if (diagnosticWindow && !diagnosticWindow.isDestroyed()) {
        try {
          diagnosticWindow.webContents.send('magia:diag:statePush', payload);
        } catch {
          // ignore
        }
      }
    }, 60);
  }

  async function collectMainWindowStageSnapshot(): Promise<unknown> {
    if (!mainWindow || mainWindow.isDestroyed()) return null;
    try {
      return await mainWindow.webContents.executeJavaScript(
        `typeof window.__MAGIA_COLLECT_DIAG_SNAPSHOT__ === 'function' ? window.__MAGIA_COLLECT_DIAG_SNAPSHOT__() : null`
      );
    } catch {
      return null;
    }
  }

  async function openOrToggleDiagnosticWindow(
    mode: 'open' | 'toggle' | 'close' = 'toggle'
  ): Promise<{ open: boolean }> {
    if (!runningServer) return { open: false };
    const existing = diagnosticWindow && !diagnosticWindow.isDestroyed() ? diagnosticWindow : null;
    if (mode === 'close') {
      if (existing) existing.close();
      return { open: false };
    }
    if (existing) {
      if (mode === 'toggle') {
        existing.close();
        return { open: false };
      }
      if (existing.isMinimized()) existing.restore();
      existing.focus();
      diagService.clearUnreadErrors();
      return { open: true };
    }

    const alwaysOnTop = Boolean(diagService.getSettings().alwaysOnTop);
    diagnosticWindow = new BrowserWindow({
      width: 980,
      height: 660,
      minWidth: 760,
      minHeight: 480,
      show: !isAutomatedSmoke || opts.smokeDiag,
      title: 'MAGIA-Windows 诊断日志与调试控制台',
      icon: appIcon,
      backgroundColor: '#1b1326',
      autoHideMenuBar: true,
      alwaysOnTop,
      webPreferences: {
        preload: path.resolve(__dirname, '..', 'preload', 'index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });
    diagnosticWindow.webContents.on('before-input-event', (event, input) => {
      if (
        !isAutomatedSmoke &&
        input.type === 'keyDown' &&
        !input.isAutoRepeat &&
        !input.control &&
        !input.alt &&
        !input.meta
      ) {
        if (input.key === 'F8' && diagnosticWindow && !diagnosticWindow.isDestroyed()) {
          event.preventDefault();
          diagnosticWindow.close();
          return;
        }
        if (
          (input.key === 'F9' || input.key === 'F10' || input.key === 'F12') &&
          mainWindow &&
          !mainWindow.isDestroyed()
        ) {
          event.preventDefault();
          mainWindow.webContents.send('magia:diag:hotkey', input.key);
        }
      }
    });
    diagnosticWindow.on('closed', () => {
      diagnosticWindow = null;
      scheduleDiagStatePush();
    });
    diagService.clearUnreadErrors();
    await diagnosticWindow.loadURL(`${runningServer.origin}/_shell/diagnostic-window.html`);
    scheduleDiagStatePush();
    return { open: true };
  }

  function buildEnvironmentFingerprint(): Record<string, unknown> {
    const rtStatus = runtime.hasActiveSession() ? runtime.getStatus() : null;
    return {
      appName: app.getName(),
      appVersion: '1.8.2',
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: `${process.platform}-${process.arch}`,
      osRelease: os.release(),
      zipPacks: resolver.zipStats.packCount,
      zipEntries: resolver.zipStats.entryCount,
      activeView: isGameShellActive ? 'game' : 'launcher',
      activeRoute: currentGameRoute,
      slotId: activeLease?.slotId || rtStatus?.profileId || slotLibrary.getSelectedSlotId(),
      clockMode: rtStatus?.clockMode || 'historical',
      historicalDate: rtStatus?.date || opts.date,
      revision: rtStatus?.revision ?? 0,
    };
  }

  async function captureGameScreenshot(capOpts?: {
    fullWindow?: boolean;
    reason?: 'manual' | 'auto-error';
  }): Promise<{ ok: boolean; fileName?: string; bytes?: number; url?: string; route?: string; error?: string }> {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: 'main_window_unavailable' };
    }
    const reason = capOpts?.reason === 'auto-error' ? 'auto-error' : 'manual';
    let rect: Electron.Rectangle | undefined;
    if (isGameShellActive && !capOpts?.fullWindow) {
      try {
        const rawRect = (await mainWindow.webContents.executeJavaScript(
          `(() => {
            const el = document.getElementById('stageRoot');
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top, width: r.width, height: r.height };
          })()`
        )) as { x: number; y: number; width: number; height: number } | null;
        if (rawRect && rawRect.width >= 32 && rawRect.height >= 32) {
          const [cw, ch] = mainWindow.getContentSize();
          const x = Math.max(0, Math.floor(rawRect.x));
          const y = Math.max(0, Math.floor(rawRect.y));
          const width = Math.min(Math.max(1, Math.round(rawRect.width)), Math.max(1, cw - x));
          const height = Math.min(Math.max(1, Math.round(rawRect.height)), Math.max(1, ch - y));
          rect = { x, y, width, height };
        }
      } catch {
        rect = undefined;
      }
    }
    const img = rect
      ? await mainWindow.webContents.capturePage(rect)
      : await mainWindow.webContents.capturePage();
    const png = img.toPNG();
    if (!png || png.length === 0) {
      return { ok: false, error: 'empty_capture' };
    }
    const saved = diagService.saveScreenshotPng(png, { reason, route: currentGameRoute });
    return {
      ok: true,
      fileName: saved.fileName,
      bytes: saved.bytes,
      url: `/_diag/screenshot/${encodeURIComponent(saved.fileName)}`,
      route: currentGameRoute,
    };
  }

  function attachWindowDiagnostics(
    win: BrowserWindow,
    sourceTag: string | (() => string),
    onConsoleLine?: (level: string, formatted: string) => void
  ): void {
    const getTag = () => (typeof sourceTag === 'function' ? sourceTag() : sourceTag);
    win.webContents.on('console-message', (details) => {
      const tag = getTag();
      const line = `[${details.level}] ${details.message} (${details.sourceId}:${details.lineNumber})`;
      onConsoleLine?.(details.level, line);
      diagService.logConsole(tag, details.level, details.message, details.sourceId, details.lineNumber);
    });
    win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (errorCode === -3) return; // ERR_ABORTED during normal navigation
      const tag = getTag();
      diagService.log(
        isMainFrame ? 'ERROR' : 'WARN',
        tag,
        `did-fail-load code=${errorCode} desc=${errorDescription} mainFrame=${isMainFrame} url=${validatedURL}`
      );
    });
    win.webContents.on('render-process-gone', (_event, details) => {
      const tag = getTag();
      diagService.log(
        'FATAL',
        tag,
        `render-process-gone reason=${details.reason} exitCode=${details.exitCode}`,
        { skipAutoScreenshot: true }
      );
      diagService.flushSync();
    });
    win.on('unresponsive', () => {
      diagService.log('ERROR', getTag(), 'window became unresponsive');
    });
    win.on('responsive', () => {
      diagService.log('INFO', getTag(), 'window became responsive again');
    });
  }

  function snapGameWindowAspect(win: BrowserWindow): void {
    if (isAutomatedSmoke || isAdjustingAspect || !isGameShellActive) return;
    if (win.isDestroyed() || win.isMaximized() || win.isFullScreen() || win.isMinimized()) return;
    const [curW, curH] = win.getContentSize();
    if (curW <= 0 || curH <= GAME_TOP_BAR_HEIGHT) return;
    const [prevW, prevH] = lastGameContentSize;
    const dw = Math.abs(curW - prevW);
    const dh = Math.abs(curH - prevH);
    let targetW = curW;
    let targetH = Math.round((curW * 9) / 16) + GAME_TOP_BAR_HEIGHT;
    // If the user dragged purely top/bottom edge (height changed much more than width), derive width from height
    if (dh > 2 && dw <= 2) {
      targetH = Math.max(576 + GAME_TOP_BAR_HEIGHT, curH);
      targetW = Math.max(1024, Math.round(((targetH - GAME_TOP_BAR_HEIGHT) * 16) / 9));
    } else {
      targetW = Math.max(1024, curW);
      targetH = Math.round((targetW * 9) / 16) + GAME_TOP_BAR_HEIGHT;
    }
    if (Math.abs(targetW - curW) <= 1 && Math.abs(targetH - curH) <= 1) {
      lastGameContentSize = [curW, curH];
      return;
    }
    isAdjustingAspect = true;
    try {
      win.setContentSize(targetW, targetH);
      lastGameContentSize = [targetW, targetH];
    } finally {
      setTimeout(() => {
        isAdjustingAspect = false;
      }, 40);
    }
  }
  const slotsRootDir = isAutomatedSmoke
    ? path.join(userDataDir, 'slots-smoke')
    : path.join(userDataDir, 'slots');
  const expansionsDir = path.join(userDataDir, 'expansions');
  const externalPacksDir = path.join(runtimeAssetsDir, 'external-packs');
  const bindingPath = path.join(
    runtimeAssetsDir,
    'apk-extracted',
    'assets',
    'magia',
    'current-resource-binding.json'
  );
  const bundledProgressZipPath = path.join(
    runtimeAssetsDir,
    'supplements',
    'data',
    'bundled-progress.zip'
  );

  if (isAutomatedSmoke && fs.existsSync(slotsRootDir)) {
    fs.rmSync(slotsRootDir, { recursive: true, force: true });
  }

  const resolver = createAssetResolver({
    runtimeAssetsDir,
    overridesDir: path.join(userDataDir, 'overrides'),
    bridgeScriptUrl: '/_desktop/game-bridge.js',
  });
  console.log(
    `[Desktop] ZipVfs indexed ${resolver.zipStats.packCount} packs (${resolver.zipStats.entryCount} entries) in ${resolver.zipStats.scanMs}ms`
  );

  const slotLibrary = new SlotLibrary({
    slotsRootDir,
    bundledProgressZipPath,
  });

  const catalogPath = resolver.getCatalogPath();
  console.log(`[Desktop] Loading MCATBIN1 catalog from ${catalogPath}`);
  const runtime = new OfflineRuntimeManager({
    catalogPath,
    deferStart: true,
  });

  const saveEditorHost = new SaveEditorHost({
    slotLibrary,
    runtimeAssetsDir,
  });

  let activeLease: SlotWriterLease | null = null;
  let lastLaunchRequest: LaunchRequest | null = null;

  function releaseActiveSession(): void {
    runtime.stopSession();
    if (activeLease) {
      activeLease.release();
      activeLease = null;
    }
  }

  async function launchSlotIntoGame(
    req: LaunchRequest,
    route = '#/TopPage',
    launchOpts?: { showSplash?: boolean }
  ): Promise<void> {
    await saveEditorHost.stop();
    if (saveEditorWindow && !saveEditorWindow.isDestroyed()) {
      saveEditorWindow.close();
    }
    releaseActiveSession();

    slotLibrary.selectSlot(req.slotId);
    const lease = slotLibrary.acquireWriter(req.slotId);
    activeLease = lease;
    const dateStr = req.draftTime.slice(0, 10).replace(/\//g, '-');
    runtime.startSessionWithBridge({
      slotId: lease.slotId,
      generation: lease.generation,
      profileId: lease.template,
      storeBridge: lease.storeBridge,
      saveDir: lease.stateDir,
      contentClock: req.contentClock,
      dateStr,
      ownQuestSupport: req.ownQuestSupport,
      soloQuestSupport: req.soloQuestSupport,
    });
    lastLaunchRequest = req;
    launcher.setCanClose(true);
    currentGameRoute = route;
    diagService.log(
      'INFO',
      'MAIN',
      `launchSlot slot=${lease.slotId} template=${lease.template} date=${dateStr} clockMode=${req.contentClock.mode} route=${route}`
    );

    if (mainWindow && !mainWindow.isDestroyed() && runningServer) {
      isGameShellActive = true;
      mainWindow.setTitle('魔法纪录');
      snapGameWindowAspect(mainWindow);
      const shellUrl = new URL(`${runningServer.origin}/_shell/shell.html`);
      shellUrl.searchParams.set('route', route);
      if (launchOpts?.showSplash) shellUrl.searchParams.set('splash', '1');
      if (opts.smokeTest) shellUrl.searchParams.set('smoke', '1');
      await mainWindow.loadURL(shellUrl.toString());
    }
  }

  async function openLauncherView(): Promise<void> {
    releaseActiveSession();
    launcher.setCanClose(lastLaunchRequest !== null);
    currentGameRoute = 'launcher';
    diagService.log('INFO', 'MAIN', 'openLauncherView');
    if (mainWindow && !mainWindow.isDestroyed() && runningServer) {
      isGameShellActive = false;
      mainWindow.setTitle('MagiaRecordLauncher');
      await mainWindow.loadURL(`${runningServer.origin}/_launcher/desktop.html`);
    }
  }

  async function openSaveEditorForSlot(slotId: string): Promise<void> {
    if (activeLease && activeLease.slotId === slotId) {
      releaseActiveSession();
    }
    diagService.log('INFO', 'SAVE_EDITOR', `openSaveEditor slot=${slotId}`);
    const session = await saveEditorHost.startForSlot(slotId);
    if (saveEditorWindow && !saveEditorWindow.isDestroyed()) {
      saveEditorWindow.focus();
      await saveEditorWindow.loadURL(session.url);
      return;
    }
    saveEditorWindow = new BrowserWindow({
      width: 1180,
      height: 780,
      title: `魔法纪录 存档编辑器 · ${slotId}`,
      icon: appIcon,
      autoHideMenuBar: true,
      parent: mainWindow || undefined,
    });
    attachWindowDiagnostics(saveEditorWindow, 'SAVE_EDITOR');
    saveEditorWindow.on('closed', () => {
      diagService.log('INFO', 'SAVE_EDITOR', `closed slot=${slotId}`);
      saveEditorWindow = null;
      void saveEditorHost.stop().finally(() => {
        pushLauncherState();
      });
    });
    await saveEditorWindow.loadURL(session.url);
  }

  let studioExportChunks: Buffer[] | null = null;
  let studioExportWriting = false;
  let studioForceClosing = false;

  async function requestStoryStudioLeave(): Promise<void> {
    if (!storyStudioWindow || storyStudioWindow.isDestroyed() || studioForceClosing) return;
    try {
      const ok = await storyStudioWindow.webContents.executeJavaScript(
        'window.studioLeave ? Boolean(window.studioLeave()) : true'
      );
      if (ok && storyStudioWindow && !storyStudioWindow.isDestroyed()) {
        studioForceClosing = true;
        storyStudioWindow.close();
      }
    } catch {
      if (storyStudioWindow && !storyStudioWindow.isDestroyed()) {
        studioForceClosing = true;
        storyStudioWindow.close();
      }
    }
  }

  async function openStoryStudioWindow(): Promise<void> {
    if (!runningServer) return;
    if (storyStudioWindow && !storyStudioWindow.isDestroyed()) {
      if (storyStudioWindow.isMinimized()) storyStudioWindow.restore();
      storyStudioWindow.focus();
      return;
    }
    studioForceClosing = false;
    studioExportChunks = null;
    studioExportWriting = false;
    diagService.log('INFO', 'STORY_STUDIO', 'openStoryStudioWindow');
    storyStudioWindow = new BrowserWindow({
      width: 1280,
      height: 800,
      minWidth: 960,
      minHeight: 620,
      title: '映写台 · 剧情编辑器',
      icon: appIcon,
      backgroundColor: '#151320',
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.resolve(__dirname, '..', 'preload', 'story-studio-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
      },
    });
    attachWindowDiagnostics(storyStudioWindow, 'STORY_STUDIO');
    storyStudioWindow.on('close', (ev) => {
      if (studioForceClosing) return;
      ev.preventDefault();
      void requestStoryStudioLeave();
    });
    storyStudioWindow.on('closed', () => {
      diagService.log('INFO', 'STORY_STUDIO', 'closed');
      storyStudioWindow = null;
      studioExportChunks = null;
      studioExportWriting = false;
      studioForceClosing = false;
    });
    await storyStudioWindow.loadURL(`${runningServer.origin}/_story-studio/story-editor/`);
  }

  function pushLauncherState(): void {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('magia:launcher:statePush', launcher.getSnapshot());
    }
  }

  const launcher = new LauncherController({
    slotLibrary,
    runtimeManager: runtime,
    calendarPath: resolver.getCalendarPath(),
    externalPacksDir,
    downloadStagingDir: path.join(userDataDir, 'download-staging'),
    bindingPath,
    expansionsDir,
    canClose: false,
    callbacks: {
      onLaunchGame: async (req) => {
        await launchSlotIntoGame(req, '#/TopPage', { showSplash: true });
      },
      onBackToGame: async () => {
        if (lastLaunchRequest) {
          await launchSlotIntoGame(lastLaunchRequest, '#/MyPage');
        }
      },
      onOpenSaveEditor: async (slotId) => {
        await openSaveEditorForSlot(slotId);
      },
      onOpenStoryStudio: async () => {
        await openStoryStudioWindow();
      },
      onPickImportArchive: async () => {
        const res = await dialog.showOpenDialog({
          title: '导入安卓互通存档 (MagiaOfflineSlotArchive/v1)',
          filters: [{ name: 'Magia Save Archive', extensions: ['zip'] }],
          properties: ['openFile'],
        });
        return res.canceled || !res.filePaths[0] ? null : res.filePaths[0];
      },
      onPickExportArchive: async (suggestedName) => {
        const res = await dialog.showSaveDialog({
          title: '导出安卓互通存档 (MagiaOfflineSlotArchive/v1)',
          defaultPath: suggestedName,
          filters: [{ name: 'Magia Save Archive', extensions: ['zip'] }],
        });
        return res.canceled || !res.filePath ? null : res.filePath;
      },
      onPickLocalPack: async () => {
        const res = await dialog.showOpenDialog({
          title: '选择本地资源包或官方 3 件套信封 ZIP',
          filters: [{ name: 'Resource Pack / Envelope', extensions: ['zip'] }],
          properties: ['openFile'],
        });
        return res.canceled || !res.filePaths[0] ? null : res.filePaths[0];
      },
      onPacksReloaded: () => {
        const stats = resolver.reloadZipVfs();
        console.log(
          `[Desktop] Hot-reloaded ZipVfs: ${stats.packCount} packs (${stats.entryCount} entries) in ${stats.scanMs}ms`
        );
      },
      onStateChanged: (snap) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('magia:launcher:statePush', snap);
        }
      },
    },
  });

  saveEditorHost.onCommitted((ev) => {
    console.log(
      `[Desktop] SaveEditor committed new generation for slot=${ev.slotId} (rev ${ev.summary.revision})`
    );
    diagService.log('INFO', 'SAVE_EDITOR', `committed slot=${ev.slotId} rev=${ev.summary.revision}`);
    launcher.setMessage(`存档编辑器已写回槽位「${ev.summary.label}」(rev ${ev.summary.revision})。`);
    pushLauncherState();
  });

  const commandBus = new CommandBus(300);
  commandBus.observe((cmd, handled) => {
    const desc = getCommandDescriptor(cmd.code);
    diagService.logCommand({
      code: cmd.code,
      name: desc?.name ?? 'UNKNOWN',
      payloadRaw: cmd.payloadRaw,
      handled,
      internal: cmd.internal,
    });
  });
  runtime.onDispatch((ev) => {
    diagService.logApi(ev);
  });

  let dayControlHidden = false;
  let cachedFontCharWhitelist: string | null = null;
  function getFontCharWhitelist(): string {
    if (cachedFontCharWhitelist !== null) return cachedFontCharWhitelist;
    const hit = resolver.readNativeResource('resource/image_native/scene/input/font_char.txt');
    cachedFontCharWhitelist = hit ? hit.body.toString('utf8') : '';
    return cachedFontCharWhitelist;
  }

  const mediaDecoder = new MediaDecoderService({
    resolver,
    cacheDir: path.join(userDataDir, 'media-cache'),
    vgmstreamPath: path.join(repoRoot, 'tools', 'bin', 'vgmstream', 'vgmstream-cli.exe'),
  });

  const DEFAULT_DESKTOP_PORT = 47831;
  const preferredPort = opts.port > 0 ? opts.port : isAutomatedSmoke ? 0 : DEFAULT_DESKTOP_PORT;

  const sharedSpriteAtlas = createStorySpriteAtlas(resolver);
  const storyStudioHandler = createStoryStudioHandler({
    repoRoot,
    runtimeAssetsDir,
    overridesDir: path.join(userDataDir, 'overrides'),
    resolver,
    spriteAtlas: sharedSpriteAtlas,
  });

  const rendererDir = path.resolve(__dirname, '..', 'renderer');
  runningServer = await startDesktopAssetServer({
    host: '127.0.0.1',
    port: preferredPort,
    repoRoot,
    runtimeAssetsDir,
    overridesDir: path.join(userDataDir, 'overrides'),
    rendererDir,
    resolver,
    runtime,
    launcher,
    mediaDecoder,
    storyStudio: storyStudioHandler,
    spriteAtlas: sharedSpriteAtlas,
    onHttpLog: (ev) => {
      if (ev.pathname.startsWith('/_media/')) {
        if (ev.status >= 400) {
          diagService.logMedia(
            ev.status >= 500 ? 'ERROR' : 'WARN',
            `${ev.method} ${ev.pathname} -> ${ev.status} (${ev.durationMs}ms)${ev.mediaInfo ? ` ${ev.mediaInfo}` : ''}`,
            false
          );
        } else {
          diagService.logMedia(
            'DEBUG',
            `${ev.method} ${ev.pathname} -> ${ev.status} (${ev.durationMs}ms)${ev.mediaInfo ? ` ${ev.mediaInfo}` : ''}`,
            true
          );
        }
        return;
      }
      diagService.logHttp(ev);
    },
    resolveDiagnosticScreenshot: (fileName) => diagService.resolveScreenshotFilePath(fileName),
  });
  console.log(`[Desktop] Local asset server listening on ${runningServer.origin}`);
  diagService.log(
    'INFO',
    'MAIN',
    `startup electron=${process.versions.electron} chrome=${process.versions.chrome} node=${process.versions.node} platform=${process.platform}-${process.arch} packs=${resolver.zipStats.packCount} entries=${resolver.zipStats.entryCount} granularity=${diagService.getSettings().granularity} origin=${runningServer.origin}`
  );

  // Electron 35 native window-scoped DisplayMedia handler (zero system picker popup)
  session.defaultSession.setDisplayMediaRequestHandler(
    async (request, callback) => {
      try {
        const wantAudio = Boolean(request.audioRequested && diagService.getSettings().recordAudio);
        // Primary path (Electron 35 native WebFrameMain capture):
        // Captures strictly this game window's compositor & audio (with local echo) without WGC E_INVALIDARG or yellow border.
        if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.mainFrame) {
          const frame = mainWindow.webContents.mainFrame;
          if (wantAudio) {
            try {
              callback({ video: frame, audio: frame, enableLocalEcho: true });
              return;
            } catch {
              try {
                callback({ video: frame, audio: 'loopback' });
                return;
              } catch {
                diagService.log('WARN', 'CAPTURE', 'frame/loopback audio unsupported, falling back to video-only');
              }
            }
          }
          callback({ video: frame });
          return;
        }

        // Secondary fallback via desktopCapturer matching mainWindow.getMediaSourceId()
        const sources = await desktopCapturer.getSources({ types: ['window'] });
        const targetId = mainWindow && !mainWindow.isDestroyed() ? mainWindow.getMediaSourceId() : '';
        const match =
          sources.find((s) => s.id === targetId) ||
          (mainWindow && !mainWindow.isDestroyed()
            ? sources.find((s) => s.name === mainWindow!.getTitle())
            : undefined);
        if (!match) {
          diagService.log('WARN', 'CAPTURE', 'setDisplayMediaRequestHandler: no matching window source');
          callback({});
          return;
        }
        if (wantAudio) {
          try {
            callback({ video: match, audio: 'loopback' });
            return;
          } catch {
            diagService.log('WARN', 'CAPTURE', 'loopback audio unsupported, falling back to video-only');
          }
        }
        callback({ video: match });
      } catch (err) {
        diagService.log(
          'WARN',
          'CAPTURE',
          `setDisplayMediaRequestHandler failed: ${err instanceof Error ? err.message : String(err)}`
        );
        callback({});
      }
    },
    { useSystemPicker: false }
  );

  // Synchronous IPC bridge for CNOfflineHost
  ipcMain.on('magia:sync', (event, msg: { op?: string; payload?: Record<string, unknown> }) => {
    try {
      const op = msg?.op;
      if (op === 'config') {
        event.returnValue = JSON.stringify(runtime.getConfig());
        return;
      }
      if (op === 'describe') {
        event.returnValue = JSON.stringify({ status: 200, body: runtime.describe() });
        return;
      }
      if (op === 'dispatch') {
        const p = msg.payload || {};
        const reply = runtime.dispatchSync(String(p.method || 'GET'), String(p.url || ''), p.body);
        event.returnValue = JSON.stringify(reply);
        return;
      }
      if (op === 'dayControlHidden') {
        event.returnValue = dayControlHidden;
        return;
      }
      if (op === 'hideDayControl') {
        dayControlHidden = true;
        event.returnValue = true;
        return;
      }
      if (op === 'openLicenses') {
        if (runningServer) {
          const licWin = new BrowserWindow({
            width: 900,
            height: 680,
            title: 'MAGIA-Windows 开源许可声明',
            autoHideMenuBar: true,
          });
          void licWin.loadURL(`${runningServer.origin}/_desktop/licenses`);
        }
        event.returnValue = true;
        return;
      }
      if (op === 'reportFailure') {
        const code = String(msg.payload?.code || '');
        console.error('[Desktop] Offline startup failure reported by frontend:', code);
        diagService.log('ERROR', 'GAME', `CNOfflineHost.reportFailure code=${code}`);
        event.returnValue = true;
        return;
      }
      if (op === 'galleryVoices') {
        event.returnValue = resolver.getGalleryVoices(Number(msg.payload?.owner));
        return;
      }
      if (op === 'clipboardSet') {
        clipboard.writeText(String(msg.payload?.text ?? ''));
        event.returnValue = true;
        return;
      }
      if (op === 'clipboardGet') {
        event.returnValue = clipboard.readText();
        return;
      }
      if (op === 'assetExists') {
        const list = Array.isArray(msg.payload?.paths) ? (msg.payload?.paths as unknown[]) : [];
        let isExist = false;
        for (const item of list) {
          if (typeof item === 'string' && resolver.hasNativeResource(item)) {
            isExist = true;
            break;
          }
        }
        event.returnValue = isExist;
        return;
      }
      if (op === 'resolveBase64Paths') {
        const input = (msg.payload?.map || {}) as Record<string, unknown>;
        const resolved: Record<string, string> = {};
        for (const [key, val] of Object.entries(input)) {
          if (typeof val === 'string') {
            const rel = resolver.resolveBase64FallbackPath(val);
            resolved[key] = `/magica/${rel.replace(/^\/+/, '')}`;
          }
        }
        event.returnValue = JSON.stringify(resolved);
        return;
      }
      if (op === 'getDownloadConfig') {
        event.returnValue = JSON.stringify(userSettings.downloadConfig);
        return;
      }
      if (op === 'setDownloadConfig') {
        const p = (msg.payload || {}) as { movie?: unknown; voice?: unknown };
        if (p.movie !== undefined) userSettings.downloadConfig.movie = Number(p.movie) ? 1 : 0;
        if (p.voice !== undefined) userSettings.downloadConfig.voice = Number(p.voice) ? 1 : 0;
        saveUserSettings();
        event.returnValue = JSON.stringify(userSettings.downloadConfig);
        return;
      }
      if (op === 'getSoundConfig') {
        event.returnValue = JSON.stringify(userSettings.soundConfig);
        return;
      }
      if (op === 'setSoundConfig') {
        const p = (msg.payload || {}) as { bgm?: unknown; se?: unknown; voice?: unknown };
        if (typeof p.bgm === 'number' && Number.isFinite(p.bgm)) {
          userSettings.soundConfig.bgm = Math.max(0, Math.min(1, p.bgm));
        }
        if (typeof p.se === 'number' && Number.isFinite(p.se)) {
          userSettings.soundConfig.se = Math.max(0, Math.min(1, p.se));
        }
        if (typeof p.voice === 'number' && Number.isFinite(p.voice)) {
          userSettings.soundConfig.voice = Math.max(0, Math.min(1, p.voice));
        }
        saveUserSettings();
        event.returnValue = JSON.stringify(userSettings.soundConfig);
        return;
      }
      if (op === 'getBattleStageConfig') {
        event.returnValue = JSON.stringify({
          battleStageMode: userSettings.battleStageMode,
          skipMagiaInAuto: userSettings.skipMagiaInAuto,
          autoUseMagia: userSettings.autoUseMagia,
          autoUseSkill: userSettings.autoUseSkill,
          autoUseConnect: userSettings.autoUseConnect,
        });
        return;
      }
      if (op === 'setBattleStageConfig') {
        const p = (msg.payload || {}) as {
          battleStageMode?: unknown;
          skipMagiaInAuto?: unknown;
          autoUseMagia?: unknown;
          autoUseSkill?: unknown;
          autoUseConnect?: unknown;
        };
        let changed = false;
        if (p.battleStageMode === 'sd' || p.battleStageMode === 'card') {
          userSettings.battleStageMode = p.battleStageMode;
          changed = true;
        }
        if (typeof p.skipMagiaInAuto === 'boolean') {
          userSettings.skipMagiaInAuto = p.skipMagiaInAuto;
          changed = true;
        }
        for (const key of ['autoUseMagia', 'autoUseConnect', 'autoUseSkill'] as const) {
          const value = p[key];
          if (typeof value === 'boolean' || value === 'boss') {
            userSettings[key] = value;
            changed = true;
          }
        }
        if (changed) {
          saveUserSettings();
        }
        event.returnValue = JSON.stringify({
          battleStageMode: userSettings.battleStageMode,
          skipMagiaInAuto: userSettings.skipMagiaInAuto,
          autoUseMagia: userSettings.autoUseMagia,
          autoUseSkill: userSettings.autoUseSkill,
          autoUseConnect: userSettings.autoUseConnect,
        });
        return;
      }
      if (op === 'getFontCharWhitelist') {
        event.returnValue = getFontCharWhitelist();
        return;
      }
      if (op === 'getStorySaveData') {
        if (!activeLease?.nativeDir) {
          event.returnValue = '';
          return;
        }
        const store = new FileStorySaveStore(activeLease.nativeDir);
        const data = store.read();
        event.returnValue = data ? JSON.stringify(data) : '';
        return;
      }
      if (op === 'writeStorySaveData') {
        if (!activeLease?.nativeDir) {
          event.returnValue = false;
          return;
        }
        const validated = validateStorySaveData(msg.payload?.data);
        if (!validated) {
          event.returnValue = false;
          return;
        }
        const store = new FileStorySaveStore(activeLease.nativeDir);
        store.write(validated);
        event.returnValue = true;
        return;
      }
      if (op === 'consumeStorySaveData') {
        if (!activeLease?.nativeDir) {
          event.returnValue = '';
          return;
        }
        const store = new FileStorySaveStore(activeLease.nativeDir);
        const data = store.consume();
        event.returnValue = data ? JSON.stringify(data) : '';
        return;
      }
      if (op === 'getBattleStartSave') {
        if (!activeLease?.nativeDir) {
          event.returnValue = '';
          return;
        }
        const store = new BattleSaveFileStore(activeLease.nativeDir);
        const data = store.readStartSave();
        event.returnValue = data ? JSON.stringify(data) : '';
        return;
      }
      if (op === 'writeBattleStartSave') {
        if (!activeLease?.nativeDir) {
          event.returnValue = false;
          return;
        }
        const store = new BattleSaveFileStore(activeLease.nativeDir);
        event.returnValue = store.writeStartSave(msg.payload?.data);
        return;
      }
      if (op === 'clearBattleStartSave') {
        if (!activeLease?.nativeDir) {
          event.returnValue = false;
          return;
        }
        const store = new BattleSaveFileStore(activeLease.nativeDir);
        event.returnValue = store.clearStartSave();
        return;
      }
      if (op === 'getBattleSendSave') {
        if (!activeLease?.nativeDir) {
          event.returnValue = '';
          return;
        }
        const store = new BattleSaveFileStore(activeLease.nativeDir);
        const data = store.readSendSave();
        event.returnValue = data ? JSON.stringify(data) : '';
        return;
      }
      if (op === 'writeBattleSendSave') {
        if (!activeLease?.nativeDir) {
          event.returnValue = false;
          return;
        }
        const store = new BattleSaveFileStore(activeLease.nativeDir);
        event.returnValue = store.writeSendSave(msg.payload?.data);
        return;
      }
      if (op === 'clearBattleSendSave') {
        if (!activeLease?.nativeDir) {
          event.returnValue = false;
          return;
        }
        const store = new BattleSaveFileStore(activeLease.nativeDir);
        event.returnValue = store.clearSendSave();
        return;
      }
      if (op === 'hasVoice') {
        const voiceName = typeof msg.payload?.voiceName === 'string' ? msg.payload.voiceName : '';
        event.returnValue = voiceName ? mediaDecoder.hasVoice(voiceName) : false;
        return;
      }
      event.returnValue = JSON.stringify({ status: 400, body: { errorCode: 'unknown_sync_op' } });
    } catch (err: unknown) {
      console.error('[Desktop] Sync IPC error:', err);
      event.returnValue = JSON.stringify({
        status: 500,
        body: {
          resultCode: 'error',
          errorCode: 'desktop_ipc_error',
          message: err instanceof Error ? err.message : String(err),
        },
      });
    }
  });

  ipcMain.handle('magia:status', () => {
    if (!runtime.hasActiveSession()) {
      return {
        slotId: slotLibrary.getSelectedSlotId(),
        profileId: slotLibrary.getSelectedSlotId(),
        kind: 'idle',
        revision: 0,
        clockMode: 'historical',
        date: opts.date,
        catalogDecodeMs: 0,
        bootMs: 0,
        saveDir: '',
        dispatchCount: 0,
      };
    }
    return {
      ...runtime.getStatus(),
      slotId: activeLease?.slotId || runtime.getStatus().profileId,
    };
  });

  ipcMain.handle('magia:listSlots', () => slotLibrary.listSlots());

  ipcMain.handle(
    'magia:switchSession',
    async (
      _event,
      input: { slotId?: string; profileId?: string; clockMode?: 'historical' | 'system'; date?: string }
    ) => {
      const targetSlotId = input?.slotId || input?.profileId || slotLibrary.getSelectedSlotId();
      const slot = slotLibrary.getSlot(targetSlotId);
      const clockMode = input?.clockMode || 'historical';
      const dateStr = input?.date || opts.date;
      const contentClock = buildContentClock(clockMode, dateStr);
      const draftTime = `${dateStr.replace(/-/g, '/')} 16:00:00`;

      releaseActiveSession();
      slotLibrary.selectSlot(slot.id);
      const lease = slotLibrary.acquireWriter(slot.id);
      activeLease = lease;
      runtime.startSessionWithBridge({
        slotId: lease.slotId,
        generation: lease.generation,
        profileId: lease.template,
        storeBridge: lease.storeBridge,
        saveDir: lease.stateDir,
        contentClock,
        dateStr,
      });
      lastLaunchRequest = {
        slotId: slot.id,
        template: slot.template,
        contentClock,
        draftTime,
        ownQuestSupport: false,
        soloQuestSupport: false,
      };
      diagService.log(
        'INFO',
        'MAIN',
        `switchSession slot=${lease.slotId} template=${lease.template} date=${dateStr} clockMode=${clockMode}`
      );
      return {
        ...runtime.getStatus(),
        slotId: lease.slotId,
      };
    }
  );

  ipcMain.handle('magia:openLauncher', async () => {
    await openLauncherView();
    return true;
  });

  ipcMain.handle('magia:openSaveEditor', async (_event, slotId?: string) => {
    const target = slotId || slotLibrary.getSelectedSlotId();
    await openSaveEditorForSlot(target);
    return true;
  });

  ipcMain.handle('magia:openStoryStudio', async () => {
    await openStoryStudioWindow();
    return true;
  });

  // Standalone StudioDocument IPC bridge for「映写台 · 剧情编辑器」(CNStoryStudio.Export)
  ipcMain.on('magia:studio:hasModelEngine', (event) => {
    event.returnValue = storyStudioHandler.hasModelEngine();
  });
  ipcMain.on('magia:studio:back', () => {
    void requestStoryStudioLeave();
  });
  ipcMain.on('magia:studio:start', (event) => {
    if (studioForceClosing || studioExportChunks !== null || studioExportWriting) {
      event.returnValue = false;
      return;
    }
    studioExportChunks = [];
    event.returnValue = true;
  });
  ipcMain.on('magia:studio:add', (event, part: unknown) => {
    if (studioForceClosing || studioExportWriting || studioExportChunks === null) {
      event.returnValue = false;
      return;
    }
    if (typeof part !== 'string' || part.length > 65536) {
      studioExportChunks = null;
      event.returnValue = false;
      return;
    }
    try {
      studioExportChunks.push(Buffer.from(part, 'base64'));
      event.returnValue = true;
    } catch {
      studioExportChunks = null;
      event.returnValue = false;
    }
  });
  ipcMain.on('magia:studio:choose', (_event, rawName: unknown) => {
    if (!storyStudioWindow || storyStudioWindow.isDestroyed() || studioExportChunks === null || studioExportWriting) {
      return;
    }
    const name = String(rawName || 'story-export.json').replace(/[/\\]/g, '_');
    const chunks = studioExportChunks;
    studioExportWriting = true;
    const filters = name.endsWith('.zip')
      ? [{ name: 'ZIP Archive', extensions: ['zip'] }]
      : name.endsWith('.studio')
        ? [{ name: 'Story Studio Project', extensions: ['studio'] }]
        : [{ name: 'JSON Script', extensions: ['json'] }];
    void dialog
      .showSaveDialog(storyStudioWindow, {
        title: '导出映写台文件',
        defaultPath: name,
        filters,
      })
      .then((res) => {
        if (res.canceled || !res.filePath) return;
        const payload = Buffer.concat(chunks);
        const tmp = `${res.filePath}.tmp.${process.pid}`;
        fs.mkdirSync(path.dirname(res.filePath), { recursive: true });
        fs.writeFileSync(tmp, payload);
        fs.renameSync(tmp, res.filePath);
        diagService.log('INFO', 'STORY_STUDIO', `exported file=${path.basename(res.filePath)} bytes=${payload.length}`);
      })
      .catch((err) => {
        console.error('[Desktop] Story studio export failed:', err);
        diagService.log('ERROR', 'STORY_STUDIO', `export failed: ${err instanceof Error ? err.message : String(err)}`);
      })
      .finally(() => {
        studioExportChunks = null;
        studioExportWriting = false;
      });
  });

  ipcMain.handle('magia:launcher:state', () => launcher.getSnapshot());
  ipcMain.handle('magia:launcher:command', (_event, rawJson: string) =>
    launcher.handleOverlayCommand(rawJson)
  );
  ipcMain.handle('magia:launcher:importPack', (_event, filePath: string) =>
    launcher.importLocalPack(filePath || undefined)
  );
  ipcMain.handle('magia:launcher:downloadAction', (_event, payload: unknown) =>
    launcher.handleDownloadAction(payload as never)
  );

  ipcMain.handle('magia:toggleDevTools', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.webContents.isDevToolsOpened()) {
        mainWindow.webContents.closeDevTools();
      } else {
        mainWindow.webContents.openDevTools({ mode: 'detach' });
      }
    }
    return true;
  });

  ipcMain.on('magia:logCommand', (_event, rawCmd: string) => {
    commandBus.dispatch(rawCmd);
  });

  // Diagnostic Suite IPC handlers
  ipcMain.handle('magia:diag:getState', () => buildDiagStatePayload());
  ipcMain.handle(
    'magia:diag:toggleWindow',
    async (_event, mode?: 'open' | 'toggle' | 'close') => {
      return openOrToggleDiagnosticWindow(mode === 'open' || mode === 'close' ? mode : 'toggle');
    }
  );
  ipcMain.handle('magia:diag:updateSettings', (_event, patch: Partial<DiagnosticSettings>) => {
    const before = diagService.getSettings();
    const after = diagService.updateSettings(patch || {});
    if (
      (before.alwaysOnTop !== after.alwaysOnTop || typeof patch?.alwaysOnTop === 'boolean') &&
      diagnosticWindow &&
      !diagnosticWindow.isDestroyed()
    ) {
      diagnosticWindow.setAlwaysOnTop(Boolean(after.alwaysOnTop));
    }
    if (before.granularity !== after.granularity) {
      diagService.log('INFO', 'MAIN', `diagnostic granularity changed: ${before.granularity} -> ${after.granularity}`);
    }
    if (before.recordingEnabled !== after.recordingEnabled) {
      diagService.log('INFO', 'MAIN', `diagnostic logging ${after.recordingEnabled ? 'enabled' : 'disabled'}`);
    }
    return buildDiagStatePayload();
  });
  ipcMain.handle(
    'magia:diag:readView',
    (_event, req: { view?: 'current' | 'last-error' | 'previous'; maxBytes?: number }) => {
      const view =
        req?.view === 'last-error' || req?.view === 'previous' ? req.view : 'current';
      const maxBytes =
        typeof req?.maxBytes === 'number' && req.maxBytes > 0
          ? Math.min(req.maxBytes, 512 * 1024)
          : 128 * 1024;
      return diagService.readView(view, maxBytes);
    }
  );
  ipcMain.handle('magia:diag:clearUnreadErrors', () => {
    diagService.clearUnreadErrors();
    return buildDiagStatePayload();
  });
  ipcMain.handle(
    'magia:diag:captureScreenshot',
    async (_event, req?: { fullWindow?: boolean; reason?: 'manual' | 'auto-error' }) => {
      return captureGameScreenshot(req);
    }
  );
  ipcMain.on(
    'magia:diag:event',
    (_event, payload: { level?: string; source?: string; message?: string; detail?: string }) => {
      const rawLevel = String(payload?.level || 'INFO').toUpperCase();
      const level: DiagnosticLevel =
        rawLevel === 'DEBUG' ||
        rawLevel === 'INFO' ||
        rawLevel === 'WARN' ||
        rawLevel === 'ERROR' ||
        rawLevel === 'FATAL'
          ? rawLevel
          : 'INFO';
      const source = String(payload?.source || (isGameShellActive ? 'GAME' : 'LAUNCHER'));
      const message = String(payload?.message || '');
      const detail = payload?.detail === 'full' ? 'full' : 'summary';
      if (message) {
        diagService.log(level, source, message, { detail });
      }
    }
  );
  ipcMain.on('magia:diag:route', (_event, rawRoute: unknown) => {
    const route = scrubDiagnosticText(String(rawRoute || '').trim());
    if (!route || route === currentGameRoute) return;
    const prev = currentGameRoute;
    currentGameRoute = route;
    diagService.logNav(`route ${prev} -> ${route}`);
  });
  ipcMain.handle('magia:diag:recStart', (_event, req?: { audio?: boolean; route?: string }) => {
    return diagService.startRecordingSession({
      audio: Boolean(req?.audio),
      route: req?.route || currentGameRoute,
    });
  });
  ipcMain.handle(
    'magia:diag:recChunk',
    (_event, req: { sessionId: string; chunk: Uint8Array }) => {
      if (!req?.sessionId || !req?.chunk) return false;
      return diagService.appendRecordingChunk(req.sessionId, req.chunk);
    }
  );
  ipcMain.handle(
    'magia:diag:recFinish',
    (_event, req: { sessionId: string; durationMs?: number }) => {
      if (!req?.sessionId) return { ok: false, bytes: 0, durationMs: 0 };
      return diagService.finishRecordingSession(req.sessionId, { durationMs: req.durationMs });
    }
  );
  ipcMain.handle(
    'magia:diag:replayChunk',
    (_event, req: { segIndex: number; data: Uint8Array }) => {
      if (typeof req?.segIndex !== 'number' || !req?.data) return false;
      return diagService.saveReplaySegment(req.segIndex, req.data);
    }
  );
  ipcMain.handle('magia:diag:replayCommit', async (_event, req?: { route?: string }) => {
    return diagService.commitReplayBuffer({ route: req?.route || currentGameRoute });
  });
  ipcMain.handle('magia:diag:replayClear', () => {
    diagService.clearReplayBuffer();
    return true;
  });
  ipcMain.handle(
    'magia:diag:exportLogText',
    async (event, req?: { stageSnapshot?: unknown; targetPath?: string }) => {
      let filePath = typeof req?.targetPath === 'string' && req.targetPath ? req.targetPath : '';
      const ownerWin = BrowserWindow.fromWebContents(event.sender) || diagnosticWindow || mainWindow;
      if (!filePath) {
        const defaultName = `magireco-win-diagnostic-${formatFileTimestamp(Date.now())}.txt`;
        const res = await dialog.showSaveDialog(ownerWin || undefined!, {
          title: '导出完整诊断日志 (.txt)',
          defaultPath: defaultName,
          filters: [{ name: 'Diagnostic Log Text', extensions: ['txt'] }],
        });
        if (res.canceled || !res.filePath) {
          return { ok: false, canceled: true };
        }
        filePath = res.filePath;
      }
      const stageSnapshot =
        req?.stageSnapshot !== undefined && req?.stageSnapshot !== null
          ? req.stageSnapshot
          : await collectMainWindowStageSnapshot();
      const envHeader = buildEnvironmentFingerprint();
      const text = diagService.readFullExportText(envHeader, stageSnapshot);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, text, 'utf8');
      fs.renameSync(tmp, filePath);
      const bytes = fs.statSync(filePath).size;
      diagService.logCapture(`export_log file=${path.basename(filePath)} bytes=${bytes}`);
      return { ok: true, fileName: path.basename(filePath), bytes };
    }
  );
  ipcMain.handle(
    'magia:diag:exportDebugBundle',
    async (event, req?: { stageSnapshot?: unknown; targetPath?: string }) => {
      let filePath = typeof req?.targetPath === 'string' && req.targetPath ? req.targetPath : '';
      const ownerWin = BrowserWindow.fromWebContents(event.sender) || diagnosticWindow || mainWindow;
      if (!filePath) {
        const defaultName = `magireco-win-debug-bundle-${formatFileTimestamp(Date.now())}.zip`;
        const res = await dialog.showSaveDialog(ownerWin || undefined!, {
          title: '导出调试现场包 (.zip)',
          defaultPath: defaultName,
          filters: [{ name: 'Debug Bundle ZIP', extensions: ['zip'] }],
        });
        if (res.canceled || !res.filePath) {
          return { ok: false, canceled: true };
        }
        filePath = res.filePath;
      }
      const stageSnapshot =
        req?.stageSnapshot !== undefined && req?.stageSnapshot !== null
          ? req.stageSnapshot
          : await collectMainWindowStageSnapshot();
      const envHeader = buildEnvironmentFingerprint();
      const built = diagService.buildDebugBundleBuffer({
        extraHeader: envHeader,
        stageSnapshot,
        maxScreenshots: 10,
        maxRecordings: 2,
      });
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, built.zipBuffer);
      fs.renameSync(tmp, filePath);
      diagService.logCapture(
        `export_bundle file=${path.basename(filePath)} bytes=${built.zipBuffer.length} screenshots=${built.screenshotCount} recordings=${built.recordingCount}`
      );
      return {
        ok: true,
        fileName: path.basename(filePath),
        bytes: built.zipBuffer.length,
        entryNames: built.entryNames,
        screenshotCount: built.screenshotCount,
        recordingCount: built.recordingCount,
      };
    }
  );
  ipcMain.handle('magia:diag:openDir', async (_event, subPath?: string) => {
    const cleanSub = String(subPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (cleanSub && !cleanSub.includes('..') && !cleanSub.includes('\0')) {
      const target = path.resolve(diagService.diagnosticsDir, cleanSub);
      if (target.startsWith(diagService.diagnosticsDir) && fs.existsSync(target)) {
        if (fs.statSync(target).isFile()) {
          shell.showItemInFolder(target);
          return { ok: true };
        }
        await shell.openPath(target);
        return { ok: true };
      }
    }
    await shell.openPath(diagService.diagnosticsDir);
    return { ok: true };
  });

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    useContentSize: true,
    minWidth: 1024,
    minHeight: 616,
    show: !isAutomatedSmoke || opts.smokeDiag,
    title: 'MagiaRecordLauncher',
    icon: appIcon,
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.resolve(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });
  lastGameContentSize = mainWindow.getContentSize() as [number, number];

  let resizeSnapTimer: NodeJS.Timeout | null = null;
  mainWindow.on('resized', () => {
    if (!mainWindow || mainWindow.isDestroyed() || !isGameShellActive) return;
    if (resizeSnapTimer) clearTimeout(resizeSnapTimer);
    resizeSnapTimer = setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        snapGameWindowAspect(mainWindow);
      }
    }, 24);
  });

  mainWindow.on('enter-full-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      void mainWindow.webContents.executeJavaScript(
        `document.body && document.body.classList.add('is-fullscreen'); window.dispatchEvent(new Event('resize'));`
      ).catch(() => {});
    }
  });
  mainWindow.on('leave-full-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      void mainWindow.webContents.executeJavaScript(
        `document.body && document.body.classList.remove('is-fullscreen'); window.dispatchEvent(new Event('resize'));`
      ).catch(() => {});
    }
  });
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11' && mainWindow && !mainWindow.isDestroyed()) {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      return;
    }
    if (
      !isAutomatedSmoke &&
      input.type === 'keyDown' &&
      !input.isAutoRepeat &&
      !input.control &&
      !input.alt &&
      !input.meta &&
      (input.key === 'F8' || input.key === 'F9' || input.key === 'F10' || input.key === 'F12') &&
      mainWindow &&
      !mainWindow.isDestroyed()
    ) {
      event.preventDefault();
      mainWindow.webContents.send('magia:diag:hotkey', input.key);
    }
  });

  const pageErrors: string[] = [];
  const consoleLogs: string[] = [];
  attachWindowDiagnostics(
    mainWindow,
    () => (isGameShellActive ? 'GAME' : 'LAUNCHER'),
    (level, line) => {
      consoleLogs.push(line);
      if (level === 'error') {
        pageErrors.push(line);
      }
    }
  );

  if (opts.smokeTest) {
    const dispatches: string[] = [];
    runtime.onDispatch((ev) => {
      dispatches.push(`${ev.method} ${ev.url} -> ${ev.status} (${ev.durationMs}ms)`);
    });
    const smokeStart = Date.now();
    const timeout = setTimeout(() => {
      console.error(JSON.stringify({ tag: 'M0_SMOKE_TIMEOUT', dispatches, consoleLogs: consoleLogs.slice(-30) }, null, 2));
      releaseActiveSession();
      app.exit(1);
    }, 12000);

    ipcMain.once(
      'magia:smokeResult',
      (_event, result: { ok: boolean; hash?: string; elapsedMs?: number; error?: string; dayDate?: string }) => {
        clearTimeout(timeout);
        const totalMs = Date.now() - smokeStart;
        const finalStatus = runtime.getStatus();
        console.log(
          JSON.stringify(
            {
              tag: result.ok ? 'M0_SMOKE_PASS' : 'M0_SMOKE_FAIL',
              ...result,
              wallElapsedMs: totalMs,
              dispatchCount: finalStatus.dispatchCount,
              profileId: finalStatus.profileId,
              date: finalStatus.date,
              consoleErrors: pageErrors,
            },
            null,
            2
          )
        );
        releaseActiveSession();
        app.exit(result.ok && pageErrors.length === 0 ? 0 : 1);
      }
    );
  }

  if (opts.direct) {
    const targetSlot = slotLibrary.getSlot(opts.profile);
    const contentClock = buildContentClock(opts.clockMode, opts.date);
    await launchSlotIntoGame(
      {
        slotId: targetSlot.id,
        template: targetSlot.template,
        contentClock,
        draftTime: `${opts.date.replace(/-/g, '/')} 16:00:00`,
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      opts.route
    );
  } else {
    await mainWindow.loadURL(`${runningServer.origin}/_launcher/desktop.html`);
  }

  if (opts.smokeM1) {
    void runM1MultiRouteSmoke({
      mainWindow,
      runningServer,
      runtime,
      slotLibrary,
      launchSlotIntoGame,
      releaseActiveSession,
      pageErrors,
      consoleLogs,
    });
  } else if (opts.smokeM2) {
    void runM2FeatureSmoke({
      mainWindow,
      runningServer,
      runtime,
      slotLibrary,
      launchSlotIntoGame,
      releaseActiveSession,
      pageErrors,
      consoleLogs,
    });
  } else if (opts.smokeM3) {
    void runM3StorySmoke({
      mainWindow,
      runningServer,
      runtime,
      slotLibrary,
      getActiveLease: () => activeLease,
      launchSlotIntoGame,
      releaseActiveSession,
      pageErrors,
      consoleLogs,
    });
  } else if (opts.smokeM4a) {
    void runM4aBattleSmoke({
      mainWindow,
      runningServer,
      runtime,
      slotLibrary,
      getActiveLease: () => activeLease,
      launchSlotIntoGame,
      releaseActiveSession,
      pageErrors,
      consoleLogs,
    });
  } else if (opts.smokeM4b) {
    void runM4bEventMapSmoke({
      mainWindow,
      runningServer,
      runtime,
      slotLibrary,
      getActiveLease: () => activeLease,
      launchSlotIntoGame,
      releaseActiveSession,
      pageErrors,
      consoleLogs,
    });
  } else if (opts.smokeM5a) {
    void runM5aBattleSdSmoke({
      mainWindow,
      runningServer,
      runtime,
      slotLibrary,
      getActiveLease: () => activeLease,
      launchSlotIntoGame,
      releaseActiveSession,
      pageErrors,
      consoleLogs,
    });
  } else if (opts.smokeM5b) {
    void runM5bPresentationSmoke({
      mainWindow,
      runningServer,
      runtime,
      slotLibrary,
      getActiveLease: () => activeLease,
      launchSlotIntoGame,
      releaseActiveSession,
      pageErrors,
      consoleLogs,
    });
  } else if (opts.smokeDiag) {
    void runDiagnosticSuiteSmoke({
      mainWindow,
      runningServer,
      runtime,
      slotLibrary,
      diagService,
      captureGameScreenshot,
      openSaveEditorForSlot,
      launchSlotIntoGame,
      releaseActiveSession,
      pageErrors,
      consoleLogs,
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (diagnosticWindow && !diagnosticWindow.isDestroyed()) {
      diagnosticWindow.close();
    }
  });
}

async function waitForCondition(
  check: () => Promise<boolean>,
  timeoutMs: number,
  label: string
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for ${label} after ${timeoutMs}ms`);
}

async function runM1MultiRouteSmoke(ctx: {
  mainWindow: BrowserWindow;
  runningServer: RunningDesktopServer;
  runtime: OfflineRuntimeManager;
  slotLibrary: SlotLibrary;
  launchSlotIntoGame: (req: LaunchRequest, route?: string) => Promise<void>;
  releaseActiveSession: () => void;
  pageErrors: string[];
  consoleLogs: string[];
}): Promise<void> {
  const t0 = Date.now();
  const routeTimings: Record<string, number> = {};
  try {
    // 1. Verify Launcher Desktop + unmodified vendor-overlay iframe loaded with calendar & 4-axis overrides
    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const badge = document.getElementById('packBadge');
          const f = document.getElementById('overlayFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          const dialog = d && d.getElementById('dialog');
          const shopSel = d && d.getElementById('shopEntry');
          return Boolean(badge && badge.textContent.includes('18/18') && dialog && !dialog.hidden && shopSel && shopSel.options.length > 20);
        })()`);
        return Boolean(ok);
      },
      12000,
      'launcher overlay ready'
    );
    routeTimings['Launcher'] = Date.now() - t0;

    // 2. Launch 'full' slot at 2024-06-08
    const fullClock = buildContentClock('historical', '2024-06-08');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: fullClock,
        draftTime: '2024/06/08 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      '#/MyPage'
    );

    const routesToCheck: ReadonlyArray<{ hash: string; domIds: readonly string[] }> = [
      { hash: '#/MyPage', domIds: ['MyPage'] },
      { hash: '#/GachaTop', domIds: ['GachaTop'] },
      { hash: '#/CharaListTop', domIds: ['charaList', 'charaListElms'] },
      { hash: '#/MemoriaTop', domIds: ['MemoriaTop'] },
      { hash: '#/FormationTop', domIds: ['FormationTop'] },
      { hash: '#/ShopTop', domIds: ['ShopTop'] },
      { hash: '#/PresentList', domIds: ['PresentList'] },
      { hash: '#/MissionTop', domIds: ['MissionList', 'MissionTop'] },
      { hash: '#/PatrolTop', domIds: ['PatrolTop'] },
      { hash: '#/CollectionTop', domIds: ['CollectionTop'] },
      { hash: '#/TopPage', domIds: ['TopPage'] },
    ];

    for (const r of routesToCheck) {
      const rt0 = Date.now();
      if (r.hash !== '#/MyPage') {
        await ctx.mainWindow.webContents.executeJavaScript(
          `(() => {
            const f = document.getElementById('gameFrame');
            f.contentWindow.location.hash = ${JSON.stringify(r.hash)};
          })()`
        );
      }
      await waitForCondition(
        async () => {
          const ok = await ctx.mainWindow.webContents.executeJavaScript(
            `(() => {
              const f = document.getElementById('gameFrame');
              const d = f && f.contentWindow && f.contentWindow.document;
              if (!d) return false;
              const ids = ${JSON.stringify(r.domIds)};
              return ids.some((id) => Boolean(d.getElementById(id)));
            })()`
          );
          return Boolean(ok);
        },
        10000,
        `route ${r.hash}`
      );
      routeTimings[r.hash] = Date.now() - rt0;
    }

    // 3. Historical day +1 advance check (using authoritative offlineHistoricalDay.token)
    const dateBefore = ctx.runtime.getStatus().date;
    const mpReply = ctx.runtime.dispatchSync('GET', '/magica/api/page/MyPage?value=', {});
    const dayPanel = (mpReply.body as Record<string, unknown>)?.offlineHistoricalDay as
      | { token?: string; canAdvance?: boolean }
      | undefined;
    if (!dayPanel || !dayPanel.token) {
      throw new Error(`Missing offlineHistoricalDay token on MyPage`);
    }
    const advReply = ctx.runtime.dispatchSync('POST', '/magica/api/offline/historical-day/advance', {
      expected: dayPanel.token,
    });
    const dateAfter = ctx.runtime.getStatus().date;
    if (advReply.status !== 200 || dateAfter === dateBefore) {
      throw new Error(`Historical day +1 failed: status=${advReply.status}, before=${dateBefore}, after=${dateAfter}`);
    }

    // 4. Cold switch from 'full' to 'progress' (bundled-progress.zip) and verify MyPage loads
    const progStart = Date.now();
    const progClock = buildContentClock('historical', '2024-06-08');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'progress',
        template: 'progress',
        contentClock: progClock,
        draftTime: '2024/06/08 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      '#/MyPage'
    );
    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          return Boolean(d && d.getElementById('MyPage'));
        })()`);
        return Boolean(ok);
      },
      10000,
      'progress slot MyPage'
    );
    routeTimings['ColdSwitch:progress->MyPage'] = Date.now() - progStart;

    const ok = ctx.pageErrors.length === 0;
    console.log(
      JSON.stringify(
        {
          tag: ok ? 'M1_SMOKE_PASS' : 'M1_SMOKE_FAIL',
          wallElapsedMs: Date.now() - t0,
          routesVerified: routesToCheck.length,
          routeTimings,
          dayAdvance: { before: dateBefore, after: dateAfter },
          finalSlot: ctx.runtime.getStatus().profileId,
          consoleErrors: ctx.pageErrors,
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(ok ? 0 : 1);
  } catch (err) {
    console.error(
      JSON.stringify(
        {
          tag: 'M1_SMOKE_FAIL',
          error: err instanceof Error ? err.message : String(err),
          routeTimings,
          consoleErrors: ctx.pageErrors,
          consoleLogs: ctx.consoleLogs.slice(-30),
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(1);
  }
}

async function runM2FeatureSmoke(ctx: {
  mainWindow: BrowserWindow;
  runningServer: RunningDesktopServer;
  runtime: OfflineRuntimeManager;
  slotLibrary: SlotLibrary;
  launchSlotIntoGame: (
    req: LaunchRequest,
    route?: string,
    launchOpts?: { showSplash?: boolean }
  ) => Promise<void>;
  releaseActiveSession: () => void;
  pageErrors: string[];
  consoleLogs: string[];
}): Promise<void> {
  const t0 = Date.now();
  const checks: Record<string, unknown> = {};
  try {
    // 1. Launcher Download Wizard UI & Single-Thread Toggle check
    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const badge = document.getElementById('packBadge');
          const btn = document.getElementById('btnDownloadWizard');
          return Boolean(badge && badge.textContent.includes('18/18') && btn);
        })()`);
        return Boolean(ok);
      },
      12000,
      'launcher download wizard button'
    );

    const wizardCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      document.getElementById('btnDownloadWizard').click();
      await new Promise((r) => setTimeout(r, 80));
      const open = !document.getElementById('downloadWizardBackdrop').hidden;
      const rows = document.querySelectorAll('#dlPackList li').length;
      const mirrors = document.querySelectorAll('#dlMirrorSelect option').length;
      const toggle = document.getElementById('dlSingleThreadToggle');
      toggle.checked = true;
      toggle.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 120));
      const stateRes = await fetch('/_launcher/api/state', { cache: 'no-store' }).then((r) => r.json());
      const singleThreadEnabled = Boolean(stateRes.downloader && stateRes.downloader.singleThreadReliable);
      toggle.checked = false;
      toggle.dispatchEvent(new Event('change'));
      document.getElementById('btnCloseWizard').click();
      return { open, rows, mirrors, singleThreadEnabled };
    })()`);
    if (!wizardCheck.open || wizardCheck.rows !== 18 || wizardCheck.mirrors < 3 || !wizardCheck.singleThreadEnabled) {
      throw new Error(`Launcher download wizard check failed: ${JSON.stringify(wizardCheck)}`);
    }
    checks.downloadWizard = wizardCheck;

    // 2. Launch 'full' slot into #/TopPage with Android-parity startup splash (ANIPLEX -> f4samurai)
    //    + full toppage_bg_02 MOV main flame_event director (BGM/SE/6-way title voice/particles) -> click #touchScreen -> #/MyPage
    const fullClock = buildContentClock('historical', '2024-06-08');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: fullClock,
        draftTime: '2024/06/08 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      '#/TopPage',
      { showSplash: true }
    );

    // 2a. Verify ANIPLEX (logo01) shows, tap advances to f4samurai (logo02), second tap enters TopPage
    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const st = window.__MAGIA_SPLASH_STATE__;
          return Boolean(st && st.active && st.logosShown.includes('logo01'));
        })()`);
        return Boolean(ok);
      },
      8000,
      'startup splash logo01 (ANIPLEX)'
    );
    await ctx.mainWindow.webContents.executeJavaScript(`document.getElementById('startupSplashOverlay').click();`);
    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const st = window.__MAGIA_SPLASH_STATE__;
          return Boolean(st && st.logosShown.includes('logo02'));
        })()`);
        return Boolean(ok);
      },
      8000,
      'startup splash logo02 (f4samurai)'
    );
    await ctx.mainWindow.webContents.executeJavaScript(`document.getElementById('startupSplashOverlay').click();`);

    // 2b. Verify TopScene MOV main director runs full flame_event timeline (BGM, SE, particles, 6-way title voice, web_show_touch)
    await waitForCondition(
      async () => {
        const ready = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          const sr = window.__MAGIA_STAGE_RUNTIME__ && window.__MAGIA_STAGE_RUNTIME__.getDiagnostics();
          const mr = window.__MAGIA_MEDIA_RUNTIME__ && window.__MAGIA_MEDIA_RUNTIME__.getDiagnostics();
          const topBg = sr && Array.isArray(sr.bgHistory) && sr.bgHistory.some((b) => b.filename === 'toppage_bg_02.ExportJson');
          const evs = (sr && Array.isArray(sr.topDirectorEvents)) ? sr.topDirectorEvents : [];
          return Boolean(
            d &&
            d.getElementById('TopPage') &&
            d.getElementById('touchScreen') &&
            topBg &&
            sr.topParticleCount >= 6 &&
            /^vo_game_0001_0[0-5]$/.test(String(sr.lastTopTitleVoice || '')) &&
            evs.includes('web_show_touch') &&
            mr &&
            /^bgm00_system0[12]$/.test(String(mr.lastBgmName || ''))
          );
        })()`);
        return Boolean(ready);
      },
      18000,
      'TopPage title screen + TopScene director/particles/voice'
    );

    const topPageCheck = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const d = f.contentWindow.document;
      const sr = window.__MAGIA_STAGE_RUNTIME__.getDiagnostics();
      const mr = window.__MAGIA_MEDIA_RUNTIME__.getDiagnostics();
      const sp = window.__MAGIA_SPLASH_STATE__;
      const touchEl = d.getElementById('touchScreen');
      const bg = sr.bgHistory.find((b) => b.filename === 'toppage_bg_02.ExportJson') || null;
      const hostRect = document.getElementById('viewportHost').getBoundingClientRect();
      const stageRect = document.getElementById('stageRoot').getBoundingClientRect();
      const brandBadge = document.querySelector('#desktopBar .brand .badge');
      if (touchEl) touchEl.click();
      return {
        windowTitle: document.title,
        brandText: brandBadge ? brandBadge.textContent : '',
        stageFillDeltaX: Math.round(Math.abs(hostRect.width - stageRect.width)),
        stageFillDeltaY: Math.round(Math.abs(hostRect.height - stageRect.height)),
        splashLogos: sp ? sp.logosShown : [],
        topPageMounted: Boolean(d.getElementById('TopPage')),
        topBgFile: bg ? bg.filename : null,
        topBgMode: bg ? bg.mode : null,
        topParticleCount: sr.topParticleCount,
        topDirectorEvents: sr.topDirectorEvents,
        topTitleVoice: sr.lastTopTitleVoice,
        topBgmName: mr.lastBgmName,
      };
    })()`);
    checks.topPageEntry = topPageCheck;

    await waitForCondition(
      async () => {
        const ready = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          const sr = window.__MAGIA_STAGE_RUNTIME__ && window.__MAGIA_STAGE_RUNTIME__.getDiagnostics();
          const mr = window.__MAGIA_MEDIA_RUNTIME__ && window.__MAGIA_MEDIA_RUNTIME__.getDiagnostics();
          const readyEl = d && d.getElementById('ready');
          const readyCleared = !readyEl || getComputedStyle(readyEl).display === 'none' || !readyEl.className;
          return Boolean(
            d &&
            d.getElementById('MyPage') &&
            readyCleared &&
            sr &&
            sr.bgHistory.length > 0 &&
            mr &&
            mr.lastBgm &&
            mr.lastBgm.loop &&
            mr.lastBgm.loop.enabled
          );
        })()`);
        return Boolean(ready);
      },
      12000,
      'MyPage stage BG + BGM'
    ).catch(async (err) => {
      const diag = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
        const f = document.getElementById('gameFrame');
        return {
          sr: window.__MAGIA_STAGE_RUNTIME__ && window.__MAGIA_STAGE_RUNTIME__.getDiagnostics(),
          mr: window.__MAGIA_MEDIA_RUNTIME__ && window.__MAGIA_MEDIA_RUNTIME__.getDiagnostics(),
          cmds: f && f.contentWindow && f.contentWindow.__MAGIA_COMMAND_LOG__ ? f.contentWindow.__MAGIA_COMMAND_LOG__.slice(-20) : [],
          hasMyPage: Boolean(f && f.contentWindow && f.contentWindow.document && f.contentWindow.document.getElementById('MyPage')),
        };
      })()`).catch(() => null);
      checks.myPageTimeoutDiag = diag;
      throw err;
    });

    // Wait for MyPage startup sequence (login stories / announcement popup / tapBlock release) to become interactive
    await waitForCondition(
      async () => {
        const interactive = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          if (!d || !d.getElementById('MyPage')) return false;
          const tb = getComputedStyle(d.getElementById('tapBlock')).display;
          const ftb = getComputedStyle(d.getElementById('forceTapBlock')).display;
          return tb === 'none' && ftb === 'none';
        })()`);
        return Boolean(interactive);
      },
      15000,
      'MyPage tapBlock release'
    ).catch(async (err) => {
      const diag = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
        const f = document.getElementById('gameFrame');
        const d = f && f.contentWindow && f.contentWindow.document;
        return {
          tapBlock: d && getComputedStyle(d.getElementById('tapBlock')).display,
          forceTapBlock: d && getComputedStyle(d.getElementById('forceTapBlock')).display,
          loading: d && getComputedStyle(d.getElementById('loading')).display,
          readyClass: d && d.getElementById('ready').className,
          popupChildren: d && d.getElementById('popupArea').children.length,
          popupText: d && d.getElementById('popupArea').textContent.slice(0, 120),
          cmds: f && f.contentWindow && f.contentWindow.__MAGIA_COMMAND_LOG__ ? f.contentWindow.__MAGIA_COMMAND_LOG__.slice(-15) : [],
        };
      })()`).catch(() => null);
      checks.tapBlockStuckDiag = diag;
      throw err;
    });

    const mediaAudioCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const seRes = await fetch('/_media/audio/resolve?track=se&key=1002_decision_s').then((r) => r.json());
      const voRes = await fetch('/_media/audio/resolve?track=voice&key=vo_char_1001_00_01').then((r) => r.json());
      const sr = window.__MAGIA_STAGE_RUNTIME__.getDiagnostics();
      const mr = window.__MAGIA_MEDIA_RUNTIME__.getDiagnostics();
      const f = document.getElementById('gameFrame');
      const d = f.contentWindow.document;
      const common = f.contentWindow.require('backboneCommon');
      // If AnnouncePopup or another startup popup is open, close it by clicking its close button!
      const closeBtn = d.querySelector('#popupArea .popupCloseBtn, #popupArea .cancelBtn, #popupArea .decideBtn');
      let closedStartupPopup = false;
      if (closeBtn) {
        const cr = closeBtn.getBoundingClientRect();
        const hitClose = d.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2);
        if (hitClose && closeBtn.contains(hitClose)) {
          closeBtn.click();
          closedStartupPopup = true;
          await new Promise((r) => setTimeout(r, 400));
        }
      }
      const menuBtn = d.querySelector('#menu .gacha, #menu .chara, #gacha, #config, .linkBtn');
      const rect = menuBtn ? menuBtn.getBoundingClientRect() : null;
      const hitEl = rect ? d.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) : null;
      const hitId = hitEl ? (hitEl.id || hitEl.className || hitEl.tagName) : null;
      const blockedByOverlay = Boolean(hitEl && ['overlapContainer', 'tapBlock', 'forceTapBlock', 'ready', 'loading', 'popupArea'].includes(hitEl.id));
      const tapBlockDisp = getComputedStyle(d.getElementById('tapBlock')).display;
      const forceTapBlockDisp = getComputedStyle(d.getElementById('forceTapBlock')).display;
      const overlapPE = getComputedStyle(d.getElementById('overlapContainer')).pointerEvents;
      return {
        bgCount: sr.bgHistory.length,
        bgUrl: sr.bgHistory[sr.bgHistory.length - 1]?.imgUrl || null,
        l2dMode: sr.l2dMode,
        lastBgmName: mr.lastBgmName,
        bgmLoopValid: Boolean(mr.lastBgm && mr.lastBgm.loop && mr.lastBgm.loop.endSample > mr.lastBgm.loop.startSample),
        seDecoded: Boolean(seRes.ok && seRes.url),
        voiceDecoded: Boolean(voRes.ok && voRes.url),
        cgti: common && common.cgti,
        closedStartupPopup,
        hitId,
        blockedByOverlay,
        tapBlockDisp,
        forceTapBlockDisp,
        overlapPE,
      };
    })()`);
    if (
      !mediaAudioCheck.bgmLoopValid ||
      !mediaAudioCheck.seDecoded ||
      !mediaAudioCheck.voiceDecoded ||
      mediaAudioCheck.cgti !== 'click' ||
      mediaAudioCheck.blockedByOverlay ||
      mediaAudioCheck.overlapPE !== 'none'
    ) {
      throw new Error(`MyPage stage/audio/clickability check failed: ${JSON.stringify(mediaAudioCheck)}`);
    }
    checks.myPageStageMedia = mediaAudioCheck;

    // 3. Live2D (311) + Multi-line Chinese ArchiveCaption (481) without 3-line truncation & without 481 moving character
    const captionCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const longText = '环彩羽：今天神滨市的风吹起来格外温柔呢，大家一起在调整屋整理记忆结晶、回顾主线剧情、准备精神强化盘的时候，再长的中文台词也应该完整换行显示，绝对不会被原版的三行上限截断，末尾校验词【完整保留】！';
      const f = document.getElementById('gameFrame');
      f.contentWindow.androidCommand.jsCallback('game:311,' + JSON.stringify({ id: '100100', x: 380, y: 288 }));
      await new Promise((r) => setTimeout(r, 150));
      const posBefore481 = { x: window.__MAGIA_STAGE_RUNTIME__.currentL2d?.x, y: window.__MAGIA_STAGE_RUNTIME__.currentL2d?.y };
      f.contentWindow.androidCommand.jsCallback('game:481,' + JSON.stringify({
        id: '100100',
        x: 123,
        y: 456,
        type: 1,
        voice: 'vo_char_1001_00_01',
        text: longText,
        txtVisible: true,
      }));
      await new Promise((r) => setTimeout(r, 300));
      const posAfter481 = { x: window.__MAGIA_STAGE_RUNTIME__.currentL2d?.x, y: window.__MAGIA_STAGE_RUNTIME__.currentL2d?.y };
      const sr = window.__MAGIA_STAGE_RUNTIME__.getDiagnostics();
      const capEl = document.getElementById('stageCaptionText');
      const rendered = capEl ? capEl.textContent : '';
      const lineCount = rendered ? rendered.split('\\n').length : 0;
      const preservedTail = rendered.replace(/\\n/g, '').includes('【完整保留】');
      // Also verify real home-voice subtitle auto-lookup from general/<charaId><prefix>.json (even for costume 100101!)
      f.contentWindow.androidCommand.jsCallback('game:481,' + JSON.stringify({
        id: '100101',
        x: 200,
        y: 300,
        voice: 'vo_char_1001_00_41',
      }));
      let autoLookupMatched = false;
      const capDeadline = Date.now() + 3000;
      while (Date.now() < capDeadline) {
        const txt = capEl ? capEl.textContent : '';
        if (txt.replace(/\\n/g, '').includes('妈妈教给我的料理')) {
          autoLookupMatched = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 80));
      }
      const srFinal = window.__MAGIA_STAGE_RUNTIME__.getDiagnostics();
      const stageRt = window.__MAGIA_STAGE_RUNTIME__;
      const activeModel = stageRt && stageRt.activePixiModel;
      // Verify beforeModelUpdate hook actively writes ParamMouthOpenY into coreModel right before coreModel.update()
      let lipSyncHookApplied = false;
      if (activeModel && activeModel.internalModel && activeModel.internalModel.coreModel) {
        const prevOpenY = stageRt.lipOpenY;
        const prevActive = stageRt.lipActive;
        stageRt.lipActive = true;
        stageRt.lipOpenY = 0.77;
        let observedInHook = 0;
        const probe = () => {
          observedInHook = activeModel.internalModel.coreModel.getParameterValueById('ParamMouthOpenY');
        };
        activeModel.internalModel.once('beforeModelUpdate', probe);
        activeModel.internalModel.update(16, performance.now());
        stageRt.lipOpenY = prevOpenY;
        stageRt.lipActive = prevActive;
        lipSyncHookApplied = Math.abs(observedInHook - 0.77) < 0.01;
      }
      return {
        activeL2dId: srFinal.activeL2dId,
        posBefore481,
        posAfter481,
        posUnchanged: posBefore481.x === 380 && posAfter481.x === 380 && posAfter481.y === 288,
        lineCount,
        preservedTail,
        autoLookupMatched,
        captionLines: sr.lastCaption && sr.lastCaption.lines,
        lipSyncHooked: Boolean(activeModel && activeModel.__magiaLipSyncHooked),
        lipSyncHookApplied,
        lipSyncBeforeModelUpdates: window.__MAGIA_STAGE_RUNTIME__.getDiagnostics().lipSyncBeforeModelUpdates,
      };
    })()`);
    if (
      captionCheck.activeL2dId !== '100101' ||
      !captionCheck.posUnchanged ||
      !captionCheck.lipSyncHooked ||
      !captionCheck.lipSyncHookApplied ||
      captionCheck.lineCount < 4 ||
      !captionCheck.preservedTail ||
      !captionCheck.autoLookupMatched
    ) {
      throw new Error(`Live2D/ArchiveCaption check failed: ${JSON.stringify(captionCheck)}`);
    }
    checks.archiveCaption = captionCheck;

    // 4. Emotion Board (1000-1004): mount real character tree, zoom 1002, click unlockable node, unlock 1003
    const listReply = ctx.runtime.dispatchSync('GET', '/magica/api/page/CharaListTop?value=userCardList', {});
    const userCards = (listReply.body as { userCardList?: Array<{ id?: string; card?: { charaNo?: number } }> })
      ?.userCardList;
    const targetCard =
      (userCards || []).find((c) => c.card?.charaNo === 1001 && c.id) || (userCards || []).find((c) => c.id);
    if (!targetCard || !targetCard.id) {
      throw new Error('Could not find a userCardId for Emotion Board smoke test');
    }

    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      f.contentWindow.location.hash = ${JSON.stringify(`#/CharaEnhancementTree/${targetCard.id}`)};
    })()`);

    await waitForCondition(
      async () => {
        const ready = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const eb = window.__MAGIA_EMOTION_BOARD__;
          const diag = eb && eb.getDiagnostics();
          return Boolean(diag && diag.mounted && diag.nodeCount >= 80);
        })()`);
        return Boolean(ready);
      },
      12000,
      'Emotion Board 1000 mount'
    );

    const emotionCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const eb = window.__MAGIA_EMOTION_BOARD__;
      const f = document.getElementById('gameFrame');
      const d = f.contentWindow.document;
      const hasDebugScroll = Boolean(d.getElementById('debugScrollOuter'));

      // Zoom 1002 -> 50%
      f.contentWindow.androidCommand.jsCallback('game:1002,' + JSON.stringify({ scale: 50 }));
      await new Promise((r) => setTimeout(r, 80));
      const scaleAfter1002 = eb.getDiagnostics().scale;

      // Restore 100% and pick a non-START node inside viewport (status 2 unlockable or closest to START)
      f.contentWindow.androidCommand.jsCallback('game:1002,' + JSON.stringify({ scale: 100 }));
      await new Promise((r) => setTimeout(r, 80));
      let pickNode = null;
      for (const n of eb.nodes.values()) {
        if (n.type === 1) continue;
        const tx = n.pointX * eb.scale - eb.camX;
        const ty = n.pointY * eb.scale - eb.camY;
        if (tx >= 80 && tx <= 944 && ty >= 80 && ty <= 496) {
          if (n.status === 2) { pickNode = n; break; }
          if (!pickNode) pickNode = n;
        }
      }
      // Compute screen position of pickNode in logical 1024x576 space
      const sx = pickNode.pointX * eb.scale - eb.camX;
      const sy = pickNode.pointY * eb.scale - eb.camY;
      // Simulate desktop mouse click through #touchWrap -> PointerEvent adapter sends cmd 5 & cmd 7
      const touchWrap = d.getElementById('touchWrap');
      const rect = d.documentElement.getBoundingClientRect();
      const clientX = rect.left + (sx / 1024) * rect.width;
      const clientY = rect.top + (sy / 576) * rect.height;
      touchWrap.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, pointerType: 'mouse', clientX, clientY, button: 0, bubbles: true }));
      touchWrap.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, pointerType: 'mouse', clientX, clientY, button: 0, bubbles: true }));
      await new Promise((r) => setTimeout(r, 250));
      const pointData = d.getElementById('pointData');
      const pointDataShown = Boolean(pointData && pointData.classList.contains('show'));
      const selectedId = eb.getDiagnostics().selectedCellId;

      // Test 1003 LIFO unlock callback
      let unlockCb = false;
      const origCb = f.contentWindow.nativeCallback;
      f.contentWindow.nativeCallback = function () {
        unlockCb = true;
        if (typeof origCb === 'function') origCb.apply(this, arguments);
      };
      f.contentWindow.androidCommand.jsCallback('game:1003,' + JSON.stringify({
        aplayList: [{ charaEnhancementCellId: pickNode.cellId }],
      }));
      const deadline = Date.now() + 4000;
      while (!unlockCb && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 80));
      }
      f.contentWindow.nativeCallback = origCb;

      return {
        nodeCount: eb.getDiagnostics().nodeCount,
        hasDebugScroll,
        scaleAfter1002,
        selectedId,
        expectedCellId: pickNode.cellId,
        pointDataShown,
        unlockCb,
      };
    })()`);
    if (
      emotionCheck.hasDebugScroll ||
      Math.abs(emotionCheck.scaleAfter1002 - 0.5) > 0.01 ||
      emotionCheck.selectedId !== emotionCheck.expectedCellId ||
      !emotionCheck.pointDataShown ||
      !emotionCheck.unlockCb
    ) {
      throw new Error(`Emotion Board check failed: ${JSON.stringify(emotionCheck)}`);
    }
    checks.emotionBoard = emotionCheck;

    // 5. Video (361 chara movie + 351 OP movie real WebM frame decode) + Gacha (231) exact callback contracts
    const videoAndGachaCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const vid = document.getElementById('movieVideo');
      const ov = document.getElementById('movieOverlay');
      const origCb = f.contentWindow.nativeCallback;

      async function verifyMovieCmd(cmdStr) {
        let cbCount = 0;
        let cbArgsLen = -1;
        f.contentWindow.nativeCallback = function () {
          cbCount += 1;
          cbArgsLen = arguments.length;
        };
        f.contentWindow.androidCommand.jsCallback(cmdStr);
        const rDeadline = Date.now() + 20000;
        while (
          (ov.classList.contains('hidden') ||
            vid.readyState < 2 ||
            vid.videoWidth === 0 ||
            window.__MAGIA_MEDIA_RUNTIME__.movieState.state !== 3) &&
          Date.now() < rDeadline
        ) {
          await new Promise((r) => setTimeout(r, 100));
        }
        const info = {
          shown: !ov.classList.contains('hidden'),
          readyState: vid.readyState,
          videoWidth: vid.videoWidth,
          videoHeight: vid.videoHeight,
          duration: Number.isFinite(vid.duration) ? Math.round(vid.duration * 10) / 10 : 0,
          errorCode: vid.error ? vid.error.code : null,
        };
        ov.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse', button: 0 }));
        await new Promise((r) => setTimeout(r, 150));
        info.hiddenAfterSkip = ov.classList.contains('hidden');
        info.cbCount = cbCount;
        info.cbArgsLen = cbArgsLen;
        return info;
      }

      const charaMovie = await verifyMovieCmd('game:361,movie_1001.usm');
      const opMovie = await verifyMovieCmd('game:351,resource/movie/other/op_movie2.usm');

      // 231 Gacha -> skip -> exact "GachaResult" callback
      let gachaCbArg = null;
      f.contentWindow.nativeCallback = function (arg) {
        gachaCbArg = arg;
      };
      f.contentWindow.androidCommand.jsCallback('game:231,' + JSON.stringify({
        gachaAnimation: {
          gachaResultList: [{ type: 'CARD', displayName: '环彩羽', rarity: 'RANK_4' }],
        },
      }));
      await new Promise((r) => setTimeout(r, 120));
      const skipBtn = document.querySelector('#stageOverlayScene button');
      const gachaSceneShown = Boolean(skipBtn);
      if (skipBtn) skipBtn.click();
      await new Promise((r) => setTimeout(r, 120));
      f.contentWindow.nativeCallback = origCb;

      return {
        charaMovie,
        opMovie,
        gachaSceneShown,
        gachaCbArg,
      };
    })()`);
    if (
      !videoAndGachaCheck.charaMovie.shown ||
      videoAndGachaCheck.charaMovie.videoWidth < 1280 ||
      videoAndGachaCheck.charaMovie.readyState < 2 ||
      videoAndGachaCheck.charaMovie.errorCode !== null ||
      videoAndGachaCheck.charaMovie.duration < 10 ||
      !videoAndGachaCheck.charaMovie.hiddenAfterSkip ||
      videoAndGachaCheck.charaMovie.cbCount < 1 ||
      videoAndGachaCheck.charaMovie.cbArgsLen !== 0 ||
      !videoAndGachaCheck.opMovie.shown ||
      videoAndGachaCheck.opMovie.videoWidth < 1280 ||
      videoAndGachaCheck.opMovie.readyState < 2 ||
      videoAndGachaCheck.opMovie.errorCode !== null ||
      videoAndGachaCheck.opMovie.duration < 80 ||
      !videoAndGachaCheck.opMovie.hiddenAfterSkip ||
      videoAndGachaCheck.opMovie.cbCount < 1 ||
      videoAndGachaCheck.opMovie.cbArgsLen !== 0 ||
      !videoAndGachaCheck.gachaSceneShown ||
      videoAndGachaCheck.gachaCbArg !== 'GachaResult'
    ) {
      throw new Error(`Video/Gacha check failed: ${JSON.stringify(videoAndGachaCheck)}`);
    }
    checks.videoAndGacha = videoAndGachaCheck;

    // 6. Universal desktop scroll check: ShopTop vertical + horizontal tabs & CharaListTop horizontal strip
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      f.contentWindow.location.hash = '#/ShopTop';
    })()`);
    await waitForCondition(
      async () => {
        const ready = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          if (!d) return false;
          const btnWrap = d.getElementById('btnWrap');
          const lists = d.getElementById('lists');
          return Boolean(btnWrap && btnWrap.querySelectorAll('li').length > 0 && lists && lists.children.length > 0);
        })()`);
        return Boolean(ready);
      },
      12000,
      'ShopTop list ready'
    );

    const shopScrollCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const d = w.document;
      await new Promise((r) => setTimeout(r, 250));

      const common = w.require('backboneCommon');
      const vKeys = Object.keys(common.scrollArr || {});
      const hKeys = Object.keys(common.scrollArrX || {});

      // Find vertical list target inside ShopTop
      let vTarget = null;
      let vCand = null;
      for (const k of vKeys) {
        const e = common.scrollArr[k];
        if (!e || e.thisPage !== common.location) continue;
        const outer = d.getElementById(e.targetId);
        if (!outer) continue;
        const inner = outer.getElementsByClassName(e.innerClass)[0];
        if (!inner) continue;
        const cand = w.__MAGIA_FIND_SCROLL__(inner.firstElementChild || inner);
        if (cand && cand.kind === 'vertical') {
          vTarget = inner.firstElementChild || inner;
          vCand = cand;
          break;
        }
      }

      let vWheelSync = 0;
      let vWheelMid = 0;
      let vWheelAfter = 0;
      let vDragAfter = 0;
      let vDragInertiaAfter = 0;
      let vClickSuppressed = false;
      if (vTarget && vCand) {
        vTarget.dispatchEvent(new w.WheelEvent('wheel', { deltaY: 120, deltaMode: 0, bubbles: true, cancelable: true }));
        vWheelSync = vCand.entry.scrollCount;
        await new Promise((r) => setTimeout(r, 45));
        vWheelMid = vCand.entry.scrollCount;
        await new Promise((r) => setTimeout(r, 320));
        vWheelAfter = vCand.entry.scrollCount;
        // Timed flick-drag upward (clientY decreases over ~60ms) -> scrolls further down + natural release inertia
        vTarget.dispatchEvent(new w.PointerEvent('pointerdown', { pointerId: 11, pointerType: 'mouse', button: 0, buttons: 1, clientX: 600, clientY: 320, bubbles: true }));
        await new Promise((r) => setTimeout(r, 20));
        vTarget.dispatchEvent(new w.PointerEvent('pointermove', { pointerId: 11, pointerType: 'mouse', button: 0, buttons: 1, clientX: 600, clientY: 285, bubbles: true }));
        await new Promise((r) => setTimeout(r, 20));
        vTarget.dispatchEvent(new w.PointerEvent('pointermove', { pointerId: 11, pointerType: 'mouse', button: 0, buttons: 1, clientX: 600, clientY: 250, bubbles: true }));
        await new Promise((r) => setTimeout(r, 20));
        vTarget.dispatchEvent(new w.PointerEvent('pointermove', { pointerId: 11, pointerType: 'mouse', button: 0, buttons: 1, clientX: 600, clientY: 220, bubbles: true }));
        vTarget.dispatchEvent(new w.PointerEvent('pointerup', { pointerId: 11, pointerType: 'mouse', button: 0, buttons: 0, clientX: 600, clientY: 220, bubbles: true }));
        vDragAfter = vCand.entry.scrollCount;
        let sawBubbleClick = false;
        const onClick = () => { sawBubbleClick = true; };
        vTarget.addEventListener('click', onClick);
        vTarget.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
        vTarget.removeEventListener('click', onClick);
        vClickSuppressed = !sawBubbleClick;
        await new Promise((r) => setTimeout(r, 420));
        vDragInertiaAfter = vCand.entry.scrollCount;
      }

      // Find horizontal tab strip (#btnWrap)
      const btnWrap = d.getElementById('btnWrap');
      const hInner = btnWrap && btnWrap.getElementsByClassName('btnScrollInner')[0];
      const hTarget = (hInner && hInner.firstElementChild) || hInner;
      const hCand = hTarget ? w.__MAGIA_FIND_SCROLL__(hTarget) : null;
      let hWheelDownSync = 0;
      let hWheelDownAfter = 0;
      let hWheelUpAfter = 0;
      let hDragAfter = 0;
      if (hTarget && hCand && hCand.kind === 'horizontal') {
        // Wheel DOWN (deltaY > 0) must smoothly slide horizontal list right-to-left (scrollCount < 0)
        hTarget.dispatchEvent(new w.WheelEvent('wheel', { deltaY: 120, deltaMode: 0, bubbles: true, cancelable: true }));
        hWheelDownSync = hCand.entry.scrollCount;
        await new Promise((r) => setTimeout(r, 350));
        hWheelDownAfter = hCand.entry.scrollCount;
        // Wheel UP (deltaY < 0) smoothly slides left-to-right (scrollCount increases toward 0)
        hTarget.dispatchEvent(new w.WheelEvent('wheel', { deltaY: -60, deltaMode: 0, bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 350));
        hWheelUpAfter = hCand.entry.scrollCount;
        // Mouse hold-and-drag right-to-left (clientX decreases) -> scrollCount decreases further
        hTarget.dispatchEvent(new w.PointerEvent('pointerdown', { pointerId: 12, pointerType: 'mouse', button: 0, buttons: 1, clientX: 600, clientY: 530, bubbles: true }));
        hTarget.dispatchEvent(new w.PointerEvent('pointermove', { pointerId: 12, pointerType: 'mouse', button: 0, buttons: 1, clientX: 500, clientY: 530, bubbles: true }));
        hTarget.dispatchEvent(new w.PointerEvent('pointerup', { pointerId: 12, pointerType: 'mouse', button: 0, buttons: 0, clientX: 500, clientY: 530, bubbles: true }));
        hDragAfter = hCand.entry.scrollCount;
      }

      return {
        vKeys,
        hKeys,
        vFound: Boolean(vCand),
        vTargetId: vCand ? vCand.entry.targetId : null,
        vWheelSync,
        vWheelMid,
        vWheelAfter,
        vSmoothContinuous: vWheelSync === 0 && vWheelMid < 0 && vWheelAfter < vWheelMid,
        vDragAfter,
        vDragInertiaAfter,
        vDragHasInertia: vDragInertiaAfter < vDragAfter,
        vClickSuppressed,
        hFound: Boolean(hCand && hCand.kind === 'horizontal'),
        hTargetId: hCand && hCand.entry ? hCand.entry.targetId : null,
        hWheelDownSync,
        hWheelDownAfter,
        hWheelUpAfter,
        hDragAfter,
      };
    })()`);
    if (
      !shopScrollCheck.vFound ||
      !shopScrollCheck.vSmoothContinuous ||
      !(shopScrollCheck.vWheelAfter < 0) ||
      !(shopScrollCheck.vDragAfter < shopScrollCheck.vWheelAfter) ||
      !shopScrollCheck.vDragHasInertia ||
      !shopScrollCheck.vClickSuppressed ||
      !shopScrollCheck.hFound ||
      shopScrollCheck.hWheelDownSync !== 0 ||
      !(shopScrollCheck.hWheelDownAfter < 0) ||
      !(shopScrollCheck.hWheelUpAfter > shopScrollCheck.hWheelDownAfter) ||
      !(shopScrollCheck.hDragAfter < shopScrollCheck.hWheelUpAfter)
    ) {
      throw new Error(`ShopTop desktop scroll check failed: ${JSON.stringify(shopScrollCheck)}`);
    }

    // Also verify CharaListTop bottom horizontal character carousel
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      f.contentWindow.location.hash = '#/CharaListTop';
    })()`);
    await waitForCondition(
      async () => {
        const ready = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          if (!d) return false;
          const wrap = d.getElementById('charaListScrollWrap');
          return Boolean(wrap && wrap.querySelectorAll('li').length > 5);
        })()`);
        return Boolean(ready);
      },
      12000,
      'CharaListTop strip ready'
    );
    const charaScrollCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const d = w.document;
      await new Promise((r) => setTimeout(r, 250));
      const common = w.require('backboneCommon');
      const wrap = d.getElementById('charaListScrollWrap');
      const item = wrap && wrap.querySelector('li');
      const cand = item ? w.__MAGIA_FIND_SCROLL__(item) : null;
      let wheelDownAfter = 0;
      let dragAfter = 0;
      if (item && cand && cand.kind === 'horizontal') {
        item.dispatchEvent(new w.WheelEvent('wheel', { deltaY: 120, deltaMode: 0, bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 350));
        wheelDownAfter = cand.entry.scrollCount;
        item.dispatchEvent(new w.PointerEvent('pointerdown', { pointerId: 13, pointerType: 'mouse', button: 0, buttons: 1, clientX: 500, clientY: 520, bubbles: true }));
        item.dispatchEvent(new w.PointerEvent('pointermove', { pointerId: 13, pointerType: 'mouse', button: 0, buttons: 1, clientX: 400, clientY: 520, bubbles: true }));
        item.dispatchEvent(new w.PointerEvent('pointerup', { pointerId: 13, pointerType: 'mouse', button: 0, buttons: 0, clientX: 400, clientY: 520, bubbles: true }));
        dragAfter = cand.entry.scrollCount;
      }
      return {
        found: Boolean(cand && cand.kind === 'horizontal'),
        wheelDownAfter,
        dragAfter,
        lastScrollCountX: common.lastScrollCountX,
      };
    })()`);
    if (
      !charaScrollCheck.found ||
      !(charaScrollCheck.wheelDownAfter < 0) ||
      !(charaScrollCheck.dragAfter < charaScrollCheck.wheelDownAfter) ||
      charaScrollCheck.lastScrollCountX !== charaScrollCheck.dragAfter
    ) {
      throw new Error(`CharaListTop desktop scroll check failed: ${JSON.stringify(charaScrollCheck)}`);
    }

    // Verify IScroll-backed MainQuest and SubQuest wheel scrolling (with scrollFit + setNewPosition)
    const questWheelChecks: Record<string, unknown> = {};
    for (const [qHash, rootId] of [
      ['#/MainQuest', 'QuestMap'],
      ['#/SubQuest', 'SubQuest'],
    ] as const) {
      await ctx.mainWindow.webContents.executeJavaScript(`(() => {
        const f = document.getElementById('gameFrame');
        f.contentWindow.location.hash = ${JSON.stringify(qHash)};
      })()`);
      await waitForCondition(
        async () => {
          const ready = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
            const f = document.getElementById('gameFrame');
            const d = f && f.contentWindow && f.contentWindow.document;
            if (!d || !d.getElementById(${JSON.stringify(rootId)})) return false;
            const w1 = d.getElementById('questListWrap');
            const w2 = d.getElementById('questListWrapSeason2');
            const active =
              (w1 && !w1.classList.contains('hide') && w1.__magiaIScroll ? w1 : null) ||
              (w2 && !w2.classList.contains('hide') && w2.__magiaIScroll ? w2 : null);
            return Boolean(active && active.querySelectorAll('.scrollElm').length > 2);
          })()`);
          return Boolean(ready);
        },
        12000,
        `${qHash} IScroll ready`
      );
      const qRes = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
        const f = document.getElementById('gameFrame');
        const w = f.contentWindow;
        const d = w.document;
        await new Promise((r) => setTimeout(r, 350));
        const w1 = d.getElementById('questListWrap');
        const w2 = d.getElementById('questListWrapSeason2');
        const wrap =
          (w1 && !w1.classList.contains('hide') && w1.__magiaIScroll ? w1 : null) ||
          (w2 && !w2.classList.contains('hide') && w2.__magiaIScroll ? w2 : null);
        const item = wrap && wrap.querySelector('.scrollElm');
        const cand = item ? w.__MAGIA_FIND_SCROLL__(item) : null;
        const inst = cand && cand.iscroll;
        let yAfterDown = 0;
        let idxAfterDown = 0;
        let yAfterUp = 0;
        let idxAfterUp = 0;
        if (item && inst) {
          item.dispatchEvent(new w.WheelEvent('wheel', { deltaY: 120, deltaMode: 0, bubbles: true, cancelable: true }));
          yAfterDown = inst.y;
          idxAfterDown = inst.listIndex;
          item.dispatchEvent(new w.WheelEvent('wheel', { deltaY: -120, deltaMode: 0, bubbles: true, cancelable: true }));
          yAfterUp = inst.y;
          idxAfterUp = inst.listIndex;
        }
        return {
          wrapperId: wrap ? wrap.id : null,
          kind: cand ? cand.kind : null,
          maxScrollY: inst ? inst.maxScrollY : 0,
          yAfterDown,
          idxAfterDown,
          yAfterUp,
          idxAfterUp,
        };
      })()`);
      if (
        qRes.kind !== 'iscroll' ||
        !(qRes.yAfterDown < 0) ||
        !(qRes.idxAfterDown >= 1) ||
        !(qRes.yAfterUp > qRes.yAfterDown)
      ) {
        throw new Error(`${qHash} IScroll wheel check failed: ${JSON.stringify(qRes)}`);
      }
      questWheelChecks[qHash] = qRes;
    }

    checks.desktopScroll = {
      shop: shopScrollCheck,
      charaList: charaScrollCheck,
      questIScroll: questWheelChecks,
    };

    // 7. ExportJson animated background speedScale (mov.sc) check
    const bgSpeedCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const sr = window.__MAGIA_STAGE_RUNTIME__;
      await sr.changeBg({ filename: 'web_ev_1015_20111.ExportJson' });
      const evHist = sr.getDiagnostics().bgHistory.slice(-1)[0] || null;
      await sr.changeBg({ filename: 'web_0011.ExportJson' });
      const skyHist = sr.getDiagnostics().bgHistory.slice(-1)[0] || null;
      return {
        ev1015: evHist && {
          filename: evHist.filename,
          durationFrames: evHist.durationFrames,
          speedScale: evHist.speedScale,
          effectiveFps: evHist.effectiveFps,
        },
        sky0011: skyHist && {
          filename: skyHist.filename,
          durationFrames: skyHist.durationFrames,
          speedScale: skyHist.speedScale,
          effectiveFps: skyHist.effectiveFps,
        },
      };
    })()`);
    if (
      !bgSpeedCheck.ev1015 ||
      Math.abs(bgSpeedCheck.ev1015.effectiveFps - 5) > 0.05 ||
      !bgSpeedCheck.sky0011 ||
      Math.abs(bgSpeedCheck.sky0011.effectiveFps - 60) > 0.05
    ) {
      throw new Error(`ExportJson bg speedScale check failed: ${JSON.stringify(bgSpeedCheck)}`);
    }
    checks.animatedBgSpeed = bgSpeedCheck;

    // 8. v1.8.2 CNOfflineHost.galleryVoices sync bridge & /_story-studio/* routes health check
    const v182Check = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const gvParentRaw = window.CNOfflineHost && typeof window.CNOfflineHost.galleryVoices === 'function'
        ? window.CNOfflineHost.galleryVoices(1001)
        : '';
      const gvFrameRaw = f && f.contentWindow && f.contentWindow.CNOfflineHost && typeof f.contentWindow.CNOfflineHost.galleryVoices === 'function'
        ? f.contentWindow.CNOfflineHost.galleryVoices(1001)
        : '';
      const gvParsed = gvFrameRaw ? JSON.parse(gvFrameRaw) : {};
      const editorRes = await fetch('/_story-studio/story-editor/');
      const editorHtml = await editorRes.text();
      const listRes = await fetch('/_story-studio/list.json');
      const listJson = await listRes.json();
      const bgRes = await fetch('/_story-studio/installed/bg/index.json');
      const bgJson = await bgRes.json();
      const acbRes = await fetch('/_story-studio/story/official/magireco.acb');
      const acbBuf = await acbRes.arrayBuffer();
      const spriteRes = await fetch('/_story-studio/story/official/adv_choice_b.png');
      const spriteBuf = new Uint8Array(await spriteRes.arrayBuffer());
      const fontRes = await fetch('/_story-studio/fonts/mbm_20160902.ttf');
      const fontBuf = await fontRes.arrayBuffer();
      return {
        gvCount: Object.keys(gvParsed).length,
        gvMatch: gvParentRaw === gvFrameRaw && gvFrameRaw.length > 2,
        editorOk: editorRes.status === 200 && editorHtml.includes('映写台'),
        modelCount: Object.keys((listJson && listJson.local && listJson.local.models) || {}).length,
        bgCount: bgJson ? bgJson.count : 0,
        bgPageLen: bgJson && Array.isArray(bgJson.items) ? bgJson.items.length : 0,
        acbBytes: acbBuf.byteLength,
        spritePngOk: spriteRes.status === 200 && spriteBuf.length > 100 && spriteBuf[0] === 0x89 && spriteBuf[1] === 0x50,
        fontBytes: fontBuf.byteLength,
      };
    })()`);
    if (
      v182Check.gvCount < 20 ||
      !v182Check.gvMatch ||
      !v182Check.editorOk ||
      v182Check.modelCount < 50 ||
      v182Check.bgCount < 100 ||
      v182Check.bgPageLen !== 8 ||
      v182Check.acbBytes < 1000 ||
      !v182Check.spritePngOk ||
      v182Check.fontBytes < 10000
    ) {
      throw new Error(`v1.8.2 galleryVoices / story-studio check failed: ${JSON.stringify(v182Check)}`);
    }
    checks.v182BridgeAndStudio = v182Check;

    const ok = ctx.pageErrors.length === 0;
    console.log(
      JSON.stringify(
        {
          tag: ok ? 'M2_SMOKE_PASS' : 'M2_SMOKE_FAIL',
          wallElapsedMs: Date.now() - t0,
          checks,
          consoleErrors: ctx.pageErrors,
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(ok ? 0 : 1);
  } catch (err) {
    console.error(
      JSON.stringify(
        {
          tag: 'M2_SMOKE_FAIL',
          error: err instanceof Error ? err.message : String(err),
          checks,
          consoleErrors: ctx.pageErrors,
          consoleLogs: ctx.consoleLogs.slice(-30),
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(1);
  }
}

async function runM3StorySmoke(ctx: {
  mainWindow: BrowserWindow;
  runningServer: RunningDesktopServer;
  runtime: OfflineRuntimeManager;
  slotLibrary: SlotLibrary;
  getActiveLease: () => SlotWriterLease | null;
  launchSlotIntoGame: (
    req: LaunchRequest,
    route?: string,
    launchOpts?: { showSplash?: boolean }
  ) => Promise<void>;
  releaseActiveSession: () => void;
  pageErrors: string[];
  consoleLogs: string[];
}): Promise<void> {
  const t0 = Date.now();
  const checks: Record<string, unknown> = {};
  try {
    // -------------------------------------------------------------------------
    // 1. New-slot Prologue loop (LEGACY-M3-01: 331 -> 000001-1 -> "prologue")
    // -------------------------------------------------------------------------
    const newClock = buildContentClock('historical', '2024-06-08');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'new',
        template: 'new',
        contentClock: newClock,
        draftTime: '2024/06/08 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      '#/TopPage',
      { showSplash: false }
    );

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          const sr = window.__MAGIA_STAGE_RUNTIME__;
          if (sr && sr.getDiagnostics().topIntroActive) {
            sr.skipTopIntro();
          }
          return Boolean(
            d &&
            d.getElementById('TopPage') &&
            d.getElementById('touchScreen') &&
            !f.classList.contains('webview-hidden')
          );
        })()`);
        return Boolean(ok);
      },
      15000,
      'new slot TopPage ready and visible'
    );

    // Click #touchScreen -> wait for #gameStartBtn popup -> click #gameStartBtn -> triggers real 331 startPrologue
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const d = f.contentWindow.document;
      const touch = d.getElementById('touchScreen');
      if (touch) touch.click();
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          const sp = window.__MAGIA_STORY_PLAYER__;
          const diag = sp && sp.getDiagnostics();
          if (diag && diag.active && diag.prologueActive && diag.storyId === '000001-1') {
            return Boolean(diag.lastNarrationText && diag.lastNarrationText.includes('魔法少女'));
          }
          const startBtn = d && d.getElementById('gameStartBtn');
          if (startBtn && !startBtn.__m3Clicked) {
            startBtn.__m3Clicked = true;
            startBtn.click();
          }
          return false;
        })()`);
        return Boolean(ok);
      },
      15000,
      'Prologue 331 -> 000001-1 active ADV render'
    );

    const prologueStartDiag = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const sp = window.__MAGIA_STORY_PLAYER__;
      const diag = sp.getDiagnostics();
      const stageEl = document.getElementById('storyStageLayer');
      const rect = stageEl.getBoundingClientRect();
      const hitEl = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      // Skip 000001-1 -> lands on prologueBattle1 card -> click Skip All Prologue -> emits "prologue"
      sp.skipActiveStory();
      return {
        storyId: diag.storyId,
        prologueActive: diag.prologueActive,
        narrationText: diag.lastNarrationText,
        layerCount: diag.layerCount,
        coveredByStoryLayer: Boolean(hitEl && stageEl.contains(hitEl)),
      };
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const sp = window.__MAGIA_STORY_PLAYER__;
          const diag = sp.getDiagnostics();
          if (diag.prologueActive && diag.mode === 'prologue-quest') {
            sp.skipPrologueAll();
          }
          return Boolean(diag.prologueSignals.includes('prologue') && !diag.active);
        })()`);
        return Boolean(ok);
      },
      10000,
      'Prologue terminal "prologue" signal and exit'
    );

    const prologueEndDiag = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const sp = window.__MAGIA_STORY_PLAYER__.getDiagnostics();
      return {
        signals: sp.prologueSignals,
        storyActiveAfter: sp.active,
        bodyLockedAfter: document.body.classList.contains('story-active'),
      };
    })()`);
    if (
      !prologueStartDiag.coveredByStoryLayer ||
      prologueStartDiag.layerCount !== 21 ||
      !prologueEndDiag.signals.includes('prologue') ||
      prologueEndDiag.storyActiveAfter
    ) {
      throw new Error(`Prologue 331 check failed: ${JSON.stringify({ prologueStartDiag, prologueEndDiag })}`);
    }
    checks.prologue331 = { ...prologueStartDiag, ...prologueEndDiag };

    // -------------------------------------------------------------------------
    // 2. Main ADV Full-Feature Loop (261 + LEGACY-M3-02 + Click Guard)
    // -------------------------------------------------------------------------
    const fullClock = buildContentClock('historical', '2024-06-08');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: fullClock,
        draftTime: '2024/06/08 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      '#/CollectionTop',
      { showSplash: false }
    );

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          return Boolean(d && d.getElementById('CollectionTop'));
        })()`);
        return Boolean(ok);
      },
      12000,
      'full slot CollectionTop ready'
    );

    // 2a. Trigger 261 (101101-1): 21-layer stage, Live2D 101502, AUTO, StoryLog, Skip -> {isSkipped: true, isSaved: false}
    const advMainCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      const sp = window.__MAGIA_STORY_PLAYER__;
      const stageEl = document.getElementById('storyStageLayer');

      let cbFired = false;
      let cbArgCount = -1;
      let cbArg = undefined;
      $('#commandDiv').off('nativeCallback').one('nativeCallback', function (_ev, arg) {
        cbFired = true;
        cbArgCount = arguments.length - 1;
        cbArg = arg;
      });

      w.androidCommand.jsCallback('261,' + JSON.stringify({ storyId: '101101-1', userName: '测试玩家', canSkip: true, canAuto: true, canOpenLog: true, canSave: false }));

      // Wait for Turn 0 narration and advance to Turn 1 (where Live2D 101502 loads)
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 80));
        const d = sp.getDiagnostics();
        if (d.active && d.turnIndex >= 1 && d.activeCharaIds.includes(101502)) break;
        if (sp.queue) sp.queue.touchEnd();
      }

      const midDiag = sp.getDiagnostics();
      const stageRect = stageEl.getBoundingClientRect();
      const hitDuringStory = document.elementFromPoint(stageRect.left + stageRect.width / 2, stageRect.top + stageRect.height / 2);
      const clickBlockedDuringStory = Boolean(hitDuringStory && stageEl.contains(hitDuringStory));
      const bodyLockedDuringStory = document.body.classList.contains('story-active');

      // Toggle AUTO via HUD button
      const autoBtn = document.getElementById('storyHudAutoBtn');
      autoBtn.click();
      const autoEnabled = sp.getDiagnostics().isAuto;
      autoBtn.click();
      const autoDisabled = !sp.getDiagnostics().isAuto;

      // Open StoryLog and inspect real Chinese entries
      document.getElementById('storyHudLogBtn').click();
      await new Promise((r) => setTimeout(r, 60));
      const logOpen = sp.getDiagnostics().logOpen;
      const logTexts = Array.from(document.querySelectorAll('#storyLogList .story-log-body')).map((el) => el.textContent);
      document.getElementById('storyLogCloseBtn').click();

      // Click HUD Skip -> Confirm modal
      document.getElementById('storyHudSkipBtn').click();
      await new Promise((r) => setTimeout(r, 50));
      document.getElementById('storyModalPrimaryBtn').click();
      await new Promise((r) => setTimeout(r, 100));

      const hitAfterStory = document.elementFromPoint(stageRect.left + stageRect.width / 2, stageRect.top + stageRect.height / 2);
      const restoredGameFrame = hitAfterStory === f;

      return {
        layerCount: midDiag.layerCount,
        turnIndex: midDiag.turnIndex,
        activeCharaIds: midDiag.activeCharaIds,
        live2dLoadedIds: midDiag.live2dLoadedIds,
        clickBlockedDuringStory,
        bodyLockedDuringStory,
        autoEnabled,
        autoDisabled,
        logOpen,
        logCount: logTexts.length,
        firstLogText: logTexts[0] || '',
        cbFired,
        cbArgCount,
        cbArg,
        restoredGameFrame,
        bodyUnlockedAfter: !document.body.classList.contains('story-active'),
      };
    })()`);

    if (
      advMainCheck.layerCount !== 21 ||
      !advMainCheck.activeCharaIds.includes(101502) ||
      !advMainCheck.clickBlockedDuringStory ||
      !advMainCheck.bodyLockedDuringStory ||
      !advMainCheck.autoEnabled ||
      !advMainCheck.autoDisabled ||
      !advMainCheck.logOpen ||
      advMainCheck.logCount < 1 ||
      !advMainCheck.firstLogText.includes('梦') ||
      !advMainCheck.cbFired ||
      !advMainCheck.cbArg ||
      advMainCheck.cbArg.isSkipped !== true ||
      advMainCheck.cbArg.isSaved !== false ||
      !advMainCheck.restoredGameFrame ||
      !advMainCheck.bodyUnlockedAfter
    ) {
      throw new Error(`Main ADV 261 check failed: ${JSON.stringify(advMainCheck)}`);
    }
    checks.advMain261 = advMainCheck;

    // 2b. Natural 0-arg completion check on short 3-turn real story `101101-6` (Enemy 7103 + Live2D 100100 + CN bubble)
    const zeroArgCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      const sp = window.__MAGIA_STORY_PLAYER__;

      let cbFired = false;
      let cbArgCount = -1;
      let cbArg = 'SENTINEL';
      $('#commandDiv').off('nativeCallback').one('nativeCallback', function (_ev, arg) {
        cbFired = true;
        cbArgCount = arguments.length - 1;
        cbArg = arg;
      });

      w.androidCommand.jsCallback('261,' + JSON.stringify({ storyId: '101101-6', userName: '测试玩家' }));

      let sawMessage = '';
      let sawEnemyAndL2d = false;
      for (let i = 0; i < 80; i++) {
        await new Promise((r) => setTimeout(r, 70));
        const d = sp.getDiagnostics();
        if (d.lastMessageText) sawMessage = d.lastMessageText;
        if (d.activeCharaIds.includes(7103) && d.activeCharaIds.includes(100100)) sawEnemyAndL2d = true;
        if (cbFired) break;
        if (sp.queue) {
          // Fast-forward final autoTurnLast timer if waiting on Turn 2
          if (d.turnIndex === 2 && d.state === 0) {
            sp.queue.step(2.5);
          } else {
            sp.queue.touchEnd();
          }
        }
      }

      return {
        cbFired,
        cbArgCount,
        cbArgUndefined: cbArg === undefined,
        sawMessage,
        sawEnemyAndL2d,
      };
    })()`);

    if (!zeroArgCheck.cbFired || zeroArgCheck.cbArgCount !== 0 || !zeroArgCheck.cbArgUndefined || !zeroArgCheck.sawEnemyAndL2d) {
      throw new Error(`ADV 0-arg completion check failed: ${JSON.stringify(zeroArgCheck)}`);
    }
    checks.advZeroArgCompletion = zeroArgCheck;

    // 2c. Real dialogue bubble + persistent speaker name + slot eviction + modal button skin (`101103-1` Turns 1..5)
    const dialogueUiCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const sp = window.__MAGIA_STORY_PLAYER__;
      w.androidCommand.jsCallback('261,' + JSON.stringify({ storyId: '101103-1', userName: '测试玩家', canSave: true }));

      const waitForTurn = async (targetTurn) => {
        for (let i = 0; i < 60; i++) {
          await new Promise((r) => setTimeout(r, 60));
          const d = sp.getDiagnostics();
          if (d.active && d.turnIndex >= targetTurn) return d;
          if (sp.queue) sp.queue.touchEnd();
        }
        return sp.getDiagnostics();
      };

      const snap = () => {
        const box = document.getElementById('storyMessageBox');
        const nameEl = document.getElementById('storyMessageName');
        const bodyEl = document.getElementById('storyMessageBody');
        return {
          turnIndex: sp.getDiagnostics().turnIndex,
          boxVisible: Boolean(box && !box.classList.contains('hidden')),
          side: box ? box.dataset.side : '',
          name: nameEl ? nameEl.textContent : '',
          body: bodyEl ? bodyEl.textContent : '',
          activeCharaIds: sp.getDiagnostics().activeCharaIds,
        };
      };

      await waitForTurn(1);
      if (sp.queue) sp.queue.touchEnd(); // finish typewriter on Turn 1
      await new Promise((r) => setTimeout(r, 40));
      const t1 = snap();

      await waitForTurn(3);
      if (sp.queue) sp.queue.touchEnd(); // finish typewriter on Turn 3
      await new Promise((r) => setTimeout(r, 40));
      const t3 = snap();

      await waitForTurn(5);
      if (sp.queue) sp.queue.touchEnd(); // finish typewriter on Turn 5
      await new Promise((r) => setTimeout(r, 320)); // allow 0.22s eviction fadeout to complete
      const t5 = snap();

      // Open Save modal and verify "否" button uses official common_btn02_01.png (not grey fallback)
      document.getElementById('storyHudSaveBtn').click();
      await new Promise((r) => setTimeout(r, 40));
      const noBtn = document.getElementById('storyModalSecondaryBtn');
      const noBtnBg = noBtn ? getComputedStyle(noBtn).backgroundImage : '';
      if (noBtn) noBtn.click();
      await new Promise((r) => setTimeout(r, 40));

      sp.skipActiveStory();
      await new Promise((r) => setTimeout(r, 80));
      return { t1, t3, t5, noBtnBg };
    })()`);

    if (
      !dialogueUiCheck.t1.boxVisible ||
      dialogueUiCheck.t1.name !== '彩羽' ||
      !dialogueUiCheck.t3.boxVisible ||
      dialogueUiCheck.t3.name !== '八千代' ||
      !dialogueUiCheck.t5.boxVisible ||
      dialogueUiCheck.t5.name !== '彩羽' ||
      !dialogueUiCheck.t5.body.includes('小菜鸟') ||
      dialogueUiCheck.t5.activeCharaIds.includes(101000) ||
      !dialogueUiCheck.noBtnBg.includes('common_btn02_01.png')
    ) {
      throw new Error(`Dialogue UI / eviction / modal skin check failed: ${JSON.stringify(dialogueUiCheck)}`);
    }
    checks.dialogueUi101103 = dialogueUiCheck;

    // -------------------------------------------------------------------------
    // 3. Episode-level Interrupt Bookmark Loop (27 <-> 264)
    // -------------------------------------------------------------------------
    const lease = ctx.getActiveLease();
    if (!lease?.nativeDir) throw new Error('Missing activeLease.nativeDir for bookmark check');
    const storyDataPath = path.join(lease.nativeDir, 'storyData.json');
    if (fs.existsSync(storyDataPath)) fs.unlinkSync(storyDataPath);

    // 3a. 27 with NO bookmark -> exact 0-arg saveDataCallback()
    const check27Empty = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      return await new Promise((resolve) => {
        $('#commandDiv').off('saveDataCallback').one('saveDataCallback', function (_ev, arg) {
          resolve({ argCount: arguments.length - 1, argUndefined: arg === undefined });
        });
        w.androidCommand.jsCallback('27,saveDataCallback');
      });
    })()`);
    if (check27Empty.argCount !== 0 || !check27Empty.argUndefined) {
      throw new Error(`Command 27 empty check failed: ${JSON.stringify(check27Empty)}`);
    }

    // 3b. 261 with canSave:true -> HUD Save -> Confirm -> {isSkipped:false, isSaved:true} & disk file written
    const saveCheck = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      const sp = window.__MAGIA_STORY_PLAYER__;

      let cbArg = null;
      $('#commandDiv').off('nativeCallback').one('nativeCallback', function (_ev, arg) {
        cbArg = arg;
      });
      w.androidCommand.jsCallback('261,' + JSON.stringify({ storyId: '101101-1', userName: '书签玩家', canSave: true }));
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 60));
        if (sp.getDiagnostics().active) break;
      }
      const saveBtnVisible = !document.getElementById('storyHudSaveBtn').classList.contains('hidden');
      document.getElementById('storyHudSaveBtn').click();
      await new Promise((r) => setTimeout(r, 50));
      document.getElementById('storyModalPrimaryBtn').click();
      await new Promise((r) => setTimeout(r, 100));
      return { saveBtnVisible, cbArg };
    })()`);

    const savedOnDisk = fs.existsSync(storyDataPath) ? JSON.parse(fs.readFileSync(storyDataPath, 'utf8')) : null;
    if (
      !saveCheck.saveBtnVisible ||
      !saveCheck.cbArg ||
      saveCheck.cbArg.isSaved !== true ||
      saveCheck.cbArg.isSkipped !== false ||
      !savedOnDisk ||
      savedOnDisk.storyId !== '101101-1'
    ) {
      throw new Error(`Bookmark save check failed: ${JSON.stringify({ saveCheck, savedOnDisk })}`);
    }

    // 3c. 27 with bookmark -> returns { storyId: '101101-1', ... }
    const check27Present = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      return await new Promise((resolve) => {
        $('#commandDiv').off('saveDataCallback').one('saveDataCallback', function (_ev, arg) {
          resolve({ argCount: arguments.length - 1, arg });
        });
        w.androidCommand.jsCallback('27,saveDataCallback');
      });
    })()`);
    if (check27Present.argCount !== 1 || !check27Present.arg || check27Present.arg.storyId !== '101101-1') {
      throw new Error(`Command 27 present check failed: ${JSON.stringify(check27Present)}`);
    }

    // 3d. 264 -> auto-resumes 101101-1 and deletes storyData.json on disk
    const resume264Check = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const sp = window.__MAGIA_STORY_PLAYER__;
      w.androidCommand.jsCallback('264');
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 60));
        if (sp.getDiagnostics().active && sp.getDiagnostics().storyId === '101101-1') break;
      }
      const resumed = sp.getDiagnostics();
      sp.skipActiveStory();
      await new Promise((r) => setTimeout(r, 80));
      return { resumedStoryId: resumed.storyId, resumedActive: resumed.active };
    })()`);
    const deletedAfter264 = !fs.existsSync(storyDataPath);
    if (!resume264Check.resumedActive || resume264Check.resumedStoryId !== '101101-1' || !deletedAfter264) {
      throw new Error(`Command 264 resume check failed: ${JSON.stringify({ resume264Check, deletedAfter264 })}`);
    }
    checks.bookmark27And264 = {
      empty27ZeroArg: check27Empty.argCount === 0,
      savedStoryId: savedOnDisk.storyId,
      present27StoryId: check27Present.arg.storyId,
      resumed264StoryId: resume264Check.resumedStoryId,
      deletedAfter264,
    };

    // -------------------------------------------------------------------------
    // 4. Branch Story Loop (263: 501701-13 -> select -> {alternativeIdList:[1]})
    // -------------------------------------------------------------------------
    const branch263Check = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      const sp = window.__MAGIA_STORY_PLAYER__;

      let cbArg = null;
      $('#commandDiv').off('nativeCallback').one('nativeCallback', function (_ev, arg) {
        cbArg = arg;
      });

      w.androidCommand.jsCallback('263,' + JSON.stringify({
        storyId: '501701-13',
        userName: '测试玩家',
        branchData: [
          { alternativeId: 1, count: 0, visible: true },
          { alternativeId: 2, count: 1, visible: true },
        ],
      }));

      // Wait for group_1 to become active, then test skipTransitionList (group_1 -> group_4 + StoryLog backfill)
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 40));
        if (sp.getDiagnostics().active && sp.getDiagnostics().storyId === '501701-13') break;
      }
      sp.skipActiveStory();
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 40));
        if (sp.getDiagnostics().isWaitingForSelect) break;
        if (sp.queue) sp.queue.touchEnd();
      }
      const backfilledLogCount = sp.getDiagnostics().logCount;
      const groupAtSelect = sp.getDiagnostics().groupName;

      const btns = Array.from(document.querySelectorAll('#storySelectContainer .story-select-btn'));
      const optionCount = btns.length;
      const secondMarkedSelected = Boolean(btns[1] && btns[1].classList.contains('is-selected'));
      if (btns[0]) btns[0].click();

      await new Promise((r) => setTimeout(r, 380));
      const groupAfterSelect = sp.getDiagnostics().groupName;
      // Finish branch story (group_2 has no skipTransitionList rule -> exits with alternativeIdList)
      sp.skipActiveStory();
      await new Promise((r) => setTimeout(r, 120));

      return { backfilledLogCount, groupAtSelect, optionCount, secondMarkedSelected, groupAfterSelect, cbArg };
    })()`);

    if (
      branch263Check.backfilledLogCount < 5 ||
      branch263Check.groupAtSelect !== 'group_4' ||
      branch263Check.optionCount !== 2 ||
      !branch263Check.secondMarkedSelected ||
      branch263Check.groupAfterSelect !== 'group_2' ||
      !branch263Check.cbArg ||
      !Array.isArray(branch263Check.cbArg.alternativeIdList) ||
      branch263Check.cbArg.alternativeIdList[0] !== 1
    ) {
      throw new Error(`Branch 263 check failed: ${JSON.stringify(branch263Check)}`);
    }
    checks.branch263 = branch263Check;

    // -------------------------------------------------------------------------
    // 5. OneShot metamorphose Loop (482: 7205_magic_girl + ef_adv_05)
    // -------------------------------------------------------------------------
    const oneShot482Check = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const sr = window.__MAGIA_STAGE_RUNTIME__;
      w.androidCommand.jsCallback('482,' + JSON.stringify({ id: '100100', key: 'metamorphose' }));
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 60));
        const os = sr.getDiagnostics().lastOneShot;
        if (os && os.key === 'metamorphose' && os.hasMetamorphoseSe && os.hasMetamorphoseFx) {
          return os;
        }
      }
      return sr.getDiagnostics().lastOneShot;
    })()`);

    if (!oneShot482Check || !oneShot482Check.hasMetamorphoseSe || !oneShot482Check.hasMetamorphoseFx) {
      throw new Error(`OneShot 482 metamorphose check failed: ${JSON.stringify(oneShot482Check)}`);
    }
    checks.oneShot482 = oneShot482Check;

    const ok = ctx.pageErrors.length === 0;
    console.log(
      JSON.stringify(
        {
          tag: ok ? 'M3_SMOKE_PASS' : 'M3_SMOKE_FAIL',
          wallElapsedMs: Date.now() - t0,
          checks,
          consoleErrors: ctx.pageErrors,
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(ok ? 0 : 1);
  } catch (err) {
    let debugState: unknown = null;
    try {
      debugState = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
        const f = document.getElementById('gameFrame');
        const w = f && f.contentWindow;
        const d = w && w.document;
        return {
          hash: w ? w.location.hash : null,
          webviewHidden: f ? f.classList.contains('webview-hidden') : null,
          readyClass: d && d.getElementById('ready') ? d.getElementById('ready').className : null,
          hasGameStartBtn: Boolean(d && d.getElementById('gameStartBtn')),
          popupText: d && d.getElementById('popupArea') ? d.getElementById('popupArea').innerText.slice(0, 120) : null,
          storyDiag: window.__MAGIA_STORY_PLAYER__ ? window.__MAGIA_STORY_PLAYER__.getDiagnostics() : null,
          recentCmds: w && w.__MAGIA_COMMAND_LOG__ ? w.__MAGIA_COMMAND_LOG__.slice(-12) : [],
        };
      })()`);
    } catch {}
    console.error(
      JSON.stringify(
        {
          tag: 'M3_SMOKE_FAIL',
          error: err instanceof Error ? err.message : String(err),
          debugState,
          checks,
          consoleErrors: ctx.pageErrors,
          consoleLogs: ctx.consoleLogs.slice(-30),
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(1);
  }
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

async function runM4aBattleSmoke(ctx: {
  mainWindow: BrowserWindow;
  runningServer: RunningDesktopServer;
  runtime: OfflineRuntimeManager;
  slotLibrary: SlotLibrary;
  getActiveLease: () => SlotWriterLease | null;
  launchSlotIntoGame: (
    req: LaunchRequest,
    route?: string,
    launchOpts?: { showSplash?: boolean }
  ) => Promise<void>;
  releaseActiveSession: () => void;
  pageErrors: string[];
  consoleLogs: string[];
}): Promise<void> {
  const t0 = Date.now();
  const checks: Record<string, unknown> = {};
  try {
    // Helper: boot full slot into MyPage with soloQuestSupport: true
    const fullClock = buildContentClock('historical', '2024-07-20');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: fullClock,
        draftTime: '2024/07/20 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: true,
      },
      '#/MyPage',
      { showSplash: false }
    );

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          return Boolean(d && d.getElementById('MyPage'));
        })()`);
        return Boolean(ok);
      },
      15000,
      'full slot MyPage ready'
    );

    // -------------------------------------------------------------------------
    // 1. Main Story Quest 1011011: 271 -> BattleStage (manual disc + skill drawer
    //    + pause mission i18n + Auto 3x) -> result/send -> #/QuestResult (3-star) -> 272
    // -------------------------------------------------------------------------
    const mainStart = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      const common = w.require('backboneCommon');

      const startRaw = window.CNOfflineHost.dispatch('POST', '/magica/api/quest/start', {
        questBattleId: 1011011,
        deckType: 11,
      });
      const startReply = JSON.parse(startRaw);
      const questId = startReply?.body?.userQuestBattleResultList?.[0]?.id;
      if (!questId) throw new Error('Failed to start quest 1011011: ' + startRaw);

      $('#commandDiv').off('nativeCallback').one('nativeCallback', function (_ev, resp) {
        if (resp && resp.webData) common.responseSetStorage(resp.webData);
        w.location.hash = '#/QuestBackground';
      });
      w.androidCommand.jsCallback('400,false');
      w.androidCommand.jsCallback('271,' + JSON.stringify({
        questId,
        resultUrl: '/magica/index.html#/QuestResult',
        retireUrl: '/magica/index.html#/MainQuest',
        questLoop: false,
      }));
      return { questId };
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          return Boolean(d && d.active && d.renderedEnemyCards > 0 && d.renderedPlayerCards > 0 && d.renderedDiscCards >= 5);
        })()`);
        return Boolean(ok);
      },
      12000,
      'Main Quest 1011011 BattleStage mounted'
    );

    const mainInteract = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      const stageEl = document.getElementById('battleStageLayer');
      const rect = stageEl.getBoundingClientRect();
      const hitEl = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      const clickBlocked = Boolean(hitEl && stageEl.contains(hitEl));
      const bodyLocked = document.body.classList.contains('battle-active');

      // Manual disc select + undo check
      const disc0 = document.querySelector('#battleDiscRow .battle-disc-card[data-disc-idx="0"]');
      const disc1 = document.querySelector('#battleDiscRow .battle-disc-card[data-disc-idx="1"]');
      disc0.click();
      disc1.click();
      const selectedAfter2 = bs.getDiagnostics().selectedCount;
      document.getElementById('battleUndoBtn').click();
      const selectedAfterUndo = bs.getDiagnostics().selectedCount;

      // Open skill drawer mid-selection (while 1 disc is already selected!)
      document.getElementById('battleSkillDrawerBtn').click();
      const skillDrawerVisible = !document.getElementById('battleSkillDrawer').classList.contains('hidden');
      document.getElementById('battleSkillDrawerCloseBtn').click();

      // Open Pause modal and check mission list renders
      document.getElementById('battlePauseBtn').click();
      const missionItems = Array.from(document.querySelectorAll('#battleModalBackdrop .battle-mission-item')).map((el) => el.textContent.trim());
      document.getElementById('battlePauseResumeBtn').click();

      // Finish battle at 3x Auto
      bs.setSpeed(3);
      bs.setAuto(true);

      return {
        initialDiag: bs.getDiagnostics(),
        clickBlocked,
        bodyLocked,
        selectedAfter2,
        selectedAfterUndo,
        skillDrawerVisible,
        missionCount: missionItems.length,
        missions: missionItems,
      };
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const w = f && f.contentWindow;
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const hash = w && w.location ? w.location.hash : '';
          return Boolean(
            bs && !bs.getDiagnostics().active &&
            hash.includes('QuestResult') &&
            !f.classList.contains('webview-hidden')
          );
        })()`);
        return Boolean(ok);
      },
      25000,
      'Main Quest 1011011 settled into #/QuestResult'
    );

    const mainResultCheck = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const common = w.require('backboneCommon');
      const resp = common.questNativeResponse;
      const row = resp && resp.userQuestBattleResultList && resp.userQuestBattleResultList[0];
      const qb = (resp && resp.userQuestBattleList || []).find((x) => x.questBattleId === 1011011);
      // Also exercise 272 endQuest explicitly
      w.androidCommand.jsCallback('272');
      return {
        hash: w.location.hash,
        hasQuestNativeResponse: Boolean(resp),
        status: row ? row.questBattleStatus : null,
        cleared: qb ? qb.cleared : null,
        stars: qb ? [qb.missionStatus1, qb.missionStatus2, qb.missionStatus3].filter((s) => s === 'CLEARED').length : 0,
        bodyUnlockedAfter: !document.body.classList.contains('battle-active'),
      };
    })()`);

    const lease1 = ctx.getActiveLease();
    const startExistsAfterMain = Boolean(lease1?.nativeDir && fs.existsSync(path.join(lease1.nativeDir, 'start.json')));
    const sendExistsAfterMain = Boolean(lease1?.nativeDir && fs.existsSync(path.join(lease1.nativeDir, 'send.json')));
    if (
      !mainInteract.clickBlocked ||
      !mainInteract.bodyLocked ||
      mainInteract.selectedAfter2 !== 2 ||
      mainInteract.selectedAfterUndo !== 1 ||
      !mainInteract.skillDrawerVisible ||
      !mainResultCheck.hasQuestNativeResponse ||
      mainResultCheck.status !== 'SUCCESSFUL' ||
      mainResultCheck.stars < 3 ||
      !mainResultCheck.bodyUnlockedAfter ||
      startExistsAfterMain ||
      sendExistsAfterMain
    ) {
      throw new Error(`Main Quest 1011011 check failed: ${JSON.stringify({ mainStart, mainInteract, mainResultCheck, startExistsAfterMain, sendExistsAfterMain })}`);
    }
    checks.mainQuest1011011 = {
      questId: mainStart.questId,
      stars: mainResultCheck.stars,
      missionCount: mainInteract.missionCount,
      hash: mainResultCheck.hash,
    };

    // -------------------------------------------------------------------------
    // 2. Mirrors Arena FREE_RANK: match -> arena/start -> 271 -> #/ArenaResult
    // -------------------------------------------------------------------------
    const arenaStart = await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      const common = w.require('backboneCommon');

      const pageReply = JSON.parse(window.CNOfflineHost.dispatch('GET', '/magica/api/page/ArenaFreeRank', {}));
      const oppId = pageReply?.body?.userArenaBattleMatch?.opponentUserId1;
      if (!oppId) throw new Error('Missing Arena opponent: ' + JSON.stringify(pageReply));

      const startReply = JSON.parse(window.CNOfflineHost.dispatch('POST', '/magica/api/arena/start', {
        arenaBattleType: 'FREE_RANK',
        opponentUserId: oppId,
        arenaBattleOpponentTeamType: 'A',
      }));
      const questId = startReply?.body?.userQuestBattleResultList?.[0]?.id;
      if (!questId) throw new Error('arena/start failed: ' + JSON.stringify(startReply));

      $('#commandDiv').off('nativeCallback').one('nativeCallback', function (_ev, resp) {
        if (resp && resp.webData) common.responseSetStorage(resp.webData);
        w.location.hash = '#/QuestBackground';
      });
      w.androidCommand.jsCallback('400,false');
      w.androidCommand.jsCallback('271,' + JSON.stringify({
        questId,
        resultUrl: '/magica/index.html#/ArenaResult',
        retireUrl: '/magica/index.html#/ArenaFreeRank',
      }));
      return { questId, oppId };
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          if (d && d.active && d.mode === 'arena') {
            bs.setSpeed(3);
            bs.setAuto(true);
            return true;
          }
          return false;
        })()`);
        return Boolean(ok);
      },
      12000,
      'Arena FREE_RANK BattleStage mounted'
    );

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const w = f && f.contentWindow;
          const bs = window.__MAGIA_BATTLE_STAGE__;
          return Boolean(
            bs && !bs.getDiagnostics().active &&
            w && w.location && w.location.hash.includes('ArenaResult') &&
            !f.classList.contains('webview-hidden')
          );
        })()`);
        return Boolean(ok);
      },
      25000,
      'Arena FREE_RANK settled into #/ArenaResult'
    );

    const arenaCheck = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const common = w.require('backboneCommon');
      const bs = window.__MAGIA_BATTLE_STAGE__;
      return {
        hash: w.location.hash,
        hasQuestNativeResponse: Boolean(common.questNativeResponse),
        lastResult: bs.getDiagnostics().lastResult,
      };
    })()`);
    if (!arenaCheck.hasQuestNativeResponse || !arenaCheck.hash.includes('ArenaResult')) {
      throw new Error(`Arena FREE_RANK check failed: ${JSON.stringify({ arenaStart, arenaCheck })}`);
    }
    checks.arenaFreeRank = { ...arenaStart, ...arenaCheck };

    // -------------------------------------------------------------------------
    // 3. Battle RETIRE: start quest -> Pause -> Retire -> back to retireUrl & start.json deleted
    // -------------------------------------------------------------------------
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      const common = w.require('backboneCommon');
      const startReply = JSON.parse(window.CNOfflineHost.dispatch('POST', '/magica/api/quest/start', {
        questBattleId: 1011011,
        deckType: 11,
      }));
      const questId = startReply?.body?.userQuestBattleResultList?.[0]?.id;
      if (!questId) throw new Error('Retire quest/start failed');

      $('#commandDiv').off('nativeCallback').one('nativeCallback', function (_ev, resp) {
        if (resp && resp.webData) common.responseSetStorage(resp.webData);
        w.location.hash = '#/QuestBackground';
      });
      w.androidCommand.jsCallback('400,false');
      w.androidCommand.jsCallback('271,' + JSON.stringify({
        questId,
        resultUrl: '/magica/index.html#/QuestResult',
        retireUrl: '/magica/index.html#/MainQuest',
      }));
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          return Boolean(d && d.active && d.mode === 'quest' && d.renderedDiscCards >= 5);
        })()`);
        return Boolean(ok);
      },
      12000,
      'Retire quest BattleStage mounted'
    );

    const startExistsBeforeRetire = Boolean(lease1?.nativeDir && fs.existsSync(path.join(lease1.nativeDir, 'start.json')));
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      document.getElementById('battlePauseBtn').click();
      document.getElementById('battlePauseRetireBtn').click();
      document.getElementById('battleRetireConfirmBtn').click();
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const w = f && f.contentWindow;
          const bs = window.__MAGIA_BATTLE_STAGE__;
          return Boolean(
            bs && !bs.getDiagnostics().active &&
            w && w.location && w.location.hash.includes('MainQuest') &&
            !f.classList.contains('webview-hidden')
          );
        })()`);
        return Boolean(ok);
      },
      12000,
      'Retire settled back to #/MainQuest'
    );

    const startExistsAfterRetire = Boolean(lease1?.nativeDir && fs.existsSync(path.join(lease1.nativeDir, 'start.json')));
    const retireDiag = await ctx.mainWindow.webContents.executeJavaScript(
      `window.__MAGIA_BATTLE_STAGE__.getDiagnostics()`
    );
    if (!startExistsBeforeRetire || startExistsAfterRetire || retireDiag.lastFailedType !== 'RETIRE') {
      throw new Error(`Retire check failed: ${JSON.stringify({ startExistsBeforeRetire, startExistsAfterRetire, retireDiag })}`);
    }
    checks.retireLoop = {
      startExistsBeforeRetire,
      startExistsAfterRetire,
      lastFailedType: retireDiag.lastFailedType,
      hash: retireDiag.lastNavigatedHash,
    };

    // -------------------------------------------------------------------------
    // 4. Mid-Battle Interrupt & 321 Resume Recovery:
    //    Play Turn 1 -> verify start.json -> simulate restart to #/TopPage (321) ->
    //    resume modal -> Continue -> finish to #/QuestResult -> start.json cleaned
    // -------------------------------------------------------------------------
    const resumeQuestStart = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      const common = w.require('backboneCommon');
      const startReply = JSON.parse(window.CNOfflineHost.dispatch('POST', '/magica/api/quest/start', {
        questBattleId: 1011011,
        deckType: 11,
      }));
      const questId = startReply?.body?.userQuestBattleResultList?.[0]?.id;
      if (!questId) throw new Error('Resume quest/start failed');

      $('#commandDiv').off('nativeCallback').one('nativeCallback', function (_ev, resp) {
        if (resp && resp.webData) common.responseSetStorage(resp.webData);
        w.location.hash = '#/QuestBackground';
      });
      w.androidCommand.jsCallback('400,false');
      w.androidCommand.jsCallback('271,' + JSON.stringify({
        questId,
        resultUrl: '/magica/index.html#/QuestResult',
        retireUrl: '/magica/index.html#/MainQuest',
      }));
      return { questId };
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          return Boolean(d && d.active && d.renderedDiscCards >= 5);
        })()`);
        return Boolean(ok);
      },
      12000,
      'Resume quest BattleStage mounted'
    );

    // Execute Turn 1 manually (3 discs at 3x speed) so start.json persists totalTurn >= 1
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      bs.setSpeed(3);
      bs.selectDiscByIndex(0);
      bs.selectDiscByIndex(1);
      bs.selectDiscByIndex(2);
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          return Boolean(d && d.active && d.totalTurn >= 1 && !d.isAnimating);
        })()`);
        return Boolean(ok);
      },
      12000,
      'Turn 1 completed for interrupt save'
    );

    const startJsonPath = path.join(lease1!.nativeDir, 'start.json');
    if (!fs.existsSync(startJsonPath)) {
      throw new Error('Expected start.json to be written after Turn 1');
    }
    const savedStart = JSON.parse(fs.readFileSync(startJsonPath, 'utf8'));
    if (!savedStart || savedStart.questId !== resumeQuestStart.questId || savedStart.snapshot?.totalTurn < 1) {
      throw new Error(`Invalid start.json snapshot: ${JSON.stringify(savedStart).slice(0, 300)}`);
    }

    // Simulate real cold restart by closing battle stage and relaunching the same slot at #/TopPage (triggers TopPage.js -> 321!)
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      if (bs) bs.endBattle();
    })()`);
    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: fullClock,
        draftTime: '2024/07/20 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: true,
      },
      '#/TopPage',
      { showSplash: false }
    );

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const btn = document.getElementById('battleResumeContinueBtn');
          return Boolean(bs && bs.getDiagnostics().resumeModalOpen && btn);
        })()`);
        return Boolean(ok);
      },
      15000,
      'TopPage 321 Resume Confirmation Modal shown'
    );

    // Click Continue -> restores from BattleEngine.fromSaveSnapshot -> Auto 3x -> #/QuestResult
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      document.getElementById('battleResumeContinueBtn').click();
    })()`);

    let resumedTurnObserved = 0;
    await waitForCondition(
      async () => {
        const res = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          if (d && d.active && !d.resumeModalOpen && d.totalTurn >= 1 && d.renderedPlayerCards > 0) {
            bs.setSpeed(3);
            bs.setAuto(true);
            return d.totalTurn;
          }
          return 0;
        })()`);
        if (Number(res) > 0) {
          resumedTurnObserved = Number(res);
          return true;
        }
        return false;
      },
      12000,
      'Resumed battle restored from snapshot'
    );

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const w = f && f.contentWindow;
          const bs = window.__MAGIA_BATTLE_STAGE__;
          return Boolean(
            bs && !bs.getDiagnostics().active &&
            w && w.location && w.location.hash.includes('QuestResult') &&
            !f.classList.contains('webview-hidden')
          );
        })()`);
        return Boolean(ok);
      },
      25000,
      'Resumed battle settled into #/QuestResult'
    );

    const startExistsAfterResume = fs.existsSync(startJsonPath);
    if (startExistsAfterResume || resumedTurnObserved < 1) {
      throw new Error(`Resume 321 check failed: ${JSON.stringify({ resumedTurnObserved, startExistsAfterResume })}`);
    }
    checks.resume321Loop = {
      questId: resumeQuestStart.questId,
      savedTurn: savedStart.snapshot.totalTurn,
      resumedTurnObserved,
      startCleanedAfterResume: !startExistsAfterResume,
    };

    // -------------------------------------------------------------------------
    // 4b. Orphaned Server-Side Pending Battle Recovery (no local start.json -> 409 prevention)
    // -------------------------------------------------------------------------
    const orphanStart1 = (await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const host = f.contentWindow.CNOfflineHost;
      // Start quest 1011011 WITHOUT firing 271 or writing start.json (reproduces preparationOnly CREATED orphan)
      const s1 = JSON.parse(host.dispatch('POST', '/magica/api/quest/start', JSON.stringify({
        questBattleId: 1011011,
        deckType: 11,
      })));
      const qid = s1.body && s1.body.userQuestBattleResultList && s1.body.userQuestBattleResultList[0] && s1.body.userQuestBattleResultList[0].id;
      // Confirm another quest start hits 409 another_battle_in_progress
      const conflict = JSON.parse(host.dispatch('POST', '/magica/api/quest/start', JSON.stringify({
        questBattleId: 1011012,
        deckType: 11,
      })));
      return { qid, conflictStatus: conflict.status, conflictCode: conflict.body && conflict.body.errorCode };
    })()`)) as { qid: string; conflictStatus: number; conflictCode: string };

    if (!orphanStart1.qid || orphanStart1.conflictStatus !== 409 || orphanStart1.conflictCode !== 'another_battle_in_progress') {
      throw new Error(`Expected 409 another_battle_in_progress setup, got ${JSON.stringify(orphanStart1)}`);
    }

    // Re-enter #/TopPage -> 321 queries /recovery/check and opens Recovery Modal -> choose cancel ('abandon')
    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: buildContentClock('historical', '2024-06-08'),
        draftTime: '2024/06/08 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      '#/TopPage',
      { showSplash: false }
    );

    await waitForCondition(
      async () => {
        const open = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const btn = document.getElementById('battleResumeAbandonBtn');
          return Boolean(bs && bs.getDiagnostics().resumeModalOpen && btn);
        })()`);
        return Boolean(open);
      },
      15000,
      '321 server-side pendingBattle cancel modal opened'
    );

    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      document.getElementById('battleResumeAbandonBtn').click();
    })()`);

    await waitForCondition(
      async () => {
        const cleared = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const host = f && f.contentWindow && f.contentWindow.CNOfflineHost;
          if (!host) return false;
          const rc = JSON.parse(host.dispatch('POST', '/magica/api/quest/native/recovery/check', '{}'));
          const bs = window.__MAGIA_BATTLE_STAGE__;
          return Boolean(rc.status === 200 && rc.body && rc.body.pendingBattle === null && bs && !bs.getDiagnostics().active);
        })()`);
        return Boolean(cleared);
      },
      10000,
      'pendingBattle cleared after cancel'
    );

    // Now test the Restart path: create another orphaned preparationOnly battle -> reload #/TopPage -> click Continue -> launches BattleStage!
    const orphanStart2 = (await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const host = f.contentWindow.CNOfflineHost;
      const s2 = JSON.parse(host.dispatch('POST', '/magica/api/quest/start', JSON.stringify({
        questBattleId: 1011011,
        deckType: 11,
      })));
      return s2.body && s2.body.userQuestBattleResultList && s2.body.userQuestBattleResultList[0] && s2.body.userQuestBattleResultList[0].id;
    })()`)) as string;
    if (!orphanStart2) throw new Error('Failed to create second orphaned preparationOnly battle');

    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: buildContentClock('historical', '2024-06-08'),
        draftTime: '2024/06/08 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      '#/TopPage',
      { showSplash: false }
    );

    await waitForCondition(
      async () => {
        const open = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const btn = document.getElementById('battleResumeContinueBtn');
          return Boolean(bs && bs.getDiagnostics().resumeModalOpen && btn);
        })()`);
        return Boolean(open);
      },
      15000,
      '321 server-side pendingBattle restart modal opened'
    );

    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      document.getElementById('battleResumeContinueBtn').click();
    })()`);

    await waitForCondition(
      async () => {
        const mounted = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          return Boolean(d && d.active && !d.resumeModalOpen && d.renderedEnemyCards > 0 && d.renderedPlayerCards > 0);
        })()`);
        return Boolean(mounted);
      },
      15000,
      'DeckUtil.offlineRestartQuest mounted BattleStage'
    );

    // Finish restarted battle cleanly via Auto 3x
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      bs.setSpeed(3);
      bs.setAuto(true);
    })()`);

    await waitForCondition(
      async () => {
        const done = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const h = f && f.contentWindow ? f.contentWindow.location.hash : '';
          return Boolean(h.startsWith('#/QuestResult') && bs && !bs.getDiagnostics().active);
        })()`);
        return Boolean(done);
      },
      25000,
      'Restarted orphaned battle finished into #/QuestResult'
    );

    checks.orphanedPendingRecovery = {
      conflictStatus: orphanStart1.conflictStatus,
      conflictCode: orphanStart1.conflictCode,
      canceledQuestId: orphanStart1.qid,
      restartedQuestId: orphanStart2,
      settledToQuestResult: true,
    };

    // -------------------------------------------------------------------------
    // 5. Prologue 331 Real Battle Stage (prologueBattle1.json live 3x3 board)
    // -------------------------------------------------------------------------
    const newClock = buildContentClock('historical', '2024-06-08');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'new',
        template: 'new',
        contentClock: newClock,
        draftTime: '2024/06/08 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      '#/TopPage',
      { showSplash: false }
    );

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          const sr = window.__MAGIA_STAGE_RUNTIME__;
          if (sr && sr.getDiagnostics().topIntroActive) sr.skipTopIntro();
          return Boolean(d && d.getElementById('TopPage') && d.getElementById('touchScreen') && !f.classList.contains('webview-hidden'));
        })()`);
        return Boolean(ok);
      },
      15000,
      'new slot TopPage ready for prologue 331'
    );

    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const t = f.contentWindow.document.getElementById('touchScreen');
      if (t) t.click();
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          const sp = window.__MAGIA_STORY_PLAYER__;
          const diag = sp && sp.getDiagnostics();
          if (diag && diag.active && diag.prologueActive && diag.storyId === '000001-1') {
            sp.skipActiveStory();
            return true;
          }
          const startBtn = d && d.getElementById('gameStartBtn');
          if (startBtn && !startBtn.__m4aClicked) {
            startBtn.__m4aClicked = true;
            startBtn.click();
          }
          return false;
        })()`);
        return Boolean(ok);
      },
      15000,
      'Prologue 331 -> 000001-1 skipped into prologueBattle1'
    );

    const prologueHolder: {
      data: {
        questId?: string;
        renderedEnemyCards?: number;
        renderedPlayerCards?: number;
        renderedDiscCards?: number;
        skipBtnVisible?: boolean;
      } | null;
    } = { data: null };
    await waitForCondition(
      async () => {
        const res = (await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          const skipBtn = document.getElementById('battleSkipPrologueBtn');
          if (d && d.active && d.mode === 'prologue' && d.renderedEnemyCards > 0 && d.renderedPlayerCards > 0 && d.renderedDiscCards >= 5) {
            return {
              ...d,
              skipBtnVisible: Boolean(skipBtn && !skipBtn.classList.contains('hidden')),
            };
          }
          return null;
        })()`)) as typeof prologueHolder.data;
        if (res) {
          prologueHolder.data = res;
          return true;
        }
        return false;
      },
      12000,
      'Prologue 331 real prologueBattle1 rendered on BattleStage'
    );

    // Click Skip Prologue Battle -> advances to 000002-1 -> skipPrologueAll -> emits "prologue"
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      document.getElementById('battleSkipPrologueBtn').click();
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const sp = window.__MAGIA_STORY_PLAYER__;
          const d = sp && sp.getDiagnostics();
          if (d && d.active && d.storyId === '000002-1') {
            sp.skipPrologueAll();
          }
          return Boolean(d && d.prologueSignals.includes('prologue') && !d.active);
        })()`);
        return Boolean(ok);
      },
      12000,
      'Prologue advanced after battle skip and terminated cleanly'
    );

    checks.prologue331RealBattle = {
      questId: prologueHolder.data?.questId,
      renderedEnemyCards: prologueHolder.data?.renderedEnemyCards,
      renderedPlayerCards: prologueHolder.data?.renderedPlayerCards,
      renderedDiscCards: prologueHolder.data?.renderedDiscCards,
      skipBtnVisible: prologueHolder.data?.skipBtnVisible,
    };

    const ok = ctx.pageErrors.length === 0;
    console.log(
      JSON.stringify(
        {
          tag: ok ? 'M4A_SMOKE_PASS' : 'M4A_SMOKE_FAIL',
          wallElapsedMs: Date.now() - t0,
          checks,
          consoleErrors: ctx.pageErrors,
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(ok ? 0 : 1);
  } catch (err) {
    let debugState: unknown = null;
    try {
      debugState = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
        const f = document.getElementById('gameFrame');
        const w = f && f.contentWindow;
        return {
          hash: w ? w.location.hash : null,
          webviewHidden: f ? f.classList.contains('webview-hidden') : null,
          battleDiag: window.__MAGIA_BATTLE_STAGE__ ? window.__MAGIA_BATTLE_STAGE__.getDiagnostics() : null,
          storyDiag: window.__MAGIA_STORY_PLAYER__ ? window.__MAGIA_STORY_PLAYER__.getDiagnostics() : null,
          recentCmds: w && w.__MAGIA_COMMAND_LOG__ ? w.__MAGIA_COMMAND_LOG__.slice(-12) : [],
        };
      })()`);
    } catch {}
    console.error(
      JSON.stringify(
        {
          tag: 'M4A_SMOKE_FAIL',
          error: err instanceof Error ? err.message : String(err),
          debugState,
          checks,
          consoleErrors: ctx.pageErrors,
          consoleLogs: ctx.consoleLogs.slice(-30),
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(1);
  }
}

/**
 * M4.3 end-to-end automated smoke verification (`pnpm smoke-m4b`):
 * 1) DEFECT-01: puellaHistoria/lastBattle/Model.js & EventWitch/Model.js have zero cross-bridge "已通关"
 * 2) SingleRaid (381-386) + DEFECT-03 (dayId) + DEFECT-04 (desktop mouse drag/click + wheel zoom)
 * 3) 9-Layer Coexistence: 382 hide Layer 14 + 1008/1009 Layer 12 + mode=1 hotspots + 396 pop + 383 restore Layer 14
 * 4) EventBranch (371-373) + DEFECT-03 (questBattleId) + screenX>=600 shift + 372 blank-click restore + LostRecordMap non-regression
 * 5) EventDungeon (391-394, 398): non-inverted Y, neighbor gate, 394 pure observer reset, 393 & 398 (incl. empty icon.type)
 * 6) EventRaid (363-369, 397): 4 string acks, 0.5s enemy batch debounce + boss lock, 368 typewriter, 369 focus (-104,-90)
 * 7) PuellaHistoria (1006-1007), Scene0 (1020-1024 + 1022 {} wakeup + chart popList + wheel), Companion (341-345 1nd, 1025-1026 top overlay)
 */
async function runM4bEventMapSmoke(ctx: {
  mainWindow: BrowserWindow;
  runningServer: RunningDesktopServer;
  runtime: OfflineRuntimeManager;
  slotLibrary: SlotLibrary;
  getActiveLease: () => SlotWriterLease | null;
  launchSlotIntoGame: (
    req: LaunchRequest,
    route?: string,
    opts?: { showSplash?: boolean }
  ) => Promise<void>;
  releaseActiveSession: () => void;
  pageErrors: string[];
  consoleLogs: string[];
}): Promise<void> {
  const t0 = Date.now();
  const checks: Record<string, unknown> = {};
  try {
    const contentClock = buildContentClock('historical', '2024-06-08');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: buildContentClock('historical', '2024-06-08'),
        draftTime: '2024/06/08 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      '#/MyPage',
      { showSplash: false }
    );

    await waitForCondition(
      async () => {
        const ready = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const w = f && f.contentWindow;
          const d = w && w.document;
          return Boolean(
            d &&
            d.getElementById('MyPage') &&
            window.__MAGIA_EVENT_MAP_VIEW__ &&
            window.MagiaEventMapEngine &&
            w &&
            w.androidCommand &&
            typeof w.androidCommand.jsCallback === 'function'
          );
        })()`);
        return Boolean(ready);
      },
      20000,
      'MyPage & DesktopEventMapView ready'
    );

    const report = (await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const d = w.document;
      const emv = window.__MAGIA_EVENT_MAP_VIEW__;
      const emLayer = document.getElementById('stageEventMapLayer');
      const topOverlay = document.getElementById('eventMapTopOverlay');

      // Capture nativeCallback deliveries emitted into #commandDiv
      const captured = [];
      const commandDiv = d.getElementById('commandDiv') || d.body;
      const origCb = w.nativeCallback;
      const onCmdEvent = (ev) => {
        const detail = ev && ev.detail !== undefined ? ev.detail : undefined;
        captured.push({ via: 'event', argCount: detail === undefined ? 0 : 1, arg: detail });
      };
      let jqHooked = false;
      if (typeof w.$ === 'function' && d.getElementById('commandDiv')) {
        w.$('#commandDiv').on('nativeCallback.smokeM4b', function (_e, arg) {
          captured.push({ via: 'jquery', argCount: arguments.length >= 2 && arg !== undefined ? 1 : 0, arg });
        });
        jqHooked = true;
      } else {
        commandDiv.addEventListener('nativeCallback', onCmdEvent);
      }

      const sendCmd = (code, payload) => {
        const msg = payload === undefined ? String(code) : String(code) + ',' + (typeof payload === 'string' ? payload : JSON.stringify(payload));
        w.androidCommand.jsCallback(msg);
      };
      const flushCaptured = async () => {
        await new Promise((r) => setTimeout(r, 40));
        return captured.splice(0, captured.length);
      };
      const stageRect = d.documentElement.getBoundingClientRect();
      const toClient = (lx, ly) => ({
        clientX: stageRect.left + (lx * (stageRect.width || 1024)) / 1024,
        clientY: stageRect.top + (ly * (stageRect.height || 576)) / 576,
      });

      // -----------------------------------------------------------------------
      // Block 1: DEFECT-01 (puellaHistoria/lastBattle/Model.js & EventWitch/Model.js)
      // -----------------------------------------------------------------------
      const [phModelRes, witchModelRes] = await Promise.all([
        fetch('/magica/js/quest/puellaHistoria/lastBattle/Model.js').then((r) => r.text()),
        fetch('/magica/js/event/EventWitch/Model.js').then((r) => r.text()),
      ]);
      const defect01 = {
        phModelNoCnClear: !phModelRes.includes('"已通关"'),
        phModelHasClear: phModelRes.includes('a.cleared&&(b="CLEAR")') && phModelRes.includes('(b[c]="CLEAR")'),
        witchModelNoCnClear: !witchModelRes.includes('"已通关"'),
        witchModelHasClear: witchModelRes.includes('(b[a]="CLEAR")'),
      };
      if (!defect01.phModelNoCnClear || !defect01.phModelHasClear || !defect01.witchModelNoCnClear || !defect01.witchModelHasClear) {
        throw new Error('DEFECT-01 assertion failed: ' + JSON.stringify(defect01));
      }

      // -----------------------------------------------------------------------
      // Block 2: SingleRaid (381-386) + DEFECT-03 (dayId) + DEFECT-04 (mouse/wheel)
      // -----------------------------------------------------------------------
      const testHost = d.createElement('div');
      testHost.id = 'm4bTestHost';
      testHost.style.cssText = 'position:fixed;inset:0;z-index:99999;background:transparent;';
      const mapWrap = d.createElement('div');
      mapWrap.id = 'mapWrap';
      mapWrap.style.cssText = 'position:absolute;inset:0;';
      let currentScale = 100;
      const btnPlus = d.createElement('div');
      btnPlus.id = 'scaleChangePlus';
      btnPlus.addEventListener('click', () => {
        currentScale = Math.min(100, currentScale + 5);
        sendCmd(386, { scale: currentScale });
      });
      const btnMinus = d.createElement('div');
      btnMinus.id = 'scaleChangeMinus';
      btnMinus.addEventListener('click', () => {
        currentScale = Math.max(60, currentScale - 5);
        sendCmd(386, { scale: currentScale });
      });
      testHost.appendChild(mapWrap);
      testHost.appendChild(btnPlus);
      testHost.appendChild(btnMinus);
      d.body.appendChild(testHost);

      sendCmd(381, {
        raidType: 'HUGE',
        mapWidth: 2,
        mapHeight: 2,
        centerPointId: 10,
        pointList: [
          { pointId: 10, iconType: 'BOSS', status: '已通关', dayId: '7', storyId: 42, questClearList: ['已通关', 'NO_CLEAR'], isTaskClear: true, x: 1000, y: 1000 },
          { pointId: 11, iconType: 'NORMAL', status: 'NEW', dayId: '8', storyId: 43, x: 1200, y: 1000, connectPointId: 10 },
        ],
      });
      const srReady = await flushCaptured();
      const srCtrl = emv.engine.getController(14);
      const scrollBeforeDrag = { x: srCtrl.viewport.scrollX, y: srCtrl.viewport.scrollY };

      const pStart = toClient(512, 288);
      const pMove = toClient(452, 268);
      mapWrap.dispatchEvent(new w.PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 11, pointerType: 'mouse', button: 0, clientX: pStart.clientX, clientY: pStart.clientY }));
      w.dispatchEvent(new w.PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerId: 11, pointerType: 'mouse', button: 0, clientX: pMove.clientX, clientY: pMove.clientY }));
      w.dispatchEvent(new w.PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 11, pointerType: 'mouse', button: 0, clientX: pMove.clientX, clientY: pMove.clientY }));
      const srAfterDragCbs = await flushCaptured();
      const scrollAfterDrag = { x: srCtrl.viewport.scrollX, y: srCtrl.viewport.scrollY };

      const pt10Screen = srCtrl.viewport.worldToScreen(1000, 1000);
      const c10 = toClient(pt10Screen.x, pt10Screen.y);
      mapWrap.dispatchEvent(new w.PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 12, pointerType: 'mouse', button: 0, clientX: c10.clientX, clientY: c10.clientY }));
      w.dispatchEvent(new w.PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 12, pointerType: 'mouse', button: 0, clientX: c10.clientX, clientY: c10.clientY }));
      const srTapCbs = await flushCaptured();

      mapWrap.dispatchEvent(new w.WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 }));
      await new Promise((r) => setTimeout(r, 20));
      const srScaleAfterWheel = srCtrl.getState().viewport.scalePercent;

      sendCmd(385, { enable: true });
      const singleRaidBlock = {
        readyZeroArg: srReady.length === 1 && srReady[0].argCount === 0,
        layerVisible: !emLayer.classList.contains('hidden'),
        pannedByMouse: Math.abs(scrollAfterDrag.x - scrollBeforeDrag.x) > 20,
        dragDidNotTap: srAfterDragCbs.length === 0,
        tapPayload: srTapCbs[0] ? srTapCbs[0].arg : null,
        hasDayIdNotSectionId: Boolean(srTapCbs[0] && srTapCbs[0].arg && srTapCbs[0].arg.dayId === '7' && !('sectionId' in srTapCbs[0].arg)),
        normalizedStatus: srTapCbs[0] && srTapCbs[0].arg ? srTapCbs[0].arg.status : null,
        scaleAfterWheel: srScaleAfterWheel,
      };
      if (!singleRaidBlock.readyZeroArg || !singleRaidBlock.pannedByMouse || !singleRaidBlock.hasDayIdNotSectionId || singleRaidBlock.normalizedStatus !== 'CLEAR' || singleRaidBlock.scaleAfterWheel !== 95) {
        throw new Error('Block 2 SingleRaid failed: ' + JSON.stringify(singleRaidBlock));
      }

      // -----------------------------------------------------------------------
      // Block 3: 9-Layer Coexistence (Layer 14 hidden by 382 + Layer 12 1008/1009 + 396 + 383 restore)
      // -----------------------------------------------------------------------
      sendCmd(382);
      const l14Hidden = emv.engine.layers.get(14).visible === false;
      sendCmd(1008, { isWalpurgis: true, hp: 500000, fieldFilename: 'web_0001.jpg' });
      const l12Ready = await flushCaptured();
      sendCmd(1009, { hp: 420000, stampList: [{ userName: 'Madoka', comment: 'Fight!', filename: 'st1.png' }] });
      const l12HpAfterReload = emv.engine.getController(12).getState().hp;
      sendCmd(7, [{ identifier: 1, clientX: 512 + 190, clientY: 288 + 100 }]);
      sendCmd(7, [{ identifier: 1, clientX: 512 + 3, clientY: 288 - 30 }]);
      const l12TapCbs = await flushCaptured();
      sendCmd(396);
      sendCmd(383);
      const l14Restored = emv.engine.layers.has(14) && emv.engine.layers.get(14).visible === true && emv.engine.getController(14).getState().points.length === 2;
      sendCmd(384);
      const coexistenceBlock = {
        l14Hidden,
        l12ReadyZeroArg: l12Ready.length === 1 && l12Ready[0].argCount === 0,
        l12HpAfterReload,
        hotspots: l12TapCbs.map((c) => c.arg && c.arg.type),
        l14Restored,
      };
      if (!l14Hidden || !coexistenceBlock.l12ReadyZeroArg || l12HpAfterReload !== 420000 || coexistenceBlock.hotspots.join(',') !== 'normal,boss' || !l14Restored) {
        throw new Error('Block 3 Coexistence failed: ' + JSON.stringify(coexistenceBlock));
      }

      // -----------------------------------------------------------------------
      // Block 4: EventBranch (371-373) + questBattleId + screenX>=600 shift + 372 + LostRecordMap check
      // -----------------------------------------------------------------------
      mapWrap.id = 'chartWrap';
      const questDetail = d.createElement('div');
      questDetail.id = 'questDetail';
      questDetail.className = 'open';
      testHost.appendChild(questDetail);

      sendCmd(371, {
        mainStoryId: 1032,
        newPointIdList: [2],
        questList: [
          { questBattleId: 103201, pointId: 1, status: 'CLEAR', x: 0, y: 0, charId: 1001, titleId: 1, missionList: [true, true, true], connectList: [2] },
          { questBattleId: 103202, pointId: 2, status: 'NEW', x: 3, y: 1, charId: 1002, titleId: 2, missionList: [false, false, false], connectList: [] },
        ],
      });
      const brReady = await flushCaptured();
      const brCtrl = emv.engine.getController(13);
      const brBeforeScrollX = brCtrl.viewport.scrollX;
      const brPt2 = brCtrl.viewport.worldToScreen(772, 151 + 136);
      sendCmd(5, [{ identifier: 1, clientX: brPt2.x, clientY: brPt2.y }]);
      sendCmd(7, [{ identifier: 1, clientX: brPt2.x, clientY: brPt2.y }]);
      const brTapCbs = await flushCaptured();
      const brShifted = brCtrl.viewport.isShiftedForDrawer() && brCtrl.viewport.scrollX < brBeforeScrollX;

      const blankPt = toClient(200, 120);
      mapWrap.dispatchEvent(new w.PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 14, pointerType: 'mouse', button: 0, clientX: blankPt.clientX, clientY: blankPt.clientY }));
      w.dispatchEvent(new w.PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 14, pointerType: 'mouse', button: 0, clientX: blankPt.clientX, clientY: blankPt.clientY }));
      await new Promise((r) => setTimeout(r, 30));
      const brRestoredAfterBlank = !questDetail.classList.contains('open') && !brCtrl.viewport.isShiftedForDrawer() && brCtrl.viewport.scrollX === brBeforeScrollX;
      const brEdgePattern = brCtrl.getState().edges[0] ? brCtrl.getState().edges[0].pattern : null;
      sendCmd(373);
      questDetail.remove();

      const [branchTopTxt, lostRecordTxt] = await Promise.all([
        fetch('/magica/js/event/branch/EventBranchTop.js').then((r) => r.text()),
        fetch('/magica/js/event/branch/LostRecordMap.js').then((r) => r.text()),
      ]);
      const branchBlock = {
        readyZeroArg: brReady.length === 1 && brReady[0].argCount === 0,
        edgePattern: brEdgePattern,
        hasQuestBattleIdNotQuestId: Boolean(brTapCbs[0] && brTapCbs[0].arg && brTapCbs[0].arg.questBattleId === 103202 && !('questId' in brTapCbs[0].arg)),
        drawerShifted: brShifted,
        restoredByBlankClick372: brRestoredAfterBlank,
        lostRecordIntact: branchTopTxt.includes('LR.accepts') && lostRecordTxt.includes('CN_LOCAL_MAP'),
      };
      if (!branchBlock.readyZeroArg || branchBlock.edgePattern !== 'z_bend' || !branchBlock.hasQuestBattleIdNotQuestId || !branchBlock.drawerShifted || !branchBlock.restoredByBlankClick372 || !branchBlock.lostRecordIntact) {
        throw new Error('Block 4 EventBranch failed: ' + JSON.stringify(branchBlock));
      }

      // -----------------------------------------------------------------------
      // Block 5: EventDungeon (391-394, 398)
      // -----------------------------------------------------------------------
      sendCmd(391, {
        mapId: 1001,
        mapWidth: 2,
        mapHeight: 2,
        pointList: [
          { pointId: 1, icon: { type: 'BATTLE', value: 0, name: '', num: 0 }, x: 500, y: 400, miniId: 1001, connectPointIdList: [2] },
          { pointId: 2, icon: { type: 'RANDOM', value: 0, name: '', num: 0 }, x: 700, y: 600, miniId: 0, connectPointIdList: [3] },
          { pointId: 3, icon: { type: 'BOSS_BATTLE', value: 0, name: '', num: 0 }, x: 900, y: 800, miniId: 0, connectPointIdList: [] },
        ],
      });
      const dgReady = await flushCaptured();
      const dgCtrl = emv.engine.getController(15);
      const dgPts = dgCtrl.getState().points;
      const dgNonInvertedY = Math.abs(dgPts[0].y - (dgCtrl.viewport.contentHeight - 400)) < 1e-3;
      const dgFocusY = dgCtrl.viewport.scrollY;
      dgCtrl.viewport.panBy(0, 140);
      sendCmd(394);
      const dg394ResetOk = dgCtrl.viewport.scrollY === dgFocusY;

      const dgS3 = dgCtrl.viewport.worldToScreen(dgPts[2].x, dgPts[2].y);
      sendCmd(5, [{ identifier: 1, clientX: dgS3.x, clientY: dgS3.y }]);
      sendCmd(7, [{ identifier: 1, clientX: dgS3.x, clientY: dgS3.y }]);
      const dgBlocked3 = await flushCaptured();

      const dgS2 = dgCtrl.viewport.worldToScreen(dgPts[1].x, dgPts[1].y);
      sendCmd(5, [{ identifier: 1, clientX: dgS2.x, clientY: dgS2.y }]);
      sendCmd(7, [{ identifier: 1, clientX: dgS2.x, clientY: dgS2.y }]);
      const dgTap2 = await flushCaptured();

      sendCmd(398, { icon: { type: '' } });
      const dg398Empty = await flushCaptured();
      sendCmd(398, { icon: { type: 'BOX', value: 1, name: 'Gem', num: 5 } });
      const dg398Valid = await flushCaptured();
      sendCmd(393, { pointId: 3 });
      const dg393Decide = await flushCaptured();
      const dgFinalPt = dgCtrl.getState().currentPointId;
      sendCmd(392);

      const dungeonBlock = {
        readyZeroArg: dgReady.length === 1 && dgReady[0].argCount === 0,
        nonInvertedY: dgNonInvertedY,
        reset394Ok: dg394ResetOk,
        nonAdjacentBlocked: dgBlocked3.length === 0,
        tap2PointId: dgTap2[0] && dgTap2[0].arg ? dgTap2[0].arg.pointId : null,
        empty398ZeroArg: dg398Empty.length === 1 && dg398Empty[0].argCount === 0,
        valid398ZeroArg: dg398Valid.length === 1 && dg398Valid[0].argCount === 0,
        decide393ZeroArg: dg393Decide.length === 1 && dg393Decide[0].argCount === 0,
        finalPointId: dgFinalPt,
      };
      if (!dungeonBlock.readyZeroArg || !dungeonBlock.nonInvertedY || !dungeonBlock.reset394Ok || !dungeonBlock.nonAdjacentBlocked || dungeonBlock.tap2PointId !== 2 || !dungeonBlock.empty398ZeroArg || !dungeonBlock.valid398ZeroArg || !dungeonBlock.decide393ZeroArg || dungeonBlock.finalPointId !== 3) {
        throw new Error('Block 5 EventDungeon failed: ' + JSON.stringify(dungeonBlock));
      }

      // -----------------------------------------------------------------------
      // Block 6: EventRaid (363-369, 397)
      // -----------------------------------------------------------------------
      sendCmd(363, {
        mapWidth: 1,
        mapHeight: 1,
        enemyList: [
          { id: 'e1', enemyId: 101, x: 900, y: 1000 },
          { id: 'e2', enemyId: 102, x: 1120, y: 1000 },
        ],
        bossList: [{ id: 'b1', bossId: 901, x: 1020, y: 800 }],
      });
      const rPush = await flushCaptured();
      const rCtrl = emv.engine.getController(16);
      const re1 = rCtrl.viewport.worldToScreen(900, 1000);
      const re2 = rCtrl.viewport.worldToScreen(1120, 1000);
      const rb1 = rCtrl.viewport.worldToScreen(1020, 800);

      sendCmd(5, [{ identifier: 1, clientX: re1.x, clientY: re1.y }]);
      sendCmd(7, [{ identifier: 1, clientX: re1.x, clientY: re1.y }]);
      const bossLockedDuringDebounce = !rCtrl.canTouchBoss();
      sendCmd(5, [{ identifier: 1, clientX: rb1.x, clientY: rb1.y }]);
      sendCmd(7, [{ identifier: 1, clientX: rb1.x, clientY: rb1.y }]);
      sendCmd(5, [{ identifier: 1, clientX: re2.x, clientY: re2.y }]);
      sendCmd(7, [{ identifier: 1, clientX: re2.x, clientY: re2.y }]);
      emv.tick(520);
      const rBatch = await flushCaptured();

      const rb1Now = rCtrl.viewport.worldToScreen(1020, 800);
      sendCmd(5, [{ identifier: 1, clientX: rb1Now.x, clientY: rb1Now.y }]);
      sendCmd(7, [{ identifier: 1, clientX: rb1Now.x, clientY: rb1Now.y }]);
      const rBossTap = await flushCaptured();

      sendCmd(365, { rewardList: [{ id: 'e1' }] });
      const rReward = await flushCaptured();
      sendCmd(366, { bossList: [{ id: 'b2', bossId: 902, x: 1200, y: 900 }] });
      const rAppBoss = await flushCaptured();
      sendCmd(397, { enemyList: [{ id: 'e3', enemyId: 103, x: 850, y: 950 }] });
      const rAppEnemy = await flushCaptured();
      sendCmd(368, { message: '协力讨伐＠魔女现身' });
      const rBannerText = rCtrl.getState().messageBanner ? rCtrl.getState().messageBanner.message : null;
      sendCmd(369, { id: 'b1' });
      const rFocus369 = rCtrl.viewport.worldToScreen(1020, 800);
      sendCmd(364);

      const raidBlock = {
        acks: [
          rPush[0]?.arg,
          rReward[0]?.arg,
          rAppBoss[0]?.arg,
          rAppEnemy[0]?.arg,
        ],
        bossLockedDuringDebounce,
        batchedEnemies: rBatch[0]?.arg?.touchedEnemyIdList || [],
        bossTappedId: rBossTap[0]?.arg?.touchedBossId || null,
        bannerText: rBannerText,
        focus369X: Math.round(rFocus369.x),
        focus369Y: Math.round(rFocus369.y),
      };
      if (
        raidBlock.acks.join(',') !== 'SCENE_PUSH_EVENT_RAID,SCENE_SHOW_REWARD_EVENT_RAID,SCENE_APP_BOSS_EVENT_RAID,SCENE_APP_ENEMY_EVENT_RAID' ||
        !bossLockedDuringDebounce ||
        raidBlock.batchedEnemies.join(',') !== 'e1,e2' ||
        raidBlock.bossTappedId !== 'b1' ||
        raidBlock.bannerText !== '协力讨伐\\n魔女现身' ||
        raidBlock.focus369X !== 408 ||
        raidBlock.focus369Y !== 378
      ) {
        throw new Error('Block 6 EventRaid failed: ' + JSON.stringify(raidBlock));
      }

      // -----------------------------------------------------------------------
      // Block 7: PuellaHistoria (1006-1007), Scene0 (1020-1024), Companion (341-345, 1025-1026)
      // -----------------------------------------------------------------------
      sendCmd(1006, {
        vesselSoul: { x: 150, y: 375, scale: 0.76, opened: 4, effect: 0 },
        itemList: [
          { id: 1, x: 320, y: 317, scale: 0.76, state: 6, isClear: true, openUp: 1 },
          { id: 2, x: 444, y: 317, scale: 0.76, state: 1, isClear: false, openUp: 0 },
        ],
      });
      const phClear = await flushCaptured();
      const phCtrl = emv.engine.getController(17);
      const phM2 = phCtrl.getState().items[1];
      const phVs = phCtrl.getState().vesselSoul;
      sendCmd(7, [{ identifier: 1, clientX: phM2.x, clientY: phM2.y }]);
      sendCmd(7, [{ identifier: 1, clientX: phVs.x, clientY: phVs.y }]);
      const phTaps = await flushCaptured();
      sendCmd(1007);

      mapWrap.id = 'nativeTouchWrap';
      sendCmd(1020, {
        displayFilmId: 12,
        displayFilmVersion: 1,
        filmList: [
          {
            id: 12,
            version: 1,
            status: 'NEW',
            nextWaitDay: 55,
            dayList: [
              { id: 1, section: 0, status: 'CLEAR', checkMessage: 'A@B' },
              { id: 2, section: 1, status: 'NEW', checkMessage: 'C@D' },
              { id: 3, section: 1, status: 'NEW', checkMessage: 'E' },
            ],
          },
        ],
      });
      const s0Ctrl = emv.engine.getController(36);
      const s0DefaultLastDay = s0Ctrl.getState().focusedDayId;
      mapWrap.dispatchEvent(new w.WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120 }));
      await new Promise((r) => setTimeout(r, 20));
      const s0DayAfterWheel = s0Ctrl.getState().focusedDayId;
      const mon = s0Ctrl.getState().monitorCenter;
      sendCmd(5, [{ identifier: 1, clientX: mon.x, clientY: mon.y }]);
      sendCmd(7, [{ identifier: 1, clientX: mon.x, clientY: mon.y }]);
      const s0Tap = await flushCaptured();
      const s0LockedAfterTap = s0Ctrl.getState().tapLocked === true;
      sendCmd(1022, {});
      const s0WokenUp = s0Ctrl.getState().tapLocked === false;
      sendCmd(1023);
      const s0ChartOpened = s0Ctrl.getState().chartOpen === true;
      sendCmd(5, [{ identifier: 1, clientX: 20, clientY: 20 }]);
      sendCmd(7, [{ identifier: 1, clientX: 20, clientY: 20 }]);
      const s0PopList = await flushCaptured();
      sendCmd(1024);
      sendCmd(1021);

      sendCmd(341, [2001, 2002, 2004, 2005, 2006]);
      const aqAsset = emv.engine.getController(10).getState().assetPath;
      sendCmd(343, { focusId: 2005, isRightRotation: true });
      sendCmd(344, { logoId: 1, textId: 2 });
      sendCmd(345, { logoId: 2, textId: 3 });
      sendCmd(342);

      sendCmd(400, false);
      sendCmd(1025, { memoriaId: '2001' });
      await new Promise((r) => setTimeout(r, 30));
      const memOverlayVisible = !topOverlay.classList.contains('hidden') && topOverlay.dataset.memoriaId === '2001';
      topOverlay.click();
      const memTap = await flushCaptured();
      sendCmd(1026);
      sendCmd(400, true);
      const memCleanedUp = topOverlay.classList.contains('hidden') && !emv.engine.layers.has(37);

      testHost.remove();
      if (jqHooked) {
        w.$('#commandDiv').off('nativeCallback.smokeM4b');
      } else {
        commandDiv.removeEventListener('nativeCallback', onCmdEvent);
        w.nativeCallback = origCb;
      }

      const block7 = {
        puellaClear: phClear[0]?.arg?.type === 'clear',
        puellaTaps: phTaps.map((t) => t.arg),
        scene0DefaultLastDay: s0DefaultLastDay,
        scene0DayAfterWheel: s0DayAfterWheel,
        scene0Tap: s0Tap[0]?.arg || null,
        scene0LockedAfterTap: s0LockedAfterTap,
        scene0WokenUp: s0WokenUp,
        scene0ChartOpened: s0ChartOpened,
        scene0PopList: s0PopList[0]?.arg || null,
        anotherQuest1ndAsset: aqAsset,
        majoMemoriaOverlayVisible: memOverlayVisible,
        majoMemoriaZeroArgTap: memTap.length === 1 && memTap[0].argCount === 0,
        majoMemoriaCleanedUp: memCleanedUp,
      };
      if (
        !block7.puellaClear ||
        block7.puellaTaps.length !== 2 ||
        block7.puellaTaps[0].type !== 'selectItem' ||
        block7.puellaTaps[1].type !== 'selectVesselSoul' ||
        block7.scene0DefaultLastDay !== 3 ||
        block7.scene0DayAfterWheel !== 2 ||
        !block7.scene0Tap ||
        block7.scene0Tap.dayId !== 2 ||
        !block7.scene0LockedAfterTap ||
        !block7.scene0WokenUp ||
        !block7.scene0ChartOpened ||
        !block7.scene0PopList ||
        block7.scene0PopList.status !== 'popList' ||
        block7.anotherQuest1ndAsset !== 'resource/image_native/scene/anotherQuest/1nd/web_0021.ExportJson' ||
        !block7.majoMemoriaOverlayVisible ||
        !block7.majoMemoriaZeroArgTap ||
        !block7.majoMemoriaCleanedUp
      ) {
        throw new Error('Block 7 PuellaHistoria/Scene0/Companion failed: ' + JSON.stringify(block7));
      }

      return {
        defect01,
        singleRaidBlock,
        coexistenceBlock,
        branchBlock,
        dungeonBlock,
        raidBlock,
        block7,
      };
    })()`)) as Record<string, unknown>;

    Object.assign(checks, report);

    const ok = ctx.pageErrors.length === 0;
    console.log(
      JSON.stringify(
        {
          tag: ok ? 'M4B_SMOKE_PASS' : 'M4B_SMOKE_FAIL',
          wallElapsedMs: Date.now() - t0,
          checks,
          consoleErrors: ctx.pageErrors,
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(ok ? 0 : 1);
  } catch (err) {
    console.error(
      JSON.stringify(
        {
          tag: 'M4B_SMOKE_FAIL',
          error: err instanceof Error ? err.message : String(err),
          checks,
          consoleErrors: ctx.pageErrors,
          consoleLogs: ctx.consoleLogs.slice(-30),
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(1);
  }
}

async function runDiagnosticSuiteSmoke(ctx: {
  mainWindow: BrowserWindow;
  runningServer: RunningDesktopServer;
  runtime: OfflineRuntimeManager;
  slotLibrary: SlotLibrary;
  diagService: DiagnosticLogService;
  captureGameScreenshot: (opts?: {
    fullWindow?: boolean;
    reason?: 'manual' | 'auto-error';
  }) => Promise<{ ok: boolean; fileName?: string; bytes?: number; url?: string; route?: string; error?: string }>;
  openSaveEditorForSlot: (slotId: string) => Promise<void>;
  launchSlotIntoGame: (req: LaunchRequest, route?: string) => Promise<void>;
  releaseActiveSession: () => void;
  pageErrors: string[];
  consoleLogs: string[];
}): Promise<void> {
  const t0 = Date.now();
  const checks: Record<string, unknown> = {};
  try {
    // 1. Launcher top bar diagnostics button opens standalone BrowserWindow + alwaysOnTop toggle
    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          return Boolean(document.getElementById('btnDiagLog'));
        })()`);
        return Boolean(ok);
      },
      12000,
      'launcher diagnostics button ready'
    );
    await ctx.mainWindow.webContents.executeJavaScript(`document.getElementById('btnDiagLog').click();`);
    await waitForCondition(
      async () => Boolean(diagnosticWindow && !diagnosticWindow.isDestroyed()),
      8000,
      'standalone diagnosticWindow opened from launcher'
    );
    await waitForCondition(
      async () => {
        if (!diagnosticWindow || diagnosticWindow.isDestroyed()) return false;
        const ready = await diagnosticWindow.webContents.executeJavaScript(
          `Boolean(window.__MAGIA_DIAG_MODAL__ && window.__MAGIA_DIAG_MODAL__.latestState && document.getElementById('diagAlwaysOnTopToggle') && document.getElementById('diagCloseBtn'))`
        );
        return Boolean(ready);
      },
      8000,
      'diagnosticWindow DOM ready'
    );
    const pinDefault = diagnosticWindow!.isAlwaysOnTop();
    await diagnosticWindow!.webContents.executeJavaScript(`(() => {
      const cb = document.getElementById('diagAlwaysOnTopToggle');
      cb.checked = true;
      cb.dispatchEvent(new Event('change'));
    })()`);
    await waitForCondition(
      async () => Boolean(diagnosticWindow && !diagnosticWindow.isDestroyed() && diagnosticWindow.isAlwaysOnTop()),
      4000,
      'diagnosticWindow alwaysOnTop enabled'
    );
    const pinEnabled = diagnosticWindow!.isAlwaysOnTop();
    await diagnosticWindow!.webContents.executeJavaScript(`(() => {
      const cb = document.getElementById('diagAlwaysOnTopToggle');
      cb.checked = false;
      cb.dispatchEvent(new Event('change'));
    })()`);
    await waitForCondition(
      async () => Boolean(diagnosticWindow && !diagnosticWindow.isDestroyed() && !diagnosticWindow.isAlwaysOnTop()),
      4000,
      'diagnosticWindow alwaysOnTop disabled'
    );
    const pinDisabled = diagnosticWindow!.isAlwaysOnTop();
    await diagnosticWindow!.webContents.executeJavaScript(`document.getElementById('diagCloseBtn').click();`);
    await waitForCondition(
      async () => !diagnosticWindow || diagnosticWindow.isDestroyed(),
      4000,
      'diagnosticWindow closed via close button'
    );
    checks.standaloneWindow = {
      openedFromLauncher: true,
      pinDefault,
      pinEnabled,
      pinDisabled,
      closedCleanly: true,
    };

    // 2. Launch 'full' slot into #/MyPage
    const fullClock = buildContentClock('historical', '2024-06-08');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: fullClock,
        draftTime: '2024/06/08 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: false,
      },
      '#/MyPage'
    );

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          return Boolean(d && d.getElementById('MyPage') && window.__MAGIA_DIAG_RECORDER__ && typeof window.__MAGIA_COLLECT_DIAG_SNAPSHOT__ === 'function');
        })()`);
        return Boolean(ok);
      },
      15000,
      'game shell MyPage + diagnostic UI ready'
    );

    // 3. Verify #statusBadge removed and #desktopBar fits cleanly at 1280px AND 1024px without overflow
    const measureBarAtWidth = async (width: number) => {
      ctx.mainWindow.setContentSize(width, Math.round((width * 9) / 16) + 40);
      await new Promise((r) => setTimeout(r, 150));
      return (await ctx.mainWindow.webContents.executeJavaScript(`(() => {
        const bar = document.getElementById('desktopBar');
        const replayBtn = document.getElementById('diagReplayBtn');
        const recBtn = document.getElementById('diagRecBtn');
        const badge = document.getElementById('diagErrBadge');
        const prevReplayHidden = replayBtn.classList.contains('hidden');
        const prevBadgeHidden = badge.classList.contains('hidden');
        const prevBadgeText = badge.textContent;
        const prevRecHtml = recBtn.innerHTML;
        // Simulate worst-case crowded state: replay visible + recording timer + 2-digit error badge
        replayBtn.classList.remove('hidden');
        badge.textContent = '12';
        badge.classList.remove('hidden');
        recBtn.innerHTML = '<span class="diag-rec-dot"></span>00:12';
        const rect = bar.getBoundingClientRect();
        const diagRect = document.getElementById('diagGroup').getBoundingClientRect();
        const res = {
          width: Math.round(rect.width),
          scrollWidth: Math.round(bar.scrollWidth),
          clientWidth: Math.round(bar.clientWidth),
          overflow: bar.scrollWidth > bar.clientWidth + 1,
          diagRightWithinBar: diagRect.right <= rect.right + 1,
          statusBadgeRemoved: document.getElementById('statusBadge') === null,
          barHeight: Math.round(rect.height),
        };
        if (prevReplayHidden) replayBtn.classList.add('hidden');
        if (prevBadgeHidden) badge.classList.add('hidden');
        badge.textContent = prevBadgeText;
        recBtn.innerHTML = prevRecHtml;
        return res;
      })()`)) as Record<string, unknown>;
    };

    const layout1280 = await measureBarAtWidth(1280);
    const layout1024 = await measureBarAtWidth(1024);
    ctx.mainWindow.setContentSize(1280, 760);
    await new Promise((r) => setTimeout(r, 100));
    if (
      !layout1280.statusBadgeRemoved ||
      layout1280.overflow ||
      !layout1280.diagRightWithinBar ||
      !layout1024.statusBadgeRemoved ||
      layout1024.overflow ||
      !layout1024.diagRightWithinBar
    ) {
      throw new Error(`Topbar layout check failed: 1280=${JSON.stringify(layout1280)} 1024=${JSON.stringify(layout1024)}`);
    }
    checks.topbarLayout = { layout1280, layout1024 };

    // 4. Verify summary -> full live granularity switch, sub-window log, command/API logs, red badge & auto-screenshot on error
    const summaryDebugToken = 'SUMMARY_SHOULD_FILTER_THIS_DEBUG_LINE';
    const fullDebugToken = 'FULL_MODE_MUST_CAPTURE_THIS_DEBUG_LINE';
    ctx.diagService.logConsole('GAME', 'info', summaryDebugToken, 'smoke.js', 1);
    ctx.diagService.flushSync();
    const viewSummary = ctx.diagService.readView('current');
    if (viewSummary.text.includes(summaryDebugToken)) {
      throw new Error('summary mode unexpectedly logged info console line');
    }

    await ctx.mainWindow.webContents.executeJavaScript(`window.MagiaDesktop.diagnostics.updateSettings({ granularity: 'full' })`);
    ctx.diagService.logConsole('GAME', 'info', fullDebugToken, 'smoke.js', 2);
    ctx.diagService.log('INFO', 'SAVE_EDITOR', 'simulated save-editor diagnostic entry');
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      window.MagiaDesktop.logCommand('game:23,setDeviceInfo');
      window.MagiaDesktop.diagnostics.reportEvent({
        level: 'ERROR',
        source: 'GAME',
        message: 'Simulated diagnostic error with secret token=abc12345 and path C:\\\\Users\\\\SmokeUser\\\\file.txt',
      });
    })()`);

    // Wait for auto-screenshot PNG & unread badge push
    await waitForCondition(
      async () => {
        const shots = ctx.diagService.listScreenshots(10);
        const hasAuto = shots.some((s) => s.reason === 'auto-error' && s.bytes > 100);
        const badgeVisible = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const b = document.getElementById('diagErrBadge');
          return Boolean(b && !b.classList.contains('hidden') && Number(b.textContent) >= 1);
        })()`);
        return hasAuto && Boolean(badgeVisible);
      },
      10000,
      'auto-screenshot on error + unread error badge'
    );

    const autoShot = ctx.diagService.listScreenshots(10).find((s) => s.reason === 'auto-error')!;
    const autoPngMagic = fs.readFileSync(autoShot.fullPath).subarray(0, 8).toString('hex');
    if (autoPngMagic !== '89504e470d0a1a0a') {
      throw new Error(`Invalid auto-error PNG header: ${autoPngMagic}`);
    }

    // 5. Open standalone diagnosticWindow with alwaysOnTop=true and trigger manual 16:9 screenshot from INSIDE it
    await ctx.mainWindow.webContents.executeJavaScript(`document.getElementById('diagLogBtn').click();`);
    await waitForCondition(
      async () => {
        if (!diagnosticWindow || diagnosticWindow.isDestroyed()) return false;
        const ready = await diagnosticWindow.webContents.executeJavaScript(
          `Boolean(document.getElementById('diagSnapNowBtn') && document.getElementById('diagAlwaysOnTopToggle'))`
        );
        return Boolean(ready);
      },
      8000,
      'standalone diagnosticWindow opened from game shell'
    );
    await diagnosticWindow!.webContents.executeJavaScript(`window.MagiaDesktop.diagnostics.updateSettings({ alwaysOnTop: true })`);
    const beforeManualCount = ctx.diagService.listScreenshots(20).filter((s) => s.reason === 'manual').length;
    await diagnosticWindow!.webContents.executeJavaScript(`document.getElementById('diagSnapNowBtn').click();`);
    await waitForCondition(
      async () =>
        ctx.diagService.listScreenshots(20).filter((s) => s.reason === 'manual').length > beforeManualCount,
      8000,
      'manual 16:9 screenshot triggered from standalone diagnosticWindow'
    );
    const manualShot = ctx.diagService.listScreenshots(20).find((s) => s.reason === 'manual')!;
    const manualBuf = fs.readFileSync(manualShot.fullPath);
    if (manualBuf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
      throw new Error('Invalid manual PNG header');
    }
    // Parse PNG IHDR width/height to verify 16:9 crop (unobstructed mainWindow #stageRoot)
    const pngW = manualBuf.readUInt32BE(16);
    const pngH = manualBuf.readUInt32BE(20);
    const ratio = pngW / Math.max(1, pngH);
    if (Math.abs(ratio - 16 / 9) > 0.08) {
      throw new Error(`Expected ~16:9 cropped screenshot, got ${pngW}x${pngH} (ratio=${ratio.toFixed(3)})`);
    }
    checks.screenshots = {
      autoFile: autoShot.fileName,
      autoBytes: autoShot.bytes,
      manualFile: manualShot.fileName,
      manualDims: `${pngW}x${pngH}`,
      manualBytes: manualBuf.length,
      diagWindowStillOpenAndPinned: Boolean(
        diagnosticWindow && !diagnosticWindow.isDestroyed() && diagnosticWindow.isAlwaysOnTop()
      ),
    };

    // 6. Real Electron 35 window-level getDisplayMedia + MediaRecorder recording (no system picker)
    const recResult = (await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const rec = window.__MAGIA_DIAG_RECORDER__;
      const started = await rec.startManualRecording({ recordAudio: true });
      if (!started || !started.ok) return { ok: false, stage: 'start', started };
      const deadline = Date.now() + 3500;
      while (Date.now() < deadline && rec.manualChunkCount < 1) {
        await new Promise((r) => setTimeout(r, 150));
      }
      await new Promise((r) => setTimeout(r, 350));
      const stopped = await rec.stopManualRecording();
      return { ok: Boolean(stopped && stopped.ok), started, stopped };
    })()`)) as { ok: boolean; started?: unknown; stopped?: { fileName?: string; bytes?: number; durationMs?: number } };
    if (!recResult.ok || !recResult.stopped?.fileName || !(recResult.stopped.bytes && recResult.stopped.bytes > 0)) {
      throw new Error(`Window MediaRecorder test failed: ${JSON.stringify(recResult)}`);
    }
    const recFile = path.join(ctx.diagService.recordingsDir, recResult.stopped.fileName);
    const recMagic = fs.readFileSync(recFile).subarray(0, 4).toString('hex');
    if (recMagic !== '1a45dfa3') {
      throw new Error(`Recorded WebM missing EBML header (1a45dfa3), got ${recMagic}`);
    }
    checks.windowRecording = {
      fileName: recResult.stopped.fileName,
      bytes: recResult.stopped.bytes,
      durationMs: recResult.stopped.durationMs,
      ebmlHeader: recMagic,
    };

    // 7. Export .txt log & .zip debug bundle FROM standalone diagnosticWindow (main pulls 6-stage snapshot from mainWindow automatically)
    const exportDir = path.join(ctx.diagService.diagnosticsDir, 'exports');
    const txtPath = path.join(exportDir, 'smoke-diagnostic.txt');
    const zipPath = path.join(exportDir, 'smoke-debug-bundle.zip');
    const exportRes = (await diagnosticWindow!.webContents.executeJavaScript(`(async () => {
      const txt = await window.MagiaDesktop.diagnostics.exportLogText({
        targetPath: ${JSON.stringify(txtPath)},
      });
      const zip = await window.MagiaDesktop.diagnostics.exportDebugBundle({
        targetPath: ${JSON.stringify(zipPath)},
      });
      return { txt, zip };
    })()`)) as {
      txt: { ok: boolean; bytes?: number };
      zip: { ok: boolean; bytes?: number; entryNames?: string[] };
    };
    if (diagnosticWindow && !diagnosticWindow.isDestroyed()) {
      diagnosticWindow.close();
    }
    if (!exportRes.txt?.ok || !exportRes.zip?.ok) {
      throw new Error(`Export check failed: ${JSON.stringify(exportRes)}`);
    }

    const txtContent = fs.readFileSync(txtPath, 'utf8');
    if (
      !txtContent.includes(fullDebugToken) ||
      !txtContent.includes('[CAPTURE] screenshot=auto-err-') ||
      !txtContent.includes('[CAPTURE] screenshot=manual-') ||
      !txtContent.includes('[CAPTURE] recording=start') ||
      !txtContent.includes('SAVE_EDITOR') ||
      txtContent.includes('abc12345') ||
      txtContent.includes('SmokeUser')
    ) {
      throw new Error('Exported .txt log missing expected diagnostic entries or failed privacy scrubbing');
    }

    const zipEntries = readDiagnosticZipEntries(fs.readFileSync(zipPath));
    const entryList = Array.from(zipEntries.keys());
    const hasTxt = zipEntries.get('diagnostic-full.txt')?.method === 8;
    const hasSnap = zipEntries.get('stage-snapshot.json')?.method === 8;
    const shotEntry = entryList.find((n) => n.startsWith('captures/screenshots/auto-err-'));
    const recEntry = entryList.find((n) => n.startsWith('captures/recordings/rec-'));
    const shotStored = shotEntry ? zipEntries.get(shotEntry)?.method === 0 : false;
    const recStored = recEntry ? zipEntries.get(recEntry)?.method === 0 : false;
    const hasAnySave = entryList.some((n) => /slot|save|manifest\.json|preferences\.json/i.test(n));
    const snapJson = JSON.parse(zipEntries.get('stage-snapshot.json')!.data.toString('utf8')) as {
      stages?: Record<string, unknown>;
    };
    const stageKeys = Object.keys(snapJson.stages || {});
    const requiredStageKeys = [
      'mediaRuntime',
      'stageRuntime',
      'emotionBoard',
      'eventMap',
      'storyPlayer',
      'battleStage',
    ];
    const hasAllSixStages = requiredStageKeys.every((k) => stageKeys.includes(k));
    if (!hasTxt || !hasSnap || !shotStored || !recStored || hasAnySave || !hasAllSixStages) {
      throw new Error(
        `Exported .zip bundle validation failed: entries=${JSON.stringify(entryList)} stageKeys=${JSON.stringify(stageKeys)}`
      );
    }
    checks.exports = {
      txtBytes: exportRes.txt.bytes,
      zipBytes: exportRes.zip.bytes,
      zipEntries: entryList,
      stageKeys,
    };

    const ok = ctx.pageErrors.length === 0;
    console.log(
      JSON.stringify(
        {
          tag: ok ? 'DIAG_SMOKE_PASS' : 'DIAG_SMOKE_FAIL',
          wallElapsedMs: Date.now() - t0,
          checks,
          consoleErrors: ctx.pageErrors,
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    ctx.diagService.close();
    app.exit(ok ? 0 : 1);
  } catch (err) {
    console.error(
      JSON.stringify(
        {
          tag: 'DIAG_SMOKE_FAIL',
          error: err instanceof Error ? err.message : String(err),
          checks,
          consoleErrors: ctx.pageErrors,
          consoleLogs: ctx.consoleLogs.slice(-30),
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    ctx.diagService.close();
    app.exit(1);
  }
}

/**
 * M5.1 end-to-end automated smoke verification (`pnpm smoke-m5a`):
 * 1) Enter real main story battle 1011011 in default `'sd'` mode -> assert player + enemy SD armatures loaded
 *    (`sdLoadedCount >= 2`, `armatureFramesRendered > 0`)
 * 2) Execute real manual 3-disc attack & finish >= 1 turn -> assert `frameEventsProcessed > 0`,
 *    `vfxTriggeredCount > 0`, and 100% shadow HP/MP/death equality with authoritative engine state
 * 3) Mid-battle toggle `'sd' -> 'card' -> 'sd'` while keeping 1 selected disc -> assert clean view swap
 *    with zero dropped hand or stalled turn
 * 4) Finish battle into `#/QuestResult` (3/3 stars) with 0 console errors
 */
async function runM5aBattleSdSmoke(ctx: {
  mainWindow: BrowserWindow;
  runningServer: RunningDesktopServer;
  runtime: OfflineRuntimeManager;
  slotLibrary: SlotLibrary;
  getActiveLease: () => SlotWriterLease | null;
  launchSlotIntoGame: (
    req: LaunchRequest,
    route?: string,
    launchOpts?: { showSplash?: boolean }
  ) => Promise<void>;
  releaseActiveSession: () => void;
  pageErrors: string[];
  consoleLogs: string[];
}): Promise<void> {
  const t0 = Date.now();
  const checks: Record<string, unknown> = {};
  try {
    const fullClock = buildContentClock('historical', '2024-07-20');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: fullClock,
        draftTime: '2024/07/20 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: true,
      },
      '#/MyPage',
      { showSplash: false }
    );

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          return Boolean(d && d.getElementById('MyPage'));
        })()`);
        return Boolean(ok);
      },
      15000,
      'full slot MyPage ready for M5.1 SD smoke'
    );

    // 1. Start real main quest 1011011
    const startInfo = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const $ = w.jQuery || w.$;
      const common = w.require('backboneCommon');

      const startRaw = window.CNOfflineHost.dispatch('POST', '/magica/api/quest/start', {
        questBattleId: 1011011,
        deckType: 11,
      });
      const startReply = JSON.parse(startRaw);
      const questId = startReply?.body?.userQuestBattleResultList?.[0]?.id;
      if (!questId) throw new Error('Failed to start quest 1011011: ' + startRaw);

      $('#commandDiv').off('nativeCallback').one('nativeCallback', function (_ev, resp) {
        if (resp && resp.webData) common.responseSetStorage(resp.webData);
        w.location.hash = '#/QuestBackground';
      });
      w.androidCommand.jsCallback('400,false');
      w.androidCommand.jsCallback('271,' + JSON.stringify({
        questId,
        resultUrl: '/magica/index.html#/QuestResult',
        retireUrl: '/magica/index.html#/MainQuest',
        questLoop: false,
      }));
      return { questId };
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          return Boolean(
            d &&
            d.active &&
            d.stageMode === 'sd' &&
            d.sdLoadedCount >= 2 &&
            d.armatureFramesRendered > 0 &&
            d.renderedDiscCards >= 5
          );
        })()`);
        return Boolean(ok);
      },
      15000,
      'Quest 1011011 mounted in default SD mode with loaded player & enemy armatures'
    );

    const mountDiag = (await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      const d = bs.getDiagnostics();
      const deckEl = document.getElementById('battleBottomDeck');
      const stageEl = document.getElementById('battleStageLayer');
      const deckRect = deckEl ? deckEl.getBoundingClientRect() : null;
      const stageRect = stageEl ? stageEl.getBoundingClientRect() : null;
      const deckTopLogical =
        deckRect && stageRect && stageRect.height > 0
          ? ((deckRect.top - stageRect.top) / stageRect.height) * 576
          : 0;
      const discLabels = Array.from(document.querySelectorAll('#battleDiscRow .battle-disc-type-label')).map(
        (el) => (el.textContent || '').trim()
      );
      return Object.assign({}, d, {
        deckTopLogical: Math.round(deckTopLogical),
        discLabels,
        i18nLoaded: Boolean(bs.i18nExact && Object.keys(bs.i18nExact).length > 10000),
      });
    })()`)) as {
      stageMode: string;
      sdLoadedCount: number;
      sdFallbackCount: number;
      armatureFramesRendered: number;
      renderedEnemyCards: number;
      renderedPlayerCards: number;
      deckTopLogical: number;
      discLabels: string[];
      i18nLoaded: boolean;
    };
    if (mountDiag.deckTopLogical < 360) {
      throw new Error(`SD bottom deck floated too high (logical top=${mountDiag.deckTopLogical} < 360)`);
    }
    if (mountDiag.discLabels.some((l) => l === 'Attack' || !l)) {
      throw new Error(`Invalid disc type label detected: ${JSON.stringify(mountDiag.discLabels)}`);
    }
    if (!mountDiag.i18nLoaded) {
      throw new Error('Native battle engine_i18n.tsv dictionary failed to load in renderer');
    }
    checks.sdMount = {
      questId: startInfo.questId,
      stageMode: mountDiag.stageMode,
      sdLoadedCount: mountDiag.sdLoadedCount,
      sdFallbackCount: mountDiag.sdFallbackCount,
      armatureFramesRendered: mountDiag.armatureFramesRendered,
      renderedEnemyCards: mountDiag.renderedEnemyCards,
      renderedPlayerCards: mountDiag.renderedPlayerCards,
      deckTopLogical: mountDiag.deckTopLogical,
      discLabels: mountDiag.discLabels,
      i18nLoaded: mountDiag.i18nLoaded,
    };

    // Exercise real input hit testing, overlays and the localized HUD before turn playback.
    const hudCheck = path.resolve(__dirname, '..', '..', 'tests', 'battle-hud.smoke.js');
    checks.battleHud = await ctx.mainWindow.webContents.executeJavaScript(fs.readFileSync(hudCheck, 'utf8'));

    // 2. Select 3 real discs manually & complete Turn 1 (2x speed so frame events & VFX fire naturally)
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      bs.setSpeed(2);
      bs.selectDiscByIndex(0);
      bs.selectDiscByIndex(1);
      bs.selectDiscByIndex(2);
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          return Boolean(d && d.active && !d.isAnimating && d.totalTurn >= 1);
        })()`);
        return Boolean(ok);
      },
      15000,
      'Turn 1 completed with SD frame events & VFX'
    );

    const turn1Check = (await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      const d = bs.getDiagnostics();
      const mismatches = [];
      const allUnits = [
        ...bs.engine.model.playerCamp.getBodyUnits(),
        ...bs.engine.model.enemyCamp.getBodyUnits(),
      ];
      for (const u of allUnits) {
        const s = bs.shadowByUid.get(u.uniqueId);
        if (!s || s.hp !== u.hp || s.mp !== u.mp || s.isDead !== u.isDead) {
          mismatches.push({
            uid: u.uniqueId,
            name: u.name,
            live: { hp: u.hp, mp: u.mp, isDead: u.isDead },
            shadow: s ? { hp: s.hp, mp: s.mp, isDead: s.isDead } : null,
          });
        }
      }
      const mediaDiag =
        window.__MAGIA_MEDIA_RUNTIME__ && typeof window.__MAGIA_MEDIA_RUNTIME__.getDiagnostics === 'function'
          ? window.__MAGIA_MEDIA_RUNTIME__.getDiagnostics()
          : null;
      return {
        totalTurn: d.totalTurn,
        frameEventsProcessed: d.frameEventsProcessed,
        vfxTriggeredCount: d.vfxTriggeredCount,
        armatureFramesRendered: d.armatureFramesRendered,
        voicePlays: mediaDiag ? mediaDiag.voicePlays : -1,
        unitCountChecked: allUnits.length,
        mismatches,
      };
    })()`)) as {
      totalTurn: number;
      frameEventsProcessed: number;
      vfxTriggeredCount: number;
      armatureFramesRendered: number;
      voicePlays: number;
      unitCountChecked: number;
      mismatches: unknown[];
    };

    if (
      turn1Check.frameEventsProcessed <= 0 ||
      turn1Check.vfxTriggeredCount <= 0 ||
      turn1Check.mismatches.length > 0 ||
      (turn1Check.voicePlays >= 0 && turn1Check.voicePlays <= 0)
    ) {
      throw new Error(`M5.1 Turn 1 frame-event/VFX/voice/shadow sync failed: ${JSON.stringify(turn1Check)}`);
    }
    checks.turn1Sync = turn1Check;

    // 3. Mid-battle view toggle `'sd' -> 'card' -> 'sd'` while keeping 1 selected disc & hand intact
    const toggleCheck = (await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      const btn = document.getElementById('battleViewToggleBtn');
      const sdEl = document.getElementById('battleSdStage');
      const arenaEl = document.getElementById('battleArenaEl');

      // Select 1 disc first
      bs.selectDiscByIndex(0);
      const selBefore = bs.getDiagnostics().selectedCount;
      const handBefore = bs.getDiagnostics().handCount;

      // Toggle SD -> Card
      btn.click();
      const cardState = {
        stageMode: bs.getDiagnostics().stageMode,
        sdHidden: sdEl.classList.contains('hidden'),
        arenaVisible: !arenaEl.classList.contains('hidden'),
        selectedCount: bs.getDiagnostics().selectedCount,
        handCount: bs.getDiagnostics().handCount,
        renderedEnemyCards: bs.getDiagnostics().renderedEnemyCards,
        renderedPlayerCards: bs.getDiagnostics().renderedPlayerCards,
      };

      // Toggle Card -> SD
      btn.click();
      const sdRestoredState = {
        stageMode: bs.getDiagnostics().stageMode,
        sdVisible: !sdEl.classList.contains('hidden'),
        arenaHidden: arenaEl.classList.contains('hidden'),
        selectedCount: bs.getDiagnostics().selectedCount,
        handCount: bs.getDiagnostics().handCount,
        renderedEnemyCards: bs.getDiagnostics().renderedEnemyCards,
        renderedPlayerCards: bs.getDiagnostics().renderedPlayerCards,
      };

      // Cancel the 1 disc and turn on Auto 3x to finish battle
      bs.cancelLastDisc();
      bs.setSpeed(3);
      bs.setAuto(true);

      return { selBefore, handBefore, cardState, sdRestoredState };
    })()`)) as {
      selBefore: number;
      handBefore: number;
      cardState: {
        stageMode: string;
        sdHidden: boolean;
        arenaVisible: boolean;
        selectedCount: number;
        handCount: number;
      };
      sdRestoredState: {
        stageMode: string;
        sdVisible: boolean;
        arenaHidden: boolean;
        selectedCount: number;
        handCount: number;
      };
    };

    if (
      toggleCheck.selBefore !== 1 ||
      toggleCheck.cardState.stageMode !== 'card' ||
      !toggleCheck.cardState.sdHidden ||
      !toggleCheck.cardState.arenaVisible ||
      toggleCheck.cardState.selectedCount !== 1 ||
      toggleCheck.cardState.handCount !== toggleCheck.handBefore ||
      toggleCheck.sdRestoredState.stageMode !== 'sd' ||
      !toggleCheck.sdRestoredState.sdVisible ||
      !toggleCheck.sdRestoredState.arenaHidden ||
      toggleCheck.sdRestoredState.selectedCount !== 1 ||
      toggleCheck.sdRestoredState.handCount !== toggleCheck.handBefore
    ) {
      throw new Error(`M5.1 mid-battle SD/Card toggle failed: ${JSON.stringify(toggleCheck)}`);
    }
    checks.viewToggle = toggleCheck;

    // 4. Finish quest 1011011 into #/QuestResult (3/3 stars)
    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const w = f && f.contentWindow;
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const hash = w && w.location ? w.location.hash : '';
          return Boolean(
            bs && !bs.getDiagnostics().active &&
            hash.includes('QuestResult') &&
            !f.classList.contains('webview-hidden')
          );
        })()`);
        return Boolean(ok);
      },
      30000,
      'Quest 1011011 finished into #/QuestResult'
    );

    const finalCheck = (await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const f = document.getElementById('gameFrame');
      const w = f.contentWindow;
      const common = w.require('backboneCommon');
      const resp = common.questNativeResponse;
      const row = resp && resp.userQuestBattleResultList && resp.userQuestBattleResultList[0];
      const qb = (resp && resp.userQuestBattleList || []).find((x) => x.questBattleId === 1011011);
      const bs = window.__MAGIA_BATTLE_STAGE__;
      return {
        hash: w.location.hash,
        status: row ? row.questBattleStatus : null,
        cleared: qb ? qb.cleared : null,
        stars: qb ? [qb.missionStatus1, qb.missionStatus2, qb.missionStatus3].filter((s) => s === 'CLEARED').length : 0,
        finalDiag: bs ? bs.getDiagnostics() : null,
      };
    })()`)) as {
      hash: string;
      status: string | null;
      cleared: boolean | null;
      stars: number;
      finalDiag: unknown;
    };

    if (finalCheck.status !== 'SUCCESSFUL' || finalCheck.stars < 3) {
      throw new Error(`M5.1 QuestResult check failed: ${JSON.stringify(finalCheck)}`);
    }
    checks.questResult = {
      hash: finalCheck.hash,
      status: finalCheck.status,
      cleared: finalCheck.cleared,
      stars: finalCheck.stars,
    };

    const ok = ctx.pageErrors.length === 0;
    console.log(
      JSON.stringify(
        {
          tag: ok ? 'M5A_SMOKE_PASS' : 'M5A_SMOKE_FAIL',
          wallElapsedMs: Date.now() - t0,
          checks,
          consoleErrors: ctx.pageErrors,
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(ok ? 0 : 1);
  } catch (err) {
    let debugState: unknown = null;
    try {
      debugState = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
        const f = document.getElementById('gameFrame');
        const w = f && f.contentWindow;
        return {
          hash: w ? w.location.hash : null,
          battleDiag: window.__MAGIA_BATTLE_STAGE__ ? window.__MAGIA_BATTLE_STAGE__.getDiagnostics() : null,
        };
      })()`);
    } catch {}
    console.error(
      JSON.stringify(
        {
          tag: 'M5A_SMOKE_FAIL',
          error: err instanceof Error ? err.message : String(err),
          debugState,
          checks,
          consoleErrors: ctx.pageErrors,
          consoleLogs: ctx.consoleLogs.slice(-30),
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(1);
  }
}

/**
 * M5.2 end-to-end automated smoke verification (`pnpm smoke-m5b`):
 * 1) Magia pure skeleton director (`mini_100100_m_r`): asserts `magiaDirectorRuns >= 1`,
 *    `bgmDuckingActive` ducks during playback and restores afterwards, frame events & 0 shadow mismatch
 * 2) `.usm` skill movie (`130200` `m`) + tap-to-skip without black flash (`skillMoviePlayedCount >= 1`,
 *    `skillMovieSkipCount >= 1`), Doppel director (`doppelDirectorRuns >= 1`), and `skipMagiaInAuto=true`
 *    (`mini_skip_*` lightweight skip)
 * 3) Connect dual portrait/orb (`connectCutinCount >= 1`), Combo banner (`comboBannerCount >= 1`),
 *    and `QbUiCutin` passive mini-popup (`indicateCutinCount >= 1`)
 * 4) Non-battle upgrades: `600/601` formation SD skeleton preview + clean teardown, and `241`/`251`/`231`
 *    armature overlays with tap-to-skip exact callbacks (0-arg / `"GachaResult"`), all with 0 console errors
 */
async function runM5bPresentationSmoke(ctx: {
  mainWindow: BrowserWindow;
  runningServer: RunningDesktopServer;
  runtime: OfflineRuntimeManager;
  slotLibrary: SlotLibrary;
  getActiveLease: () => SlotWriterLease | null;
  launchSlotIntoGame: (
    req: LaunchRequest,
    route?: string,
    launchOpts?: { showSplash?: boolean }
  ) => Promise<void>;
  releaseActiveSession: () => void;
  pageErrors: string[];
  consoleLogs: string[];
}): Promise<void> {
  const t0 = Date.now();
  const checks: Record<string, unknown> = {};
  try {
    const fullClock = buildContentClock('historical', '2024-07-20');
    await ctx.launchSlotIntoGame(
      {
        slotId: 'full',
        template: 'full',
        contentClock: fullClock,
        draftTime: '2024/07/20 16:00:00',
        ownQuestSupport: false,
        soloQuestSupport: true,
      },
      '#/MyPage',
      { showSplash: false }
    );

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const d = f && f.contentWindow && f.contentWindow.document;
          return Boolean(d && d.getElementById('MyPage'));
        })()`);
        return Boolean(ok);
      },
      15000,
      'full slot MyPage ready for M5.2 presentation smoke'
    );

    const startQuest1011011 = async () => {
      await ctx.mainWindow.webContents.executeJavaScript(`(() => {
        const f = document.getElementById('gameFrame');
        const w = f.contentWindow;
        const $ = w.jQuery || w.$;
        const common = w.require('backboneCommon');

        const startRaw = window.CNOfflineHost.dispatch('POST', '/magica/api/quest/start', {
          questBattleId: 1011011,
          deckType: 11,
        });
        const startReply = JSON.parse(startRaw);
        const questId = startReply?.body?.userQuestBattleResultList?.[0]?.id;
        if (!questId) throw new Error('Failed to start quest 1011011: ' + startRaw);

        $('#commandDiv').off('nativeCallback').one('nativeCallback', function (_ev, resp) {
          if (resp && resp.webData) common.responseSetStorage(resp.webData);
          w.location.hash = '#/QuestBackground';
        });
        w.androidCommand.jsCallback('400,false');
        w.androidCommand.jsCallback('271,' + JSON.stringify({
          questId,
          resultUrl: '/magica/index.html#/QuestResult',
          retireUrl: '/magica/index.html#/MainQuest',
          questLoop: false,
        }));
      })()`);

      await waitForCondition(
        async () => {
          const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
            const bs = window.__MAGIA_BATTLE_STAGE__;
            const d = bs && bs.getDiagnostics();
            return Boolean(d && d.active && d.sdLoadedCount >= 2 && d.renderedDiscCards >= 5);
          })()`);
          return Boolean(ok);
        },
        15000,
        'Quest 1011011 mounted for M5.2 smoke'
      );
    };

    // -------------------------------------------------------------------------
    // Block 1: Magia pure skeleton director (mini_100100_m_r) + BGM 55% ducking + 0 shadow error
    // -------------------------------------------------------------------------
    await startQuest1011011();

    const magiaLaunch = (await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      bs.setSpeed(2);
      const players = bs.engine.model.playerCamp.getBodyUnits().filter((u) => !u.isDead);
      const enemies = bs.engine.model.enemyCamp.getBodyUnits().filter((u) => !u.isDead);
      // Give enemies enough HP to survive across Magia + Doppel + Connect checks in one battle
      for (const e of enemies) {
        e.maxHp = Math.max(e.maxHp, 500000);
        e.hp = e.maxHp;
      }
      const caster = players.find((u) => Number(u.miniCharId) === 100100 || Number(u.charId) === 1001) || players[0];
      caster.miniCharId = 100100;
      caster.mp = 1000;
      caster.maxMp = Math.max(caster.maxMp || 1000, 2000);
      bs._syncShadowsFromLiveModel();
      bs._renderAll();

      // Track whether BGM ducking becomes active during Magia playback
      window.__M5B_DUCK_SEEN__ = false;
      const origDuck = bs._setBgmDucking.bind(bs);
      bs._setBgmDucking = (val) => {
        if (val) window.__M5B_DUCK_SEEN__ = true;
        return origDuck(val);
      };

      const targetPos = bs.engine.getLockedTargetPos() ?? enemies[0]?.pos;
      const okMagia = bs.engine.selectMagia(caster.pos, targetPos);
      if (!okMagia) throw new Error('selectMagia failed for ' + caster.name);
      bs._afterCommandSelected();
      // Fill remaining 2 slots with discs so the turn commits immediately
      const hand = bs.engine.getHand();
      let picked = 0;
      for (const d of hand) {
        if (picked >= 2) break;
        if (bs.engine.selectDisc(d.discId, targetPos)) {
          picked += 1;
        }
      }
      bs._afterCommandSelected();
      return { casterName: caster.name, casterMiniId: caster.miniCharId, okMagia, picked };
    })()`)) as { casterName: string; casterMiniId: number; okMagia: boolean; picked: number };

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          return Boolean(d && d.active && !d.isAnimating && d.magiaDirectorRuns >= 1);
        })()`);
        return Boolean(ok);
      },
      // isAnimating includes both remaining player discs and the enemy phase.
      // With intact attack_in/out clips this seven-ticket turn takes ~21s at 2x.
      40000,
      'Magia turn completed including enemy actions'
    );

    const magiaCheck = (await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      const d = bs.getDiagnostics();
      const mismatches = [];
      for (const u of [...bs.engine.model.playerCamp.getBodyUnits(), ...bs.engine.model.enemyCamp.getBodyUnits()]) {
        const s = bs.shadowByUid.get(u.uniqueId);
        if (!s || s.hp !== u.hp || s.mp !== u.mp || s.isDead !== u.isDead) {
          mismatches.push({ uid: u.uniqueId, live: { hp: u.hp, mp: u.mp }, shadow: s });
        }
      }
      return {
        magiaDirectorRuns: d.magiaDirectorRuns,
        duckSeenDuringMagia: Boolean(window.__M5B_DUCK_SEEN__),
        bgmDuckingAfter: d.bgmDuckingActive,
        frameEventsProcessed: d.frameEventsProcessed,
        mismatches,
      };
    })()`)) as {
      magiaDirectorRuns: number;
      duckSeenDuringMagia: boolean;
      bgmDuckingAfter: boolean;
      frameEventsProcessed: number;
      mismatches: unknown[];
    };

    if (
      magiaCheck.magiaDirectorRuns < 1 ||
      !magiaCheck.duckSeenDuringMagia ||
      magiaCheck.bgmDuckingAfter !== false ||
      magiaCheck.mismatches.length > 0
    ) {
      throw new Error(`M5.2 Block 1 Magia check failed: ${JSON.stringify({ magiaLaunch, magiaCheck })}`);
    }
    checks.magiaDirector = { ...magiaLaunch, ...magiaCheck };

    // -------------------------------------------------------------------------
    // Block 2: .usm Skill Movie (130200 m) + Tap-to-Skip + Doppel Director + skipMagiaInAuto (mini_skip_*)
    // -------------------------------------------------------------------------
    const movieCheck = (await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      const res = await fetch('/_battle/api/skill-movie?miniId=130200&kind=m&side=r', { cache: 'no-store' });
      const info = await res.json();
      if (!info || !info.ok || !Array.isArray(info.parts) || info.parts.length === 0) {
        throw new Error('skill-movie 130200 m failed: ' + JSON.stringify(info));
      }
      const playPromise = bs.playSkillMovie(info, { maxDurationMs: 4000 });
      await new Promise((r) => setTimeout(r, 180));
      const wasActive = bs.skillMovieState.active;
      bs.skipActiveSkillPresentation();
      await playPromise;
      const overlayHidden = document.getElementById('battleSkillMovieOverlay').classList.contains('hidden');
      const d = bs.getDiagnostics();
      return {
        partsCount: info.parts.length,
        wasActive,
        overlayHidden,
        skillMoviePlayedCount: d.skillMoviePlayedCount,
        skillMovieSkipCount: d.skillMovieSkipCount,
      };
    })()`)) as {
      partsCount: number;
      wasActive: boolean;
      overlayHidden: boolean;
      skillMoviePlayedCount: number;
      skillMovieSkipCount: number;
    };

    if (
      movieCheck.partsCount < 1 ||
      !movieCheck.overlayHidden ||
      movieCheck.skillMoviePlayedCount < 1 ||
      movieCheck.skillMovieSkipCount < 1
    ) {
      throw new Error(`M5.2 Block 2 skill movie check failed: ${JSON.stringify(movieCheck)}`);
    }

    // Doppel director check (mini_100100_d_r)
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      const players = bs.engine.model.playerCamp.getBodyUnits().filter((u) => !u.isDead);
      const enemies = bs.engine.model.enemyCamp.getBodyUnits().filter((u) => !u.isDead);
      const caster = players[0];
      caster.miniCharId = 100100;
      if (!caster.doppel && caster.magia) caster.doppel = caster.magia;
      caster.maxMp = 2000;
      caster.mp = 2000;
      bs._syncShadowsFromLiveModel();
      const targetPos = bs.engine.getLockedTargetPos() ?? enemies[0]?.pos;
      const okDoppel = bs.engine.selectDoppel(caster.pos, targetPos);
      if (!okDoppel) throw new Error('selectDoppel failed');
      const hand = bs.engine.getHand();
      let picked = 0;
      for (const d of hand) {
        if (picked >= 2) break;
        if (bs.engine.selectDisc(d.discId, targetPos)) picked += 1;
      }
      bs._afterCommandSelected();
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          return Boolean(d && d.active && !d.isAnimating && d.doppelDirectorRuns >= 1);
        })()`);
        return Boolean(ok);
      },
      40000,
      'Doppel turn completed including enemy actions'
    );

    // Auto skipMagiaInAuto=true (mini_skip_*) check
    const skipAutoCheck = (await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      const beforeSkips = bs.getDiagnostics().skillMovieSkipCount;
      bs.setSkipMagiaInAuto(true, false);
      const prevAuto = bs.autoEnabled;
      bs.autoEnabled = true;
      const caster = bs.engine.model.playerCamp.getBodyUnits().find((u) => !u.isDead);
      const av = bs.armatureRenderer ? bs.armatureRenderer.getAvatar(caster.uniqueId) : null;
      await bs._playMagiaOrDoppelDirector(
        {
          ticketType: window.MagiaBattleEngine.TicketType.MAGIA,
          artUnitName: 'Auto轻量必杀测试',
          actionResult: { actorUniqueId: caster.uniqueId, results: [] },
        },
        av,
        bs.sessionSeq
      );
      bs.autoEnabled = prevAuto;
      bs.setSkipMagiaInAuto(false, false);
      const d = bs.getDiagnostics();
      return {
        beforeSkips,
        afterSkips: d.skillMovieSkipCount,
        doppelDirectorRuns: d.doppelDirectorRuns,
        bgmDuckingAfter: d.bgmDuckingActive,
      };
    })()`)) as {
      beforeSkips: number;
      afterSkips: number;
      doppelDirectorRuns: number;
      bgmDuckingAfter: boolean;
    };

    if (
      skipAutoCheck.doppelDirectorRuns < 1 ||
      skipAutoCheck.afterSkips <= skipAutoCheck.beforeSkips ||
      skipAutoCheck.bgmDuckingAfter !== false
    ) {
      throw new Error(`M5.2 Block 2 Doppel/AutoSkip check failed: ${JSON.stringify(skipAutoCheck)}`);
    }
    checks.movieDoppelSkip = { movieCheck, skipAutoCheck };

    // -------------------------------------------------------------------------
    // Block 3: Connect dual cut-in + Combo banner + QbUiCutin indicateArts
    // -------------------------------------------------------------------------
    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      const players = bs.engine.model.playerCamp.getBodyUnits().filter((u) => !u.isDead);
      const enemies = bs.engine.model.enemyCamp.getBodyUnits().filter((u) => !u.isDead);
      const targetPos = bs.engine.getLockedTargetPos() ?? enemies[0]?.pos;
      const hand = bs.engine.getHand();

      // Force a real Puella / same-color Combo + Connect if >= 2 living players
      if (players.length >= 2) {
        const donor = players[0];
        const recv = players[1];
        donor.cp = 3;
        // Ensure first 3 discs belong to recv with same type (Accele) for guaranteed Connect + Puella + Accele Combo
        for (let i = 0; i < Math.min(3, hand.length); i++) {
          hand[i].ownerUniqueId = recv.uniqueId;
          hand[i].ownerPos = recv.pos;
          hand[i].type = window.MagiaBattleEngine.DiscType.ACCELE;
        }
        bs.engine.connectDisc(hand[0].discId, donor.pos, targetPos);
        bs.engine.selectDisc(hand[1].discId, targetPos);
        bs.engine.selectDisc(hand[2].discId, targetPos);
        bs._afterCommandSelected();
      } else {
        for (let i = 0; i < Math.min(3, hand.length); i++) {
          hand[i].type = window.MagiaBattleEngine.DiscType.ACCELE;
          bs.engine.selectDisc(hand[i].discId, targetPos);
        }
        bs._afterCommandSelected();
      }
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const bs = window.__MAGIA_BATTLE_STAGE__;
          const d = bs && bs.getDiagnostics();
          return Boolean(d && d.active && !d.isAnimating && d.comboBannerCount >= 1);
        })()`);
        return Boolean(ok);
      },
      30000,
      'Connect + Combo turn completed'
    );

    const block3Check = (await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const bs = window.__MAGIA_BATTLE_STAGE__;
      // If current battle deck had 1 unit (no Connect) or no passive fired yet, verify QbUiCutin / Connect directly
      const players = bs.engine.model.playerCamp.getBodyUnits().filter((u) => !u.isDead);
      if (bs.getDiagnostics().indicateCutinCount < 1 && players[0]) {
        bs._emitIndicateCutins([
          { indicateType: 1, unitUniqueId: players[0].uniqueId, artUnitId: 9001, artUnitName: '被动强化·攻击UP', artUnitIcon: 1 },
          { indicateType: 4, unitUniqueId: players[0].uniqueId, artUnitId: 9002, artUnitName: '根性守护', artUnitIcon: 2 },
        ]);
      }
      if (bs.getDiagnostics().connectCutinCount < 1 && players[0]) {
        const av = bs.armatureRenderer ? bs.armatureRenderer.getAvatar(players[0].uniqueId) : null;
        await bs._playConnectDirector(
          {
            ticketType: window.MagiaBattleEngine.TicketType.CONNECT,
            artUnitName: '连携测试',
            actionResult: {
              actorUniqueId: players[0].uniqueId,
              results: [{ targetUniqueId: (players[1] || players[0]).uniqueId }],
            },
          },
          av,
          bs.sessionSeq
        );
      }
      const d = bs.getDiagnostics();
      // Retire cleanly so we return to MyPage for Block 4
      bs._teardownBattle(true);
      bs._setWebViewVisible(true);
      bs._navigateGameHash('#/MyPage');
      return {
        connectCutinCount: d.connectCutinCount,
        comboBannerCount: d.comboBannerCount,
        indicateCutinCount: d.indicateCutinCount,
      };
    })()`)) as {
      connectCutinCount: number;
      comboBannerCount: number;
      indicateCutinCount: number;
    };

    if (
      block3Check.connectCutinCount < 1 ||
      block3Check.comboBannerCount < 1 ||
      block3Check.indicateCutinCount < 1
    ) {
      throw new Error(`M5.2 Block 3 Connect/Combo/Indicate check failed: ${JSON.stringify(block3Check)}`);
    }
    checks.connectComboIndicate = block3Check;

    // -------------------------------------------------------------------------
    // Block 4: Non-battle presentation upgrades (600/601 SD formation, 241, 251, 231)
    // -------------------------------------------------------------------------
    // Wait for #/MyPage to finish mounting so MyPage's own route-init cleanup (431/601) settles first
    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const f = document.getElementById('gameFrame');
          const w = f && f.contentWindow;
          const d = w && w.document;
          return Boolean(w && w.location.hash.includes('MyPage') && d && d.getElementById('MyPage'));
        })()`);
        return Boolean(ok);
      },
      10000,
      'MyPage mounted before Block 4 non-battle checks'
    );
    await new Promise((r) => setTimeout(r, 350));

    await ctx.mainWindow.webContents.executeJavaScript(`(() => {
      const sr = window.__MAGIA_STAGE_RUNTIME__;
      sr.handleDisplayCommand(
        600,
        '',
        { charaList: [{ id: 100100, pos: 5 }, { id: 100200, pos: 1 }] },
        { emitNoArg: () => {}, emitWithArg: () => {} }
      );
    })()`);

    await waitForCondition(
      async () => {
        const ok = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
          const d = window.__MAGIA_STAGE_RUNTIME__.getDiagnostics();
          return Boolean(d.displayMiniActive && d.displayMiniLoadedCount >= 2 && d.displayMiniFramesRendered > 0);
        })()`);
        return Boolean(ok);
      },
      10000,
      '600 formation preview rendered real SD skeletons'
    );

    const nonBattleCheck = (await ctx.mainWindow.webContents.executeJavaScript(`(async () => {
      const sr = window.__MAGIA_STAGE_RUNTIME__;
      const formBefore = sr.getDiagnostics();
      // 601 clean release
      sr.handleDisplayCommand(601, '', null, { emitNoArg: () => {}, emitWithArg: () => {} });
      const formAfter = sr.getDiagnostics();

      const waitOverlayLoad = async (prevCount) => {
        const deadline = Date.now() + 6000;
        while (Date.now() < deadline) {
          if (sr.getDiagnostics().overlayArmatureLoadedCount > prevCount) return true;
          await new Promise((r) => setTimeout(r, 40));
        }
        return false;
      };

      // Verify 241 (0-arg), 251 (0-arg), and 231 ("GachaResult") through the real command bus!
      const f = document.getElementById('gameFrame');
      const w = f && f.contentWindow;
      const $ = w && (w.jQuery || w.$);

      const triggerViaBusAndSkip = async (cmdCode, payloadObj) => {
        const cBefore = sr.getDiagnostics().overlayArmatureLoadedCount;
        let cbReceived = false;
        let cbArg = '__UNSET__';
        $('#commandDiv').off('nativeCallback.m5b').one('nativeCallback.m5b', function (_ev, arg) {
          cbReceived = true;
          cbArg = arg;
        });
        w.androidCommand.jsCallback(String(cmdCode) + ',' + JSON.stringify(payloadObj));
        const armOk = await waitOverlayLoad(cBefore);
        const btn = document.getElementById('lightSceneSkipBtn');
        if (btn) btn.click();
        const dl = Date.now() + 2000;
        while (!cbReceived && Date.now() < dl) {
          await new Promise((r) => setTimeout(r, 25));
        }
        return { armOk, cbReceived, cbArg };
      };

      const evoRes = await triggerViaBusAndSkip(241, {
        evolution: { current: { rarity: 4 }, result: { name: '环彩羽', rarity: 5 } },
      });
      const memRes = await triggerViaBusAndSkip(251, {
        memoria: { successType: 2, status: { current: { level: 1, lbCount: 0 }, result: { level: 10, lbCount: 0 } } },
      });
      const gachaRes = await triggerViaBusAndSkip(231, {
        gachaResultList: [{ type: 'CARD', cardId: 10011, rarity: 'RANK_4', isNew: true }],
      });

      return {
        formLoadedCount: formBefore.displayMiniLoadedCount,
        formFrames: formBefore.displayMiniFramesRendered,
        formReleased: !formAfter.displayMiniActive && formAfter.displayMiniLoadedCount === 0,
        evoArmatureOk: evoRes.armOk,
        evoCbZeroArg: evoRes.cbReceived && evoRes.cbArg === undefined,
        memArmatureOk: memRes.armOk,
        memCbZeroArg: memRes.cbReceived && memRes.cbArg === undefined,
        gachaArmatureOk: gachaRes.armOk,
        gachaCbExact: gachaRes.cbReceived && gachaRes.cbArg === 'GachaResult',
        overlayArmatureLoadedCount: sr.getDiagnostics().overlayArmatureLoadedCount,
      };
    })()`)) as {
      formLoadedCount: number;
      formFrames: number;
      formReleased: boolean;
      evoArmatureOk: boolean;
      evoCbZeroArg: boolean;
      memArmatureOk: boolean;
      memCbZeroArg: boolean;
      gachaArmatureOk: boolean;
      gachaCbExact: boolean;
      overlayArmatureLoadedCount: number;
    };

    if (
      nonBattleCheck.formLoadedCount < 2 ||
      !nonBattleCheck.formReleased ||
      !nonBattleCheck.evoArmatureOk ||
      !nonBattleCheck.evoCbZeroArg ||
      !nonBattleCheck.memArmatureOk ||
      !nonBattleCheck.memCbZeroArg ||
      !nonBattleCheck.gachaArmatureOk ||
      !nonBattleCheck.gachaCbExact
    ) {
      throw new Error(`M5.2 Block 4 non-battle check failed: ${JSON.stringify(nonBattleCheck)}`);
    }
    checks.nonBattleUpgrades = nonBattleCheck;

    const ok = ctx.pageErrors.length === 0;
    console.log(
      JSON.stringify(
        {
          tag: ok ? 'M5B_SMOKE_PASS' : 'M5B_SMOKE_FAIL',
          wallElapsedMs: Date.now() - t0,
          checks,
          consoleErrors: ctx.pageErrors,
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(ok ? 0 : 1);
  } catch (err) {
    let debugState: unknown = null;
    try {
      debugState = await ctx.mainWindow.webContents.executeJavaScript(`(() => {
        const f = document.getElementById('gameFrame');
        const w = f && f.contentWindow;
        return {
          hash: w ? w.location.hash : null,
          battleDiag: window.__MAGIA_BATTLE_STAGE__ ? window.__MAGIA_BATTLE_STAGE__.getDiagnostics() : null,
          stageDiag: window.__MAGIA_STAGE_RUNTIME__ ? window.__MAGIA_STAGE_RUNTIME__.getDiagnostics() : null,
        };
      })()`);
    } catch {}
    console.error(
      JSON.stringify(
        {
          tag: 'M5B_SMOKE_FAIL',
          error: err instanceof Error ? err.message : String(err),
          debugState,
          checks,
          consoleErrors: ctx.pageErrors,
          consoleLogs: ctx.consoleLogs.slice(-30),
        },
        null,
        2
      )
    );
    ctx.releaseActiveSession();
    app.exit(1);
  }
}

app.whenReady().then(() => {
  bootstrap().catch((err) => {
    console.error('[Desktop] Fatal bootstrap error:', err);
    process.exitCode = 1;
    app.quit();
  });
});

app.on('before-quit', () => {
  if (activeDiagService) {
    activeDiagService.close();
  }
});

app.on('window-all-closed', () => {
  if (activeDiagService) {
    activeDiagService.close();
  }
  if (runningServer) {
    void runningServer.close().finally(() => app.quit());
  } else {
    app.quit();
  }
});
