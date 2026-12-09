/* SPDX-License-Identifier: GPL-3.0-only */
import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, clipboard, ipcMain } from 'electron';
import { CommandBus } from '@magia/command-bus';
import { OfflineRuntimeManager } from '@magia/offline-core';
import { createAssetResolver } from '@magia/web-middleware';
import { startDesktopAssetServer, type RunningDesktopServer } from './server';

interface CliOptions {
  profile: string;
  date: string;
  clockMode: 'historical' | 'system';
  route: string;
  port: number;
  smokeTest: boolean;
}

function parseCli(argv: string[]): CliOptions {
  const opts: CliOptions = {
    profile: 'full',
    date: '2024-07-20',
    clockMode: 'historical',
    route: '#/MyPage',
    port: 0,
    smokeTest: false,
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
    } else if (a === '--route' && argv[i + 1]) opts.route = argv[++i];
    else if (a === '--port' && argv[i + 1]) opts.port = Number(argv[++i]) || 0;
    else if (a === '--smoke-test') opts.smokeTest = true;
  }
  return opts;
}

function resolveRepoRoot(): string {
  // dist/main/index.js -> apps/desktop/dist/main -> repo root is 4 levels up
  const candidate = path.resolve(__dirname, '..', '..', '..', '..');
  if (fs.existsSync(path.join(candidate, 'runtime-assets'))) {
    return candidate;
  }
  return process.cwd();
}

let mainWindow: BrowserWindow | null = null;
let runningServer: RunningDesktopServer | null = null;

async function bootstrap(): Promise<void> {
  const opts = parseCli(process.argv.slice(1));
  const repoRoot = resolveRepoRoot();
  const runtimeAssetsDir = path.join(repoRoot, 'runtime-assets');
  const userDataDir = path.join(repoRoot, 'user-data');
  const saveRoot = opts.smokeTest
    ? path.join(userDataDir, 'slots-smoke')
    : path.join(userDataDir, 'slots');

  const resolver = createAssetResolver({
    runtimeAssetsDir,
    overridesDir: path.join(userDataDir, 'overrides'),
    bridgeScriptUrl: '/_desktop/game-bridge.js',
  });
  console.log(
    `[Desktop] ZipVfs indexed ${resolver.zipStats.packCount} packs (${resolver.zipStats.entryCount} entries) in ${resolver.zipStats.scanMs}ms`
  );

  const catalogPath = resolver.getCatalogPath();
  console.log(`[Desktop] Loading MCATBIN1 catalog from ${catalogPath}`);
  const runtime = new OfflineRuntimeManager({
    catalogPath,
    saveRoot,
    initialProfile: opts.profile,
    initialClockMode: opts.clockMode,
    initialDate: opts.date,
  });
  const initStatus = runtime.getStatus();
  console.log(
    `[Desktop] Catalog decoded in ${initStatus.catalogDecodeMs}ms; session=${initStatus.profileId} (${initStatus.kind}, rev ${initStatus.revision}) booted in ${initStatus.bootMs}ms`
  );

  const commandBus = new CommandBus(300);
  let dayControlHidden = false;

  const rendererDir = path.resolve(__dirname, '..', 'renderer');
  runningServer = await startDesktopAssetServer({
    host: '127.0.0.1',
    port: opts.port,
    rendererDir,
    resolver,
    runtime,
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

  ipcMain.handle('magia:status', () => runtime.getStatus());

  ipcMain.handle(
    'magia:switchSession',
    (_event, input: { profileId?: string; clockMode?: 'historical' | 'system'; date?: string }) => {
      const cur = runtime.getStatus();
      const nextProfile = input?.profileId || cur.profileId;
      const nextClockMode = input?.clockMode || cur.clockMode;
      const nextDate = input?.date || cur.date;
      runtime.startSession(nextProfile, nextClockMode, nextDate);
      return runtime.getStatus();
    }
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
    show: !opts.smokeTest,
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

  const shellUrl = new URL(`${runningServer.origin}/_shell/shell.html`);
  shellUrl.searchParams.set('route', opts.route);
  if (opts.smokeTest) {
    shellUrl.searchParams.set('smoke', '1');
  }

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
    const timeout = setTimeout(async () => {
      let frameDiag: unknown = null;
      try {
        if (mainWindow && !mainWindow.isDestroyed()) {
          frameDiag = await mainWindow.webContents.executeJavaScript(`(() => {
            const f = document.getElementById('gameFrame');
            const w = f && f.contentWindow;
            const d = w && w.document;
            return {
              frameSrc: f && f.src,
              href: w && w.location && w.location.href,
              readyState: d && d.readyState,
              hasOfflineHost: Boolean(w && w.CNOfflineHost),
              hasSession: Boolean(w && w.__MAGIA_OFFLINE_SESSION__),
              bodyLen: d && d.body ? d.body.innerHTML.length : -1,
              bodyIds: d ? Array.from(d.querySelectorAll('[id]')).slice(0, 25).map(e => e.id) : [],
              commandLog: w && w.__MAGIA_COMMAND_LOG__ ? w.__MAGIA_COMMAND_LOG__.slice(-15) : [],
            };
          })()`);
        }
      } catch (e) {
        frameDiag = String(e);
      }
      console.error(
        JSON.stringify(
          {
            tag: 'M0_SMOKE_TIMEOUT',
            wallElapsedMs: Date.now() - smokeStart,
            dispatches,
            frameDiag,
            consoleLogs: consoleLogs.slice(-30),
          },
          null,
          2
        )
      );
      app.exit(1);
    }, 10000);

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
              dispatches,
              profileId: finalStatus.profileId,
              date: finalStatus.date,
              consoleErrors: pageErrors,
            },
            null,
            2
          )
        );
        app.exit(result.ok ? 0 : 1);
      }
    );
  }

  await mainWindow.loadURL(shellUrl.toString());

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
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
