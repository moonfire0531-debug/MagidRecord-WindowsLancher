/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { ZipVfs } = require('@magia/web-middleware');
const {
  StoryDisplayType,
  createStoryTurnQueue,
  parseStoryJson,
} = require('../dist/index.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const EXTERNAL_PACKS_DIR = path.join(REPO_ROOT, 'runtime-assets', 'external-packs');

function classifyScenarioKey(relPath) {
  // resource/scenario/json/<category>/...
  const rest = relPath.slice('resource/scenario/json/'.length);
  if (rest.startsWith('adv/')) {
    const parts = rest.split('/');
    return { category: `adv/${parts[1] || 'other'}`, displayType: StoryDisplayType.Adv };
  }
  if (rest.startsWith('charaOneShot/')) {
    return { category: 'charaOneShot', displayType: StoryDisplayType.OneShot };
  }
  if (rest.startsWith('oneShot/')) {
    return { category: 'oneShot', displayType: StoryDisplayType.OneShot };
  }
  if (rest.startsWith('general/')) {
    return { category: 'general', displayType: StoryDisplayType.General };
  }
  return { category: 'other', displayType: StoryDisplayType.Adv };
}

test('full real-world scenario corpus regression (14,233+ JSONs parse + first-turn compile zero crashes)', (t) => {
  if (!fs.existsSync(EXTERNAL_PACKS_DIR)) {
    t.skip('runtime-assets/external-packs not present (CI environment without game packs)');
    return;
  }

  const vfs = new ZipVfs(EXTERNAL_PACKS_DIR);
  t.after(() => vfs.close());

  if (vfs.stats.packCount === 0) {
    t.skip('No external packs mounted in runtime-assets/external-packs');
    return;
  }

  const t0 = Date.now();
  const keys = vfs
    .listKeys('resource/scenario/json/')
    .filter((k) => k.endsWith('.json'))
    .sort();

  const byCategory = {};
  let totalGroups = 0;
  let totalTurns = 0;
  let totalCommands = 0;
  let totalIgnoredTurnKeys = 0;
  let totalIgnoredInlineTags = 0;
  let branchCount = 0;
  const failures = [];

  for (const key of keys) {
    const { category, displayType: baseDisplayType } = classifyScenarioKey(key);
    byCategory[category] = (byCategory[category] || 0) + 1;

    try {
      const entry = vfs.read(key);
      if (!entry) {
        failures.push({ key, error: 'ZipVfs returned null' });
        continue;
      }

      const rawText = entry.data.toString('utf8');
      const storyId = path.basename(key, '.json');
      const parsed = parseStoryJson(rawText, {
        displayType: baseDisplayType,
        storyId,
        userName: '环彩羽',
      });

      const effectiveDisplayType =
        baseDisplayType === StoryDisplayType.Adv && parsed.skipTransitions.length > 0
          ? StoryDisplayType.BranchAdv
          : baseDisplayType;
      if (effectiveDisplayType === StoryDisplayType.BranchAdv) {
        branchCount += 1;
      }

      totalGroups += parsed.stats.groupCount;
      totalTurns += parsed.stats.turnCount;
      totalCommands += parsed.stats.commandCount;
      totalIgnoredTurnKeys += parsed.stats.ignoredTurnKeys;
      totalIgnoredInlineTags += parsed.stats.ignoredInlineTags;

      // Instantiate matching TurnQueue and execute first step with zero-throw mock host
      const queue = createStoryTurnQueue({
        displayType: effectiveDisplayType,
        story: parsed,
        storyId,
        host: {
          onCommand: () => 'sync',
        },
      });
      queue.step(0.016);
    } catch (err) {
      failures.push({
        key,
        error: err && err.stack ? err.stack : String(err),
      });
      if (failures.length >= 10) break;
    }
  }

  const elapsedMs = Date.now() - t0;
  console.log(
    `[corpus-regression] Scanned ${keys.length} scenario JSONs in ${elapsedMs}ms: ` +
      `groups=${totalGroups}, turns=${totalTurns}, commands=${totalCommands}, ` +
      `branchStories=${branchCount}, ignoredTurnKeys=${totalIgnoredTurnKeys}, ` +
      `ignoredInlineTags=${totalIgnoredInlineTags}, failures=${failures.length}`
  );
  console.log('[corpus-regression] Categories:', JSON.stringify(byCategory));

  assert.equal(failures.length, 0, `Corpus failures:\n${JSON.stringify(failures, null, 2)}`);
  assert.ok(
    keys.length >= 14233,
    `Expected at least 14,233 real scenario JSON files, got ${keys.length}`
  );
});
