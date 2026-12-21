/* SPDX-License-Identifier: GPL-3.0-only */
(function () {
  'use strict';

  const frame = document.getElementById('overlayFrame');
  const drawer = document.getElementById('desktopDrawer');
  const packBadge = document.getElementById('packBadge');
  const expBadge = document.getElementById('expBadge');
  const reminderBadge = document.getElementById('reminderBadge');
  const packSummary = document.getElementById('packSummary');
  const packPairingWarn = document.getElementById('packPairingWarn');
  const packList = document.getElementById('packList');
  const expSummary = document.getElementById('expSummary');
  const expList = document.getElementById('expList');
  const dropZone = document.getElementById('dropZone');

  // Download Wizard elements
  const wizardBackdrop = document.getElementById('downloadWizardBackdrop');
  const dlWizardSubtitle = document.getElementById('dlWizardSubtitle');
  const dlMirrorSelect = document.getElementById('dlMirrorSelect');
  const dlSingleThreadToggle = document.getElementById('dlSingleThreadToggle');
  const dlDiskFree = document.getElementById('dlDiskFree');
  const dlMirrorChips = document.getElementById('dlMirrorChips');
  const dlErrorBanner = document.getElementById('dlErrorBanner');
  const dlPackList = document.getElementById('dlPackList');
  const btnDlStart = document.getElementById('btnDlStart');
  const btnDlPause = document.getElementById('btnDlPause');
  const btnDlResume = document.getElementById('btnDlResume');
  const btnDlCancel = document.getElementById('btnDlCancel');

  let latestSnapshot = null;
  let overlayWindow = null;
  let autoOpenedWizardOnce = false;
  const selectedForDownload = new Set();

  function formatSize(bytes) {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '--';
    if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GiB';
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MiB';
    return (bytes / 1024).toFixed(0) + ' KiB';
  }

  function formatSpeed(bps) {
    if (!bps || bps <= 0) return '';
    if (bps >= 1024 * 1024) return (bps / (1024 * 1024)).toFixed(2) + ' MB/s';
    return (bps / 1024).toFixed(0) + ' KB/s';
  }

  function applySnapshotToOverlay() {
    if (!latestSnapshot || !overlayWindow || !overlayWindow.MagiaOfflineOverlay) return;
    overlayWindow.MagiaOfflineOverlay.apply(latestSnapshot.overlayState);
  }

  async function sendDownloadAction(payload) {
    try {
      let snap;
      if (window.magiaDesktop && typeof window.magiaDesktop.downloadAction === 'function') {
        snap = await window.magiaDesktop.downloadAction(payload);
      } else {
        snap = await apiPost('/_launcher/api/download', payload);
      }
      if (snap) renderDesktopChrome(snap);
    } catch (err) {
      dlErrorBanner.hidden = false;
      dlErrorBanner.textContent = String(err && err.message ? err.message : err);
    }
  }

  function renderDownloadWizard(snap) {
    const packs = snap.packs;
    const dl = snap.downloader;
    if (!dl) return;

    const requiredTotal = packs.items.filter((i) => i.required).length;
    const requiredPresent = requiredTotal - packs.missingRequired.length;
    const manifestHint = dl.manifestConfigured
      ? `清单版本 ${dl.manifestVersion || 'custom'}`
      : '未配置在线清单（可使用本地 ZIP / 信封导入，或加载签名清单）';
    dlWizardSubtitle.textContent =
      `基础可玩层：${requiredPresent}/${requiredTotal} · 全部资源包：${packs.presentCount}/${packs.totalCount} · ${manifestHint}`;

    dlDiskFree.textContent =
      dl.diskFreeBytes != null ? `可用磁盘：${formatSize(dl.diskFreeBytes)}` : '可用磁盘：未知';
    dlSingleThreadToggle.checked = Boolean(dl.singleThreadReliable);

    // Mirror selector
    dlMirrorSelect.innerHTML = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.textContent = dl.activeMirrorId ? `自动选线（当前：${dl.activeMirrorId}）` : '自动选线';
    dlMirrorSelect.appendChild(autoOpt);
    for (const m of dl.mirrors || []) {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.textContent = m.label;
      dlMirrorSelect.appendChild(opt);
    }
    dlMirrorSelect.value = dl.preferredMirrorId || '';

    // Mirror health chips
    dlMirrorChips.innerHTML = '';
    const now = Date.now();
    for (const m of dl.mirrors || []) {
      const span = document.createElement('span');
      const cooling = m.cooldownUntilMs && m.cooldownUntilMs > now;
      span.className = 'pill ' + (cooling ? 'err' : m.speedBytesPerSec ? 'ok' : '');
      const stats = [];
      if (m.latencyMs != null) stats.push(`${m.latencyMs}ms`);
      if (m.speedBytesPerSec != null) stats.push(formatSpeed(m.speedBytesPerSec));
      if (cooling) stats.push(`冷却 ${Math.ceil((m.cooldownUntilMs - now) / 1000)}s`);
      span.textContent = `${m.label}${stats.length ? ' · ' + stats.join(' / ') : ''}`;
      dlMirrorChips.appendChild(span);
    }

    if (dl.lastError) {
      dlErrorBanner.hidden = false;
      dlErrorBanner.textContent = dl.lastError;
    } else {
      dlErrorBanner.hidden = true;
    }

    btnDlPause.disabled = !dl.running;
    btnDlResume.disabled = !dl.paused;
    btnDlCancel.disabled = !dl.running && !dl.paused;

    const taskMap = new Map((dl.tasks || []).map((t) => [t.fileName, t]));
    dlPackList.innerHTML = '';
    for (const item of packs.items) {
      const task = taskMap.get(item.fileName);
      if (!item.present && item.required && selectedForDownload.size === 0) {
        selectedForDownload.add(item.fileName);
      }

      const li = document.createElement('li');
      li.className = 'wizard-pack-row' + (!item.present && item.required ? ' missing' : '');

      const top = document.createElement('div');
      top.className = 'wizard-pack-top';

      const left = document.createElement('div');
      left.className = 'wizard-pack-left';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedForDownload.has(item.fileName);
      cb.addEventListener('change', () => {
        if (cb.checked) selectedForDownload.add(item.fileName);
        else selectedForDownload.delete(item.fileName);
      });
      const tier = document.createElement('span');
      tier.className = 'tier-tag' + (item.required ? '' : ' media');
      tier.textContent = item.required ? '基础' : '媒体';

      const labelWrap = document.createElement('div');
      labelWrap.innerHTML = `<strong>${item.fileName}</strong> <span class="meta">${item.description}</span>`;
      left.appendChild(cb);
      left.appendChild(tier);
      left.appendChild(labelWrap);

      const right = document.createElement('div');
      right.className = 'wizard-pack-right';
      const statusText = document.createElement('span');
      statusText.className = 'meta';
      if (task && ['queued', 'downloading', 'verifying', 'paused', 'failed'].includes(task.status)) {
        const pct = task.totalBytes > 0 ? Math.round((task.downloadedBytes / task.totalBytes) * 100) : 0;
        const spd = formatSpeed(task.speedBytesPerSec);
        statusText.textContent =
          task.status === 'downloading'
            ? `下载中 ${pct}% (${task.completedChunks}/${task.totalChunks}块${spd ? ' · ' + spd : ''})`
            : task.status === 'verifying'
              ? '校验 SHA-256 中…'
              : task.status === 'paused'
                ? `已暂停 ${pct}%`
                : task.status === 'queued'
                  ? '排队中'
                  : `失败：${task.error || 'unknown'}`;
      } else {
        statusText.textContent = item.present ? `已就绪 (${formatSize(item.bytes)})` : item.required ? '缺失(必需)' : '未安装';
      }

      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.textContent = '重下';
      retryBtn.addEventListener('click', () => {
        sendDownloadAction({ action: 'retryPack', fileName: item.fileName, clearPart: true });
      });

      right.appendChild(statusText);
      right.appendChild(retryBtn);
      top.appendChild(left);
      top.appendChild(right);
      li.appendChild(top);

      if (task && task.totalBytes > 0 && task.status !== 'idle') {
        const pct = Math.min(100, Math.round((task.downloadedBytes / task.totalBytes) * 100));
        const bar = document.createElement('div');
        bar.className = 'progress-bar';
        const fill = document.createElement('div');
        fill.className = 'progress-fill';
        fill.style.width = `${pct}%`;
        bar.appendChild(fill);
        li.appendChild(bar);
      }

      dlPackList.appendChild(li);
    }
  }

  function renderDesktopChrome(snap) {
    latestSnapshot = snap;
    const packs = snap.packs;
    packBadge.textContent = `资源包：${packs.presentCount}/${packs.totalCount}`;
    packBadge.className = 'pill ' + (packs.missingRequired.length === 0 ? 'ok' : 'err');

    const bindingVer = packs.binding && packs.binding.contentVersion ? ` · 基线 ${packs.binding.contentVersion}` : '';
    packSummary.textContent = `已挂载 ${packs.presentCount}/${packs.totalCount} 个包，共 ${formatSize(packs.totalBytes)}${bindingVer}`;
    if (packs.pairingWarning) {
      packPairingWarn.hidden = false;
      packPairingWarn.textContent = packs.pairingWarning;
    } else {
      packPairingWarn.hidden = true;
    }

    packList.innerHTML = '';
    for (const item of packs.items) {
      const li = document.createElement('li');
      if (!item.present && item.required) li.className = 'missing';
      const left = document.createElement('div');
      left.innerHTML = `<strong>${item.fileName}</strong><div class="meta">${item.description}</div>`;
      const right = document.createElement('div');
      right.className = 'meta';
      right.textContent = item.present ? formatSize(item.bytes) : item.required ? '缺失(必需)' : '未安装';
      li.appendChild(left);
      li.appendChild(right);
      packList.appendChild(li);
    }

    const exps = snap.expansions || [];
    const guard = snap.expansionGuard;
    expBadge.textContent = guard && !guard.allowed
      ? `扩展包拦截 (${guard.blocking.length})`
      : `扩展包：${exps.length}`;
    expBadge.className = 'pill ' + (guard && !guard.allowed ? 'err' : 'ok');
    expSummary.textContent = exps.length
      ? `已发现 ${exps.length} 个扩展包`
      : 'user-data/expansions/ 暂无扩展包（纯净原版模式，支持安卓互通存档）。';
    expList.innerHTML = '';
    for (const exp of exps) {
      const li = document.createElement('li');
      const m = exp.manifest;
      li.innerHTML = `<div><strong>${m ? m.name : exp.id}</strong><div class="meta">${exp.id} · ${m ? m.contentType : 'invalid'}</div></div><div class="meta">${exp.valid ? 'v' + m.version : '校验失败'}</div>`;
      expList.appendChild(li);
    }

    if (snap.historyReminder && snap.historyReminder.due && snap.historyReminder.message) {
      reminderBadge.hidden = false;
      reminderBadge.textContent = `抽卡历史提醒 (${snap.historyReminder.count} 条)`;
    } else {
      reminderBadge.hidden = true;
    }

    renderDownloadWizard(snap);
    if (!autoOpenedWizardOnce && packs.missingRequired.length > 0) {
      autoOpenedWizardOnce = true;
      wizardBackdrop.hidden = false;
    }

    applySnapshotToOverlay();
  }

  async function apiGet(url) {
    const res = await fetch(url, { cache: 'no-store' });
    return res.json();
  }

  async function apiPost(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    return res.json();
  }

  // Modal helpers so Electron never uses blocked window.prompt / window.confirm
  function showModal(opts) {
    const backdrop = document.getElementById('modalBackdrop');
    const titleEl = document.getElementById('modalTitle');
    const msgEl = document.getElementById('modalMessage');
    const inputEl = document.getElementById('modalInput');
    const okBtn = document.getElementById('modalOk');
    const cancelBtn = document.getElementById('modalCancel');

    titleEl.textContent = opts.title || '';
    if (opts.message) {
      msgEl.hidden = false;
      msgEl.textContent = opts.message;
    } else {
      msgEl.hidden = true;
    }
    if (opts.prompt) {
      inputEl.hidden = false;
      inputEl.value = opts.defaultValue || '';
    } else {
      inputEl.hidden = true;
    }
    backdrop.hidden = false;
    if (opts.prompt) {
      setTimeout(() => {
        inputEl.focus();
        inputEl.select();
      }, 10);
    }

    return new Promise((resolve) => {
      const cleanup = () => {
        backdrop.hidden = true;
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        inputEl.onkeydown = null;
      };
      okBtn.onclick = () => {
        const val = opts.prompt ? inputEl.value : true;
        cleanup();
        resolve(val);
      };
      cancelBtn.onclick = () => {
        cleanup();
        resolve(opts.prompt ? null : false);
      };
      inputEl.onkeydown = (e) => {
        if (e.key === 'Enter') okBtn.click();
        if (e.key === 'Escape') cancelBtn.click();
      };
    });
  }

  // Bridge exposed to the unmodified vendor-overlay iframe
  window.__desktopOverlaySend = async function (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed.command === 'manageProfile' && ['createNew', 'createProgress', 'createFull', 'fork', 'rename'].includes(parsed.action)) {
        const defaultName =
          parsed.action === 'createNew' ? '新号存档' :
          parsed.action === 'createProgress' ? '进度存档' :
          parsed.action === 'createFull' ? '全解锁存档' :
          parsed.action === 'fork' ? '存档副本' : '新名称';
        const val = await showModal({ title: '输入存档名称', prompt: true, defaultValue: defaultName });
        if (!val || !val.trim()) return;
        parsed.promptValue = val.trim();
        rawJson = JSON.stringify(parsed);
      } else if (parsed.command === 'manageProfile' && parsed.action === 'reset') {
        const ok = await showModal({
          title: '清除此档进度',
          message: '确认清除当前槽位进度吗？清档前会自动保留一份可还原备份。',
        });
        if (!ok) return;
        parsed.confirmed = true;
        rawJson = JSON.stringify(parsed);
      } else if (parsed.command === 'deleteProfiles') {
        const count = Array.isArray(parsed.selections) ? parsed.selections.length : 0;
        const ok = await showModal({
          title: '删除存档',
          message: `确认永久删除选中的 ${count} 个独立存档吗？此操作不可撤销。`,
        });
        if (!ok) return;
        parsed.confirmed = true;
        rawJson = JSON.stringify(parsed);
      }

      if (window.magiaDesktop && typeof window.magiaDesktop.launcherCommand === 'function') {
        const snap = await window.magiaDesktop.launcherCommand(rawJson);
        if (snap) renderDesktopChrome(snap);
      } else {
        const snap = await apiPost('/_launcher/api/command', { rawJson });
        if (snap) renderDesktopChrome(snap);
      }
    } catch (err) {
      console.error('[launcher] command error:', err);
    }
  };

  window.__desktopOverlayMounted = function (win) {
    overlayWindow = win;
    applySnapshotToOverlay();
  };

  async function importPackPath(filePath) {
    try {
      let res;
      if (window.magiaDesktop && typeof window.magiaDesktop.importLocalPack === 'function') {
        res = await window.magiaDesktop.importLocalPack(filePath || '');
      } else {
        res = await apiPost('/_launcher/api/import-pack', { filePath: filePath || '' });
      }
      if (res && res.snapshot) renderDesktopChrome(res.snapshot);
    } catch (err) {
      await showModal({ title: '导入资源包失败', message: String(err && err.message ? err.message : err) });
    }
  }

  document.getElementById('btnStoryStudio').addEventListener('click', async () => {
    try {
      if (window.magiaDesktop && typeof window.magiaDesktop.openStoryStudio === 'function') {
        await window.magiaDesktop.openStoryStudio();
      } else {
        await apiPost('/_launcher/api/story-studio', {});
      }
    } catch (err) {
      await showModal({ title: '打开映写台失败', message: String(err && err.message ? err.message : err) });
    }
  });
  document.getElementById('btnToggleDrawer').addEventListener('click', () => {
    drawer.hidden = !drawer.hidden;
  });
  document.getElementById('btnImportPack').addEventListener('click', () => importPackPath(''));
  document.getElementById('btnDrawerImportPack').addEventListener('click', () => importPackPath(''));
  document.getElementById('btnWizardImportPack').addEventListener('click', () => importPackPath(''));

  document.getElementById('btnDownloadWizard').addEventListener('click', () => {
    wizardBackdrop.hidden = false;
    if (latestSnapshot) renderDownloadWizard(latestSnapshot);
  });
  document.getElementById('btnCloseWizard').addEventListener('click', () => {
    wizardBackdrop.hidden = true;
  });
  dlMirrorSelect.addEventListener('change', () => {
    sendDownloadAction({ action: 'setMirror', mirrorId: dlMirrorSelect.value || null });
  });
  document.getElementById('btnProbeMirrors').addEventListener('click', () => {
    sendDownloadAction({ action: 'probeMirrors' });
  });
  dlSingleThreadToggle.addEventListener('change', () => {
    sendDownloadAction({ action: 'setSingleThread', enabled: dlSingleThreadToggle.checked });
  });
  document.getElementById('btnDlSelectBasic').addEventListener('click', () => {
    if (!latestSnapshot) return;
    selectedForDownload.clear();
    for (const item of latestSnapshot.packs.items) {
      if (!item.present && item.required) selectedForDownload.add(item.fileName);
    }
    renderDownloadWizard(latestSnapshot);
  });
  document.getElementById('btnDlSelectAllMissing').addEventListener('click', () => {
    if (!latestSnapshot) return;
    selectedForDownload.clear();
    for (const item of latestSnapshot.packs.items) {
      if (!item.present) selectedForDownload.add(item.fileName);
    }
    renderDownloadWizard(latestSnapshot);
  });
  btnDlStart.addEventListener('click', () => {
    sendDownloadAction({ action: 'start', fileNames: Array.from(selectedForDownload) });
  });
  btnDlPause.addEventListener('click', () => sendDownloadAction({ action: 'pause' }));
  btnDlResume.addEventListener('click', () => sendDownloadAction({ action: 'resume' }));
  btnDlCancel.addEventListener('click', () => sendDownloadAction({ action: 'cancel' }));

  // Drag & drop local ZIP / envelope support
  ['dragenter', 'dragover'].forEach((ev) => {
    dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    dropZone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropZone.classList.remove('dragover');
    });
  });
  dropZone.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file && file.path) {
      importPackPath(file.path);
    }
  });

  if (window.magiaDesktop && typeof window.magiaDesktop.onLauncherState === 'function') {
    window.magiaDesktop.onLauncherState((snap) => renderDesktopChrome(snap));
  }

  // Shared Diagnostic Log Modal & Hotkeys in Launcher top bar
  const btnDiagLog = document.getElementById('btnDiagLog');
  const diagErrBadge = document.getElementById('diagErrBadge');
  window.addEventListener('error', (ev) => {
    if (window.magiaDesktop && window.magiaDesktop.diagnostics) {
      const msg = ev && ev.message ? String(ev.message) : 'launcher window.onerror';
      const loc = ev && ev.filename ? ` (${ev.filename}:${ev.lineno || 0})` : '';
      window.magiaDesktop.diagnostics.reportEvent({
        level: 'ERROR',
        source: 'LAUNCHER',
        message: msg + loc,
      });
    }
  });
  window.addEventListener('unhandledrejection', (ev) => {
    if (window.magiaDesktop && window.magiaDesktop.diagnostics) {
      const reason = ev && ev.reason;
      const text = reason && reason.stack ? String(reason.stack) : String(reason || 'unhandledrejection');
      window.magiaDesktop.diagnostics.reportEvent({
        level: 'ERROR',
        source: 'LAUNCHER',
        message: 'UnhandledRejection: ' + text,
      });
    }
  });

  function isLauncherEditableFocused() {
    const checkDoc = (doc) => {
      if (!doc || !doc.activeElement) return false;
      const el = doc.activeElement;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el.isContentEditable);
    };
    if (checkDoc(document)) return true;
    try {
      if (frame && frame.contentDocument && checkDoc(frame.contentDocument)) return true;
    } catch (_) {}
    return false;
  }

  let launcherDiagModal = null;
  let launcherDiagRecorder = null;
  let launcherDiagSettings = { recordAudio: true };

  if (typeof window.DesktopDiagnosticRecorder === 'function') {
    launcherDiagRecorder = new window.DesktopDiagnosticRecorder({
      getRoute: () => 'launcher',
    });
  }
  if (typeof window.DesktopDiagnosticModal === 'function') {
    launcherDiagModal = new window.DesktopDiagnosticModal({
      collectStageSnapshot: () => ({
        view: 'launcher',
        packsPresent: latestSnapshot && latestSnapshot.packs ? latestSnapshot.packs.presentCount : 0,
        packsTotal: latestSnapshot && latestSnapshot.packs ? latestSnapshot.packs.totalCount : 0,
        expansionsCount: latestSnapshot && Array.isArray(latestSnapshot.expansions) ? latestSnapshot.expansions.length : 0,
      }),
      onSettingsUpdated: (st) => applyLauncherDiagState(st),
    });
    window.__MAGIA_DIAG_MODAL__ = launcherDiagModal;
  }

  function applyLauncherDiagState(st) {
    if (!st) return;
    if (st.settings) launcherDiagSettings = st.settings;
    const count = Number(st.unreadErrorCount || 0);
    if (diagErrBadge) {
      if (count > 0) {
        diagErrBadge.textContent = count > 99 ? '99+' : String(count);
        diagErrBadge.classList.remove('hidden');
      } else {
        diagErrBadge.textContent = '0';
        diagErrBadge.classList.add('hidden');
      }
    }
    if (launcherDiagModal) launcherDiagModal.applyState(st);
  }

  if (btnDiagLog && launcherDiagModal) {
    btnDiagLog.addEventListener('click', () => launcherDiagModal.toggle());
  }

  if (window.magiaDesktop && window.magiaDesktop.diagnostics) {
    void window.magiaDesktop.diagnostics.getState().then((st) => applyLauncherDiagState(st));
    window.magiaDesktop.diagnostics.onState((st) => applyLauncherDiagState(st));
    window.magiaDesktop.diagnostics.onHotkey((key) => {
      if (isLauncherEditableFocused()) return;
      if (key === 'F8' && launcherDiagModal) {
        launcherDiagModal.toggle();
      } else if (key === 'F9' && launcherDiagRecorder) {
        void launcherDiagRecorder.toggleManualRecording({ recordAudio: Boolean(launcherDiagSettings.recordAudio) });
      } else if (key === 'F10' && launcherDiagRecorder) {
        void launcherDiagRecorder.saveReplayBuffer();
      } else if (key === 'F12') {
        void window.magiaDesktop.diagnostics.captureScreenshot({ fullWindow: true, reason: 'manual' });
      }
    });
  }

  window.addEventListener('beforeunload', () => {
    if (launcherDiagRecorder) launcherDiagRecorder.dispose();
  });

  async function boot() {
    let snap;
    if (window.magiaDesktop && typeof window.magiaDesktop.getLauncherState === 'function') {
      snap = await window.magiaDesktop.getLauncherState();
    } else {
      snap = await apiGet('/_launcher/api/state');
    }
    latestSnapshot = snap;
    frame.src = `/_launcher/vendor/index.html#${snap.token}`;
    renderDesktopChrome(snap);
  }

  boot().catch((err) => console.error('[launcher] boot failed:', err));
})();
