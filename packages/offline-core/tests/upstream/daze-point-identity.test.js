/* SPDX-License-Identifier: GPL-3.0-only */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const raid = require('../src/event-singleraid-known-points');

for (const [eventId, sectionId, otherEdition, stamp] of [
    [1008, 500822, 510922, '2017/11/29 12:00:00'],
    [1109, 510922, 500822, '2020/09/09 12:00:00']
]) {
    const userId = 'slot-a';
    const read = raid['displayDaze' + eventId];
    const point = {
        userId, eventId, sectionId, pointId: 12, status: 'NEW',
        point: { userId, eventId, sectionId, pointId: 12, areaNo: 2, areaSubNo: 2,
            pointType: 'SMALL', displayCharaName: 'speaker', displayCharaMessage: 'line' }
    };
    const wrongArea = { ...point, sectionId: sectionId - 1 };
    const wrongEdition = { ...point, sectionId: otherEdition };
    const foreign = { ...point, point: { ...point.point, userId: 'slot-b', displayCharaMessage: 'foreign' } };
    const questBattleId = sectionId * 10 + 1;
    const section = { sectionId, userId, canPlay: true, cleared: true, clearedAt: stamp };
    const rank = { sectionId, questBattleId, userId, canPlay: true, cleared: true,
        clearCount: 1, firstClearedAt: stamp, lastClearedAt: stamp,
        questBattle: { questBattleId, sectionId, eventId, sectionIndex: 1, questBattleType: 'NORMAL' } };

    function view(points, withProgress = false) {
        const profile = { contentClock: { mode: 'historical' }, state: {
            gameUser: { userId }, userEventSingleRaidPointList: points,
            userSectionList: withProgress ? [section] : [],
            userQuestBattleList: withProgress ? [rank] : []
        } };
        const before = JSON.stringify(profile);
        const result = ['GET', 'POST'].map(method => {
            const reply = read(profile, method, '/magica/api/page/EventSingleRaidTop', {}, stamp);
            assert.equal(reply.status, 200);
            assert.equal(JSON.stringify(profile), before);
            return reply.body['offlineDaze' + eventId];
        });
        assert.deepEqual(result[0], result[1]);
        return result[0];
    }
    const area = page => page.points.find(p => p.sectionId === sectionId);

    for (const status of ['NEW', 'CLEAR']) {
        test(eventId + ': discard conflicting ' + status + ' before indexing either ID', () => {
            const blank = view([]), prior = view([], true), own = view([point], true);
            assert.equal(area(blank), undefined);
            assert.deepEqual(area(prior).clearedQuests, [questBattleId]);
            assert.equal(area(prior).pair, undefined);
            assert.deepEqual(area(own).pair, ['speaker', 'line']);
            for (const bad of [wrongArea, wrongEdition, foreign]) {
                const row = { ...bad, status };
                assert.deepEqual(view([row]), blank);
                assert.deepEqual(view([row], true), prior);
                assert.deepEqual(view([row, point], true), own);
                assert.deepEqual(view([point, row], true), own);
                for (const state of ['LOCK', 'HIDE']) {
                    const stop = { ...point, status: state };
                    const locked = view([stop], true);
                    assert.equal(area(locked), undefined);
                    assert.deepEqual(view([row, stop], true), locked);
                    assert.deepEqual(view([stop, row], true), locked);
                }
            }
        });
    }
    test(eventId + ': keep duplicate, lock and ambiguous legacy guards', () => {
        const legacy = { ...point, clearedAt: stamp };
        delete legacy.status;
        assert.deepEqual(area(view([legacy], true)).pair, ['speaker', 'line']);
        assert.deepEqual(view([{ ...legacy, point: foreign.point }], true), view([], true));
        for (const rows of [[point, point], [{ ...legacy, sectionId: otherEdition }]]) {
            const page = view(rows, true);
            assert.equal(page.partial, true);
            assert.equal(area(page), undefined);
        }
        for (const status of ['LOCK', 'HIDE']) {
            assert.equal(area(view([{ ...foreign, status }], true)), undefined);
        }
    });
}
