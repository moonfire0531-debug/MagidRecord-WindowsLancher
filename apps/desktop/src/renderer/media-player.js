/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Desktop Media Runtime (Renderer side):
 * - 3 physical WebAudio buses (bgmBus, seBus [shared SE/Jingle/Surround], voiceBus with pre-gain AnalyserNode)
 * - Exact T3 semantics:
 *   * 100 startBgm: dedup same track, sample-accurate loopStart/loopEnd, 1500ms linear crossfade
 *   * 101 stopBgm: 500ms linear fadeout + clears lastBgmName
 *   * 102 resumeBgm / 103 pauseBgm / 104 setBgmVol / 105 getBgmVol
 *   * 110 startSe (287 SeNumberTable) / 111 stopSe / 114/115
 *   * 120 startVoice (8-polyphonic, same-name dedup, missing->sync nativeCallback(), natural end->nativeCallback())
 *   * 121 stopVoice (manual stop NEVER fires nativeCallback())
 *   * 130 startSur / 131 stopSur -> routes to jingle/ on seBus
 *   * Voice RMS AnalyserNode is placed BEFORE voiceGain so RMS amplitude is decoupled from voice volume!
 * - Non-battle Movie Player (351 / 352 / 353 / 361):
 *   * Volume tracks bgmVolume, 16:9 / 4:3 aspect fit, multipart `<stem>_1.usm..` with canvas freeze-frame
 *   * CuePoint loop + touch-to-advance prompt, strict skip condition `!skipping && ready && (enableSkip || hasCuePoint)`
 *   * Exit order strictly hides/clears movie overlay FIRST, then triggers 0-arg nativeCallback()
 */
(function (root) {
  'use strict';

  const BGM_CROSSFADE_SEC = 1.5;
  const BGM_STOP_FADE_SEC = 0.5;
  const VOICE_MAX_CONCURRENT = 8;

  class DesktopMediaRuntime {
    constructor(options) {
      this.movieOverlay = options.movieOverlay;
      this.movieVideo = options.movieVideo;
      this.movieFreezeCanvas = options.movieFreezeCanvas;
      this.movieTouchPrompt = options.movieTouchPrompt;
      this.getDownloadConfig = options.getDownloadConfig;
      this.getSoundConfig = options.getSoundConfig;
      this.setSoundConfig = options.setSoundConfig;

      const saved = this.getSoundConfig ? this.getSoundConfig() : { bgm: 0.8, se: 0.8, voice: 1.0 };
      this.volumes = {
        bgm: clamp01(saved.bgm, 0.8),
        se: clamp01(saved.se, 0.8),
        voice: clamp01(saved.voice, 1.0),
      };

      this.ctx = null;
      this.bgmBus = null;
      this.seBus = null;
      this.voiceAnalyser = null;
      this.voiceGain = null;
      this.rmsBuffer = new Float32Array(1024);

      this.decodedBufferCache = new Map(); // url -> AudioBuffer
      this.lastBgmName = '';
      this.bgmSeq = 0;
      this.bgmDuckingActive = false;
      this.bgmDuckMultiplier = 1.0;
      this.activeBgm = null; // { name, source, fadeGain, paused, loop, offsetSec, startedAtCtx }
      this.activeSeSources = new Set();
      this.activeJingleSources = new Set();
      this.activeSurroundSources = new Set();
      this.activeVoices = new Map(); // voiceName -> { source, callbacks: [], stoppedManually }
      this.voiceStopEpoch = 0;

      // Movie state machine
      this.movieSeq = 0;
      this.movieState = {
        active: false,
        state: 0, // 0=IDLE, 1=PREPARING, 3=PLAYING
        enableSkip: true,
        hasCuePoint: false,
        isSkipping: false,
        queue: [],
        onFinish: null,
      };

      this.diagnostics = {
        lastBgm: null,
        lastSe: null,
        lastVoice: null,
        lastMovie: null,
        bgmPlays: 0,
        voicePlays: 0,
        moviePlays: 0,
      };

      this._bindLifecycle();
      this._bindMovieUi();
    }

    _ensureAudioContext() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return this.ctx;
      }
      const AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // 3 physical CRI-equivalent buses (pure linear gain, no dB conversion)
      this.bgmBus = ctx.createGain();
      this.bgmBus.gain.value = this.volumes.bgm * this.bgmDuckMultiplier;
      this.bgmBus.connect(ctx.destination);

      this.seBus = ctx.createGain();
      this.seBus.gain.value = this.volumes.se;
      this.seBus.connect(ctx.destination);

      // Voice AnalyserNode placed BEFORE voiceGain -> naturally implements getRms() / voiceVol decoupling!
      this.voiceAnalyser = ctx.createAnalyser();
      this.voiceAnalyser.fftSize = 1024;
      this.voiceGain = ctx.createGain();
      this.voiceGain.gain.value = this.volumes.voice;
      this.voiceAnalyser.connect(this.voiceGain);
      this.voiceGain.connect(ctx.destination);

      return ctx;
    }

    _bindLifecycle() {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) {
          this.ctx.suspend().catch(() => {});
        } else {
          this.ctx.resume().catch(() => {});
        }
      });
      // Unlock AudioContext on first user gesture
      const unlock = () => {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
    }

    _bindMovieUi() {
      if (!this.movieOverlay) return;
      this.movieOverlay.addEventListener('pointerup', (e) => {
        if (e) e.stopPropagation();
        this._handleMovieTap();
      });
      if (this.movieVideo) {
        this.movieVideo.addEventListener('playing', () => {
          if (!this.movieState.active) return;
          this.movieState.state = 3;
          if (this.movieFreezeCanvas) this.movieFreezeCanvas.classList.add('hidden');
          if (this.movieTouchPrompt) {
            this.movieTouchPrompt.classList.toggle('hidden', !this.movieState.hasCuePoint);
          }
        });
        this.movieVideo.addEventListener('ended', () => {
          if (!this.movieState.active) return;
          if (this.movieState.hasCuePoint && !this.movieState.isSkipping) {
            this.movieVideo.currentTime = 0;
            this.movieVideo.play().catch(() => {});
            return;
          }
          this._captureFreezeFrame();
          void this._playNextMoviePart();
        });
        this.movieVideo.addEventListener('error', () => {
          if (!this.movieState.active) return;
          void this._playNextMoviePart();
        });
      }
    }

    async _fetchDecodedAudio(track, key) {
      const url = `/_media/audio/resolve?track=${encodeURIComponent(track)}&key=${encodeURIComponent(key)}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return null;
      const info = await res.json();
      if (!info || !info.ok || !info.url) return null;
      return info;
    }

    async _loadAudioBuffer(fileUrl) {
      const ctx = this._ensureAudioContext();
      if (!ctx) return null;
      if (this.decodedBufferCache.has(fileUrl)) {
        return this.decodedBufferCache.get(fileUrl);
      }
      const res = await fetch(fileUrl);
      if (!res.ok) return null;
      const arrayBuf = await res.arrayBuffer();
      const audioBuf = await ctx.decodeAudioData(arrayBuf);
      if (this.decodedBufferCache.size > 64) {
        const firstKey = this.decodedBufferCache.keys().next().value;
        this.decodedBufferCache.delete(firstKey);
      }
      this.decodedBufferCache.set(fileUrl, audioBuf);
      return audioBuf;
    }

    // ================= Audio Commands (100..131) =================

    async playBgm(name, isForce = false) {
      const key = String(name || '').trim();
      if (!key) return;
      // Exact T3 rule: dedup when !isForce and same as mLastPlayBgmName
      if (!isForce && key === this.lastBgmName && this.activeBgm) {
        return;
      }
      const seq = ++this.bgmSeq;
      this.lastBgmName = key;
      const info = await this._fetchDecodedAudio('bgm', key).catch(() => null);
      if (seq !== this.bgmSeq) return;
      if (!info) return;

      this.diagnostics.lastBgm = {
        key,
        sampleRate: info.sampleRate,
        loop: info.loop,
        fromCache: info.fromCache,
      };
      this.diagnostics.bgmPlays += 1;

      const ctx = this._ensureAudioContext();
      if (!ctx) return;
      const buf = await this._loadAudioBuffer(info.url).catch(() => null);
      if (seq !== this.bgmSeq || !buf) return;

      const now = ctx.currentTime;
      const hadPrev = Boolean(this.activeBgm);
      if (this.activeBgm) {
        const old = this.activeBgm;
        this.activeBgm = null;
        try {
          old.fadeGain.gain.cancelScheduledValues(now);
          old.fadeGain.gain.setValueAtTime(old.fadeGain.gain.value, now);
          old.fadeGain.gain.linearRampToValueAtTime(0, now + BGM_CROSSFADE_SEC);
          old.source.stop(now + BGM_CROSSFADE_SEC + 0.05);
        } catch {}
      }

      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.loop = true;
      if (info.loop && info.loop.enabled && info.loop.endSeconds > info.loop.startSeconds) {
        source.loopStart = info.loop.startSeconds;
        source.loopEnd = Math.min(buf.duration, info.loop.endSeconds);
      }
      const fadeGain = ctx.createGain();
      if (hadPrev) {
        fadeGain.gain.setValueAtTime(0.0001, now);
        fadeGain.gain.linearRampToValueAtTime(1.0, now + BGM_CROSSFADE_SEC);
      } else {
        fadeGain.gain.setValueAtTime(1.0, now);
      }
      source.connect(fadeGain);
      fadeGain.connect(this.bgmBus);
      source.start(now, 0);

      this.activeBgm = {
        name: key,
        buffer: buf,
        loop: info.loop,
        source,
        fadeGain,
        paused: false,
        offsetSec: 0,
        startedAtCtx: now,
      };
    }

    stopBgm(fadeMs = BGM_STOP_FADE_SEC * 1000) {
      this.bgmSeq += 1;
      // T3 rule: bgmStop clears mLastPlayBgmName so replaying the same track is never blocked
      this.lastBgmName = '';
      if (!this.activeBgm || !this.ctx) {
        this.activeBgm = null;
        return;
      }
      const old = this.activeBgm;
      this.activeBgm = null;
      const now = this.ctx.currentTime;
      const dur = Math.max(0.02, fadeMs / 1000);
      try {
        old.fadeGain.gain.cancelScheduledValues(now);
        old.fadeGain.gain.setValueAtTime(old.fadeGain.gain.value, now);
        old.fadeGain.gain.linearRampToValueAtTime(0, now + dur);
        old.source.stop(now + dur + 0.05);
      } catch {}
    }

    pauseBgm() {
      if (!this.activeBgm || this.activeBgm.paused || !this.ctx) return;
      const elapsed = Math.max(0, this.ctx.currentTime - this.activeBgm.startedAtCtx);
      const dur = this.activeBgm.buffer.duration || 1;
      this.activeBgm.offsetSec = (this.activeBgm.offsetSec + elapsed) % dur;
      this.activeBgm.paused = true;
      try {
        this.activeBgm.source.stop();
      } catch {}
    }

    resumeBgm() {
      if (!this.activeBgm || !this.activeBgm.paused || !this.ctx) return;
      const ctx = this._ensureAudioContext();
      if (!ctx) return;
      const cur = this.activeBgm;
      const source = ctx.createBufferSource();
      source.buffer = cur.buffer;
      source.loop = true;
      if (cur.loop && cur.loop.enabled && cur.loop.endSeconds > cur.loop.startSeconds) {
        source.loopStart = cur.loop.startSeconds;
        source.loopEnd = Math.min(cur.buffer.duration, cur.loop.endSeconds);
      }
      source.connect(cur.fadeGain);
      const now = ctx.currentTime;
      source.start(now, cur.offsetSec);
      cur.source = source;
      cur.startedAtCtx = now;
      cur.paused = false;
    }

    async playSe(seInput) {
      const key = String(seInput || '').trim();
      if (!key) return;
      const info = await this._fetchDecodedAudio('se', key).catch(() => null);
      if (!info) return;
      this.diagnostics.lastSe = key;
      const ctx = this._ensureAudioContext();
      if (!ctx) return;
      const buf = await this._loadAudioBuffer(info.url).catch(() => null);
      if (!buf) return;
      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.connect(this.seBus);
      this.activeSeSources.add(source);
      source.onended = () => this.activeSeSources.delete(source);
      source.start();
    }

    stopSe() {
      for (const s of this.activeSeSources) {
        try {
          s.stop();
        } catch {}
      }
      this.activeSeSources.clear();
    }

    async playJingle(name) {
      // T3 critical rule: 130 startSur routes to resource/sound_native/jingle/ on seBus!
      const key = String(name || '').trim();
      if (!key) return;
      const info = await this._fetchDecodedAudio('jingle', key).catch(() => null);
      if (!info) return;
      const ctx = this._ensureAudioContext();
      if (!ctx) return;
      const buf = await this._loadAudioBuffer(info.url).catch(() => null);
      if (!buf) return;
      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.connect(this.seBus);
      this.activeJingleSources.add(source);
      source.onended = () => this.activeJingleSources.delete(source);
      source.start();
    }

    stopJingle() {
      for (const s of this.activeJingleSources) {
        try {
          s.stop();
        } catch {}
      }
      this.activeJingleSources.clear();
    }

    async playSurround(name, loop = true) {
      const key = String(name || '').trim();
      if (!key) return;
      const info = await this._fetchDecodedAudio('surround', key).catch(() => null);
      if (!info) return;
      const ctx = this._ensureAudioContext();
      if (!ctx) return;
      const buf = await this._loadAudioBuffer(info.url).catch(() => null);
      if (!buf) return;
      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.loop = Boolean(loop);
      if (info.loop && info.loop.enabled && info.loop.endSeconds > info.loop.startSeconds) {
        source.loopStart = info.loop.startSeconds;
        source.loopEnd = Math.min(buf.duration, info.loop.endSeconds);
      }
      source.connect(this.seBus);
      this.activeSurroundSources.add(source);
      source.onended = () => this.activeSurroundSources.delete(source);
      source.start();
    }

    stopSurround() {
      for (const s of this.activeSurroundSources) {
        try {
          s.stop();
        } catch {}
      }
      this.activeSurroundSources.clear();
    }

    /**
     * Plays a voice track (used by both `120` and `481`).
     * - Missing file: invokes `onComplete(false)` immediately so WebView never deadlocks.
     * - Natural completion: invokes `onComplete(true)`.
     * - Manual `stopVoice()` (121): silently cancels without invoking `onComplete`.
     */
    async playVoice(voiceName, onComplete) {
      const key = String(voiceName || '').trim();
      if (!key) {
        if (onComplete) onComplete(false);
        return;
      }
      // Same-name dedup per T3 §2.4
      if (this.activeVoices.has(key)) {
        if (onComplete) this.activeVoices.get(key).callbacks.push(onComplete);
        return;
      }

      const myVoiceEpoch = this.voiceStopEpoch;
      const info = await this._fetchDecodedAudio('voice', key).catch(() => null);
      if (this.voiceStopEpoch !== myVoiceEpoch) return;
      if (!info) {
        if (onComplete) onComplete(false);
        return;
      }
      this.diagnostics.lastVoice = { key, durationSeconds: info.durationSeconds };
      this.diagnostics.voicePlays += 1;

      const ctx = this._ensureAudioContext();
      if (!ctx) {
        if (onComplete) onComplete(false);
        return;
      }
      const buf = await this._loadAudioBuffer(info.url).catch(() => null);
      if (this.voiceStopEpoch !== myVoiceEpoch) return;
      if (!buf) {
        if (onComplete) onComplete(false);
        return;
      }
      if (this.activeVoices.has(key)) {
        if (onComplete) this.activeVoices.get(key).callbacks.push(onComplete);
        return;
      }

      // Enforce 8-voice concurrency cap
      if (this.activeVoices.size >= VOICE_MAX_CONCURRENT) {
        const oldestKey = this.activeVoices.keys().next().value;
        const oldest = this.activeVoices.get(oldestKey);
        this.activeVoices.delete(oldestKey);
        try {
          oldest.source.onended = null;
          oldest.source.stop();
        } catch {}
      }

      const source = ctx.createBufferSource();
      source.buffer = buf;
      source.connect(this.voiceAnalyser);

      const entry = {
        source,
        callbacks: onComplete ? [onComplete] : [],
        stoppedManually: false,
      };
      this.activeVoices.set(key, entry);

      source.onended = () => {
        if (this.activeVoices.get(key) === entry) {
          this.activeVoices.delete(key);
        }
        if (!entry.stoppedManually) {
          for (const cb of entry.callbacks) {
            try {
              cb(true);
            } catch {}
          }
        }
      };

      source.start();
    }

    stopVoice(voiceName) {
      // T3 §2.4: manual 121 stopVoice MUST NOT fire nativeCallback()
      const target = typeof voiceName === 'string' ? voiceName.trim() : '';
      if (target) {
        const entry = this.activeVoices.get(target);
        if (entry) {
          this.activeVoices.delete(target);
          entry.stoppedManually = true;
          entry.callbacks.length = 0;
          try {
            entry.source.onended = null;
            entry.source.stop();
          } catch {}
        }
        return;
      }
      // No argument: stop all voices and increment epoch so any in-flight async decode/fetch is cancelled cleanly
      this.voiceStopEpoch += 1;
      for (const entry of this.activeVoices.values()) {
        entry.stoppedManually = true;
        entry.callbacks.length = 0;
        try {
          entry.source.onended = null;
          entry.source.stop();
        } catch {}
      }
      this.activeVoices.clear();
    }

    isVoicePlaying(name) {
      if (name) return this.activeVoices.has(name);
      return this.activeVoices.size > 0;
    }

    /**
     * Returns pre-gain Voice RMS amplitude (decoupled from voice volume slider, matching CriSoundImpl::getRms / voiceVol).
     */
    getVoiceRms() {
      if (!this.voiceAnalyser || this.activeVoices.size === 0) return 0;
      this.voiceAnalyser.getFloatTimeDomainData(this.rmsBuffer);
      let sum = 0;
      for (let i = 0; i < this.rmsBuffer.length; i++) {
        const s = this.rmsBuffer[i];
        sum += s * s;
      }
      return Math.sqrt(sum / this.rmsBuffer.length);
    }

    setBgmDucking(ducked, rampSec = 0.25) {
      const next = Boolean(ducked);
      this.bgmDuckingActive = next;
      this.bgmDuckMultiplier = next ? 0.55 : 1.0;
      const target = this.volumes.bgm * this.bgmDuckMultiplier;
      if (this.ctx && this.bgmBus) {
        const now = this.ctx.currentTime;
        const dur = Math.max(0.02, Number(rampSec) || 0.25);
        try {
          this.bgmBus.gain.cancelScheduledValues(now);
          this.bgmBus.gain.setValueAtTime(this.bgmBus.gain.value, now);
          this.bgmBus.gain.linearRampToValueAtTime(target, now + dur);
        } catch {
          this.bgmBus.gain.value = target;
        }
      }
      return this.bgmDuckingActive;
    }

    isBgmDucked() {
      return this.bgmDuckingActive;
    }

    setVolume(kind, rawValue) {
      const val = clamp01(Number(rawValue), this.volumes[kind] ?? 1.0);
      this.volumes[kind] = val;
      if (kind === 'bgm') {
        if (this.bgmBus) this.bgmBus.gain.value = val * this.bgmDuckMultiplier;
        if (this.movieVideo) this.movieVideo.volume = val;
      } else if (kind === 'se') {
        if (this.seBus) this.seBus.gain.value = val;
      } else if (kind === 'voice') {
        if (this.voiceGain) this.voiceGain.gain.value = val;
      }
      if (this.setSoundConfig) {
        this.setSoundConfig({ [kind]: val });
      }
    }

    handleAudioCommand(code, payloadRaw, callbacks) {
      if (code === 100) {
        void this.playBgm(payloadRaw, false);
        return;
      }
      if (code === 101) {
        this.stopBgm();
        return;
      }
      if (code === 102) {
        this.resumeBgm();
        return;
      }
      if (code === 103) {
        this.pauseBgm();
        return;
      }
      if (code === 104) {
        this.setVolume('bgm', payloadRaw);
        return;
      }
      if (code === 105) {
        callbacks?.emitWithArg(payloadRaw.trim() || 'nativeCallback', { bgm: this.volumes.bgm });
        return;
      }
      if (code === 110) {
        void this.playSe(payloadRaw);
        return;
      }
      if (code === 111) {
        this.stopSe();
        return;
      }
      if (code === 114) {
        this.setVolume('se', payloadRaw);
        return;
      }
      if (code === 115) {
        callbacks?.emitWithArg(payloadRaw.trim() || 'nativeCallback', { se: this.volumes.se });
        return;
      }
      if (code === 120) {
        void this.playVoice(payloadRaw, () => {
          callbacks?.emitNoArg('nativeCallback', 0);
        });
        return;
      }
      if (code === 121) {
        this.stopVoice();
        return;
      }
      if (code === 124) {
        this.setVolume('voice', payloadRaw);
        return;
      }
      if (code === 125) {
        callbacks?.emitWithArg(payloadRaw.trim() || 'nativeCallback', { vo: this.volumes.voice });
        return;
      }
      if (code === 130) {
        void this.playJingle(payloadRaw);
        return;
      }
      if (code === 131) {
        this.stopJingle();
      }
    }

    // ================= Non-Battle Movie Player (351 / 352 / 353 / 361) =================

    async handleMovieCommand(code, payloadRaw, onFinish) {
      if (code === 352) {
        this.stopMovie(false);
        return;
      }

      const rawPath = String(payloadRaw || '').trim();
      const enableSkip = code !== 353;

      if (code === 361) {
        // T3 §3.3: 361 stops voice first and checks KEY_DOWNLOAD_MOVIE != 0
        this.stopVoice();
        const dlConf = this.getDownloadConfig ? this.getDownloadConfig() : { movie: 1 };
        if (!dlConf || dlConf.movie === 0) {
          if (onFinish) onFinish();
          return;
        }
      }

      const mySeq = ++this.movieSeq;
      this.movieState = {
        active: true,
        state: 1,
        enableSkip,
        hasCuePoint: false,
        isSkipping: false,
        queue: [],
        onFinish: onFinish || null,
      };
      if (this.movieOverlay) this.movieOverlay.classList.remove('hidden');
      if (this.movieTouchPrompt) this.movieTouchPrompt.classList.add('hidden');

      // Resolve parts via main process media server
      const mode = code === 361 ? 'char' : 'direct';
      let resolved = null;
      try {
        const res = await fetch(
          `/_media/movie/resolve?mode=${mode}&path=${encodeURIComponent(rawPath)}`,
          { cache: 'no-store' }
        );
        if (res.ok) resolved = await res.json();
      } catch {
        resolved = null;
      }

      if (mySeq !== this.movieSeq || !this.movieState.active) return;

      if (!resolved || !resolved.ok || !Array.isArray(resolved.parts) || resolved.parts.length === 0) {
        // Missing movie -> hide overlay & immediate callback so WebView never hangs
        this.stopMovie(true);
        return;
      }

      this.diagnostics.lastMovie = { code, rawPath, parts: resolved.parts.length };
      this.diagnostics.moviePlays += 1;
      this.movieState.queue = resolved.parts.slice();

      await this._playNextMoviePart();
    }

    _captureFreezeFrame() {
      if (!this.movieFreezeCanvas || !this.movieVideo) return;
      try {
        const vw = this.movieVideo.videoWidth || 1024;
        const vh = this.movieVideo.videoHeight || 576;
        this.movieFreezeCanvas.width = vw;
        this.movieFreezeCanvas.height = vh;
        const g = this.movieFreezeCanvas.getContext('2d');
        if (g) g.drawImage(this.movieVideo, 0, 0, vw, vh);
        this.movieFreezeCanvas.classList.remove('hidden');
      } catch {}
    }

    async _playNextMoviePart() {
      if (!this.movieState.active) return;
      const next = this.movieState.queue.shift();
      if (!next) {
        this.stopMovie(true);
        return;
      }
      this.movieState.state = 1;
      this.movieState.isSkipping = false;
      this.movieState.hasCuePoint = Boolean(next.hasCuePoint);

      if (this.movieTouchPrompt) {
        this.movieTouchPrompt.classList.toggle('hidden', !this.movieState.hasCuePoint);
      }

      if (!this.movieVideo) {
        this.stopMovie(true);
        return;
      }

      this.movieVideo.volume = this.volumes.bgm;
      this.movieVideo.src = next.url;
      this.movieVideo.load();
      try {
        await this.movieVideo.play();
      } catch {
        // Fallback muted autoplay if user hasn't interacted yet (e.g. headless smoke test)
        this.movieVideo.muted = true;
        try {
          await this.movieVideo.play();
        } catch {
          this.stopMovie(true);
        }
      }
    }

    _handleMovieTap() {
      const st = this.movieState;
      if (!st.active) return;
      // Exact T3 skip condition: !isSkipping && state != 1 (PREPARING) && (enableSkip || hasCuePoint)
      if (!st.isSkipping && st.state !== 1 && (st.enableSkip || st.hasCuePoint)) {
        st.isSkipping = true;
        if (st.hasCuePoint && st.queue.length > 0) {
          this._captureFreezeFrame();
          void this._playNextMoviePart();
        } else {
          this.stopMovie(true);
        }
      }
    }

    stopMovie(fireCallback) {
      this.movieSeq += 1;
      const cb = this.movieState.onFinish;
      this.movieState.active = false;
      this.movieState.state = 0;
      this.movieState.queue = [];
      this.movieState.onFinish = null;

      // T3 §3.2 ironclad order: FIRST pop/hide movie overlay, THEN invoke callback!
      if (this.movieVideo) {
        try {
          this.movieVideo.pause();
          this.movieVideo.removeAttribute('src');
          this.movieVideo.load();
          this.movieVideo.muted = false;
        } catch {}
      }
      if (this.movieFreezeCanvas) this.movieFreezeCanvas.classList.add('hidden');
      if (this.movieTouchPrompt) this.movieTouchPrompt.classList.add('hidden');
      if (this.movieOverlay) this.movieOverlay.classList.add('hidden');

      if (fireCallback && typeof cb === 'function') {
        cb();
      }
    }

    getDiagnostics() {
      return {
        volumes: { ...this.volumes },
        lastBgmName: this.lastBgmName,
        activeVoiceCount: this.activeVoices.size,
        movieActive: this.movieState.active,
        ...this.diagnostics,
      };
    }
  }

  function clamp01(v, fallback) {
    return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
  }

  root.DesktopMediaRuntime = DesktopMediaRuntime;
})(window);
