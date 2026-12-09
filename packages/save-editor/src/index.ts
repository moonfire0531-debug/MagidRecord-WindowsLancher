/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Host bridge managing the uv-managed native Python MagiaSaveEditor child process.
 * Flow:
 *   1. Export target cold slot to staging ZIP via SlotLibrary
 *   2. Launch `uv run --project <save-editor> python launch_server.py --port 0 ...`
 *   3. Receive ready URL on ephemeral 127.0.0.1:<port>
 *   4. On every saved archive event (or explicit commit), verify via SlotArchive/v1 and
 *      atomically swap a new generation into SlotLibrary (preserving rollback backup)
 */
import { type ChildProcess, execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { SlotLibrary, SlotSummary } from '@magia/slot-store';

export interface SaveEditorHostOptions {
  readonly slotLibrary: SlotLibrary;
  readonly runtimeAssetsDir: string;
  /** Directory containing pyproject.toml, magiasave/, web/, launch_server.py (defaults to package root) */
  readonly saveEditorRootDir?: string;
  /** Optional uv executable override (defaults to "uv") */
  readonly uvExecutable?: string;
}

export interface SaveEditorSessionInfo {
  readonly slotId: string;
  readonly port: number;
  readonly url: string;
  readonly stagingDir: string;
  readonly inputArchivePath: string;
}

export interface SaveEditorCommitEvent {
  readonly slotId: string;
  readonly savedPath: string;
  readonly summary: SlotSummary;
}

export class SaveEditorHost {
  private readonly slotLibrary: SlotLibrary;
  private readonly runtimeAssetsDir: string;
  private readonly saveEditorRootDir: string;
  private readonly uvExecutable: string;
  private proc: ChildProcess | null = null;
  private activeSession: SaveEditorSessionInfo | null = null;
  private readonly commitListeners = new Set<(ev: SaveEditorCommitEvent) => void>();

  constructor(options: SaveEditorHostOptions) {
    this.slotLibrary = options.slotLibrary;
    this.runtimeAssetsDir = path.resolve(options.runtimeAssetsDir);
    this.saveEditorRootDir = options.saveEditorRootDir
      ? path.resolve(options.saveEditorRootDir)
      : path.resolve(__dirname, '..');
    this.uvExecutable = options.uvExecutable || 'uv';
  }

  public onCommitted(listener: (ev: SaveEditorCommitEvent) => void): () => void {
    this.commitListeners.add(listener);
    return () => this.commitListeners.delete(listener);
  }

  public getActiveSession(): SaveEditorSessionInfo | null {
    return this.activeSession;
  }

  public async startForSlot(slotId: string, timeoutMs = 15000): Promise<SaveEditorSessionInfo> {
    if (this.proc) {
      await this.stop();
    }
    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), `magia-save-edit-${slotId}-`));
    const inputArchivePath = path.join(stagingDir, `${slotId}-input.zip`);
    const outputDir = path.join(stagingDir, 'out');
    fs.mkdirSync(outputDir, { recursive: true });

    // Export cold slot -> strict MagiaOfflineSlotArchive/v1 ZIP
    this.slotLibrary.exportSlotToFile(slotId, inputArchivePath);

    const launchScript = path.join(this.saveEditorRootDir, 'launch_server.py');
    const webDir = path.join(this.saveEditorRootDir, 'web');
    const dataDir = path.join(this.runtimeAssetsDir, 'supplements', 'save-editor-data');
    const assetsDir = path.join(this.runtimeAssetsDir, 'supplements', 'save-editor-assets');

    const args = [
      'run',
      '--no-sync',
      '--project',
      this.saveEditorRootDir,
      'python',
      launchScript,
      '--archive',
      inputArchivePath,
      '--port',
      '0',
      '--data-dir',
      dataDir,
      '--assets-dir',
      assetsDir,
      '--web-dir',
      webDir,
      '--slot-output-dir',
      outputDir,
    ];

    const child = spawn(this.uvExecutable, args, {
      cwd: this.saveEditorRootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.proc = child;

    let stdoutBuf = '';
    let stderrTail = '';

    const session = await new Promise<SaveEditorSessionInfo>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`save_editor_start_timeout (${timeoutMs}ms): ${stderrTail.slice(-400)}`));
        }
      }, timeoutMs);

      const handleLine = (line: string) => {
        if (line.startsWith('MAGIA_SAVE_EDITOR_READY ')) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            try {
              const payload = JSON.parse(line.slice('MAGIA_SAVE_EDITOR_READY '.length)) as {
                port: number;
                url: string;
              };
              const info: SaveEditorSessionInfo = {
                slotId,
                port: payload.port,
                url: payload.url,
                stagingDir,
                inputArchivePath,
              };
              this.activeSession = info;
              resolve(info);
            } catch (err) {
              reject(err);
            }
          }
        } else if (line.startsWith('MAGIA_SAVE_EDITOR_SAVED ')) {
          try {
            const saved = JSON.parse(line.slice('MAGIA_SAVE_EDITOR_SAVED '.length)) as { path?: string };
            if (saved.path && fs.existsSync(saved.path)) {
              const summary = this.slotLibrary.replaceSlotFromZip(slotId, saved.path);
              for (const listener of this.commitListeners) {
                try {
                  listener({ slotId, savedPath: saved.path, summary });
                } catch {
                  // isolate listener errors
                }
              }
            }
          } catch (err) {
            console.error('[save-editor] failed to commit saved archive:', err);
          }
        }
      };

      child.stdout?.on('data', (chunk: Buffer) => {
        stdoutBuf += chunk.toString('utf8');
        let idx: number;
        while ((idx = stdoutBuf.indexOf('\n')) >= 0) {
          const line = stdoutBuf.slice(0, idx).replace(/\r$/, '');
          stdoutBuf = stdoutBuf.slice(idx + 1);
          handleLine(line);
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
      });

      child.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      });

      child.on('exit', (code) => {
        if (this.proc === child) {
          this.proc = null;
          this.activeSession = null;
        }
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`save_editor_exited_early (code=${String(code)}): ${stderrTail.slice(-400)}`));
        }
      });
    });

    return session;
  }

  public async stop(): Promise<void> {
    const child = this.proc;
    const session = this.activeSession;
    this.proc = null;
    this.activeSession = null;

    if (session?.port) {
      await new Promise<void>((resolve) => {
        const req = http.request(
          { hostname: '127.0.0.1', port: session.port, path: '/api/shutdown', method: 'POST', timeout: 800 },
          (res) => {
            res.resume();
            resolve();
          }
        );
        req.on('error', () => resolve());
        req.on('timeout', () => {
          req.destroy();
          resolve();
        });
        req.end();
      });
    }

    if (child && child.exitCode === null && !child.killed) {
      await new Promise<void>((resolve) => {
        let finished = false;
        const done = () => {
          if (!finished) {
            finished = true;
            resolve();
          }
        };
        child.once('exit', done);
        const timer = setTimeout(() => {
          if (process.platform === 'win32' && child.pid) {
            execFile('taskkill', ['/T', '/F', '/PID', String(child.pid)], () => done());
          } else {
            try {
              child.kill('SIGKILL');
            } catch {
              // ignore
            }
            done();
          }
        }, 1200);
        timer.unref();
      });
    }

    if (session?.stagingDir) {
      try {
        fs.rmSync(session.stagingDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }
}
