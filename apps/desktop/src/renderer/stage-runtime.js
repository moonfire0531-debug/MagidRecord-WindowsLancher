/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Desktop Stage Runtime (Renderer side, M2.3):
 * - Background layer (`410/411`): crossfade / fadeOutIn / instant, portrait rotation, `.ExportJson` fallback texture
 * - Pure Cubism 4 Live2D stage (`311/312/481/482`):
 *   * Loads external `/_vendor/live2dcubismcore.min.js` + PixiJS v7 + `pixi-live2d-display/cubism4` when present
 *   * Graceful 2D portrait + breathing + lip-sync fallback when closed-source Core is not placed yet
 *   * Legacy shims: `exp.json -> exp3.json`, `live2d/xxxxxx.png` fallback, `offset.y * 0.5`, 3-slot coords, 3-model LRU
 *   * ZERO native HitTest (DOM `.live2dArea` owns taps)
 *   * Voice RMS LipSync (`ParamMouthOpenY` + `ParamDollMouthOpenY`) & text fallback oscillator
 * - `ArchiveCaption` CJK kinsoku adaptive multi-line subtitle engine (zero 3-line truncation)
 * - Lightweight Gacha (`231/232/233` -> `"GachaResult"`), Evolution (`241`), Memoria (`251`), & Display overlays (`430–631`)
 */
(function (root) {
  'use strict';

  // ================= ArchiveCaption Browser CJK Kinsoku Layout =================
  const CLOSED_PUNCT = new Set([
    ',', '.', '!', '?', ':', ';', ')', ']', '}', '%',
    '、', '。', '，', '．', '！', '？', '；', '：',
    '）', '］', '｝', '％', '〉', '》', '」', '』',
    '】', '〕', '〗', '〙', '〛', '’', '”', '…', '‰', '‱', '～', '〜',
  ]);
  const OPENED_PUNCT = new Set([
    '(', '[', '{', '（', '［', '｛', '〈', '《', '「', '『', '【', '〔', '〖', '〘', '〚', '‘', '“',
  ]);
  const PHRASE_END = new Set(['。', '？', '！', '，', '；', '…', '、']);

  function isSpaceChar(c) {
    return c === ' ' || c === '\t' || c === '\u3000';
  }
  function isLatinTok(c) {
    const code = c.codePointAt(0);
    return (
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      (code >= 48 && code <= 57) ||
      c === '_' ||
      c === '-' ||
      c === '.'
    );
  }
  function isIdeograph(c) {
    const code = c.codePointAt(0);
    return (code >= 0x3400 && code <= 0x9fff) || (code >= 0x3040 && code <= 0x30ff);
  }
  function isLegalCut(chars, idx) {
    const left = chars[idx - 1];
    const right = chars[idx];
    if (OPENED_PUNCT.has(left) || CLOSED_PUNCT.has(right) || isSpaceChar(right)) return false;
    if (left === '—' && right === '—') return false;
    return true;
  }

  function panelSourceText(raw, flow) {
    const chars = Array.from(String(raw || ''));
    let out = '';
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i];
      if (c !== '@') {
        out += c;
      } else if (
        i === 0 ||
        i + 1 === chars.length ||
        !(isIdeograph(chars[i - 1]) || (flow && CLOSED_PUNCT.has(chars[i - 1]))) ||
        !isIdeograph(chars[i + 1])
      ) {
        out += '\n';
      }
    }
    return out;
  }

  function wrapChineseText(rawText, boxWidth, boxHeight, fontSize) {
    const canvas = wrapChineseText._canvas || (wrapChineseText._canvas = document.createElement('canvas'));
    const ctx = canvas.getContext('2d');
    const fs = Math.max(12, Number(fontSize) || 22);
    const lh = fs * 1.4;
    if (ctx) {
      ctx.font = `${fs}px "MagiaStageRound", "Microsoft YaHei", "Segoe UI", sans-serif`;
    }
    const measureLine = (str) => {
      if (!ctx) return str.length * fs * 0.8;
      return ctx.measureText(str).width;
    };
    const measureBox = (text) => {
      const lines = text.split('\n');
      let maxW = 0;
      for (const l of lines) maxW = Math.max(maxW, measureLine(l));
      return { x: maxW, y: lines.length * lh };
    };

    const naturalText = panelSourceText(rawText, false);
    const natBox = measureBox(naturalText);
    const natScale = Math.min(boxWidth / Math.max(1, natBox.x), boxHeight / Math.max(1, natBox.y));
    if (natScale >= 0.74) {
      return { text: naturalText, scale: Math.min(1, natScale), lines: naturalText.split('\n').length };
    }

    const flowText = panelSourceText(rawText, true);
    const limit = boxWidth / 0.84;
    const paragraphs = flowText.split('\n');
    const outLines = [];

    for (const para of paragraphs) {
      const chars = Array.from(para);
      let at = 0;
      while (at < chars.length) {
        const rest = chars.slice(at).join('');
        if (measureLine(rest) <= limit) {
          outLines.push(rest);
          break;
        }
        const bounds = [];
        for (let k = at + 1; k < chars.length; k++) {
          if (isLegalCut(chars, k)) bounds.push(k);
        }
        if (bounds.length === 0) {
          outLines.push(rest);
          break;
        }
        let lo = 0;
        let hi = bounds.length;
        let chosen = bounds[0];
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          const candidate = chars.slice(at, bounds[mid]).join('');
          if (measureLine(candidate) <= limit) {
            chosen = bounds[mid];
            lo = mid + 1;
          } else {
            hi = mid;
          }
        }
        // Prefer phrase punctuation break near chosen if well balanced
        for (let k = chosen; k > at + 2; k--) {
          if (PHRASE_END.has(chars[k - 1]) && isLegalCut(chars, k)) {
            const w = measureLine(chars.slice(at, k).join(''));
            if (w >= limit * 0.45 && w <= limit) {
              chosen = k;
              break;
            }
          }
        }
        // Avoid slicing Latin/number token
        if (chosen < chars.length && isLatinTok(chars[chosen - 1]) && isLatinTok(chars[chosen])) {
          for (let k = chosen - 1; k > at + 1; k--) {
            if (isLegalCut(chars, k) && !(isLatinTok(chars[k - 1]) && isLatinTok(chars[k]))) {
              if (measureLine(chars.slice(at, k).join('')) >= limit * 0.5) {
                chosen = k;
              }
              break;
            }
          }
        }
        outLines.push(chars.slice(at, chosen).join(''));
        at = chosen;
      }
    }

    const finalText = outLines.join('\n');
    const finalBox = measureBox(finalText);
    const scale = Math.min(1, Math.min(boxWidth / Math.max(1, finalBox.x), boxHeight / Math.max(1, finalBox.y)));
    return { text: finalText, scale, lines: outLines.length };
  }

  // ================= Cocos2d ParticleSystemQuad Runtime =================
  const TOP_TITLE_VOICES = [
    'vo_game_0001_00',
    'vo_game_0001_01',
    'vo_game_0001_02',
    'vo_game_0001_03',
    'vo_game_0001_04',
    'vo_game_0001_05',
  ];

  function createTintedParticleTexture(img, cfg) {
    const r = Number.isFinite(cfg.startColorRed) ? cfg.startColorRed : 1;
    const g = Number.isFinite(cfg.startColorGreen) ? cfg.startColorGreen : 1;
    const b = Number.isFinite(cfg.startColorBlue) ? cfg.startColorBlue : 1;
    // Skip tinting for already near-white full-color petal sprites
    if (r >= 0.96 && g >= 0.96 && b >= 0.96) return img;
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (w <= 0 || h <= 0 || w > 256 || h > 256) return img;
    try {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const cctx = c.getContext('2d');
      if (!cctx) return img;
      cctx.drawImage(img, 0, 0);
      const id = cctx.getImageData(0, 0, w, h);
      const data = id.data;
      for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.min(255, Math.round(data[i] * r));
        data[i + 1] = Math.min(255, Math.round(data[i + 1] * g));
        data[i + 2] = Math.min(255, Math.round(data[i + 2] * b));
      }
      cctx.putImageData(id, 0, 0);
      return c;
    } catch {
      return img;
    }
  }

  class CocosParticleEmitter {
    constructor(config, img) {
      this.cfg = config;
      this.tex = createTintedParticleTexture(img, config);
      this.imgW = img.naturalWidth || img.width || 32;
      this.imgH = img.naturalHeight || img.height || 32;
      this.aspect = this.imgW > 0 ? this.imgH / this.imgW : 1;
      this.particles = [];
      this.emitCounter = 0;
      this.elapsed = 0;
      this.emitting = false;
      this.wasActive = false;
      this.lastMs = 0;
    }

    syncActive(isActive, nowMs) {
      if (isActive && !this.wasActive) {
        this.elapsed = 0;
        this.emitCounter = 0;
        this.emitting = true;
        this.lastMs = nowMs;
      } else if (!isActive && this.wasActive) {
        this.emitting = false;
      }
      this.wasActive = isActive;
    }

    _randVar(v) {
      return v ? (Math.random() * 2 - 1) * v : 0;
    }

    _spawn(worldX, worldY) {
      const cfg = this.cfg;
      const deg = (cfg.angle || 0) + this._randVar(cfg.angleVariance || 0);
      const rad = (deg * Math.PI) / 180;
      const spd = Math.max(0, (cfg.speed || 0) + this._randVar(cfg.speedVariance || 0));
      const totalLife = Math.max(0.08, (cfg.particleLifespan || 1) + this._randVar(cfg.particleLifespanVariance || 0));
      const startSize = Math.max(1, (cfg.startParticleSize || 16) + this._randVar(cfg.startParticleSizeVariance || 0));
      const finishSize =
        cfg.finishParticleSize < 0
          ? startSize
          : Math.max(0, (cfg.finishParticleSize || 0) + this._randVar(cfg.finishParticleSizeVariance || 0));
      const rotStart = (cfg.rotationStart || 0) + this._randVar(cfg.rotationStartVariance || 0);
      const rotEnd = (cfg.rotationEnd || 0) + this._randVar(cfg.rotationEndVariance || 0);
      const startAlpha = Math.max(0, Math.min(1, (cfg.startColorAlpha ?? 1) + this._randVar(cfg.startColorVarianceAlpha || 0)));
      const finishAlpha = Math.max(0, Math.min(1, (cfg.finishColorAlpha ?? 1) + this._randVar(cfg.finishColorVarianceAlpha || 0)));

      this.particles.push({
        x: worldX + this._randVar(cfg.sourcePositionVariancex || 0),
        y: worldY + this._randVar(cfg.sourcePositionVariancey || 0),
        vx: Math.cos(rad) * spd,
        vy: Math.sin(rad) * spd,
        age: 0,
        totalLife,
        startSize,
        finishSize,
        rotStart,
        rotEnd,
        startAlpha,
        finishAlpha,
      });
    }

    step(worldX, worldY, dt) {
      const cfg = this.cfg;
      if (this.emitting) {
        const life = Math.max(0.05, cfg.particleLifespan || 1);
        const maxP = Math.max(1, cfg.maxParticles || 16);
        const rate = maxP / life;
        this.emitCounter += dt * rate;
        let safety = 0;
        while (this.emitCounter >= 1 && this.particles.length < maxP && safety < 64) {
          this._spawn(worldX, worldY);
          this.emitCounter -= 1;
          safety++;
        }
        this.elapsed += dt;
        if (cfg.duration >= 0 && this.elapsed >= cfg.duration) {
          this.emitting = false;
        }
      }

      const gx = cfg.gravityx || 0;
      const gy = cfg.gravityy || 0;
      let writeIdx = 0;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.age += dt;
        if (p.age >= p.totalLife) continue;
        p.vx += gx * dt;
        p.vy += gy * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        this.particles[writeIdx++] = p;
      }
      this.particles.length = writeIdx;
    }

    prewarm(worldX, worldY, seconds) {
      const steps = Math.max(1, Math.min(120, Math.round(seconds * 30)));
      const dt = seconds / steps;
      this.emitting = true;
      this.wasActive = true;
      for (let i = 0; i < steps; i++) {
        this.step(worldX, worldY, dt);
      }
    }

    updateAndDraw(ctx, worldX, worldY, nowMs, boneAlpha) {
      const rawDt = this.lastMs > 0 ? (nowMs - this.lastMs) / 1000 : 1 / 60;
      this.lastMs = nowMs;
      const dt = Math.max(0, Math.min(0.05, rawDt));
      this.step(worldX, worldY, dt);
      this.draw(ctx, boneAlpha);
    }

    draw(ctx, boneAlpha) {
      if (this.particles.length === 0) return;

      const additive = this.cfg.blendFuncDestination === 1;
      ctx.save();
      ctx.globalCompositeOperation = additive ? 'lighter' : 'source-over';
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const u = p.age / p.totalLife;
        const size = p.startSize + (p.finishSize - p.startSize) * u;
        if (size <= 0.5) continue;
        // Soft fade-out on final 15% of life for non-additive petals so they don't pop abruptly
        const tailFade = !additive && u > 0.85 ? (1 - u) / 0.15 : 1;
        const alpha = Math.max(0, Math.min(1, (p.startAlpha + (p.finishAlpha - p.startAlpha) * u) * boneAlpha * tailFade));
        if (alpha <= 0.005) continue;
        const w = size;
        const h = size * this.aspect;
        const rotRad = ((p.rotStart + (p.rotEnd - p.rotStart) * u) * Math.PI) / 180;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, -p.y);
        if (rotRad !== 0) ctx.rotate(rotRad);
        ctx.drawImage(this.tex, -w / 2, -h / 2, w, h);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  // ================= Stage Runtime Class =================
  class DesktopStageRuntime {
    constructor(options) {
      this.stageBgA = options.stageBgA;
      this.stageBgB = options.stageBgB;
      this.stageBgCanvas = options.stageBgCanvas;
      this.stageBgBlackout = options.stageBgBlackout;
      this.stageL2dLayer = options.stageL2dLayer;
      this.stageL2dCanvas = options.stageL2dCanvas;
      this.stageFallbackPortrait = options.stageFallbackPortrait;
      this.stageFallbackSubPortrait = options.stageFallbackSubPortrait;
      this.stageL2dBadge = options.stageL2dBadge;
      this.stageCaptionWrap = options.stageCaptionWrap;
      this.stageCaptionText = options.stageCaptionText;
      this.stageOverlayScene = options.stageOverlayScene;
      this.stageDisplayFx = options.stageDisplayFx;
      this.topIntroSkipCatcher = options.topIntroSkipCatcher || null;
      this.mediaRuntime = options.mediaRuntime;

      this.activeBgSlot = 'A';
      this.lastBgKey = '';
      this.bgEpoch = 0;
      this.exportBgCache = new Map();
      this.activeAnimatedBg = null;
      this.topSceneActive = false;
      this.topDirector = null;
      this.currentL2d = null;
      this.live2dX = Number(localStorage.getItem('MAGIA_LIVE2D_X') || 512) || 512;
      this.breathValue = 0.5;
      this.lipPhaseDeg = 0;
      this.lipTableIdx = 0;
      this.lipOpenY = 0;
      this.lipActive = false;
      this.lipFallbackTimer = null;
      this.cubismCoreAvailable = false;
      this.cubismReadyPromise = null;
      this.pixiApp = null;
      this.pixiModels = new Map(); // 3-model LRU
      this.paramsCache = new Map(); // l2dId -> params.json
      this.generalScenarioCache = new Map(); // scenarioId -> parsed general/<id>.json
      this.captionEpoch = 0;
      this.captionHideTimer = null;
      this.turnTimers = [];
      this.activePixiModel = null;
      this.activeOneShotRaf = null;
      this.activeOneShotSeq = 0;
      this.activeScene = null;
      this.overlaySceneAnim = null;
      this.displaySdState = {
        active: false,
        seq: 0,
        canvas: null,
        renderer: null,
        rafId: 0,
        timerId: 0,
        lastMs: 0,
        loadedCount: 0,
        framesRendered: 0,
      };
      this.miniCharMotion = 'wait';

      this.diagnostics = {
        bgHistory: [],
        l2dMode: 'pending',
        activeL2dId: null,
        cubismCoreLoaded: false,
        lastCaption: null,
        lastOneShot: null,
        gachaFinishes: 0,
        growthFinishes: 0,
        topDirectorEvents: [],
        lastTopTitleVoice: null,
        topParticleCount: 0,
        lipSyncBeforeModelUpdates: 0,
        lipSyncPeakOpenY: 0,
        displayMiniActive: false,
        displayMiniLoadedCount: 0,
        displayMiniFramesRendered: 0,
        overlayArmatureLoadedCount: 0,
        lastOverlayArmaturePath: null,
      };

      if (this.topIntroSkipCatcher) {
        this.topIntroSkipCatcher.addEventListener('pointerup', (e) => {
          if (e) e.stopPropagation();
          this.skipTopIntro();
        });
      }

      this._initCubismLoader();
      this._startAnimationLoop();
      if (document.fonts && typeof document.fonts.load === 'function') {
        void document.fonts.load('22px "MagiaStageRound"').catch(() => {});
      }
    }

    _loadScript(src) {
      return new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = () => resolve(true);
        s.onerror = () => reject(new Error(`Failed to load ${src}`));
        document.head.appendChild(s);
      });
    }

    _initCubismLoader() {
      this.cubismReadyPromise = (async () => {
        try {
          const probe = await fetch('/_vendor/live2dcubismcore.min.js', { method: 'HEAD' });
          if (!probe.ok) {
            this.cubismCoreAvailable = false;
            this.diagnostics.l2dMode = 'portrait-fallback';
            return false;
          }
          await this._loadScript('/_vendor/live2dcubismcore.min.js');
          // Cubism 5 Core compatibility shim: Core 5.x moved `renderOrders` from `model.drawables`
          // onto `model` directly, whereas pixi-live2d-display/cubism4 reads `model.drawables.renderOrders`.
          if (root.Live2DCubismCore?.Model?.fromMoc && !root.Live2DCubismCore.Model.__magiaShim) {
            const origFromMoc = root.Live2DCubismCore.Model.fromMoc;
            root.Live2DCubismCore.Model.fromMoc = function (moc) {
              const m = origFromMoc.call(this, moc);
              if (m && m.drawables && !m.drawables.renderOrders && m.renderOrders) {
                m.drawables.renderOrders = m.renderOrders;
              }
              return m;
            };
            root.Live2DCubismCore.Model.__magiaShim = true;
          }
          await this._loadScript('/_vendor/pixi.min.js');
          await this._loadScript('/_vendor/pixi-live2d-cubism4.min.js');
          if (root.Live2DCubismCore && root.PIXI && root.PIXI.live2d && this.stageL2dCanvas) {
            if (typeof root.PIXI.live2d.Live2DModel?.registerTicker === 'function' && root.PIXI.Ticker) {
              root.PIXI.live2d.Live2DModel.registerTicker(root.PIXI.Ticker);
            }
            this.pixiApp = new root.PIXI.Application({
              view: this.stageL2dCanvas,
              width: 1024,
              height: 576,
              backgroundAlpha: 0,
              antialias: true,
              autoDensity: true,
              resolution: window.devicePixelRatio || 1,
            });
            this.cubismCoreAvailable = true;
            this.diagnostics.cubismCoreLoaded = true;
            this.diagnostics.l2dMode = 'cubism4-webgl';
            return true;
          }
        } catch {
          // Graceful degradation
        }
        this.cubismCoreAvailable = false;
        this.diagnostics.l2dMode = 'portrait-fallback';
        return false;
      })();
    }

    _startAnimationLoop() {
      const startTime = performance.now();
      const tick = (now) => {
        const elapsedSec = (now - startTime) / 1000;
        const breath = 0.5 * Math.sin((2 * 3.14159 * elapsedSec) / 3.2345) + 0.5;
        this.breathValue = breath;

        // Dual-mode LipSync (T3 §1.5):
        // - Real WebAudio pre-gain RMS when voice audio is actively playing (fast-attack / smooth-release)
        // - Text fallback cosine oscillator ONLY when no voice asset is available (`this.lipActive`)
        // - Applied inside Pixi `internalModel.on('beforeModelUpdate')` so motion/expression curves never overwrite it
        const voicePlaying = this.mediaRuntime ? this.mediaRuntime.isVoicePlaying() : false;
        if (voicePlaying && this.mediaRuntime) {
          const rawRms = this.mediaRuntime.getVoiceRms();
          const target = rawRms > 0.008 ? Math.min(1.0, Math.max(0, rawRms * 10.0)) : 0;
          if (target >= this.lipOpenY) {
            this.lipOpenY = this.lipOpenY + (target - this.lipOpenY) * 0.65;
          } else {
            this.lipOpenY = Math.max(target, this.lipOpenY - 0.18);
          }
          if (this.lipOpenY > this.diagnostics.lipSyncPeakOpenY) {
            this.diagnostics.lipSyncPeakOpenY = Math.round(this.lipOpenY * 1000) / 1000;
          }
        } else if (this.lipActive) {
          this.lipPhaseDeg = (this.lipPhaseDeg + 60) % 360;
          const c = Math.cos((this.lipPhaseDeg * Math.PI) / 180);
          if (c >= 0) {
            this.lipOpenY = 0.85 + 0.15 * c;
          } else {
            this.lipTableIdx = Math.random() > 0.75 ? 1 : 0;
            const base = this.lipTableIdx === 1 ? 0.7 : 0.85;
            const amp = this.lipTableIdx === 1 ? 0.3 : 0.15;
            this.lipOpenY = base + amp * c;
          }
        } else {
          this.lipOpenY = Math.max(0, this.lipOpenY - 0.22);
        }

        // Apply subtle breathing to 2D portrait fallback
        if (!this.cubismCoreAvailable && this.stageFallbackPortrait && !this.stageFallbackPortrait.classList.contains('hidden')) {
          const baseScale = this.currentL2d ? Number(this.currentL2d.scale || 1) : 1;
          const bScale = baseScale * (1 + (breath - 0.5) * 0.012);
          this.stageFallbackPortrait.style.setProperty('--l2d-breath-scale', bScale.toFixed(4));
        }

        // Render active CocoStudio .ExportJson animated background at 60 FPS
        if (this.activeAnimatedBg && this.stageBgCanvas) {
          this._renderAnimatedBg(now);
        }

        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    // ================= 410 / 411 Background (Static + Real CocoStudio .ExportJson) =================
    async _loadExportBgScene(relPath) {
      if (this.exportBgCache.has(relPath)) return this.exportBgCache.get(relPath);
      try {
        const res = await fetch(`/_stage/api/export-json-bg?path=${encodeURIComponent(relPath)}`);
        if (!res.ok) return null;
        const info = await res.json();
        if (!info || !info.ok || !info.armature || !Array.isArray(info.atlases) || info.atlases.length === 0) {
          return null;
        }
        const loadImg = (url) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = url;
          });
        const loadedImages = await Promise.all(info.atlases.map((a) => loadImg(a.pngUrl)));
        const frameMap = new Map();
        for (let i = 0; i < info.atlases.length; i++) {
          const img = loadedImages[i];
          if (!img) continue;
          const frames = info.atlases[i].frames || {};
          for (const [name, rect] of Object.entries(frames)) {
            frameMap.set(name, { img, frame: rect });
          }
        }
        if (frameMap.size === 0) return null;

        // Load embedded Cocos2d particle systems (`displayType === 2`)
        const particleMap = new Map();
        if (info.particles && typeof info.particles === 'object') {
          const entries = Object.entries(info.particles);
          const pImgs = await Promise.all(
            entries.map(([, pSpec]) => {
              const src = pSpec && (pSpec.textureDataUrl || pSpec.textureUrl);
              return src ? loadImg(src) : Promise.resolve(null);
            })
          );
          for (let i = 0; i < entries.length; i++) {
            const [pName, pSpec] = entries[i];
            const pImg = pImgs[i];
            if (pSpec && pSpec.config && pImg) {
              particleMap.set(pName, { config: pSpec.config, img: pImg });
            }
          }
        }

        const bones = Array.isArray(info.armature.bone_data) ? info.armature.bone_data : [];
        const boneByName = new Map(bones.map((b) => [b.name, b]));
        const buildMovSpec = (m) => {
          const trackByName = new Map();
          const trackScaleByName = new Map();
          const events = [];
          if (m && Array.isArray(m.mov_bone_data)) {
            for (const mb of m.mov_bone_data) {
              if (mb && mb.name && Array.isArray(mb.frame_data) && mb.frame_data.length > 0) {
                trackByName.set(mb.name, mb.frame_data);
                if (typeof mb.sc === 'number' && Number.isFinite(mb.sc) && mb.sc > 0 && mb.sc !== 1) {
                  trackScaleByName.set(mb.name, mb.sc);
                }
                for (const fr of mb.frame_data) {
                  if (fr && typeof fr.evt === 'string' && fr.evt.trim()) {
                    events.push({
                      fi: Number(fr.fi) || 0,
                      evt: fr.evt.trim(),
                      bone: mb.name,
                    });
                  }
                }
              }
            }
          }
          events.sort((a, b) => a.fi - b.fi);
          const rawScale = m && typeof m.sc === 'number' && Number.isFinite(m.sc) && m.sc > 0 ? m.sc : 1;
          return {
            name: String(m?.name || ''),
            trackByName,
            trackScaleByName,
            events,
            durationFrames: Math.max(1, Number(m?.dr) || 1),
            speedScale: rawScale,
            loop: m ? m.lp !== false : true,
          };
        };

        const movList =
          info.animation && Array.isArray(info.animation.mov_data) ? info.animation.mov_data : [];
        const movementsByName = new Map();
        for (const m of movList) {
          const spec = buildMovSpec(m);
          if (spec.name) movementsByName.set(spec.name, spec);
        }
        const primaryMov = buildMovSpec(movList.length > 0 ? movList[0] : null);
        const scene = {
          bones,
          boneByName,
          trackByName: primaryMov.trackByName,
          trackScaleByName: primaryMov.trackScaleByName,
          events: primaryMov.events,
          frameMap,
          particleMap,
          durationFrames: primaryMov.durationFrames,
          speedScale: primaryMov.speedScale,
          loop: primaryMov.loop,
          movementsByName,
        };
        this.exportBgCache.set(relPath, scene);
        return scene;
      } catch {
        return null;
      }
    }

    _evalCocosTween(t, twE) {
      if (!twE || twE <= 0 || t <= 0 || t >= 1) return t;
      const PI = Math.PI;
      switch (twE) {
        case 1: return 1 - Math.cos((t * PI) / 2); // Sine_EaseIn
        case 2: return Math.sin((t * PI) / 2); // Sine_EaseOut
        case 3: return -0.5 * (Math.cos(PI * t) - 1); // Sine_EaseInOut
        case 4: return t * t; // Quad_EaseIn
        case 5: return -t * (t - 2); // Quad_EaseOut
        case 6: return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; // Quad_EaseInOut
        case 7: return t * t * t; // Cubic_EaseIn
        case 8: { const u = t - 1; return u * u * u + 1; } // Cubic_EaseOut
        case 9: return t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1; // Cubic_EaseInOut
        case 10: return t * t * t * t; // Quart_EaseIn
        case 11: { const u = t - 1; return 1 - u * u * u * u; } // Quart_EaseOut
        case 12: { const u = t - 1; return t < 0.5 ? 8 * t * t * t * t : 1 - 8 * u * u * u * u; } // Quart_EaseInOut
        case 13: return t * t * t * t * t; // Quint_EaseIn
        case 14: { const u = t - 1; return 1 + u * u * u * u * u; } // Quint_EaseOut
        case 15: { const u = t - 1; return t < 0.5 ? 16 * t * t * t * t * t : 1 + 16 * u * u * u * u * u; } // Quint_EaseInOut
        case 16: return Math.pow(2, 10 * (t - 1)); // Expo_EaseIn
        case 17: return 1 - Math.pow(2, -10 * t); // Expo_EaseOut
        case 18: return t < 0.5 ? 0.5 * Math.pow(2, 20 * t - 10) : 1 - 0.5 * Math.pow(2, -20 * t + 10); // Expo_EaseInOut
        case 19: return 1 - Math.sqrt(Math.max(0, 1 - t * t)); // Circ_EaseIn
        case 20: { const u = t - 1; return Math.sqrt(Math.max(0, 1 - u * u)); } // Circ_EaseOut
        case 21: return t < 0.5
          ? 0.5 * (1 - Math.sqrt(Math.max(0, 1 - 4 * t * t)))
          : 0.5 * (Math.sqrt(Math.max(0, 1 - (2 * t - 2) * (2 * t - 2))) + 1); // Circ_EaseInOut
        case 25: { const s = 1.70158; return t * t * ((s + 1) * t - s); } // Back_EaseIn
        case 26: { const s = 1.70158; const u = t - 1; return u * u * ((s + 1) * u + s) + 1; } // Back_EaseOut
        case 27: {
          const s = 1.70158 * 1.525;
          const u = t * 2;
          return u < 1 ? 0.5 * (u * u * ((s + 1) * u - s)) : 0.5 * ((u - 2) * (u - 2) * ((s + 1) * (u - 2) + s) + 2);
        } // Back_EaseInOut
        default: return t;
      }
    }

    _drawExportMovement(ctx, scene, movSpec, nowMs, startMs, isPortrait, layerOpts) {
      // Cocos2d-x ArmatureAnimation advances frames at 60 FPS * MovementData.scale (mov.sc)
      const baseElapsedFrames = ((nowMs - startMs) / 1000) * 60 * (movSpec.speedScale || 1);
      const maxFrame = Math.max(1, movSpec.durationFrames - 1);
      const curFrame = movSpec.loop
        ? (movSpec.durationFrames > 1 ? baseElapsedFrames % movSpec.durationFrames : 0)
        : Math.min(maxFrame, baseElapsedFrames);
      const onlyTrackedBones = Boolean(layerOpts && layerOpts.onlyTrackedBones);
      const emittersMap = (layerOpts && layerOpts.emitters) || null;

      const lerp = (a, b, t) => a + (b - a) * t;
      const makeMat = (x, y, cX, cY, kX, kY) => ({
        a: cX * Math.cos(kY),
        b: cX * Math.sin(kY),
        c: cY * Math.sin(kX),
        d: cY * Math.cos(kX),
        tx: x,
        ty: y,
      });
      const mulMat = (p, l) => ({
        a: p.a * l.a + p.c * l.b,
        b: p.b * l.a + p.d * l.b,
        c: p.a * l.c + p.c * l.d,
        d: p.b * l.c + p.d * l.d,
        tx: p.a * l.tx + p.c * l.ty + p.tx,
        ty: p.b * l.tx + p.d * l.ty + p.ty,
      });

      const localStates = new Map();
      for (const bone of scene.bones) {
        const frames = movSpec.trackByName.get(bone.name);
        if (onlyTrackedBones && !frames) {
          continue;
        }
        const boneScale = movSpec.trackScaleByName ? movSpec.trackScaleByName.get(bone.name) || 1 : 1;
        const boneFrame =
          boneScale === 1
            ? curFrame
            : movSpec.loop
              ? (movSpec.durationFrames > 1 ? (baseElapsedFrames * boneScale) % movSpec.durationFrames : 0)
              : Math.min(maxFrame, baseElapsedFrames * boneScale);
        let fx = 0, fy = 0, fcX = 1, fcY = 1, fkX = 0, fkY = 0, fz = 0;
        let dI = bone.dI !== undefined ? bone.dI : 0;
        let alpha = 1;
        let additive = false;

        if (frames && frames.length > 0) {
          let f0 = frames[0];
          let f1 = frames[0];
          for (let i = 0; i < frames.length; i++) {
            if ((frames[i].fi || 0) <= boneFrame) {
              f0 = frames[i];
              f1 = frames[Math.min(i + 1, frames.length - 1)];
            } else {
              break;
            }
          }
          const span = (f1.fi || 0) - (f0.fi || 0);
          const rawT = f0.tweenFrame !== false && span > 0 ? Math.max(0, Math.min(1, (boneFrame - (f0.fi || 0)) / span)) : 0;
          const t = rawT > 0 && rawT < 1 && f0.twE ? this._evalCocosTween(rawT, f0.twE) : rawT;
          fx = lerp(f0.x || 0, f1.x || 0, t);
          fy = lerp(f0.y || 0, f1.y || 0, t);
          fcX = lerp(f0.cX !== undefined ? f0.cX : 1, f1.cX !== undefined ? f1.cX : 1, t);
          fcY = lerp(f0.cY !== undefined ? f0.cY : 1, f1.cY !== undefined ? f1.cY : 1, t);
          fkX = lerp(f0.kX || 0, f1.kX || 0, t);
          fkY = lerp(f0.kY || 0, f1.kY || 0, t);
          fz = f0.z || 0;
          if (f0.dI !== undefined) dI = f0.dI;
          const a0 = f0.color && typeof f0.color.a === 'number' ? f0.color.a : 255;
          const a1 = f1.color && typeof f1.color.a === 'number' ? f1.color.a : 255;
          alpha = lerp(a0, a1, t) / 255;
          additive = f0.bd_dst === 1;
        }

        const mat = makeMat(
          (bone.x || 0) + fx,
          (bone.y || 0) + fy,
          (bone.cX !== undefined ? bone.cX : 1) * fcX,
          (bone.cY !== undefined ? bone.cY : 1) * fcY,
          (bone.kX || 0) + fkX,
          (bone.kY || 0) + fkY
        );
        localStates.set(bone.name, {
          bone,
          mat,
          z: (bone.z || 0) + fz,
          dI,
          alpha,
          additive,
        });
      }

      const worldMats = new Map();
      const getWorld = (name, depth) => {
        if (worldMats.has(name)) return worldMats.get(name);
        const st = localStates.get(name);
        if (!st) return { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
        const parentName = st.bone.parent;
        const mat =
          parentName && parentName !== name && depth < 16 && localStates.has(parentName)
            ? mulMat(getWorld(parentName, depth + 1), st.mat)
            : st.mat;
        worldMats.set(name, mat);
        return mat;
      };

      const drawList = [];
      for (const st of localStates.values()) {
        const displayArr = Array.isArray(st.bone.display_data) ? st.bone.display_data : null;
        // Handle Cocos2d ParticleSystemQuad display bones (`displayType === 2`)
        if (emittersMap && scene.particleMap && scene.particleMap.size > 0 && displayArr) {
          const pDisp =
            (st.dI >= 0 && displayArr[st.dI] && displayArr[st.dI].displayType === 2 ? displayArr[st.dI] : null) ||
            displayArr.find((d) => d && d.displayType === 2 && d.plist);
          if (pDisp && pDisp.plist) {
            const pAsset = scene.particleMap.get(pDisp.plist);
            if (pAsset) {
              const eKey = `${st.bone.name}|${pDisp.plist}`;
              let emitter = emittersMap.get(eKey);
              if (!emitter) {
                emitter = new CocosParticleEmitter(pAsset.config, pAsset.img);
                emittersMap.set(eKey, emitter);
              }
              const isActive = st.dI >= 0 && st.alpha > 0.002;
              const world = getWorld(st.bone.name, 0);
              const prewarmSec = layerOpts && layerOpts.prewarmParticlesSec;
              if (prewarmSec && isActive && !emitter.wasActive) {
                emitter.prewarm(world.tx, world.ty, prewarmSec);
                emitter.lastMs = nowMs;
              } else {
                emitter.syncActive(isActive, nowMs);
              }
              if (emitter.emitting || emitter.particles.length > 0) {
                drawList.push({
                  kind: 'particle',
                  z: st.z,
                  world,
                  emitter,
                  alpha: Math.max(0.01, st.alpha),
                });
              }
            }
            continue;
          }
        }

        if (st.dI < 0 || st.alpha <= 0.002) continue;
        const disp = displayArr ? displayArr[st.dI] : null;
        if (!disp || disp.displayType !== 0 || !disp.name) continue;
        const sprite = scene.frameMap.get(disp.name);
        if (!sprite) continue;
        let world = getWorld(st.bone.name, 0);
        const skin = Array.isArray(disp.skin_data) && disp.skin_data[0] ? disp.skin_data[0] : null;
        if (skin) {
          const sMat = makeMat(
            skin.x || 0,
            skin.y || 0,
            skin.cX !== undefined ? skin.cX : 1,
            skin.cY !== undefined ? skin.cY : 1,
            skin.kX || 0,
            skin.kY || 0
          );
          world = mulMat(world, sMat);
        }
        drawList.push({ kind: 'sprite', z: st.z, world, sprite, alpha: st.alpha, additive: st.additive });
      }
      drawList.sort((a, b) => a.z - b.z);

      ctx.save();
      ctx.translate(512, 288);
      if (isPortrait) {
        ctx.rotate(-Math.PI / 2);
        ctx.scale(1.35, 1.35);
      }

      for (const item of drawList) {
        if (item.kind === 'particle') {
          item.emitter.updateAndDraw(ctx, item.world.tx, item.world.ty, nowMs, item.alpha);
          continue;
        }
        const { world, sprite, alpha, additive } = item;
        const { img, frame } = sprite;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.globalCompositeOperation = additive ? 'lighter' : 'source-over';
        ctx.transform(world.a, -world.b, -world.c, world.d, world.tx, -world.ty);
        const ox = frame.offsetX || 0;
        const oy = -(frame.offsetY || 0);
        if (frame.rotated) {
          ctx.translate(ox, oy);
          ctx.rotate(-Math.PI / 2);
          ctx.drawImage(img, frame.x, frame.y, frame.h, frame.w, -frame.h / 2, -frame.w / 2, frame.h, frame.w);
        } else {
          ctx.drawImage(img, frame.x, frame.y, frame.w, frame.h, ox - frame.w / 2, oy - frame.h / 2, frame.w, frame.h);
        }
        ctx.restore();
      }
      ctx.restore();
      return baseElapsedFrames;
    }

    _processLayerFrameEvents(scene, layer, nowMs) {
      const spec = scene.movementsByName && scene.movementsByName.get(layer.movName);
      if (!spec || !Array.isArray(spec.events) || spec.events.length === 0) return;
      if (!layer.firedEvents) layer.firedEvents = new Set();
      const elapsedFrames = ((nowMs - layer.startMs) / 1000) * 60 * (spec.speedScale || 1);
      const curFrame = spec.loop
        ? (spec.durationFrames > 1 ? elapsedFrames % spec.durationFrames : 0)
        : Math.min(Math.max(1, spec.durationFrames - 1), elapsedFrames);
      for (const ev of spec.events) {
        if (ev.fi <= curFrame) {
          const key = `${layer.movName}:${ev.fi}:${ev.evt}`;
          if (!layer.firedEvents.has(key)) {
            layer.firedEvents.add(key);
            this._handleTopFrameEvent(ev.evt, nowMs);
          }
        }
      }
    }

    _renderAnimatedBg(nowMs) {
      const bg = this.activeAnimatedBg;
      const canvas = this.stageBgCanvas;
      if (!bg || !canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const scene = bg.scene;
      ctx.clearRect(0, 0, 1024, 576);
      if (Array.isArray(bg.layers) && bg.layers.length > 0) {
        // Snapshot list because `flame_event` callbacks may prepend `bg_loop` or append `title_in`
        const snapshot = bg.layers.slice();
        for (const layer of snapshot) {
          this._processLayerFrameEvents(scene, layer, nowMs);
        }
        const toRemove = new Set();
        for (const layer of bg.layers) {
          const spec = scene.movementsByName && scene.movementsByName.get(layer.movName);
          if (!spec) continue;
          const elapsed = this._drawExportMovement(ctx, scene, spec, nowMs, layer.startMs, bg.isPortrait, layer);
          if (layer.prewarmParticlesSec) layer.prewarmParticlesSec = 0;
          if (!spec.loop && elapsed >= spec.durationFrames - 1) {
            if (layer.nextMovName) {
              layer.movName = layer.nextMovName;
              layer.nextMovName = null;
              layer.startMs = nowMs;
              layer.emitters = new Map();
              layer.firedEvents = new Set();
            } else if (layer.removeOnComplete) {
              toRemove.add(layer);
            }
          }
        }
        if (toRemove.size > 0) {
          bg.layers = bg.layers.filter((l) => !toRemove.has(l));
        }
      } else {
        if (!bg.emitters) bg.emitters = new Map();
        this._drawExportMovement(ctx, scene, scene, nowMs, bg.startMs, bg.isPortrait, {
          onlyTrackedBones: false,
          emitters: bg.emitters,
        });
      }
    }

    // ================= 301 / 302 TopScene (Title Screen Full Intro + flame_event Director + Particles) =================
    _teardownTopDirector() {
      if (this.topDirector) {
        if (this.topDirector.watchdogTimer) {
          clearInterval(this.topDirector.watchdogTimer);
          this.topDirector.watchdogTimer = null;
        }
        this.topDirector.active = false;
        this.topDirector.introRunning = false;
        this.topDirector = null;
      }
      if (this.topIntroSkipCatcher) {
        this.topIntroSkipCatcher.classList.add('hidden');
      }
    }

    _emitTopReadyCallback() {
      const dir = this.topDirector;
      if (!dir || dir.callbackEmitted) return;
      dir.callbackEmitted = true;
      dir.introRunning = false;
      if (this.topIntroSkipCatcher) {
        this.topIntroSkipCatcher.classList.add('hidden');
      }
      if (dir.callbacks && typeof dir.callbacks.emitNoArg === 'function') {
        dir.callbacks.emitNoArg(dir.cbName, 0);
      }
    }

    _tickTopDirectorEvents(nowMs) {
      const dir = this.topDirector;
      const bg = this.activeAnimatedBg;
      if (!dir || !dir.active || !bg || !Array.isArray(bg.layers)) return;
      const snapshot = bg.layers.slice();
      for (const layer of snapshot) {
        this._processLayerFrameEvents(dir.scene, layer, nowMs);
      }
      if (!dir.introRunning && dir.callbackEmitted && dir.watchdogTimer) {
        // Keep watchdog alive until `play_title_loop` fires or `main` finishes, then stop polling
        const hasMain = bg.layers.some((l) => l.movName === 'main');
        if (!hasMain) {
          clearInterval(dir.watchdogTimer);
          dir.watchdogTimer = null;
        }
      }
    }

    _handleTopFrameEvent(evt, nowMs) {
      const dir = this.topDirector;
      const bg = this.activeAnimatedBg;
      if (!dir || !dir.active) return;

      this.diagnostics.topDirectorEvents.push(evt);
      if (this.diagnostics.topDirectorEvents.length > 32) {
        this.diagnostics.topDirectorEvents.shift();
      }

      if (evt.startsWith('bgm_')) {
        const bgmKey = evt.slice(4);
        dir.bgmName = bgmKey;
        if (this.mediaRuntime && typeof this.mediaRuntime.playBgm === 'function') {
          void this.mediaRuntime.playBgm(bgmKey, false);
        }
        return;
      }

      if (evt.startsWith('se_')) {
        const seKey = evt.slice(3);
        if (this.mediaRuntime && typeof this.mediaRuntime.playSe === 'function') {
          void this.mediaRuntime.playSe(seKey);
        }
        return;
      }

      if (evt === 'voice_vo_game_0001') {
        const chosen = TOP_TITLE_VOICES[Math.floor(Math.random() * TOP_TITLE_VOICES.length)];
        dir.chosenVoice = chosen;
        this.diagnostics.lastTopTitleVoice = chosen;
        if (this.mediaRuntime && typeof this.mediaRuntime.playVoice === 'function') {
          void this.mediaRuntime.playVoice(chosen);
        }
        return;
      }

      if (!bg || !Array.isArray(bg.layers)) return;

      if (evt === 'play_bg_loop') {
        if (dir.scene.movementsByName.has('bg_loop') && !bg.layers.some((l) => l.movName === 'bg_loop')) {
          // Insert beneath `main` so `bg_w` white flash (fi=283..295) fades out over the revealed B&W sky
          bg.layers.unshift({
            movName: 'bg_loop',
            nextMovName: null,
            startMs: nowMs,
            onlyTrackedBones: true,
            emitters: new Map(),
            firedEvents: new Set(),
          });
        }
        return;
      }

      if (evt === 'play_title_in') {
        if (dir.scene.movementsByName.has('title_in') && !bg.layers.some((l) => l.movName === 'title_in')) {
          bg.layers.push({
            movName: 'title_in',
            nextMovName: dir.scene.movementsByName.has('title_loop') ? 'title_loop' : null,
            startMs: nowMs,
            onlyTrackedBones: true,
            emitters: new Map(),
            firedEvents: new Set(),
          });
        }
        return;
      }

      if (evt === 'web_show_touch') {
        this._emitTopReadyCallback();
        return;
      }

      if (evt === 'play_title_loop') {
        // Retire finished `main` intro layer and ensure steady `title_loop`
        bg.layers = bg.layers.filter((l) => l.movName !== 'main');
        const hasTitleLoop = bg.layers.some((l) => l.movName === 'title_loop' || l.movName === 'title_in');
        if (!hasTitleLoop && dir.scene.movementsByName.has('title_loop')) {
          bg.layers.push({
            movName: 'title_loop',
            nextMovName: null,
            startMs: nowMs,
            onlyTrackedBones: true,
            emitters: new Map(),
            firedEvents: new Set(),
          });
        }
        if (dir.watchdogTimer) {
          clearInterval(dir.watchdogTimer);
          dir.watchdogTimer = null;
        }
      }
    }

    skipTopIntro() {
      const dir = this.topDirector;
      const bg = this.activeAnimatedBg;
      if (!dir || !dir.active || !dir.introRunning) return false;
      if (dir.watchdogTimer) {
        clearInterval(dir.watchdogTimer);
        dir.watchdogTimer = null;
      }
      const now = performance.now();
      this.diagnostics.topDirectorEvents.push('skip_intro');

      // Ensure title screen BGM starts even if user skipped before fi=40
      if (this.mediaRuntime && typeof this.mediaRuntime.playBgm === 'function') {
        void this.mediaRuntime.playBgm(dir.bgmName || 'bgm00_system01', false);
      }

      if (bg && dir.scene) {
        const layers = [];
        if (dir.scene.movementsByName.has('bg_loop')) {
          // Offset past fi=100 and prewarm falling petals so skipped screen looks immediately alive
          layers.push({
            movName: 'bg_loop',
            nextMovName: null,
            startMs: now - 2500,
            onlyTrackedBones: true,
            emitters: new Map(),
            firedEvents: new Set(),
            prewarmParticlesSec: 1.4,
          });
        }
        if (dir.scene.movementsByName.has('title_loop')) {
          layers.push({
            movName: 'title_loop',
            nextMovName: null,
            startMs: now,
            onlyTrackedBones: true,
            emitters: new Map(),
            firedEvents: new Set(),
          });
        }
        bg.layers = layers;
        this._renderAnimatedBg(now);
      }

      this._emitTopReadyCallback();
      return true;
    }

    async handleTopSceneCommand(code, _payload, callbacks) {
      const cbName = (callbacks && callbacks.callbackName) || 'nativeCallback';
      if (code === 302) {
        this.topSceneActive = false;
        this._teardownTopDirector();
        return;
      }
      this._teardownTopDirector();
      this.topSceneActive = true;
      this.lastBgKey = '';
      this.diagnostics.topDirectorEvents = [];
      this.diagnostics.lastTopTitleVoice = null;
      const myBgEpoch = ++this.bgEpoch;

      const relPath = 'resource/image_native/scene/top/toppage_bg_02.ExportJson';
      const scene = await this._loadExportBgScene(relPath);
      if (myBgEpoch !== this.bgEpoch) return;

      if (scene && this.stageBgCanvas && scene.movementsByName && scene.movementsByName.has('main')) {
        const now = performance.now();
        const mainSpec = scene.movementsByName.get('main');
        const bgmEv = mainSpec && Array.isArray(mainSpec.events) ? mainSpec.events.find((e) => e.evt.startsWith('bgm_')) : null;
        const bgmName = bgmEv ? bgmEv.evt.slice(4) : 'bgm00_system01';

        const layers = [
          {
            movName: 'main',
            nextMovName: null,
            startMs: now,
            onlyTrackedBones: true,
            emitters: new Map(),
            firedEvents: new Set(),
            removeOnComplete: true,
          },
        ];

        this.topDirector = {
          epoch: myBgEpoch,
          scene,
          active: true,
          introRunning: true,
          callbackEmitted: false,
          callbacks,
          cbName,
          bgmName,
          chosenVoice: null,
          watchdogTimer: null,
        };
        this.diagnostics.topParticleCount = scene.particleMap ? scene.particleMap.size : 0;

        this.activeAnimatedBg = {
          scene,
          isPortrait: false,
          startMs: now,
          relPath,
          layers,
        };

        if (this.topIntroSkipCatcher) {
          this.topIntroSkipCatcher.classList.remove('hidden');
        }

        // Wall-clock driver ensures flame_event timing stays accurate even in background/hidden windows
        this.topDirector.watchdogTimer = setInterval(() => {
          this._tickTopDirectorEvents(performance.now());
        }, 33);

        this._renderAnimatedBg(now);
        this.stageBgCanvas.style.transitionDuration = '0.25s';
        this.stageBgCanvas.classList.add('visible');
        if (this.stageBgA) this.stageBgA.classList.remove('visible');
        if (this.stageBgB) this.stageBgB.classList.remove('visible');
        this.diagnostics.bgHistory.push({
          filename: 'toppage_bg_02.ExportJson',
          imgUrl: `/magica/${relPath}`,
          mode: 'topscene-director',
          boneCount: scene.bones.length,
          frameCount: scene.frameMap.size,
          particleCount: scene.particleMap ? scene.particleMap.size : 0,
          layers: ['main'],
        });
        if (this.diagnostics.bgHistory.length > 20) this.diagnostics.bgHistory.shift();
        return;
      }

      // Graceful fallback if toppage_bg_02.ExportJson is missing `main`
      if (this.mediaRuntime && typeof this.mediaRuntime.playBgm === 'function') {
        void this.mediaRuntime.playBgm('bgm00_system01', false);
      }
      if (callbacks && typeof callbacks.emitNoArg === 'function') {
        callbacks.emitNoArg(cbName, 0);
      }
    }

    async changeBg(payload) {
      if (!payload || !payload.filename) return;
      const filename = String(payload.filename).trim().replace(/^\/+/, '');
      // TopPage (new account) invokes `startTop(); changeBg("web_black.jpg")` back-to-back:
      // never let the black backdrop clobber the active TopScene animated intro.
      if (this.topSceneActive && filename === 'web_black.jpg') return;
      this._teardownTopDirector();
      const rawDir = String(payload.filedir || 'resource/image_native/bg/web').replace(/^\/+|\/+$/g, '');
      const filedir = rawDir.startsWith('resource/') ? rawDir : `resource/image_native/${rawDir}`;
      const isPortrait = Boolean(payload.isPortrait);
      const dedupKey = `${filedir}/${filename}|${isPortrait ? 'P' : 'L'}`;
      if (dedupKey === this.lastBgKey) return;
      this.lastBgKey = dedupKey;
      const myBgEpoch = ++this.bgEpoch;

      const fadeType = typeof payload.fade?.type === 'number' ? payload.fade.type : 0;
      const fadeSec = typeof payload.fade?.time === 'number' && payload.fade.time >= 0 ? payload.fade.time : 0.2;
      const dur = fadeType === -1 ? 0 : Math.max(0.05, fadeSec);

      if (filename.endsWith('.ExportJson') && this.stageBgCanvas) {
        const relPath = `${filedir}/${filename}`;
        const scene = await this._loadExportBgScene(relPath);
        if (myBgEpoch !== this.bgEpoch) return;
        if (scene) {
          this.activeAnimatedBg = { scene, isPortrait, startMs: performance.now(), relPath };
          this._renderAnimatedBg(performance.now());
          this.diagnostics.bgHistory.push({
            filename,
            imgUrl: `/magica/${relPath}`,
            mode: 'exportjson-canvas',
            boneCount: scene.bones.length,
            frameCount: scene.frameMap.size,
            durationFrames: scene.durationFrames,
            speedScale: scene.speedScale,
            effectiveFps: Math.round(60 * scene.speedScale * 100) / 100,
            isPortrait,
            fadeType,
            fadeSec,
          });
          if (this.diagnostics.bgHistory.length > 20) this.diagnostics.bgHistory.shift();

          this.stageBgCanvas.style.transitionDuration = `${dur}s`;
          if (fadeType === 1 && this.stageBgBlackout) {
            this.stageBgBlackout.style.transitionDuration = `${dur * 0.5}s`;
            this.stageBgBlackout.classList.add('visible');
            setTimeout(() => {
              if (myBgEpoch !== this.bgEpoch) return;
              this.stageBgCanvas.classList.add('visible');
              if (this.stageBgA) this.stageBgA.classList.remove('visible');
              if (this.stageBgB) this.stageBgB.classList.remove('visible');
              this.stageBgBlackout.classList.remove('visible');
            }, Math.round(dur * 500));
          } else {
            this.stageBgCanvas.classList.add('visible');
            if (this.stageBgA) this.stageBgA.classList.remove('visible');
            if (this.stageBgB) this.stageBgB.classList.remove('visible');
          }
          return;
        }
      }

      // Static image background (.jpg / .png)
      this.activeAnimatedBg = null;
      if (this.stageBgCanvas) {
        this.stageBgCanvas.classList.remove('visible');
      }

      const imgUrl = `/magica/${filedir}/${filename}`;
      this.diagnostics.bgHistory.push({ filename, imgUrl, mode: 'static', isPortrait, fadeType, fadeSec });
      if (this.diagnostics.bgHistory.length > 20) this.diagnostics.bgHistory.shift();

      const incoming = this.activeBgSlot === 'A' ? this.stageBgB : this.stageBgA;
      const outgoing = this.activeBgSlot === 'A' ? this.stageBgA : this.stageBgB;
      this.activeBgSlot = this.activeBgSlot === 'A' ? 'B' : 'A';

      incoming.style.transitionDuration = `${dur}s`;
      outgoing.style.transitionDuration = `${dur}s`;
      incoming.style.transform = isPortrait ? 'rotate(-90deg) scale(1.35)' : 'none';
      incoming.style.backgroundImage = `url("${imgUrl}")`;

      if (fadeType === 1 && this.stageBgBlackout) {
        this.stageBgBlackout.style.transitionDuration = `${dur * 0.5}s`;
        this.stageBgBlackout.classList.add('visible');
        setTimeout(() => {
          if (myBgEpoch !== this.bgEpoch) return;
          incoming.classList.add('visible');
          outgoing.classList.remove('visible');
          this.stageBgBlackout.classList.remove('visible');
        }, Math.round(dur * 500));
      } else {
        incoming.classList.add('visible');
        outgoing.classList.remove('visible');
      }
    }

    removeBg() {
      this._teardownTopDirector();
      this.lastBgKey = '';
      this.bgEpoch += 1;
      this.activeAnimatedBg = null;
      if (this.stageBgCanvas) this.stageBgCanvas.classList.remove('visible');
      if (this.stageBgA) this.stageBgA.classList.remove('visible');
      if (this.stageBgB) this.stageBgB.classList.remove('visible');
      if (this.stageBgBlackout) this.stageBgBlackout.classList.remove('visible');
    }

    // ================= 311 / 312 / 481 / 482 Live2D & ArchiveCaption =================
    async handleL2dCommand(code, payload, callbacks) {
      if (code === 312) {
        this.clearL2d();
        return;
      }

      const data = payload && typeof payload === 'object' ? payload : {};
      if (code === 311 && typeof data.x === 'number' && Number.isFinite(data.x)) {
        this.live2dX = Math.trunc(data.x);
        try {
          localStorage.setItem('MAGIA_LIVE2D_X', String(this.live2dX));
        } catch {}
      }

      const rawId = data.id !== undefined && data.id !== null ? String(data.id).trim() : '';
      if (rawId !== '' && !/^[1-9]\d{3,}$/.test(rawId)) {
        if (code === 311) {
          this.clearL2d();
        }
        return;
      }
      const id = rawId || this.currentL2d?.id || '';
      const is311GreetingVoice = code === 311 && Number(data.type) === 0 && typeof data.key === 'string' && /^vo_char_/.test(data.key);
      const voiceName = typeof data.voice === 'string' && data.voice ? data.voice : (is311GreetingVoice ? data.key : '');
      const scriptPromise =
        voiceName && (code === 481 || is311GreetingVoice)
          ? this._lookupVoiceScriptEntry(voiceName, id)
          : Promise.resolve(null);

      const myEpoch = ++this.captionEpoch;
      if (this.captionHideTimer) {
        clearTimeout(this.captionHideTimer);
        this.captionHideTimer = null;
      }

      if (id) {
        if (code === 311 || !this.currentL2d || this.currentL2d.id !== id) {
          // Only 311 (startL2d) positions the character on stage.
          // 481 (storyMotionL2dVoice) sends click coordinates (pageX, pageY) in data.x/data.y — NEVER move the character!
          const useCoords = code === 311;
          this.currentL2d = {
            id,
            x: useCoords && typeof data.x === 'number' ? data.x : this.currentL2d?.x ?? 380,
            y: useCoords && typeof data.y === 'number' ? data.y : this.currentL2d?.y ?? 288,
            scale: useCoords && typeof data.scale === 'number' ? data.scale : this.currentL2d?.scale ?? 1.0,
            isPortrait: useCoords ? Boolean(data.isPortrait) : Boolean(this.currentL2d?.isPortrait),
            subId: data.subId ? String(data.subId) : this.currentL2d?.subId || '',
            subX: useCoords && typeof data.subX === 'number' ? data.subX : this.currentL2d?.subX ?? -60,
            subY: useCoords && typeof data.subY === 'number' ? data.subY : this.currentL2d?.subY ?? 0,
          };
        }
        this.diagnostics.activeL2dId = id;
        await this._renderL2d(this.currentL2d, data, code);
      }

      // Render ArchiveCaption & play voice/motion/face for both 481 tap and 311 greeting (type === 0, key === vo_char_*)
      const txtVisible = data.txtVisible === undefined ? true : data.txtVisible === true || data.txtVisible === 'true';
      let captionText = typeof data.text === 'string' ? data.text : '';
      const scriptEntry = await scriptPromise;
      if (this.captionEpoch !== myEpoch) return;
      if (!captionText && scriptEntry && scriptEntry.text) {
        captionText = scriptEntry.text;
      }

      // Apply exact motion & expression timeline from general/<id>.json if available
      if (scriptEntry && this.activePixiModel) {
        this._playScriptTurns(this.activePixiModel, scriptEntry.turns);
      }

      if (txtVisible && captionText) {
        this.renderCaption(captionText, {
          textFieldSizeX: typeof data.textFieldSizeX === 'number' ? data.textFieldSizeX : 550,
          textFieldSizeY: typeof data.textFieldSizeY === 'number' ? data.textFieldSizeY : 320,
          txtAdjustX: typeof data.txtAdjustX === 'number' ? data.txtAdjustX : 0,
          txtAdjustY: typeof data.txtAdjustY === 'number' ? data.txtAdjustY : 0,
          fontSize: typeof data.fontSize === 'number' ? data.fontSize : 22,
          anchorX: this.live2dX,
        });
      } else if (!txtVisible) {
        this.hideCaption();
      }

      const scheduleCaptionFade = () => {
        if (this.captionEpoch !== myEpoch) return;
        this.captionHideTimer = setTimeout(() => {
          if (this.captionEpoch === myEpoch) {
            this.hideCaption();
          }
        }, 1400);
      };

      if (this.lipFallbackTimer) {
        clearTimeout(this.lipFallbackTimer);
        this.lipFallbackTimer = null;
      }
      this.lipActive = false;

      if (code === 482) {
        await this._playOneShotStory(data, id);
        return;
      }

      if (code === 481 || is311GreetingVoice) {
        if (this.mediaRuntime && voiceName) {
          // Do NOT set `lipActive = true` before audio starts; real WebAudio RMS drives mouth
          // the instant `source.start()` begins (eliminates silent mouth-flapping during decode).
          this.mediaRuntime.playVoice(voiceName, (played) => {
            if (this.captionEpoch === myEpoch) {
              if (!played && captionText) {
                // Missing voice file fallback: drive text lip-sync briefly before fading caption
                this.lipActive = true;
                const fallbackMs = Math.min(3500, Math.max(900, captionText.length * 85));
                this.lipFallbackTimer = setTimeout(() => {
                  this.lipFallbackTimer = null;
                  if (this.captionEpoch === myEpoch) {
                    this.lipActive = false;
                    scheduleCaptionFade();
                  }
                }, fallbackMs);
              } else {
                this.lipActive = false;
                scheduleCaptionFade();
              }
            }
            if (code === 481) {
              callbacks?.emitWithArg('nativeCallback', voiceName, 0);
            }
          });
        } else {
          this.lipActive = false;
          scheduleCaptionFade();
          if (code === 481) {
            callbacks?.emitWithArg('nativeCallback', voiceName);
          }
        }
      }
    }

    _clearTurnTimers() {
      for (const t of this.turnTimers) clearTimeout(t);
      this.turnTimers.length = 0;
      if (this.activeOneShotRaf !== null) {
        clearInterval(this.activeOneShotRaf);
        this.activeOneShotRaf = null;
      }
      this.activeOneShotSeq += 1;
    }

    async _playOneShotStory(data, live2dId) {
      const eng = root.MagiaStoryEngine;
      const key = String(data?.key || data?.storyId || 'idle').trim();
      const mySeq = ++this.activeOneShotSeq;
      if (this.activeOneShotRaf !== null) {
        clearInterval(this.activeOneShotRaf);
        this.activeOneShotRaf = null;
      }

      const diag = {
        key,
        live2dId: live2dId || '',
        scriptPath: null,
        isCharaOneShot: false,
        commandsExecuted: [],
        hasMetamorphoseSe: false,
        hasMetamorphoseFx: false,
        completed: false,
      };
      this.diagnostics.lastOneShot = diag;

      let script = null;
      try {
        const qs = new URLSearchParams({ type: 'oneshot', storyId: key });
        if (live2dId) qs.set('live2dId', String(live2dId));
        const res = await fetch(`/_story/api/script?${qs.toString()}`, { cache: 'no-store' });
        if (res.ok) script = await res.json();
      } catch {
        script = null;
      }
      if (mySeq !== this.activeOneShotSeq) return;

      if (!eng || !script || !script.ok || !script.doc) {
        diag.completed = true;
        return;
      }

      diag.scriptPath = script.path;
      diag.isCharaOneShot = Boolean(script.isCharaOneShot);

      const CT = eng.CommandType;
      const model = this.activePixiModel;
      const queue = eng.StoryTurnOneShotQueue.fromRaw(script.doc, key, {
        host: {
          onCommand: (cmd) => {
            diag.commandsExecuted.push(cmd.key);
            if (cmd.unit === CT.Sound) {
              const v = String(cmd.value || '').trim();
              if (cmd.key === 'se' && v && v !== 'stop') {
                if (v === '7205_magic_girl') diag.hasMetamorphoseSe = true;
                if (this.mediaRuntime) void this.mediaRuntime.playSe(v);
              } else if ((cmd.key === 'voice' || cmd.key === 'voiceFull') && v && v !== 'stop') {
                if (this.mediaRuntime) void this.mediaRuntime.playVoice(v);
              } else if (cmd.key === 'jingle' && v && v !== 'stop') {
                if (this.mediaRuntime) void this.mediaRuntime.playJingle(v);
              }
            } else if (cmd.unit === CT.Chara) {
              if (cmd.key === 'chara.effect' && cmd.value === 'ef_adv_05') {
                diag.hasMetamorphoseFx = true;
              }
              if (model) {
                if (cmd.key === 'chara.face') {
                  this._applyModelFaceAndMotion(model, { face: String(cmd.value || '') });
                } else if (cmd.key === 'chara.motion') {
                  this._applyModelFaceAndMotion(model, { motion: Number(cmd.value) });
                } else if (cmd.key === 'chara.motionList' && Array.isArray(cmd.value) && cmd.value.length > 0) {
                  this._applyModelFaceAndMotion(model, { motion: Number(cmd.value[0]) });
                } else if (cmd.key === 'chara.live2dParam' && cmd.value && typeof cmd.value === 'object') {
                  const core = model.internalModel?.coreModel;
                  if (core) {
                    for (const [pk, pv] of Object.entries(cmd.value)) {
                      try {
                        core.setParameterValueById(pk, Number(pv));
                      } catch {}
                    }
                  }
                }
              }
              if (cmd.key === 'chara.voice' || cmd.key === 'chara.voiceFull') {
                const v = String(cmd.value || '').trim();
                if (v && v !== 'stop' && this.mediaRuntime) void this.mediaRuntime.playVoice(v);
              }
            }
            return 'sync';
          },
          onExit: () => {
            diag.completed = true;
          },
        },
      });

      let lastMs = performance.now();
      const stepLoop = () => {
        if (mySeq !== this.activeOneShotSeq || queue.isFinished) {
          if (this.activeOneShotRaf !== null) {
            clearInterval(this.activeOneShotRaf);
            this.activeOneShotRaf = null;
          }
          return;
        }
        const now = performance.now();
        const dt = Math.min(0.1, Math.max(0, (now - lastMs) / 1000));
        lastMs = now;
        queue.step(dt);
        if (queue.isFinished && this.activeOneShotRaf !== null) {
          clearInterval(this.activeOneShotRaf);
          this.activeOneShotRaf = null;
        }
      };

      // Execute turn 0 synchronously right away
      queue.step(0.016);
      if (!queue.isFinished && mySeq === this.activeOneShotSeq) {
        this.activeOneShotRaf = setInterval(stepLoop, 33);
      }
    }

    _applyModelFaceAndMotion(model, step) {
      if (!model || !step) return;
      if (step.face) {
        const expName = String(step.face).replace(/exp\.json/g, 'exp3.json');
        try {
          void model.expression(expName);
        } catch {}
      }
      if (typeof step.motion === 'number' && Number.isFinite(step.motion)) {
        try {
          const targetName = `motion_${String(step.motion).padStart(3, '0')}`;
          const motionDefs = model.internalModel?.motionManager?.definitions;
          const groupName = motionDefs && motionDefs.Motion ? 'Motion' : (motionDefs ? Object.keys(motionDefs)[0] : null);
          const list = groupName ? motionDefs[groupName] : null;
          if (Array.isArray(list) && list.length > 0) {
            let idx = list.findIndex(
              (m) => m && (m.Name === targetName || (typeof m.File === 'string' && m.File.includes(targetName)))
            );
            if (idx < 0) idx = 0;
            void model.motion(groupName, idx, 3);
          }
        } catch {}
      }
    }

    _playScriptTurns(model, turns) {
      this._clearTurnTimers();
      if (!Array.isArray(turns) || turns.length === 0) return;
      let delayMs = 0;
      for (let i = 0; i < turns.length; i++) {
        const turn = turns[i];
        const step = turn && Array.isArray(turn.chara) ? turn.chara[0] : null;
        if (i === 0) {
          this._applyModelFaceAndMotion(model, step);
        } else {
          const runAt = delayMs;
          const timer = setTimeout(() => {
            if (this.activePixiModel === model) {
              this._applyModelFaceAndMotion(model, step);
            }
          }, runAt);
          this.turnTimers.push(timer);
        }
        const sec = typeof turn?.autoTurnFirst === 'number' && turn.autoTurnFirst > 0 ? turn.autoTurnFirst : 1.5;
        delayMs += Math.round(sec * 1000);
      }
    }

    async _loadModelParams(l2dId) {
      if (this.paramsCache.has(l2dId)) return this.paramsCache.get(l2dId);
      const fallback = { textureWidth: 512, height: -80, modelScale: 1.3 };
      try {
        const res = await fetch(`/magica/resource/image_native/live2d_v4/${l2dId}/params.json`);
        if (res.ok) {
          const parsed = await res.json();
          const merged = {
            textureWidth: typeof parsed.textureWidth === 'number' ? parsed.textureWidth : 512,
            height: typeof parsed.height === 'number' ? parsed.height : -80,
            modelScale: typeof parsed.modelScale === 'number' && parsed.modelScale > 0 ? parsed.modelScale : 1.3,
          };
          this.paramsCache.set(l2dId, merged);
          return merged;
        }
      } catch {}
      this.paramsCache.set(l2dId, fallback);
      return fallback;
    }

    async _loadGeneralScenario(scenarioId) {
      if (this.generalScenarioCache.has(scenarioId)) {
        return this.generalScenarioCache.get(scenarioId);
      }
      try {
        const res = await fetch(`/magica/resource/scenario/json/general/${scenarioId}.json`);
        if (res.ok) {
          const json = await res.json();
          this.generalScenarioCache.set(scenarioId, json);
          return json;
        }
      } catch {}
      this.generalScenarioCache.set(scenarioId, null);
      return null;
    }

    async _lookupVoiceScriptEntry(voiceName, l2dId) {
      const m = /^vo_char_(\d{4})_(\d{2})_(\d{2})$/.exec(voiceName);
      if (!m) return null;
      const charaId = m[1];
      const prefix = m[2];
      // Check general/<charaId><prefix>.json first (e.g. 100100.json covers 100101/100102 costumes sharing prefix 00)
      const ids = [];
      const addUnique = (v) => {
        if (v && !ids.includes(v)) ids.push(v);
      };
      addUnique(`${charaId}${prefix}`);
      addUnique(l2dId);
      addUnique(`${charaId}00`);

      for (const sid of ids) {
        const json = await this._loadGeneralScenario(sid);
        const story = json && json.story && typeof json.story === 'object' ? json.story : null;
        if (!story) continue;
        for (const turns of Object.values(story)) {
          if (!Array.isArray(turns)) continue;
          for (const turn of turns) {
            if (!turn || !Array.isArray(turn.chara)) continue;
            for (const c of turn.chara) {
              if (c && c.voice === voiceName) {
                const text =
                  (typeof c.textHome === 'string' && c.textHome) ||
                  (typeof c.textCenter === 'string' && c.textCenter) ||
                  (typeof c.textLeft === 'string' && c.textLeft) ||
                  (typeof c.textRight === 'string' && c.textRight) ||
                  '';
                return {
                  text,
                  face: c.face || '',
                  motion: typeof c.motion === 'number' ? c.motion : null,
                  turns,
                };
              }
            }
          }
        }
      }
      return null;
    }

    async _renderL2d(state, cmdData, code) {
      await this.cubismReadyPromise;
      const params = await this._loadModelParams(state.id);
      const modelScale = params.modelScale || 1.3;
      const heightAdj = typeof params.height === 'number' ? params.height : -80;
      const stageX = state.isPortrait ? 512 + (state.x || 0) : (state.x > 0 ? state.x : 380);
      // Match Android LAppViewCustom bust-to-waist framing in landscape:
      // head sits just below the top Rank bar (~95px) and waist/hips meet the bottom edge (576px).
      const stageY = state.isPortrait
        ? 288 + (state.y || 0) * 0.5
        : (state.y > 0 ? state.y : 288) + 145 - heightAdj * 0.45;
      if (this.cubismCoreAvailable && this.pixiApp && root.PIXI?.live2d?.Live2DModel) {
        const modelUrl = `/magica/resource/image_native/live2d_v4/${state.id}/model.model3.json`;
        try {
          let model = this.pixiModels.get(state.id);
          if (!model) {
            model = await root.PIXI.live2d.Live2DModel.from(modelUrl, { autoInteract: false });
            // Hook `beforeModelUpdate` so breath & lip-sync are written AFTER motion/expression/physics
            // and IMMEDIATELY BEFORE `coreModel.update()` bakes WebGL vertex meshes!
            const internal = model.internalModel;
            if (internal && typeof internal.on === 'function' && !model.__magiaLipSyncHooked) {
              model.__magiaLipSyncHooked = true;
              internal.on('beforeModelUpdate', () => {
                if (this.activePixiModel !== model) return;
                const core = internal.coreModel;
                if (!core) return;
                try {
                  core.setParameterValueById('ParamBreath', this.breathValue);
                } catch {}
                const voicePlaying = this.mediaRuntime ? this.mediaRuntime.isVoicePlaying() : false;
                const openY = Math.max(0, Math.min(1, this.lipOpenY));
                if (voicePlaying || this.lipActive || openY > 0.001) {
                  const lipIds =
                    Array.isArray(internal.lipSyncIds) && internal.lipSyncIds.length > 0
                      ? internal.lipSyncIds
                      : ['ParamMouthOpenY'];
                  const written = new Set();
                  for (const pid of lipIds) {
                    if (!pid || written.has(pid)) continue;
                    written.add(pid);
                    try {
                      core.setParameterValueById(pid, openY);
                    } catch {}
                  }
                  if (!written.has('ParamMouthOpenY')) {
                    try {
                      core.setParameterValueById('ParamMouthOpenY', openY);
                    } catch {}
                  }
                  if (!written.has('ParamDollMouthOpenY')) {
                    try {
                      core.setParameterValueById('ParamDollMouthOpenY', openY);
                    } catch {}
                  }
                }
                this.diagnostics.lipSyncBeforeModelUpdates += 1;
              });
            }
            // 3-model LRU eviction
            this.pixiModels.set(state.id, model);
            while (this.pixiModels.size > 3) {
              const oldestId = this.pixiModels.keys().next().value;
              const oldest = this.pixiModels.get(oldestId);
              this.pixiModels.delete(oldestId);
              if (oldest !== model) {
                this.pixiApp.stage.removeChild(oldest);
                oldest.destroy();
              }
            }
          }
          if (this.activePixiModel && this.activePixiModel !== model) {
            this.activePixiModel.visible = false;
          }
          this.activePixiModel = model;
          if (!model.parent) this.pixiApp.stage.addChild(model);
          model.visible = true;
          model.anchor.set(0.5, 0.5);
          const origH = model.internalModel?.originalHeight || 1024;
          const targetH = state.isPortrait
            ? 560 * (state.scale || 1.0)
            : 576 * 1.18 * modelScale * (state.scale || 1.0);
          const scale = targetH / Math.max(1, origH);
          model.scale.set(scale, scale);
          model.x = stageX;
          model.y = stageY;
          model.rotation = state.isPortrait ? Math.PI / 2 : 0;

          if (cmdData?.face) {
            const expName = String(cmdData.face).replace(/exp\.json/g, 'exp3.json');
            try {
              await model.expression(expName);
            } catch {}
          }
          if (this.stageFallbackPortrait) this.stageFallbackPortrait.classList.add('hidden');
          if (this.stageFallbackSubPortrait) this.stageFallbackSubPortrait.classList.add('hidden');
          if (this.stageL2dCanvas) this.stageL2dCanvas.classList.remove('hidden');
          if (this.stageL2dBadge) this.stageL2dBadge.classList.add('hidden');
          return;
        } catch {
          // Fall through to 2D portrait fallback if model3.json missing
        }
      }

      // 2D Portrait Fallback (clean, zero errors when closed-source Cubism 4 Core is absent)
      if (this.stageL2dCanvas) this.stageL2dCanvas.classList.add('hidden');
      const portraitUrl = await this._resolveFallbackPortraitUrl(state.id);
      if (this.stageFallbackPortrait) {
        this.stageFallbackPortrait.src = portraitUrl;
        this.stageFallbackPortrait.style.left = `${Math.max(40, Math.min(920, stageX))}px`;
        this.stageFallbackPortrait.style.top = `${stageY}px`;
        this.stageFallbackPortrait.classList.toggle('portrait-rotated', Boolean(state.isPortrait));
        this.stageFallbackPortrait.classList.remove('hidden');
      }
      if (state.subId && this.stageFallbackSubPortrait) {
        const subUrl = await this._resolveFallbackPortraitUrl(state.subId);
        this.stageFallbackSubPortrait.src = subUrl;
        this.stageFallbackSubPortrait.style.left = `${Math.max(40, Math.min(920, stageX + (state.subX || -60)))}px`;
        this.stageFallbackSubPortrait.style.top = `${stageY + (state.subY || 0) * 0.5}px`;
        this.stageFallbackSubPortrait.classList.remove('hidden');
      } else if (this.stageFallbackSubPortrait) {
        this.stageFallbackSubPortrait.classList.add('hidden');
      }
      if (this.stageL2dBadge) {
        this.stageL2dBadge.textContent = `Live2D ${state.id}（立绘兼容模式 · 放入 Cubism 4 Core 即启骨骼）`;
        this.stageL2dBadge.classList.remove('hidden');
      }
    }

    async _resolveFallbackPortraitUrl(l2dId) {
      const charaId = String(l2dId || '').slice(0, 4);
      const candidates = [
        `/magica/resource/image_native/card/image/card_${charaId}5_l.png`,
        `/magica/resource/image_native/card/image/card_${charaId}4_l.png`,
        `/magica/resource/image_native/card/image/card_${charaId}3_l.png`,
        `/magica/resource/image_native/card/image/card_${charaId}2_l.png`,
        `/magica/resource/image_native/card/image/card_${charaId}1_l.png`,
        `/magica/resource/image_native/live2d/xxxxxx.png`,
      ];
      for (const url of candidates) {
        try {
          const res = await fetch(url, { method: 'HEAD' });
          if (res.ok) return url;
        } catch {}
      }
      return '/magica/resource/image_native/live2d/xxxxxx.png';
    }

    renderCaption(rawText, opts) {
      if (!this.stageCaptionWrap || !this.stageCaptionText) return;
      const boxW = Math.max(200, Math.min(640, Number(opts.textFieldSizeX) || 550));
      const boxH = Math.max(120, Math.min(360, Number(opts.textFieldSizeY) || 260));
      const fontSize = Math.max(14, Math.min(28, Number(opts.fontSize) || 22));
      const wrapped = wrapChineseText(rawText, boxW - 24, boxH - 18, fontSize);

      this.diagnostics.lastCaption = {
        raw: rawText,
        wrapped: wrapped.text,
        lines: wrapped.lines,
        scale: wrapped.scale,
        boxW,
        boxH,
      };

      const centerX = Math.max(
        boxW / 2 + 16,
        Math.min(1024 - boxW / 2 - 16, (Number(opts.anchorX) || this.live2dX) + (Number(opts.txtAdjustX) || 0))
      );
      const bottomPx = Math.max(18, Math.min(240, 26 + (Number(opts.txtAdjustY) || 0) * 0.25));

      this.stageCaptionWrap.style.width = `${boxW}px`;
      this.stageCaptionWrap.style.maxHeight = `${boxH}px`;
      this.stageCaptionWrap.style.left = `${centerX}px`;
      this.stageCaptionWrap.style.bottom = `${bottomPx}px`;
      this.stageCaptionText.style.fontSize = `${Math.max(13, Math.round(fontSize * wrapped.scale))}px`;
      this.stageCaptionText.textContent = wrapped.text;
      this.stageCaptionWrap.classList.remove('hidden');
    }

    hideCaption() {
      if (this.stageCaptionWrap) this.stageCaptionWrap.classList.add('hidden');
    }

    clearL2d() {
      this._clearTurnTimers();
      this.captionEpoch += 1;
      if (this.captionHideTimer) {
        clearTimeout(this.captionHideTimer);
        this.captionHideTimer = null;
      }
      if (this.lipFallbackTimer) {
        clearTimeout(this.lipFallbackTimer);
        this.lipFallbackTimer = null;
      }
      this.currentL2d = null;
      this.lipActive = false;
      this.lipOpenY = 0;
      this.diagnostics.activeL2dId = null;
      if (this.activePixiModel) {
        this.activePixiModel.visible = false;
        this.activePixiModel = null;
      }
      if (this.stageFallbackPortrait) this.stageFallbackPortrait.classList.add('hidden');
      if (this.stageFallbackSubPortrait) this.stageFallbackSubPortrait.classList.add('hidden');
      if (this.stageL2dBadge) this.stageL2dBadge.classList.add('hidden');
      this.hideCaption();
    }

    // ================= 231/232/233 Gacha & 241/251 Growth Light Scenes (M5.2 Armature + Particles) =================
    _stopOverlaySceneAnim() {
      const anim = this.overlaySceneAnim;
      if (!anim) return;
      anim.stopped = true;
      if (anim.rafId) cancelAnimationFrame(anim.rafId);
      if (anim.timerId) clearInterval(anim.timerId);
      if (anim.renderer) anim.renderer.clearAvatars();
      this.overlaySceneAnim = null;
    }

    _mountOverlaySceneArmature(relPath, preferredClips) {
      this._stopOverlaySceneAnim();
      if (!this.stageOverlayScene || typeof root.BattleArmatureRenderer !== 'function' || !root.MagiaArmatureCore) {
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.className = 'overlay-scene-armature-canvas';
      canvas.width = 1024;
      canvas.height = 576;
      this.stageOverlayScene.insertBefore(canvas, this.stageOverlayScene.firstChild);

      const renderer = new root.BattleArmatureRenderer({
        canvas,
        showGridPads: false,
        defaultCamX: 0,
        defaultCamY: 0,
      });

      const anim = {
        stopped: false,
        canvas,
        renderer,
        emitters: [],
        rafId: 0,
        timerId: 0,
        lastMs: performance.now(),
      };
      this.overlaySceneAnim = anim;

      void (async () => {
        const asset = await renderer.loadSceneAsset(relPath);
        if (anim.stopped || !asset || !asset.armature) return;

        // Pick best available movement clip
        let chosenClip = null;
        for (const cand of preferredClips || []) {
          if (asset.armature.movements.has(cand)) {
            chosenClip = cand;
            break;
          }
        }
        if (!chosenClip) {
          const first = asset.armature.movements.keys().next().value;
          chosenClip = first || null;
        }
        if (chosenClip) {
          renderer.playSkillOverlay(asset, chosenClip, {
            x: 0,
            y: 0,
            scale: 1.0,
            loop: true,
            zOrder: 50,
          });
        }

        // Load companion Cocos2d glitter/star particle plists when present
        const particleDefs = asset.particles && typeof asset.particles === 'object' ? Object.values(asset.particles) : [];
        for (const pDef of particleDefs.slice(0, 6)) {
          if (!pDef || !pDef.config) continue;
          const texSrc = pDef.textureDataUrl || pDef.textureUrl;
          if (!texSrc) continue;
          const img = await new Promise((resolve) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = () => resolve(null);
            im.src = texSrc;
          });
          if (anim.stopped || !img) continue;
          const em = new CocosParticleEmitter(pDef.config, img);
          em.syncActive(true, performance.now());
          anim.emitters.push(em);
        }

        if (anim.stopped) return;
        this.diagnostics.overlayArmatureLoadedCount += 1;
        this.diagnostics.lastOverlayArmaturePath = asset.sourcePath || relPath;

        const tick = (nowMs) => {
          if (anim.stopped) return;
          const dt = Math.min(0.08, Math.max(0.001, (nowMs - anim.lastMs) / 1000));
          anim.lastMs = nowMs;
          renderer.update(dt);
          renderer.render();
          const ctx = canvas.getContext('2d');
          if (ctx && anim.emitters.length > 0) {
            ctx.save();
            ctx.translate(512, 288);
            for (const em of anim.emitters) {
              em.updateAndDraw(ctx, 0, 0, nowMs);
            }
            ctx.restore();
          }
        };

        const loop = (now) => {
          if (anim.stopped) return;
          tick(now);
          anim.rafId = requestAnimationFrame(loop);
        };
        anim.rafId = requestAnimationFrame(loop);
        anim.timerId = setInterval(() => {
          if (anim.stopped) return;
          const now = performance.now();
          if (now - anim.lastMs >= 32) tick(now);
        }, 40);
      })();
    }

    pushGacha(code, payload, onFinish) {
      this.popOverlayScene();
      const rootObj = payload && typeof payload === 'object' ? payload : {};
      const unwrapped = rootObj.gacha && typeof rootObj.gacha === 'object' ? rootObj.gacha : rootObj;
      const anim = unwrapped.gachaAnimation && typeof unwrapped.gachaAnimation === 'object' ? unwrapped.gachaAnimation : unwrapped;
      const items = Array.isArray(anim.gachaResultList) ? anim.gachaResultList : [];

      const finish = () => {
        this.popOverlayScene();
        this.diagnostics.gachaFinishes += 1;
        if (typeof onFinish === 'function') onFinish();
      };

      this.activeScene = { type: 'gacha', code, finish };
      if (!this.stageOverlayScene) {
        finish();
        return;
      }

      const title = code === 232 ? '礼物箱获得演出' : '扭蛋召唤演出';
      const cardsHtml = items
        .slice(0, 10)
        .map((it, idx) => {
          const rank = /RANK_(\d+)/.exec(String(it.rarity || ''))?.[1] || '1';
          const stars = '★'.repeat(Math.min(5, Number(rank) || 1));
          const label = it.type === 'CARD' ? `魔法少女 #${it.cardId || it.charaId || ''}` : `记忆 #${it.pieceId || ''}`;
          return `<div class="light-card rank-${rank}" style="animation-delay:${idx * 55}ms">
            <div class="light-stars">${stars}</div>
            <div class="light-label">${label}</div>
            ${it.isNew ? '<span class="light-new">NEW</span>' : ''}
          </div>`;
        })
        .join('');

      this.stageOverlayScene.innerHTML = `
        <div class="light-scene-card" style="position:relative;z-index:2;">
          <div class="light-scene-head">
            <span>${title} (${items.length} 项)</span>
            <button id="lightSceneSkipBtn" type="button">跳过进入结算 ▸</button>
          </div>
          <div class="light-card-grid">${cardsHtml || '<div class="light-label">准备跳转结算页…</div>'}</div>
          <div class="light-scene-foot">点击任意位置或右上角按钮进入结果页</div>
        </div>
      `;
      this.stageOverlayScene.classList.remove('hidden');
      this._mountOverlaySceneArmature('resource/image_native/scene/gacha_v2/Gacha.ExportJson.gz', [
        'GachaIN',
        'Gacha',
        'GachaINLoop',
      ]);
      const skipBtn = this.stageOverlayScene.querySelector('#lightSceneSkipBtn');
      if (skipBtn) skipBtn.addEventListener('click', (e) => { e.stopPropagation(); finish(); });
      this.stageOverlayScene.onclick = finish;
    }

    popGacha() {
      if (this.activeScene && this.activeScene.type === 'gacha') {
        this.popOverlayScene();
      }
    }

    pushGrowthScene(code, payload, onFinish) {
      this.popOverlayScene();
      const finish = () => {
        this.popOverlayScene();
        this.diagnostics.growthFinishes += 1;
        if (typeof onFinish === 'function') onFinish();
      };
      this.activeScene = { type: 'growth', code, finish };
      if (!this.stageOverlayScene) {
        finish();
        return;
      }

      let title = '养成强化演出';
      let summary = '';
      let sceneArmaturePath = null;
      let sceneClips = ['main'];
      if (code === 241) {
        const inner = payload?.evolution || payload || {};
        title = '魔法少女觉醒';
        summary = `${inner.result?.name || '魔法少女'} ★${inner.current?.rarity || '?'} → ★${inner.result?.rarity || '?'}`;
        sceneArmaturePath = 'package/evolution/web_ef_reality_up.ExportJson';
        sceneClips = ['main', 'star'];
      } else if (code === 251) {
        const inner = payload?.memoria || payload || {};
        const st = inner.status || {};
        const cur = st.current || {};
        const res = st.result || {};
        const isLb = cur.limitLevel !== res.limitLevel;
        const successType = Number(inner.successType || 1);
        const seNum = successType === 3 ? 1106 : successType === 2 ? 1105 : 1104;
        if (this.mediaRuntime) void this.mediaRuntime.playSe(seNum);
        title = isLb ? '记忆结晶限界突破' : '记忆结晶强化';
        summary = `Lv.${cur.level || 1} → Lv.${res.level || 1}（突破 ${cur.lbCount || 0} → ${res.lbCount || 0}）`;
        sceneArmaturePath = 'package/memoria/web_ef_memoria.ExportJson';
        sceneClips = ['main'];
      }

      this.stageOverlayScene.innerHTML = `
        <div class="light-scene-card" style="position:relative;z-index:2;">
          <div class="light-scene-head">
            <span>${title}</span>
            <button id="lightSceneSkipBtn" type="button">跳过 ▸</button>
          </div>
          <div class="light-growth-body">${summary}</div>
          <div class="light-scene-foot">点击屏幕完成演出</div>
        </div>
      `;
      this.stageOverlayScene.classList.remove('hidden');
      if (sceneArmaturePath) {
        this._mountOverlaySceneArmature(sceneArmaturePath, sceneClips);
      }
      const skipBtn = this.stageOverlayScene.querySelector('#lightSceneSkipBtn');
      if (skipBtn) skipBtn.addEventListener('click', (e) => { e.stopPropagation(); finish(); });
      this.stageOverlayScene.onclick = finish;
    }

    popOverlayScene() {
      this._stopOverlaySceneAnim();
      this.activeScene = null;
      if (this.stageOverlayScene) {
        this.stageOverlayScene.onclick = null;
        this.stageOverlayScene.innerHTML = '';
        this.stageOverlayScene.classList.add('hidden');
      }
    }

    // ================= 430–491 / 600–631 Display Overlays (M5.2 SD Mini Preview) =================
    _ensureDisplaySdRenderer() {
      if (!this.stageDisplayFx || typeof root.BattleArmatureRenderer !== 'function' || !root.MagiaArmatureCore) {
        return null;
      }
      const st = this.displaySdState;
      if (!st.canvas) {
        const canvas = document.createElement('canvas');
        canvas.className = 'stage-display-sd-canvas';
        canvas.width = 1024;
        canvas.height = 576;
        this.stageDisplayFx.innerHTML = '';
        this.stageDisplayFx.appendChild(canvas);
        st.canvas = canvas;
        st.renderer = new root.BattleArmatureRenderer({
          canvas,
          showGridPads: false,
          defaultCamX: 0,
          defaultCamY: 0,
        });
      }
      return st.renderer;
    }

    _startDisplaySdLoop() {
      const st = this.displaySdState;
      if (!st.renderer) return;
      st.active = true;
      this.diagnostics.displayMiniActive = true;
      if (this.stageDisplayFx) this.stageDisplayFx.classList.remove('hidden');
      if (st.rafId || st.timerId) return;
      st.lastMs = performance.now();

      const tick = (nowMs) => {
        if (!st.active || !st.renderer) return;
        const dt = Math.min(0.08, Math.max(0.001, (nowMs - st.lastMs) / 1000));
        st.lastMs = nowMs;
        st.renderer.update(dt);
        st.renderer.render();
        st.framesRendered = st.renderer.framesRendered;
        this.diagnostics.displayMiniFramesRendered = st.framesRendered;
      };
      const loop = (now) => {
        if (!st.active) {
          st.rafId = 0;
          return;
        }
        tick(now);
        st.rafId = requestAnimationFrame(loop);
      };
      st.rafId = requestAnimationFrame(loop);
      st.timerId = setInterval(() => {
        if (!st.active) {
          clearInterval(st.timerId);
          st.timerId = 0;
          return;
        }
        const now = performance.now();
        if (now - st.lastMs >= 32) tick(now);
      }, 40);
    }

    _stopWeeklyQuestOrbit() {
      if (!this.stageDisplayFx) return;
      const existing = this.stageDisplayFx.querySelector('.stage-weekly-orbit');
      if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }
      if (!this.displaySdState.active && !this.stageDisplayFx.querySelector('.stage-weekly-orbit')) {
        this.stageDisplayFx.classList.add('hidden');
      }
    }

    _mountWeeklyQuestOrbit(rawItems) {
      if (!this.stageDisplayFx) return;
      this._stopWeeklyQuestOrbit();
      const paths = (Array.isArray(rawItems) ? rawItems : [])
        .map((p) => String(p || '').trim().replace(/^\/+/, ''))
        .filter((p) => /\.(png|jpg|jpeg|webp)$/i.test(p))
        .slice(0, 8);
      if (paths.length === 0) return;

      const wrap = document.createElement('div');
      wrap.className = 'stage-weekly-orbit';
      const ring = document.createElement('div');
      ring.className = 'stage-weekly-orbit-ring';
      const count = paths.length;
      const radiusX = 76;
      const radiusY = 66;
      paths.forEach((rel, idx) => {
        const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(angle) * radiusX;
        const y = Math.sin(angle) * radiusY;
        const item = document.createElement('div');
        item.className = 'stage-weekly-orbit-item';
        item.style.left = `${(110 + x).toFixed(1)}px`;
        item.style.top = `${(110 + y).toFixed(1)}px`;
        item.style.animationDelay = `${(idx * -0.45).toFixed(2)}s`;
        const img = document.createElement('img');
        img.src = `/magica/${rel}`;
        img.alt = '';
        img.onerror = () => {
          item.style.display = 'none';
        };
        item.appendChild(img);
        ring.appendChild(item);
      });
      wrap.appendChild(ring);
      this.stageDisplayFx.appendChild(wrap);
      this.stageDisplayFx.classList.remove('hidden');
    }

    _stopDisplaySdPreview() {
      const st = this.displaySdState;
      st.seq += 1;
      st.active = false;
      st.loadedCount = 0;
      if (st.rafId) {
        cancelAnimationFrame(st.rafId);
        st.rafId = 0;
      }
      if (st.timerId) {
        clearInterval(st.timerId);
        st.timerId = 0;
      }
      if (st.renderer) {
        st.renderer.clearAvatars();
        const ctx = st.canvas && st.canvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, 1024, 576);
      }
      this.diagnostics.displayMiniActive = false;
      this.diagnostics.displayMiniLoadedCount = 0;
      if (this.stageDisplayFx && !this.stageDisplayFx.querySelector('.stage-weekly-orbit')) {
        this.stageDisplayFx.classList.add('hidden');
      }
    }

    _extractMiniIdCandidates(item) {
      const out = [];
      const push = (v) => {
        const s = String(v || '').replace(/\D/g, '');
        if (s && s !== '0' && !out.includes(s)) out.push(s);
      };
      if (!item || typeof item !== 'object') return out;
      push(item.id);
      push(item.miniId);
      push(item.miniCharaNo);
      push(item.miniCharId);
      if (item.charaId) push(Number(item.charaId) * 100);
      if (item.charId) push(Number(item.charId) * 100);
      if (item.cardId && Number(item.cardId) >= 10000) push(Math.floor(Number(item.cardId) / 10) * 100);
      push(item.cardId);
      return out;
    }

    _playAnimeQueueOnAvatar(renderer, avatarId, animeList) {
      const list = Array.isArray(animeList) && animeList.length > 0 ? animeList.map((s) => String(s || 'wait')) : ['wait'];
      const playStep = (idx) => {
        const clip = list[idx] || 'wait';
        const isLast = idx >= list.length - 1;
        renderer.playClip(avatarId, clip, {
          loop: isLast,
          onComplete: isLast ? null : () => playStep(idx + 1),
        });
      };
      playStep(0);
    }

    async _mountDisplayMiniItems(items, opts) {
      const renderer = this._ensureDisplaySdRenderer();
      if (!renderer || !root.MagiaArmatureCore) return;
      const st = this.displaySdState;
      const seq = ++st.seq;
      renderer.clearAvatars();
      st.loadedCount = 0;

      const invertY = Boolean(opts && opts.invertY);
      const defaultSide = (opts && opts.side) || 'player';
      const useFormationGrid = Boolean(opts && opts.useFormationGrid);

      const tasks = items.map(async (item, idx) => {
        const cands = this._extractMiniIdCandidates(item);
        const side = item.isReverse || defaultSide === 'enemy' ? 'l' : 'r';
        let asset = null;
        for (const c of cands) {
          asset = await renderer.loadMiniAsset(c, side);
          if (asset) break;
        }
        if (seq !== st.seq || !asset) return;

        let worldX = 0;
        let worldY = -40;
        if (useFormationGrid && !Number.isFinite(Number(item.x))) {
          const pos = Number(item.pos || item.place || item.position || idx + 1) || 5;
          const gp = root.MagiaArmatureCore.getGridWorldPos(defaultSide === 'enemy' ? 'enemy' : 'player', pos);
          worldX = gp.worldX;
          worldY = gp.worldY;
        } else {
          const rawX = Number.isFinite(Number(item.x)) ? Number(item.x) : 512;
          const rawY = Number.isFinite(Number(item.y)) ? Number(item.y) : 288;
          const cocosY = invertY ? 576 - rawY : rawY;
          worldX = rawX - 512;
          worldY = cocosY - 288;
        }

        const scale = Number.isFinite(Number(item.scale)) && Number(item.scale) > 0
          ? Number(item.scale) * 0.62
          : root.MagiaArmatureCore.FIELD_UNIT_SCALE;

        const avId = `display_${idx}`;
        const av = renderer.mountAvatar(avId, asset, {
          uniqueId: idx + 1,
          side: defaultSide === 'enemy' ? 'enemy' : 'player',
          pos: Number(item.pos || item.place || 5),
          posList: [Number(item.pos || item.place || 5)],
          initialClip: 'wait',
        });
        av.homeWorldX = worldX;
        av.homeWorldY = worldY;
        av.worldX = worldX;
        av.worldY = worldY;
        av.baseScale = scale;
        av.instance.x = worldX;
        av.instance.y = worldY;
        av.instance.scale = scale;

        const animeList = Array.isArray(item.animeList)
          ? item.animeList
          : item.motion
            ? [item.motion]
            : ['wait'];
        this._playAnimeQueueOnAvatar(renderer, avId, animeList);
        st.loadedCount += 1;
      });

      await Promise.all(tasks);
      if (seq !== st.seq) return;
      this.diagnostics.displayMiniLoadedCount = st.loadedCount;
      if (st.loadedCount > 0) {
        this._startDisplaySdLoop();
        renderer.render();
        st.framesRendered = renderer.framesRendered;
        this.diagnostics.displayMiniFramesRendered = st.framesRendered;
      }
    }

    _extractFormationItems(payloadObj) {
      if (!payloadObj) return [];
      if (Array.isArray(payloadObj)) return payloadObj;
      if (Array.isArray(payloadObj.charaList)) return payloadObj.charaList;
      if (Array.isArray(payloadObj.unitList)) return payloadObj.unitList;
      if (Array.isArray(payloadObj.formationList)) return payloadObj.formationList;
      if (Array.isArray(payloadObj.miniList)) return payloadObj.miniList;
      if (Array.isArray(payloadObj.list)) return payloadObj.list;
      if (Array.isArray(payloadObj.idList)) {
        return payloadObj.idList.map((id, i) => ({
          id,
          pos: Array.isArray(payloadObj.placeList) ? payloadObj.placeList[i] : i + 1,
        }));
      }
      if (payloadObj.id || payloadObj.miniCharaNo || payloadObj.charaId || payloadObj.cardId) {
        return [payloadObj];
      }
      return [];
    }

    handleDisplayCommand(code, payloadRaw, payloadObj, callbacks) {
      if (code === 430) {
        if (!payloadObj) {
          this.miniCharMotion = String(payloadRaw || 'wait');
          if (this.displaySdState.active && this.displaySdState.renderer) {
            for (const av of this.displaySdState.renderer.avatars.values()) {
              this.displaySdState.renderer.playClip(av.id, this.miniCharMotion, { loop: this.miniCharMotion === 'wait' });
            }
          }
          return;
        }
        void this._mountDisplayMiniItems([payloadObj], { invertY: true, side: 'player' });
        const fadeMs = Math.max(0, Number(payloadObj.fade || 0) * 1000);
        if (fadeMs === 0) callbacks?.emitNoArg('nativeCallback', 0);
        else setTimeout(() => callbacks?.emitNoArg('nativeCallback', 0), Math.min(fadeMs, 400));
        return;
      }
      if (code === 611) {
        this._stopWeeklyQuestOrbit();
        return;
      }
      if (code === 431 || code === 433 || code === 601 || code === 621) {
        // Cascading stop & clean loop teardown (zero leaks)
        this.miniCharMotion = 'wait';
        if (code === 431 && this.mediaRuntime) this.mediaRuntime.stopSurround();
        this._stopDisplaySdPreview();
        return;
      }
      if (code === 432) {
        const items = this._extractFormationItems(payloadObj);
        if (items.length > 0) {
          void this._mountDisplayMiniItems(items, { invertY: false, side: 'player' });
        }
        callbacks?.emitNoArg('nativeCallback', 10);
        return;
      }
      if (code === 610) {
        // DISPLAY_PLAY_WEEKLY_QUEST_TOP: 6 floating rotating drop icons on EventQuest left pane
        this._mountWeeklyQuestOrbit(payloadObj);
        return;
      }
      if (code === 600 || code === 620) {
        // 600 = DISPLAY_PLAY_FORMATION (player), 620 = DISPLAY_PLAY_FORMATION_ENEMY (enemy)
        const items = this._extractFormationItems(payloadObj);
        if (items.length > 0) {
          void this._mountDisplayMiniItems(items, {
            invertY: false,
            side: code === 620 ? 'enemy' : 'player',
            useFormationGrid: true,
          });
        }
        return;
      }
      if (code === 450) {
        this.miniCharMotion = 'stance_on';
        if (this.displaySdState.active && this.displaySdState.renderer) {
          for (const av of this.displaySdState.renderer.avatars.values()) {
            this.displaySdState.renderer.playClip(av.id, 'stance_on', { loop: true });
          }
        }
        if (this.mediaRuntime) {
          void this.mediaRuntime.playSe(1102);
          void this.mediaRuntime.playSurround('1103_chara_lvup_Loop', true);
        }
        return;
      }
      if (code === 451) {
        this.miniCharMotion = 'reaction';
        if (this.displaySdState.active && this.displaySdState.renderer) {
          for (const av of this.displaySdState.renderer.avatars.values()) {
            this.displaySdState.renderer.playClip(av.id, 'reaction', { loop: false });
          }
        }
        return;
      }
      if (code === 452) {
        this.miniCharMotion = 'wait';
        if (this.mediaRuntime) this.mediaRuntime.stopSurround();
        return;
      }
      if (code === 460) {
        this.miniCharMotion = 'stance_on';
        const cbName = payloadObj && typeof payloadObj.callback === 'string' && payloadObj.callback ? payloadObj.callback : '';
        setTimeout(() => {
          this.miniCharMotion = 'wait';
          if (cbName) callbacks?.emitNoArg(cbName, 0);
        }, 120);
        return;
      }
      if (code === 465 || code === 466 || code === 467) {
        this.miniCharMotion = 'reaction';
        setTimeout(() => {
          this.miniCharMotion = 'wait';
        }, 200);
        return;
      }
      if (code === 630) {
        setTimeout(() => callbacks?.emitNoArg('nativeCallback', 0), 80);
      }
    }

    getDiagnostics() {
      return {
        ...this.diagnostics,
        miniCharMotion: this.miniCharMotion,
        live2dX: this.live2dX,
        topIntroActive: Boolean(this.topDirector && this.topDirector.introRunning),
        displayMiniActive: this.displaySdState.active,
        displayMiniLoadedCount: this.displaySdState.loadedCount,
        displayMiniFramesRendered: this.displaySdState.framesRendered,
      };
    }
  }

  function findFirstDialogueText(node) {
    if (!node || typeof node !== 'object') return '';
    if (typeof node.textLeft === 'string' && node.textLeft) return node.textLeft;
    if (typeof node.textRight === 'string' && node.textRight) return node.textRight;
    if (typeof node.textCenter === 'string' && node.textCenter) return node.textCenter;
    if (typeof node.textHome === 'string' && node.textHome) return node.textHome;
    if (Array.isArray(node)) {
      for (const item of node) {
        const hit = findFirstDialogueText(item);
        if (hit) return hit;
      }
    } else {
      for (const val of Object.values(node)) {
        const hit = findFirstDialogueText(val);
        if (hit) return hit;
      }
    }
    return '';
  }

  root.CocosParticleEmitter = CocosParticleEmitter;
  root.DesktopStageRuntime = DesktopStageRuntime;
  root.MagiaArchiveCaptionWrap = wrapChineseText;
})(window);
