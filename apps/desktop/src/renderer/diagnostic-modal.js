/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Shared Diagnostic Log & Debug Console Modal
 * Mounted via /_shell/diagnostic-modal.js in BOTH Game Shell (shell.html) and Launcher (desktop.html).
 */
(function (root) {
  'use strict';

  function formatBytes(bytes) {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
    return `${bytes} B`;
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  class DesktopDiagnosticModal {
    constructor(options) {
      this.standalone = Boolean(options && options.standalone);
      this.collectStageSnapshot = (options && options.collectStageSnapshot) || (() => null);
      this.onToast = (options && options.onToast) || (() => {});
      this.onScreenshotTrigger = (options && options.onScreenshotTrigger) || null;
      this.onSettingsUpdated = (options && options.onSettingsUpdated) || (() => {});
      this.onClose = (options && options.onClose) || null;

      this.isOpen = false;
      this.activeView = 'current';
      this.onlyErrWarn = false;
      this.sourceFilter = 'ALL';
      this.keyword = '';
      this.rawText = '';
      this.latestState = null;

      this._mountDom();
    }

    _getDiagApi() {
      const host = root.MagiaDesktop || root.magiaDesktop;
      return host && host.diagnostics ? host.diagnostics : null;
    }

    _mountDom() {
      if (document.getElementById('diagModalBackdrop')) {
        this.backdrop = document.getElementById('diagModalBackdrop');
        return;
      }

      const wrap = document.createElement('div');
      wrap.id = 'diagModalBackdrop';
      wrap.className = 'diag-modal-backdrop hidden';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.setAttribute('aria-label', '诊断日志与调试控制台');

      wrap.innerHTML = `
        <div class="diag-modal-card">
          <div class="diag-modal-header">
            <div class="diag-modal-title">
              <span>诊断日志与调试控制台</span>
              <span id="diagStatsPill" class="diag-stats-pill">加载中…</span>
            </div>
            <div class="diag-header-actions">
              <label id="diagPinLabel" class="diag-pin-label" title="将调试控制台窗口保持在最前端">
                <input id="diagAlwaysOnTopToggle" type="checkbox" />
                <span>置顶</span>
              </label>
              <button id="diagCloseBtn" type="button">关闭 (Esc)</button>
            </div>
          </div>

          <div class="diag-status-row">
            <label class="diag-toggle-label">
              <input id="diagRecordingToggle" type="checkbox" checked />
              <span>记录日志</span>
            </label>
            <div class="diag-granularity-group" role="group" aria-label="日志粒度">
              <button id="diagGranSummaryBtn" type="button" class="active">简要模式</button>
              <button id="diagGranFullBtn" type="button">全量模式</button>
            </div>
            <label class="diag-toggle-label">
              <input id="diagAutoShotToggle" type="checkbox" checked />
              <span>报错自动截图</span>
            </label>
            <label class="diag-toggle-label">
              <input id="diagReplayToggle" type="checkbox" />
              <span>30s 回溯录制</span>
            </label>
            <label class="diag-toggle-label">
              <input id="diagAudioToggle" type="checkbox" checked />
              <span>录屏附带音频</span>
            </label>
          </div>

          <div class="diag-filter-row">
            <div class="diag-view-tabs">
              <button type="button" data-diag-view="current" class="active">本次会话</button>
              <button type="button" data-diag-view="last-error">上次报错</button>
              <button type="button" data-diag-view="previous">上次会话</button>
            </div>
            <label class="diag-toggle-label">
              <input id="diagOnlyErrToggle" type="checkbox" />
              <span>仅看报错/警告</span>
            </label>
            <select id="diagSourceSelect" aria-label="来源筛选">
              <option value="ALL">全部来源</option>
              <option value="MAIN">MAIN</option>
              <option value="LAUNCHER">LAUNCHER</option>
              <option value="GAME">GAME</option>
              <option value="NAV">NAV</option>
              <option value="API">API</option>
              <option value="CMD">CMD</option>
              <option value="HTTP">HTTP</option>
              <option value="MEDIA">MEDIA</option>
              <option value="SAVE_EDITOR">SAVE_EDITOR</option>
              <option value="STORY_STUDIO">STORY_STUDIO</option>
              <option value="CAPTURE">CAPTURE</option>
            </select>
            <input id="diagKeywordInput" type="search" placeholder="关键字筛选…" />
          </div>

          <div id="diagLogViewport" class="diag-log-viewport"></div>
          <div id="diagCapturesStrip" class="diag-captures-strip hidden"></div>

          <div class="diag-actions-bar">
            <button id="diagRefreshBtn" type="button">刷新</button>
            <button id="diagCopyBtn" type="button">复制当前视图</button>
            <button id="diagExportTxtBtn" type="button">导出日志 (.txt)</button>
            <button id="diagExportZipBtn" type="button" class="primary">导出调试现场包 (.zip)</button>
            <button id="diagSnapNowBtn" type="button">立即截图</button>
            <button id="diagOpenDirBtn" type="button">打开诊断目录</button>
            <button id="diagClearErrBtn" type="button">清零报错计数</button>
            <span id="diagActionStatus" class="diag-action-status"></span>
          </div>
        </div>
      `;

      const lightbox = document.createElement('div');
      lightbox.id = 'diagLightbox';
      lightbox.className = 'diag-lightbox hidden';
      lightbox.innerHTML = `
        <img id="diagLightboxImg" alt="截图预览" />
        <div class="diag-lightbox-bar">
          <span id="diagLightboxName"></span>
          <button id="diagLightboxOpenFolder" type="button">在资源管理器中显示</button>
          <button id="diagLightboxClose" type="button">关闭预览</button>
        </div>
      `;

      document.body.appendChild(wrap);
      document.body.appendChild(lightbox);

      this.backdrop = wrap;
      this.lightbox = lightbox;
      this.lightboxImg = document.getElementById('diagLightboxImg');
      this.lightboxName = document.getElementById('diagLightboxName');
      this.lightboxFile = '';

      this.statsPill = document.getElementById('diagStatsPill');
      this.pinLabel = document.getElementById('diagPinLabel');
      this.alwaysOnTopToggle = document.getElementById('diagAlwaysOnTopToggle');
      this.recordingToggle = document.getElementById('diagRecordingToggle');
      this.granSummaryBtn = document.getElementById('diagGranSummaryBtn');
      this.granFullBtn = document.getElementById('diagGranFullBtn');
      this.autoShotToggle = document.getElementById('diagAutoShotToggle');
      this.replayToggle = document.getElementById('diagReplayToggle');
      this.audioToggle = document.getElementById('diagAudioToggle');
      this.onlyErrToggle = document.getElementById('diagOnlyErrToggle');
      this.sourceSelect = document.getElementById('diagSourceSelect');
      this.keywordInput = document.getElementById('diagKeywordInput');
      this.logViewport = document.getElementById('diagLogViewport');
      this.capturesStrip = document.getElementById('diagCapturesStrip');
      this.exportZipBtn = document.getElementById('diagExportZipBtn');
      this.actionStatus = document.getElementById('diagActionStatus');

      this._bindEvents();
    }

    _bindEvents() {
      document.getElementById('diagCloseBtn').addEventListener('click', () => this.close());
      this.backdrop.addEventListener('click', (e) => {
        if (!this.standalone && e.target === this.backdrop) this.close();
      });

      document.getElementById('diagLightboxClose').addEventListener('click', () => this._closeLightbox());
      this.lightbox.addEventListener('click', (e) => {
        if (e.target === this.lightbox) this._closeLightbox();
      });
      document.getElementById('diagLightboxOpenFolder').addEventListener('click', () => {
        const api = this._getDiagApi();
        if (api && this.lightboxFile) {
          void api.openDiagnosticsDir(`screenshots/${this.lightboxFile}`);
        }
      });

      root.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (!this.lightbox.classList.contains('hidden')) {
            e.stopPropagation();
            this._closeLightbox();
            return;
          }
          if (this.isOpen) {
            e.stopPropagation();
            this.close();
          }
        }
      });

      const updateSetting = async (patch) => {
        const api = this._getDiagApi();
        if (!api) return;
        const st = await api.updateSettings(patch);
        this.applyState(st);
        this.onSettingsUpdated(st);
      };

      if (this.alwaysOnTopToggle) {
        this.alwaysOnTopToggle.addEventListener('change', () => {
          void updateSetting({ alwaysOnTop: this.alwaysOnTopToggle.checked });
        });
      }
      this.recordingToggle.addEventListener('change', () => {
        void updateSetting({ recordingEnabled: this.recordingToggle.checked });
      });
      this.granSummaryBtn.addEventListener('click', () => {
        void updateSetting({ granularity: 'summary' });
      });
      this.granFullBtn.addEventListener('click', () => {
        void updateSetting({ granularity: 'full' });
      });
      this.autoShotToggle.addEventListener('change', () => {
        void updateSetting({ autoScreenshotOnError: this.autoShotToggle.checked });
      });
      this.replayToggle.addEventListener('change', () => {
        void updateSetting({ replayBufferEnabled: this.replayToggle.checked });
      });
      this.audioToggle.addEventListener('change', () => {
        void updateSetting({ recordAudio: this.audioToggle.checked });
      });

      this.backdrop.querySelectorAll('[data-diag-view]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.activeView = btn.getAttribute('data-diag-view') || 'current';
          this.backdrop.querySelectorAll('[data-diag-view]').forEach((b) => {
            b.classList.toggle('active', b === btn);
          });
          void this.refreshLog();
        });
      });

      this.onlyErrToggle.addEventListener('change', () => {
        this.onlyErrWarn = this.onlyErrToggle.checked;
        this._renderFilteredLines();
      });
      this.sourceSelect.addEventListener('change', () => {
        this.sourceFilter = this.sourceSelect.value || 'ALL';
        this._renderFilteredLines();
      });
      this.keywordInput.addEventListener('input', () => {
        this.keyword = this.keywordInput.value.trim().toLowerCase();
        this._renderFilteredLines();
      });

      document.getElementById('diagRefreshBtn').addEventListener('click', () => {
        void this.refreshAll();
      });
      document.getElementById('diagCopyBtn').addEventListener('click', () => {
        const text = this._getFilteredLines().join('\n');
        const host = root.MagiaDesktop || root.magiaDesktop;
        if (host && typeof host.clipboardSet === 'function') {
          host.clipboardSet(text);
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          void navigator.clipboard.writeText(text);
        }
        this._setStatus(`已复制 ${text.length} 字符`);
        this.onToast('已复制当前诊断日志视图');
      });
      document.getElementById('diagExportTxtBtn').addEventListener('click', async () => {
        const api = this._getDiagApi();
        if (!api) return;
        this._setStatus('正在导出日志…');
        const snap = this._safeCollectStageSnapshot();
        const res = await api.exportLogText({ stageSnapshot: snap });
        if (res && res.ok) {
          this._setStatus(`已导出 ${res.fileName} (${formatBytes(res.bytes)})`);
          this.onToast(`诊断日志已导出：${res.fileName}`);
        } else if (res && res.canceled) {
          this._setStatus('已取消导出');
        }
      });
      this.exportZipBtn.addEventListener('click', async () => {
        const api = this._getDiagApi();
        if (!api) return;
        this._setStatus('正在打包调试现场 (.zip)…');
        const snap = this._safeCollectStageSnapshot();
        const res = await api.exportDebugBundle({ stageSnapshot: snap });
        if (res && res.ok) {
          this._setStatus(
            `已打包 ${res.fileName} (${formatBytes(res.bytes)}，含 ${res.screenshotCount} 截图 / ${res.recordingCount} 录屏)`
          );
          this.onToast(`调试现场包已导出：${res.fileName}`);
        } else if (res && res.canceled) {
          this._setStatus('已取消打包');
        }
      });
      document.getElementById('diagSnapNowBtn').addEventListener('click', async () => {
        if (typeof this.onScreenshotTrigger === 'function') {
          await this.onScreenshotTrigger();
        } else {
          const api = this._getDiagApi();
          if (api) {
            const res = await api.captureScreenshot({ fullWindow: false, reason: 'manual' });
            if (res && res.ok) {
              this._setStatus(`已截取纯净游戏画面：${res.fileName} (${formatBytes(res.bytes || 0)})`);
              this.onToast(`截图已保存：${res.fileName}`);
            } else {
              this._setStatus(`截图失败：${(res && res.error) || 'unknown'}`);
            }
          }
        }
        await this.refreshAll();
      });
      document.getElementById('diagOpenDirBtn').addEventListener('click', () => {
        const api = this._getDiagApi();
        if (api) void api.openDiagnosticsDir('');
      });
      document.getElementById('diagClearErrBtn').addEventListener('click', async () => {
        const api = this._getDiagApi();
        if (!api) return;
        const st = await api.clearUnreadErrors();
        this.applyState(st);
        this._setStatus('报错计数已清零');
      });
    }

    _safeCollectStageSnapshot() {
      try {
        return this.collectStageSnapshot();
      } catch (err) {
        return { error: String(err) };
      }
    }

    _setStatus(msg) {
      if (this.actionStatus) this.actionStatus.textContent = msg || '';
    }

    _openLightbox(fileName, url) {
      this.lightboxFile = fileName;
      this.lightboxImg.src = url;
      this.lightboxName.textContent = fileName;
      this.lightbox.classList.remove('hidden');
    }

    _closeLightbox() {
      this.lightbox.classList.add('hidden');
      this.lightboxImg.removeAttribute('src');
      this.lightboxFile = '';
    }

    async open() {
      this.isOpen = true;
      this.backdrop.classList.remove('hidden');
      const api = this._getDiagApi();
      if (api) {
        const st = await api.clearUnreadErrors();
        this.applyState(st);
      }
      await this.refreshLog();
    }

    close() {
      this.isOpen = false;
      this._closeLightbox();
      if (this.standalone && typeof this.onClose === 'function') {
        this.onClose();
        return;
      }
      this.backdrop.classList.add('hidden');
    }

    toggle() {
      if (this.isOpen) {
        this.close();
      } else {
        void this.open();
      }
    }

    applyState(st) {
      if (!st) return;
      this.latestState = st;
      const cfg = st.settings || {};
      if (this.alwaysOnTopToggle) {
        this.alwaysOnTopToggle.checked = Boolean(cfg.alwaysOnTop);
      }
      if (this.pinLabel) {
        this.pinLabel.classList.toggle('pinned', Boolean(cfg.alwaysOnTop));
      }
      this.recordingToggle.checked = Boolean(cfg.recordingEnabled);
      this.granSummaryBtn.classList.toggle('active', cfg.granularity !== 'full');
      this.granFullBtn.classList.toggle('active', cfg.granularity === 'full');
      this.autoShotToggle.checked = Boolean(cfg.autoScreenshotOnError);
      this.replayToggle.checked = Boolean(cfg.replayBufferEnabled);
      this.audioToggle.checked = Boolean(cfg.recordAudio);

      const stats = st.stats || {};
      this.statsPill.textContent =
        `日志 ${formatBytes(stats.logBytes || 0)} (${stats.logFiles || 0}段) · ` +
        `截图 ${stats.screenshotFiles || 0}张 (${formatBytes(stats.screenshotBytes || 0)}) · ` +
        `录屏 ${stats.recordingFiles || 0}个 (${formatBytes(stats.recordingBytes || 0)})`;

      const estZipBytes =
        (stats.logBytes || 0) * 0.25 +
        (st.recentScreenshots || []).slice(0, 10).reduce((a, b) => a + (b.bytes || 0), 0) +
        (st.recentRecordings || []).slice(0, 2).reduce((a, b) => a + (b.bytes || 0), 0);
      this.exportZipBtn.textContent =
        estZipBytes > 0
          ? `导出调试现场包 (.zip ~${formatBytes(estZipBytes)})`
          : '导出调试现场包 (.zip)';

      this._renderCapturesStrip(st.recentScreenshots || [], st.recentRecordings || []);
    }

    _renderCapturesStrip(screenshots, recordings) {
      if (screenshots.length === 0 && recordings.length === 0) {
        this.capturesStrip.classList.add('hidden');
        this.capturesStrip.innerHTML = '';
        return;
      }
      this.capturesStrip.classList.remove('hidden');
      this.capturesStrip.innerHTML = '';

      for (const s of screenshots.slice(0, 8)) {
        const div = document.createElement('div');
        div.className = 'diag-thumb-item' + (s.reason === 'auto-error' ? ' auto-err' : '');
        div.title = `${s.fileName} (${formatBytes(s.bytes)})`;
        div.innerHTML =
          `<img src="${escapeHtml(s.url)}" alt="${escapeHtml(s.fileName)}" loading="lazy" />` +
          `<span class="diag-thumb-tag">${s.reason === 'auto-error' ? '报错' : '截图'}</span>`;
        div.addEventListener('click', () => this._openLightbox(s.fileName, s.url));
        this.capturesStrip.appendChild(div);
      }

      const api = this._getDiagApi();
      for (const r of recordings.slice(0, 4)) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'diag-rec-chip';
        btn.title = `${r.fileName} (${formatBytes(r.bytes)}) — 点击在资源管理器中查看`;
        btn.textContent = `${r.reason === 'replay' ? '↺ 回溯' : '● 录屏'} ${formatBytes(r.bytes)}`;
        btn.addEventListener('click', () => {
          if (api) void api.openDiagnosticsDir(`recordings/${r.fileName}`);
        });
        this.capturesStrip.appendChild(btn);
      }
    }

    async refreshAll() {
      const api = this._getDiagApi();
      if (!api) return;
      const st = await api.getState();
      this.applyState(st);
      await this.refreshLog();
    }

    async refreshLog() {
      const api = this._getDiagApi();
      if (!api) return;
      const res = await api.readView({ view: this.activeView, maxBytes: 128 * 1024 });
      this.rawText = (res && res.text) || '';
      this._renderFilteredLines();
      if (res && res.truncated) {
        this._setStatus(`已载入尾部 128 KiB（共 ${formatBytes(res.totalBytes)}）`);
      } else {
        this._setStatus(`共 ${formatBytes((res && res.totalBytes) || 0)}`);
      }
    }

    _getFilteredLines() {
      if (!this.rawText) return [];
      const lines = this.rawText.split('\n').filter((l) => l.length > 0);
      return lines.filter((line) => {
        if (this.onlyErrWarn && !/\[(ERROR|FATAL|WARN)\]/.test(line)) return false;
        if (this.sourceFilter !== 'ALL' && !line.includes(`[${this.sourceFilter}]`)) return false;
        if (this.keyword && !line.toLowerCase().includes(this.keyword)) return false;
        return true;
      });
    }

    _renderFilteredLines() {
      const lines = this._getFilteredLines();
      this.logViewport.innerHTML = '';
      if (lines.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'diag-log-empty';
        empty.textContent = '当前视图或筛选条件下暂无诊断日志。';
        this.logViewport.appendChild(empty);
        return;
      }
      const frag = document.createDocumentFragment();
      const api = this._getDiagApi();
      for (const line of lines) {
        const div = document.createElement('div');
        div.className = 'diag-log-line';
        if (/\[(ERROR|FATAL)\]/.test(line)) {
          div.classList.add('lvl-error');
        } else if (/\[WARN\]/.test(line)) {
          div.classList.add('lvl-warn');
        }
        if (line.includes('[CAPTURE]')) {
          div.classList.add('lvl-capture');
          const shotMatch = /screenshot=([a-zA-Z0-9._-]+\.png)/.exec(line);
          const recMatch = /(?:file|replay)=([a-zA-Z0-9._-]+\.webm)/.exec(line);
          if (shotMatch) {
            const fname = shotMatch[1];
            div.title = `点击预览截图 ${fname}`;
            div.addEventListener('click', () => {
              this._openLightbox(fname, `/_diag/screenshot/${encodeURIComponent(fname)}`);
            });
          } else if (recMatch) {
            const fname = recMatch[1];
            div.title = `点击在资源管理器中显示 ${fname}`;
            div.addEventListener('click', () => {
              if (api) void api.openDiagnosticsDir(`recordings/${fname}`);
            });
          }
        }
        div.textContent = line;
        frag.appendChild(div);
      }
      this.logViewport.appendChild(frag);
      this.logViewport.scrollTop = this.logViewport.scrollHeight;
    }
  }

  root.DesktopDiagnosticModal = DesktopDiagnosticModal;
})(window);
