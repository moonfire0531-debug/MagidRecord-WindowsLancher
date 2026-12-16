/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Multi-mirror 256 KiB HTTP Range racing selector with exponential failure cooldown.
 * Mirrors Android CNMirrors / CNUpdateSources / CNR2Resources reliability policies
 * using pure Node built-in `node:http` and `node:https`.
 */
import http from 'node:http';
import https from 'node:https';
import type { MirrorEndpoint, MirrorHealth } from './types';

export const MIRROR_PROBE_BYTES = 256 * 1024; // 256 KiB racing probe
export const DEFAULT_COOLDOWN_BASE_MS = 15_000;
export const DEFAULT_COOLDOWN_MAX_MS = 300_000;

export const DEFAULT_MIRRORS: readonly MirrorEndpoint[] = [
  {
    id: 'r2-primary',
    label: 'R2 主节点 (Cloudflare)',
    baseUrl: 'https://magia-assets.example.invalid/r2/',
    probePath: 'cn_magica_resource.zip',
  },
  {
    id: 'github-release',
    label: 'GitHub Release 镜像',
    baseUrl: 'https://github.com/example/magia-assets/releases/latest/download/',
    probePath: 'cn_magica_resource.zip',
  },
  {
    id: 'static-mirror',
    label: '自建静态备用源',
    baseUrl: 'https://mirror.example.invalid/magia/',
    probePath: 'cn_magica_resource.zip',
  },
];

export function joinMirrorUrl(baseUrl: string, urlPath: string): string {
  if (/^https?:\/\//i.test(urlPath)) {
    return urlPath;
  }
  const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const cleanPath = urlPath.replace(/^\/+/, '');
  return `${cleanBase}${cleanPath}`;
}

export interface ProbeOptions {
  readonly probeBytes?: number;
  readonly timeoutMs?: number;
  readonly nowMs?: () => number;
}

interface InternalMirrorState {
  endpoint: MirrorEndpoint;
  healthy: boolean;
  latencyMs: number | null;
  speedBytesPerSec: number | null;
  cooldownUntilMs: number;
  consecutiveFailures: number;
  lastError?: string;
}

function probeSingleUrl(
  urlStr: string,
  maxBytes: number,
  timeoutMs: number
): Promise<{ bytes: number; latencyMs: number; speedBytesPerSec: number }> {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    let settled = false;
    let firstByteMs: number | null = null;
    let received = 0;

    const finish = (err: Error | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) {
        reject(err);
        return;
      }
      const elapsedMs = Math.max(1, Date.now() - t0);
      const speedBytesPerSec = Math.round((received * 1000) / elapsedMs);
      resolve({
        bytes: received,
        latencyMs: firstByteMs ?? elapsedMs,
        speedBytesPerSec,
      });
    };

    let activeReq: http.ClientRequest | null = null;
    const timer = setTimeout(() => {
      if (activeReq) activeReq.destroy();
      finish(new Error(`probe_timeout_${timeoutMs}ms`));
    }, timeoutMs);

    const requestWithRedirect = (targetUrl: string, redirectsLeft: number) => {
      let parsed: URL;
      try {
        parsed = new URL(targetUrl);
      } catch (err) {
        finish(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      const mod = parsed.protocol === 'https:' ? https : http;
      const req = mod.request(
        parsed,
        {
          method: 'GET',
          headers: {
            Range: `bytes=0-${Math.max(0, maxBytes - 1)}`,
            'User-Agent': 'MAGIA-Windows-Downloader/1.8.2',
          },
        },
        (res) => {
          const code = res.statusCode || 0;
          if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && redirectsLeft > 0) {
            res.resume();
            const nextUrl = new URL(res.headers.location, parsed).toString();
            requestWithRedirect(nextUrl, redirectsLeft - 1);
            return;
          }
          if (code !== 200 && code !== 206) {
            res.resume();
            finish(new Error(`http_${code}`));
            return;
          }
          res.on('data', (chunk: Buffer) => {
            if (firstByteMs === null) {
              firstByteMs = Math.max(1, Date.now() - t0);
            }
            received += chunk.length;
            if (received >= maxBytes) {
              req.destroy();
              finish(null);
            }
          });
          res.on('end', () => {
            if (received === 0) {
              finish(new Error('empty_probe_body'));
            } else {
              finish(null);
            }
          });
          res.on('error', (err) => finish(err));
        }
      );
      activeReq = req;
      req.on('error', (err) => {
        if (!settled) finish(err);
      });
      req.end();
    };

    requestWithRedirect(urlStr, 5);
  });
}

export class MirrorSelector {
  private readonly states = new Map<string, InternalMirrorState>();
  private readonly order: string[] = [];
  private readonly cooldownBaseMs: number;
  private readonly cooldownMaxMs: number;
  private readonly nowMs: () => number;
  private preferredMirrorId: string | null = null;

  constructor(
    mirrors: readonly MirrorEndpoint[] = DEFAULT_MIRRORS,
    options?: { cooldownBaseMs?: number; cooldownMaxMs?: number; nowMs?: () => number }
  ) {
    this.cooldownBaseMs = options?.cooldownBaseMs ?? DEFAULT_COOLDOWN_BASE_MS;
    this.cooldownMaxMs = options?.cooldownMaxMs ?? DEFAULT_COOLDOWN_MAX_MS;
    this.nowMs = options?.nowMs ?? (() => Date.now());
    this.setMirrors(mirrors);
  }

  public setMirrors(mirrors: readonly MirrorEndpoint[]): void {
    this.states.clear();
    this.order.length = 0;
    for (const endpoint of mirrors) {
      this.order.push(endpoint.id);
      this.states.set(endpoint.id, {
        endpoint,
        healthy: true,
        latencyMs: null,
        speedBytesPerSec: null,
        cooldownUntilMs: 0,
        consecutiveFailures: 0,
      });
    }
    if (this.preferredMirrorId && !this.states.has(this.preferredMirrorId)) {
      this.preferredMirrorId = null;
    }
  }

  public setPreferredMirror(mirrorId: string | null): void {
    if (mirrorId && this.states.has(mirrorId)) {
      this.preferredMirrorId = mirrorId;
    } else {
      this.preferredMirrorId = null;
    }
  }

  public getPreferredMirrorId(): string | null {
    return this.preferredMirrorId;
  }

  public getMirror(id: string): MirrorEndpoint | null {
    return this.states.get(id)?.endpoint ?? null;
  }

  public getMirrorHealthList(): MirrorHealth[] {
    const now = this.nowMs();
    return this.order.map((id) => {
      const s = this.states.get(id)!;
      const cooling = s.cooldownUntilMs > now;
      return {
        id: s.endpoint.id,
        label: s.endpoint.label,
        baseUrl: s.endpoint.baseUrl,
        healthy: s.healthy && !cooling,
        latencyMs: s.latencyMs,
        speedBytesPerSec: s.speedBytesPerSec,
        cooldownUntilMs: cooling ? s.cooldownUntilMs : 0,
        consecutiveFailures: s.consecutiveFailures,
        lastError: s.lastError,
      };
    });
  }

  public reportSuccess(mirrorId: string, speedBytesPerSec?: number, latencyMs?: number): void {
    const s = this.states.get(mirrorId);
    if (!s) return;
    s.healthy = true;
    s.consecutiveFailures = 0;
    s.cooldownUntilMs = 0;
    s.lastError = undefined;
    if (typeof speedBytesPerSec === 'number' && Number.isFinite(speedBytesPerSec) && speedBytesPerSec > 0) {
      s.speedBytesPerSec = speedBytesPerSec;
    }
    if (typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs >= 0) {
      s.latencyMs = latencyMs;
    }
  }

  public reportFailure(mirrorId: string, reason: string): number {
    const s = this.states.get(mirrorId);
    if (!s) return 0;
    s.healthy = false;
    s.consecutiveFailures += 1;
    const backoff = Math.min(
      this.cooldownMaxMs,
      this.cooldownBaseMs * Math.pow(2, Math.max(0, s.consecutiveFailures - 1))
    );
    s.cooldownUntilMs = this.nowMs() + backoff;
    s.lastError = reason;
    return s.cooldownUntilMs;
  }

  /**
   * Concurrently probes all mirrors (up to 256 KiB each via HTTP Range) to measure
   * latency & throughput and automatically rank the fastest healthy mirror first.
   */
  public async raceMirrors(
    probePath?: string,
    options?: ProbeOptions
  ): Promise<{ bestMirror: MirrorEndpoint | null; results: MirrorHealth[] }> {
    const maxBytes = options?.probeBytes ?? MIRROR_PROBE_BYTES;
    const timeoutMs = options?.timeoutMs ?? 8000;
    const now = this.nowMs();

    const jobs = this.order.map(async (id) => {
      const s = this.states.get(id)!;
      if (s.cooldownUntilMs > now) {
        return;
      }
      const rel = probePath || s.endpoint.probePath || 'manifest.json';
      const url = joinMirrorUrl(s.endpoint.baseUrl, rel);
      try {
        const res = await probeSingleUrl(url, maxBytes, timeoutMs);
        this.reportSuccess(id, res.speedBytesPerSec, res.latencyMs);
      } catch (err) {
        this.reportFailure(id, err instanceof Error ? err.message : String(err));
      }
    });

    await Promise.all(jobs);
    const results = this.getMirrorHealthList();
    const best = this.selectBestMirror();
    return { bestMirror: best, results };
  }

  /**
   * Selects the best currently available mirror, respecting preferred override if healthy,
   * then sorting non-cooling mirrors by highest measured throughput (tie-breaking on lowest latency).
   * If all mirrors are cooling down, falls back to the one whose cooldown expires soonest.
   */
  public selectBestMirror(excludeIds?: ReadonlySet<string>): MirrorEndpoint | null {
    const now = this.nowMs();
    const candidates = this.order
      .filter((id) => !excludeIds || !excludeIds.has(id))
      .map((id) => this.states.get(id)!);
    if (candidates.length === 0) return null;

    if (this.preferredMirrorId) {
      const pref = candidates.find(
        (s) => s.endpoint.id === this.preferredMirrorId && s.cooldownUntilMs <= now
      );
      if (pref) return pref.endpoint;
    }

    const ready = candidates.filter((s) => s.cooldownUntilMs <= now);
    if (ready.length > 0) {
      ready.sort((a, b) => {
        const speedA = a.speedBytesPerSec ?? 0;
        const speedB = b.speedBytesPerSec ?? 0;
        if (speedA !== speedB) return speedB - speedA;
        const latA = a.latencyMs ?? Number.MAX_SAFE_INTEGER;
        const latB = b.latencyMs ?? Number.MAX_SAFE_INTEGER;
        return latA - latB;
      });
      return ready[0].endpoint;
    }

    // All mirrors are in cooldown: pick the one expiring soonest so downloads can still recover
    candidates.sort((a, b) => a.cooldownUntilMs - b.cooldownUntilMs);
    return candidates[0].endpoint;
  }
}
