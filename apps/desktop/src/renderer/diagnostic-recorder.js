/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Electron 35 window-scoped MediaRecorder for MAGIA-Windows Diagnostics:
 * - Manual window recording (streamed via IPC to user-data/diagnostics/recordings/rec-*.webm)
 * - Optional 30s rolling replay buffer (15s standalone EBML-headed WebM segments -> ffmpeg concat)
 * - Graceful loopback audio fallback to video-only when unsupported
 */
(function (root) {
  'use strict';

  const PREFERRED_MIME_TYPES = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];

  const VIDEO_BITRATE_BPS = 2_500_000;
  const REPLAY_SEGMENT_MS = 15_000;

  function pickMimeType(hasAudio) {
    if (typeof root.MediaRecorder === 'undefined' || typeof root.MediaRecorder.isTypeSupported !== 'function') {
      return '';
    }
    const candidates = hasAudio
      ? PREFERRED_MIME_TYPES
      : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (const mime of candidates) {
      try {
        if (root.MediaRecorder.isTypeSupported(mime)) return mime;
      } catch (_) {}
    }
    return '';
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
    const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const ss = String(totalSec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  class DesktopDiagnosticRecorder {
    constructor(options) {
      this.getRoute = (options && options.getRoute) || (() => 'unknown');
      this.onStatusChange = (options && options.onStatusChange) || (() => {});
      this.onToast = (options && options.onToast) || (() => {});

      this.sharedStream = null;
      this.streamHasAudio = false;
      this.streamRefCount = 0;

      // Manual recording state
      this.manualRecording = false;
      this.manualRecorder = null;
      this.manualSessionId = null;
      this.manualFileName = null;
      this.manualStartedAt = 0;
      this.manualTimer = null;
      this.manualChunkQueue = Promise.resolve();
      this.manualChunkCount = 0;

      // 30s rolling replay buffer state
      this.replayEnabled = false;
      this.replayRunning = false;
      this.replayRecorder = null;
      this.replayRotateTimer = null;
      this.replaySegIndex = 0;
      this.replayChunkQueue = Promise.resolve();
      this.replaySaving = false;
    }

    _getDiagApi() {
      const host = root.MagiaDesktop || root.magiaDesktop;
      return host && host.diagnostics ? host.diagnostics : null;
    }

    _notify() {
      try {
        this.onStatusChange(this.getStatus());
      } catch (_) {}
    }

    getStatus() {
      const elapsedMs = this.manualRecording ? Math.max(0, Date.now() - this.manualStartedAt) : 0;
      return {
        recording: this.manualRecording,
        fileName: this.manualFileName,
        elapsedMs,
        elapsedLabel: formatDuration(elapsedMs),
        replayEnabled: this.replayEnabled,
        replayRunning: this.replayRunning,
        replaySaving: this.replaySaving,
        streamHasAudio: this.streamHasAudio,
      };
    }

    async _acquireStream(wantAudio) {
      if (this.sharedStream && this.sharedStream.active) {
        this.streamRefCount += 1;
        return { stream: this.sharedStream, hasAudio: this.streamHasAudio };
      }
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
        throw new Error('getDisplayMedia_unavailable');
      }
      let stream = null;
      let hasAudio = false;
      const videoConstraints = {
        width: { ideal: 1280, max: 1920 },
        height: { ideal: 720, max: 1080 },
        frameRate: { ideal: 30, max: 30 },
      };
      if (wantAudio) {
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: videoConstraints,
            audio: true,
          });
          hasAudio = stream.getAudioTracks().length > 0;
        } catch (_) {
          // Smoothly fall back to video-only
          stream = null;
        }
      }
      if (!stream) {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: videoConstraints,
          audio: false,
        });
        hasAudio = false;
      }

      this.sharedStream = stream;
      this.streamHasAudio = hasAudio;
      this.streamRefCount = 1;

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.addEventListener('ended', () => {
          if (this.manualRecording) {
            void this.stopManualRecording();
          }
          if (this.replayRunning) {
            void this.stopReplayBuffer();
          }
          this.sharedStream = null;
          this.streamRefCount = 0;
        });
      }

      return { stream, hasAudio };
    }

    _releaseStream() {
      this.streamRefCount = Math.max(0, this.streamRefCount - 1);
      if (this.streamRefCount === 0 && this.sharedStream) {
        try {
          for (const track of this.sharedStream.getTracks()) {
            track.stop();
          }
        } catch (_) {}
        this.sharedStream = null;
        this.streamHasAudio = false;
      }
    }

    async startManualRecording(opts) {
      if (this.manualRecording) return { ok: true, alreadyRecording: true, fileName: this.manualFileName };
      const api = this._getDiagApi();
      if (!api) return { ok: false, error: 'diagnostics_api_unavailable' };

      const wantAudio = opts && typeof opts.recordAudio === 'boolean' ? opts.recordAudio : true;
      let acquired;
      try {
        acquired = await this._acquireStream(wantAudio);
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        api.reportEvent({ level: 'WARN', source: 'CAPTURE', message: `startManualRecording getDisplayMedia failed: ${msg}` });
        this.onToast(`启动录屏失败：${msg}`, true);
        return { ok: false, error: msg };
      }

      const route = this.getRoute();
      const started = await api.startRecordingFile({ audio: acquired.hasAudio, route });
      const mimeType = pickMimeType(acquired.hasAudio);
      const mrOpts = { videoBitsPerSecond: VIDEO_BITRATE_BPS };
      if (mimeType) mrOpts.mimeType = mimeType;

      let recorder;
      try {
        recorder = new root.MediaRecorder(acquired.stream, mrOpts);
      } catch (_) {
        recorder = new root.MediaRecorder(acquired.stream);
      }

      this.manualRecording = true;
      this.manualRecorder = recorder;
      this.manualSessionId = started.sessionId;
      this.manualFileName = started.fileName;
      this.manualStartedAt = Date.now();
      this.manualChunkQueue = Promise.resolve();
      this.manualChunkCount = 0;
      this.manualChunkBytes = 0;
      this.manualLastError = null;

      recorder.ondataavailable = (ev) => {
        if (!ev || !ev.data || ev.data.size === 0 || !this.manualSessionId) return;
        const sid = this.manualSessionId;
        const blob = ev.data;
        this.manualChunkCount += 1;
        this.manualChunkBytes += blob.size;
        this.manualChunkQueue = this.manualChunkQueue
          .then(async () => {
            const ab = await blob.arrayBuffer();
            const ok = await api.appendRecordingChunk(sid, new Uint8Array(ab));
            if (!ok) {
              this.manualLastError = 'appendRecordingChunk_returned_false';
            }
          })
          .catch((err) => {
            this.manualLastError = err && err.message ? err.message : String(err);
            api.reportEvent({ level: 'ERROR', source: 'CAPTURE', message: `appendRecordingChunk failed: ${this.manualLastError}` });
          });
      };

      recorder.onerror = (ev) => {
        const msg = ev && ev.error && ev.error.message ? ev.error.message : 'MediaRecorder error';
        this.manualLastError = msg;
        api.reportEvent({ level: 'ERROR', source: 'CAPTURE', message: `Manual recorder error: ${msg}` });
      };

      recorder.start(500);
      this.manualTimer = root.setInterval(() => this._notify(), 500);
      this._notify();
      const vTrack = acquired.stream.getVideoTracks()[0];
      const trackSettings = vTrack && typeof vTrack.getSettings === 'function' ? vTrack.getSettings() : null;
      this.onToast(`开始录屏：${started.fileName}${acquired.hasAudio ? '（含音频）' : '（纯画面）'}`);
      return {
        ok: true,
        fileName: started.fileName,
        mimeType: recorder.mimeType || mimeType,
        hasAudio: acquired.hasAudio,
        trackSettings,
      };
    }

    async stopManualRecording() {
      if (!this.manualRecording || !this.manualRecorder) {
        return { ok: false, error: 'not_recording' };
      }
      const api = this._getDiagApi();
      const recorder = this.manualRecorder;
      const sessionId = this.manualSessionId;
      const durationMs = Math.max(0, Date.now() - this.manualStartedAt);

      if (this.manualTimer) {
        root.clearInterval(this.manualTimer);
        this.manualTimer = null;
      }

      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };
        recorder.onstop = finish;
        try {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          } else {
            finish();
          }
        } catch (_) {
          finish();
        }
        root.setTimeout(finish, 4000);
      });

      await this.manualChunkQueue;
      const chunkCount = this.manualChunkCount;
      const chunkBytes = this.manualChunkBytes;
      const lastError = this.manualLastError;

      this.manualRecording = false;
      this.manualRecorder = null;
      this.manualSessionId = null;
      this.manualFileName = null;
      this.manualStartedAt = 0;
      this._releaseStream();
      this._notify();

      const res = api && sessionId
        ? await api.finishRecordingFile(sessionId, { durationMs })
        : { ok: false, bytes: 0, durationMs };
      if (res && res.ok) {
        const kb = Math.max(1, Math.round(res.bytes / 1024));
        this.onToast(`录屏已保存：${res.fileName} (${formatDuration(durationMs)}, ${kb} KiB)`);
      } else {
        this.onToast('录屏已停止（未采集到有效视频帧）', true);
      }
      return { ...res, chunkCount, chunkBytes, lastError };
    }

    async toggleManualRecording(opts) {
      if (this.manualRecording) {
        return this.stopManualRecording();
      }
      return this.startManualRecording(opts);
    }

    // ================= 30s Rolling Replay Buffer =================

    async syncReplayBuffer(enabled, opts) {
      this.replayEnabled = Boolean(enabled);
      if (this.replayEnabled) {
        await this.startReplayBuffer(opts);
      } else {
        await this.stopReplayBuffer();
      }
      this._notify();
    }

    async startReplayBuffer(opts) {
      if (this.replayRunning) return { ok: true };
      const api = this._getDiagApi();
      if (!api) return { ok: false, error: 'diagnostics_api_unavailable' };

      const wantAudio = opts && typeof opts.recordAudio === 'boolean' ? opts.recordAudio : true;
      let acquired;
      try {
        acquired = await this._acquireStream(wantAudio);
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        api.reportEvent({ level: 'WARN', source: 'CAPTURE', message: `startReplayBuffer failed: ${msg}` });
        this.replayRunning = false;
        this._notify();
        return { ok: false, error: msg };
      }

      this.replayRunning = true;
      this._startNextReplaySegment(acquired.stream, acquired.hasAudio);
      this._notify();
      return { ok: true };
    }

    _startNextReplaySegment(stream, hasAudio) {
      if (!this.replayRunning || !stream || !stream.active) return;
      const api = this._getDiagApi();
      const segIdx = ++this.replaySegIndex;
      const mimeType = pickMimeType(hasAudio);
      const mrOpts = { videoBitsPerSecond: VIDEO_BITRATE_BPS };
      if (mimeType) mrOpts.mimeType = mimeType;

      let recorder;
      try {
        recorder = new root.MediaRecorder(stream, mrOpts);
      } catch (_) {
        recorder = new root.MediaRecorder(stream);
      }

      const chunks = [];
      recorder.ondataavailable = (ev) => {
        if (ev && ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = () => {
        if (chunks.length === 0 || !api) return;
        const combined = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
        this.replayChunkQueue = this.replayChunkQueue
          .then(async () => {
            const ab = await combined.arrayBuffer();
            if (ab.byteLength > 0) {
              await api.saveReplayChunk(segIdx, new Uint8Array(ab));
            }
          })
          .catch(() => {});
      };

      this.replayRecorder = recorder;
      recorder.start();

      if (this.replayRotateTimer) {
        root.clearTimeout(this.replayRotateTimer);
      }
      this.replayRotateTimer = root.setTimeout(() => {
        this.replayRotateTimer = null;
        if (!this.replayRunning) return;
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch (_) {}
        if (this.sharedStream && this.sharedStream.active) {
          this._startNextReplaySegment(this.sharedStream, this.streamHasAudio);
        }
      }, REPLAY_SEGMENT_MS);
    }

    async saveReplayBuffer() {
      const api = this._getDiagApi();
      if (!api) return { ok: false, error: 'diagnostics_api_unavailable' };
      if (!this.replayEnabled || !this.replayRunning) {
        this.onToast('30s 回溯缓冲未开启（可在「日志」面板勾选启用）', true);
        return { ok: false, error: 'replay_not_enabled' };
      }
      if (this.replaySaving) return { ok: false, error: 'replay_saving' };
      this.replaySaving = true;
      this._notify();

      try {
        if (this.replayRotateTimer) {
          root.clearTimeout(this.replayRotateTimer);
          this.replayRotateTimer = null;
        }
        const curRec = this.replayRecorder;
        this.replayRecorder = null;
        if (curRec && curRec.state !== 'inactive') {
          await new Promise((resolve) => {
            const origOnStop = curRec.onstop;
            let settled = false;
            const done = () => {
              if (settled) return;
              settled = true;
              resolve();
            };
            curRec.onstop = (ev) => {
              try {
                if (typeof origOnStop === 'function') origOnStop.call(curRec, ev);
              } finally {
                done();
              }
            };
            try {
              curRec.stop();
            } catch (_) {
              done();
            }
            root.setTimeout(done, 2500);
          });
        }
        await this.replayChunkQueue;

        const res = await api.commitReplayBuffer({ route: this.getRoute() });
        if (this.replayRunning && this.sharedStream && this.sharedStream.active) {
          this._startNextReplaySegment(this.sharedStream, this.streamHasAudio);
        }
        if (res && res.ok) {
          const kb = Math.max(1, Math.round(res.bytes / 1024));
          this.onToast(`回溯视频已保存：${res.fileName} (${kb} KiB)`);
        } else {
          this.onToast(`保存回溯失败：${(res && res.error) || '暂无缓冲画面'}`, true);
        }
        return res;
      } finally {
        this.replaySaving = false;
        this._notify();
      }
    }

    async stopReplayBuffer() {
      const api = this._getDiagApi();
      if (this.replayRotateTimer) {
        root.clearTimeout(this.replayRotateTimer);
        this.replayRotateTimer = null;
      }
      const wasRunning = this.replayRunning;
      this.replayRunning = false;
      const curRec = this.replayRecorder;
      this.replayRecorder = null;
      if (curRec && curRec.state !== 'inactive') {
        try {
          curRec.onstop = null;
          curRec.stop();
        } catch (_) {}
      }
      if (wasRunning) {
        this._releaseStream();
      }
      if (api) {
        await api.clearReplayBuffer().catch(() => {});
      }
      this._notify();
    }

    dispose() {
      if (this.manualRecording) {
        void this.stopManualRecording();
      }
      if (this.replayRunning) {
        void this.stopReplayBuffer();
      }
    }
  }

  root.DesktopDiagnosticRecorder = DesktopDiagnosticRecorder;
})(window);
