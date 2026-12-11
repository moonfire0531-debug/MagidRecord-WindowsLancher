/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, clipboard, dialog, ipcMain } from 'electron';
import { CommandBus } from '@magia/command-bus';
import { LauncherController, type LaunchRequest } from '@magia/launcher-ui';
import { MediaDecoderService } from '@magia/media-runtime';
import { buildContentClock, OfflineRuntimeManager } from '@magia/offline-core';
import { SaveEditorHost } from '@magia/save-editor';
import { SlotLibrary, type SlotWriterLease } from '@magia/slot-store';
import { createAssetResolver } from '@magia/web-middleware';
import { startDesktopAssetServer, type RunningDesktopServer } from './server';

interface CliOptions {
  profile: string;
  date: string;
  clockMode: 'historical' | 'system';
  route: string;
  port: number;
  smokeTest: boolean;
  smokeM1: boolean;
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
let runningServer: RunningDesktopServer | null = null;

async function bootstrap(): Promise<void> {
  const opts = parseCli(process.argv.slice(1));
  const isAutomatedSmoke = opts.smokeTest || opts.smokeM1;
  const repoRoot = resolveRepoRoot();
  const runtimeAssetsDir = path.join(repoRoot, 'runtime-assets');
  const userDataDir = path.join(repoRoot, 'user-data');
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

  async function launchSlotIntoGame(req: LaunchRequest, route = '#/MyPage'): Promise<void> {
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

    if (mainWindow && !mainWindow.isDestroyed() && runningServer) {
      const shellUrl = new URL(`${runningServer.origin}/_shell/shell.html`);
      shellUrl.searchParams.set('route', route);
      if (opts.smokeTest) shellUrl.searchParams.set('smoke', '1');
      await mainWindow.loadURL(shellUrl.toString());
    }
  }

  async function openLauncherView(): Promise<void> {
    releaseActiveSession();
    launcher.setCanClose(lastLaunchRequest !== null);
    if (mainWindow && !mainWindow.isDestroyed() && runningServer) {
      await mainWindow.loadURL(`${runningServer.origin}/_launcher/desktop.html`);
    }
  }

  async function openSaveEditorForSlot(slotId: string): Promise<void> {
    if (activeLease && activeLease.slotId === slotId) {
      releaseActiveSession();
    }
    const session = await saveEditorHost.startForSlot(slotId);
    if (saveEditorWindow && !saveEditorWindow.isDestroyed()) {
      saveEditorWindow.focus();
      await saveEditorWindow.loadURL(session.url);
      return;
    }
    saveEditorWindow = new BrowserWindow({
      width: 1180,
      height: 780,
      title: `MAGIA 存档编辑器 · ${slotId}`,
      autoHideMenuBar: true,
      parent: mainWindow || undefined,
    });
    saveEditorWindow.on('closed', () => {
      saveEditorWindow = null;
      void saveEditorHost.stop().finally(() => {
        pushLauncherState();
      });
    });
    await saveEditorWindow.loadURL(session.url);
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
        await launchSlotIntoGame(req, '#/MyPage');
      },
      onBackToGame: async () => {
        if (lastLaunchRequest) {
          await launchSlotIntoGame(lastLaunchRequest, '#/MyPage');
        }
      },
      onOpenSaveEditor: async (slotId) => {
        await openSaveEditorForSlot(slotId);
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
    launcher.setMessage(`存档编辑器已写回槽位「${ev.summary.label}」(rev ${ev.summary.revision})。`);
    pushLauncherState();
  });

  const commandBus = new CommandBus(300);
  let dayControlHidden = false;
  const userSettingsPath = path.join(userDataDir, 'desktop-settings.json');
  interface DesktopUserSettings {
    downloadConfig: { voice: number; movie: number };
    soundConfig: { bgm: number; se: number; voice: number };
  }
  function loadUserSettings(): DesktopUserSettings {
    const defaults: DesktopUserSettings = {
      downloadConfig: { voice: 1, movie: 1 },
      soundConfig: { bgm: 0.8, se: 0.8, voice: 1.0 },
    };
    try {
      if (fs.existsSync(userSettingsPath)) {
        const raw = JSON.parse(fs.readFileSync(userSettingsPath, 'utf8')) as Partial<DesktopUserSettings>;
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
        };
      }
    } catch {
      // ignore corrupted settings
    }
    return defaults;
  }
  const userSettings = loadUserSettings();
  function saveUserSettings(): void {
    try {
      fs.mkdirSync(path.dirname(userSettingsPath), { recursive: true });
      const tmp = `${userSettingsPath}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(userSettings, null, 2), 'utf8');
      fs.renameSync(tmp, userSettingsPath);
    } catch (err) {
      console.warn('[Desktop] Failed to save user settings:', err);
    }
  }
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

  const rendererDir = path.resolve(__dirname, '..', 'renderer');
  runningServer = await startDesktopAssetServer({
    host: '127.0.0.1',
    port: opts.port,
    repoRoot,
    rendererDir,
    resolver,
    runtime,
    launcher,
    mediaDecoder,
  });
  console.log(`[Desktop] Local asset server listening on ${runningServer.origin}`);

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
        console.error('[Desktop] Offline startup failure reported by frontend:', msg.payload?.code);
        event.returnValue = true;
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
      if (op === 'getFontCharWhitelist') {
        event.returnValue = getFontCharWhitelist();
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

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 1040,
    minHeight: 640,
    show: !isAutomatedSmoke,
    title: 'MAGIA-Windows (v1.7.7 Native Desktop)',
    backgroundColor: '#110e17',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.resolve(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  const pageErrors: string[] = [];
  const consoleLogs: string[] = [];
  mainWindow.webContents.on('console-message', (details) => {
    const line = `[${details.level}] ${details.message} (${details.sourceId}:${details.lineNumber})`;
    consoleLogs.push(line);
    if (details.level === 'error') {
      pageErrors.push(line);
    }
  });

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
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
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

app.whenReady().then(() => {
  bootstrap().catch((err) => {
    console.error('[Desktop] Fatal bootstrap error:', err);
    process.exitCode = 1;
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (runningServer) {
    void runningServer.close().finally(() => app.quit());
  } else {
    app.quit();
  }
});
