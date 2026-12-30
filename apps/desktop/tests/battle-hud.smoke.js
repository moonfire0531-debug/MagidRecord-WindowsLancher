/* SPDX-License-Identifier: GPL-3.0-only */
// Run inside the actual renderer by smoke-m5a, before it plays the first turn.
(async () => {
  const bs = window.__MAGIA_BATTLE_STAGE__;
  const stage = document.getElementById('battleStageLayer');
  const query = (selector) => {
    const el = stage.querySelector(selector);
    if (!el) throw Error('Missing battle HUD element ' + selector);
    return el;
  };
  const check = (ok, message) => { if (!ok) throw Error('Battle HUD: ' + message); };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const key = (key) => window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
  const center = (el) => {
    const r = el.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  };
  const hit = (el) => document.elementFromPoint(...center(el));
  const click = (selector) => {
    const el = query(selector);
    check(el.contains(hit(el)), selector + ' is covered');
    el.click();
  };
  const press = (el, type, moveX = 0) => {
    const [x, y] = center(el);
    el.dispatchEvent(new PointerEvent(type, {
      pointerId: 42, isPrimary: true, clientX: x + moveX, clientY: y, button: 0, bubbles: true,
    }));
  };

  const stageRect = stage.getBoundingClientRect();
  const discs = [...stage.querySelectorAll('#battleDiscRow .battle-disc-card')];
  const centers = discs.map((el) => Math.round((center(el)[0] - stageRect.x) * 1024 / stageRect.width));
  check(centers.length === 5 && centers.every((x, i) => Math.abs(x - (224 + i * 144)) <= 3),
    'disc row moved: ' + centers.join(','));
  for (const scene of ['command', 'skill', 'combo', 'mp', 'battle', 'winner', 'defeat', 'alignment', 'arrow', 'cutin', 'connect',
    'charge', 'treasure', 'magiaButton', 'skillButton', 'skillIcon']) {
    check(bs.hudEffects.assets.has(scene), 'unavailable scene ' + scene);
  }
  const skillButton = query('#battleSkillDrawerBtn');
  const orb = bs.hudEffects.orbs.get(skillButton);
  const magia = bs.hudEffects.assets.get('magiaButton');
  check(magia.imagesByAtlas.get('magia_b_back.png')?.naturalWidth === 130, 'wrong DISK rim');
  check(orb?.canvas.isConnected && bs.hudEffects.orbs.size === 2, 'missing deck button armatures');
  click('#battleSkillDrawerBtn');
  check(orb.state === 'return' && orb.instance.movementName === 'to_skill', 'skill button transition');
  key('Escape');
  check(orb.instance.movementName === 'to_disk' && !bs.skillDrawerOpen, 'return to deck transition');
  await wait(80);
  check(bs.armatureRenderer.markerAsset?.armature.movements.has('connect_marker_03'), 'missing grid markers');
  const enemy = query('.battle-sd-unit-hud.side-enemy .battle-sd-hitbox');
  const firstDisc = query('#battleDiscRow .battle-disc-card');
  press(firstDisc, 'pointerdown');
  press(firstDisc, 'pointercancel');
  press(enemy, 'pointerup');
  check(!bs.discGesture && !bs.getDiagnostics().selectedCount, 'cancelled disc was selected');
  press(firstDisc, 'pointerdown');
  press(enemy, 'pointerup');
  check(bs.getDiagnostics().selectedCount === 1 && !bs.discGesture, 'normal disc release over the field');
  check(bs.hudEffects.active.get('command')?.clip.endsWith('1'), 'missing first disc bonus');
  click('#battleDiscRow [data-disc-idx="1"]');
  check(bs.hudEffects.active.get('command')?.clip.endsWith('2'), 'missing second disc bonus');
  click('.battle-sq-disc[data-sel-idx="0"]');
  check(bs.getDiagnostics().selectedCount === 1 && !bs.hudEffects.active.size, 'queue cancellation');

  click('#battlePauseBtn');
  await wait(90);
  const frame = bs.getDiagnostics().armatureFramesRendered;
  const backdrop = query('#battleModalBackdrop');
  check(backdrop.contains(hit(query('#battleDiscRow [data-disc-idx="2"]'))), 'deck above MENU');
  key('3');
  key('a');
  key('v');
  check(bs.getDiagnostics().selectedCount === 1 && !bs.autoEnabled && bs.stageMode === 'sd',
    'shortcut reached the battlefield through MENU');
  click('#battlePauseHelpBtn');
  const help = [];
  for (let i = 0; i < 4; i++) {
    click('.battle-help-tab-btn[data-tab="' + i + '"]');
    const img = query('.battle-help-page-img');
    await img.decode();
    help.push(new URL(img.src).searchParams.get('frame'));
    const selected = query('.battle-help-tab-btn[aria-pressed="true"]');
    check(selected.dataset.tab === String(i) && selected.querySelector('img').src.endsWith('_02.png'),
      'help tab lost selection');
    check(img.naturalWidth > 300 && help[i] === 'qb_help_0' + (6 + i) + '.png', 'invalid help page ' + i);
  }
  click('#battleHelpBackBtn');
  click('#battlePauseAutoSetBtn');
  for (const name of ['Skill', 'Magia', 'Connect']) {
    const buttons = [...query('#battleAutoOpt' + name).parentElement.querySelectorAll('button')];
    check(buttons.length === 3 && buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').length === 1,
      'invalid Auto options for ' + name);
  }
  key('Escape');
  click('#battlePauseRetireBtn');
  click('#battleRetireCancelBtn');
  click('#battlePauseDetailBtn');
  check(bs.unitDetailOpen && bs.presentationPaused, 'MENU detail lost pause');
  key('Escape');
  await wait(120);
  check(bs.pauseModalOpen && bs.getDiagnostics().armatureFramesRendered === frame,
    'simulation advanced behind a modal');
  click('#battlePauseResumeBtn');
  // Deliver the mutation that releases inert before the next user input.
  await Promise.resolve();
  check(!bs.presentationPaused && bs.getDiagnostics().selectedCount === 1, 'resume lost a selection');
  for (const [open, close] of [
    ['Help', 'HelpClose'], ['AutoSet', 'AutoSetClose'], ['Retire', 'RetireClose'],
  ]) {
    click('#battlePauseBtn');
    click('#battlePause' + open + 'Btn');
    click('#battle' + close + 'Btn');
    await Promise.resolve();
    check(!bs.presentationPaused && !bs.pauseModalOpen && !bs.subModalKind &&
      bs.getDiagnostics().selectedCount === 1, 'X did not return to the queued disc from ' + open);
  }
  click('.battle-sq-disc');
  const unit = query('.battle-sd-unit-hud.side-player .battle-sd-hitbox');
  press(unit, 'pointerdown');
  press(unit, 'pointermove', 80);
  check(!bs.pendingHold && !bs.unitDetailOpen, 'drag did not cancel inspection');
  press(unit, 'pointerup', 80);
  press(unit, 'pointerdown');
  await wait(530);
  press(unit, 'pointerup');
  check(bs.unitDetailOpen && bs.presentationPaused, 'long press did not open inspection');
  key('Escape');
  check(!bs.unitDetailOpen && !bs.presentationPaused && bs.getDiagnostics().selectedCount === 0,
    'inspection did not return to an empty queue');
  await Promise.resolve();
  click('.battle-sd-unit-hud.side-player .battle-sd-hitbox');
  check(bs.unitDetailOpen && !bs.skillDrawerOpen, 'tapping an ally must inspect them');
  // Let the modal observer move focus and cancel the original press first.
  await wait(60);
  const skill = stage.querySelector('button.battle-qus-card');
  if (skill) {
    press(skill, 'pointerdown');
    await wait(530);
    check(!!stage.querySelector('.battle-qus-description'), 'missing skill description');
    press(skill, 'pointerup');
    check(!stage.querySelector('.battle-qus-description'), 'description stayed after release');
  }
  key('Escape');
  return { centers, help, pauseStable: true, holdInspection: true, modalIsolation: true, nestedClose: true };
})()
