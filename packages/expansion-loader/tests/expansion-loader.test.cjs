/* SPDX-License-Identifier: GPL-3.0-only */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  validateExpansionManifest,
  scanExpansionsDir,
  checkSlotExpansionGuard,
} = require('../dist/index.js');

test('validateExpansionManifest enforces cosmetic/gameplay separation and ID floor', () => {
  const okCosmetic = validateExpansionManifest({
    schema: 'magia.expansion/v1',
    id: 'com.example.hd-portraits',
    name: 'HD Portraits',
    version: '1.0.0',
    minHostVersion: '0.1.0',
    contentType: 'cosmetic',
    capabilities: ['assets', 'localization'],
  });
  assert.equal(okCosmetic.valid, true);

  const badCosmetic = validateExpansionManifest({
    schema: 'magia.expansion/v1',
    id: 'com.example.cheat',
    name: 'Cheat',
    version: '1.0.0',
    minHostVersion: '0.1.0',
    contentType: 'cosmetic',
    capabilities: ['chara'],
  });
  assert.equal(badCosmetic.valid, false);
  assert.ok(badCosmetic.errors.some((e) => e.includes('cosmetic')));

  const badIdRange = validateExpansionManifest({
    schema: 'magia.expansion/v1',
    id: 'com.example.new-chara',
    name: 'New Chara',
    version: '1.0.0',
    minHostVersion: '0.1.0',
    contentType: 'gameplay',
    capabilities: ['chara', 'gacha'],
    idRanges: { chara: { min: 1001, max: 1010 } },
  });
  assert.equal(badIdRange.valid, false);
  assert.ok(badIdRange.errors.some((e) => e.includes('900000')));

  const okGameplay = validateExpansionManifest({
    schema: 'magia.expansion/v1',
    id: 'com.example.new-chara',
    name: 'New Chara',
    version: '1.2.0',
    minHostVersion: '0.1.0',
    contentType: 'gameplay',
    capabilities: ['chara', 'gacha'],
    idRanges: { chara: { min: 900100, max: 900199 } },
  });
  assert.equal(okGameplay.valid, true);
});

test('scanExpansionsDir + checkSlotExpansionGuard blocks missing gameplay and warns on missing cosmetic', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'magia-exp-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const exp1Dir = path.join(dir, 'hd-ui');
  fs.mkdirSync(exp1Dir, { recursive: true });
  fs.writeFileSync(
    path.join(exp1Dir, 'expansion.json'),
    JSON.stringify({
      schema: 'magia.expansion/v1',
      id: 'com.example.hd-ui',
      name: 'HD UI',
      version: '1.0.0',
      minHostVersion: '0.1.0',
      contentType: 'cosmetic',
      capabilities: ['assets'],
    })
  );

  const discovered = scanExpansionsDir(dir);
  assert.equal(discovered.length, 1);
  assert.equal(discovered[0].valid, true);

  // Missing cosmetic -> allowed with warning
  const resCosmetic = checkSlotExpansionGuard(
    [{ id: 'com.example.missing-bgm', version: '1.0.0', contentType: 'cosmetic' }],
    discovered
  );
  assert.equal(resCosmetic.allowed, true);
  assert.equal(resCosmetic.blocking.length, 0);
  assert.equal(resCosmetic.warnings.length, 1);

  // Missing gameplay -> blocked!
  const resGameplay = checkSlotExpansionGuard(
    [
      { id: 'com.example.hd-ui', version: '1.0.0', contentType: 'cosmetic' },
      { id: 'com.example.custom-story', version: '2.0.0', contentType: 'gameplay' },
    ],
    discovered
  );
  assert.equal(resGameplay.allowed, false);
  assert.equal(resGameplay.blocking.length, 1);
  assert.equal(resGameplay.blocking[0].id, 'com.example.custom-story');
});
