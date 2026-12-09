/*
 * SPDX-License-Identifier: GPL-3.0-only
 * Modified 2026-10-02: persistent state consistency and bounded item effects.
 * Small, offline-first state core for the legacy Magica API.
 * ES5/CommonJS (and browser-global) compatible; intentionally not a server.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MagirecoOfflineState = factory();
}(this, function () {
  "use strict";

  var OWN = Object.prototype.hasOwnProperty;
  var LOCAL_USER = "offline-local";

  function isArray(v) { return Object.prototype.toString.call(v) === "[object Array]"; }
  function clone(v) {
    var out, i, k;
    if (v === null || typeof v !== "object") return v;
    if (isArray(v)) { out = []; for (i = 0; i < v.length; i++) out[i] = clone(v[i]); return out; }
    out = {};
    for (k in v) if (OWN.call(v, k)) out[k] = clone(v[k]);
    return out;
  }
  function parseParams(params) {
    if (typeof params === "string") {
      try { return JSON.parse(params) || {}; } catch (e) { return null; }
    }
    return params && typeof params === "object" ? params : {};
  }
  function pathOnly(path) { return String(path || "").split("?", 1)[0]; }
  function queryValue(path, key) {
    var raw = String(path || "").split("?")[1], pairs, i, bits;
    if (!raw) return undefined;
    pairs = raw.split("&");
    for (i = 0; i < pairs.length; i++) {
      bits = pairs[i].split("=");
      if (decodeURIComponent(bits[0] || "") === key) return decodeURIComponent((bits.slice(1).join("=") || "").replace(/\+/g, " "));
    }
    return undefined;
  }
  function fail(code, detail, status) {
    var body = { resultCode: "unsupported", error: code };
    if (detail !== undefined) body.detail = detail;
    return { status: status || 404, body: body };
  }
  function ok(body) { return { status: 200, body: body }; }

  /* A tiny adapter useful for the WebView bridge and deterministic tests. */
  function createMemoryAdapter(initial) {
    var value = clone(initial || {});
    var failNext = false;
    return {
      load: function () { return clone(value); },
      save: function (next) {
        if (failNext) { failNext = false; return false; }
        value = clone(next);
        return true;
      },
      failNextSave: function () { failNext = true; },
      snapshot: function () { return clone(value); }
    };
  }

  function rowToDeck(row) {
    var p = {}, cards = [], poses = [], pieces = [], i, j, value, last = 0;
    if (!row || row.deckType === undefined) return null;
    p.deckType = row.deckType;
    for (var k in row) if (OWN.call(row, k) && k !== "userId" &&
      k.indexOf("userCardId") !== 0 && k.indexOf("questPositionId") !== 0 &&
      k.indexOf("userPieceId") !== 0 && k.indexOf("rentalPieceSetId") !== 0 &&
      k.indexOf("switchNpcFlag") !== 0 && k !== "questEpisodeUserCardId" &&
      k !== "formationSheet") p[k] = clone(row[k]);
    if (row.formationSheetId !== undefined) p.formationSheetId = row.formationSheetId;
    if (row.name !== undefined) p.name = row.name;
    if (row.questPositionHelper !== undefined) p.questPositionHelper = row.questPositionHelper;
    if (row.questEpisodeUserCardId !== undefined) p.episodeUserCardId = row.questEpisodeUserCardId;
    for (i = 1; i <= 10; i++) {
      value = row["userCardId" + i]; cards[i - 1] = value === undefined ? null : value;
      if (value !== undefined && value !== null) last = i;
      value = row["questPositionId" + i]; poses[i - 1] = value === undefined ? null : value;
      pieces[i - 1] = [];
      for (j = 1; j <= 4; j++) {
        value = row["userPieceId" + ("000" + i + j).slice(-3)];
        if (value !== undefined) pieces[i - 1][j - 1] = value;
      }
    }
    p.userCardIds = cards.slice(0, last);
    p.questPositionIds = poses.slice(0, last);
    p.userPieceIdLists = pieces.slice(0, last);
    p.rentalPieceSetIdList = [];
    for (i = 1; i <= 10; i++) p.rentalPieceSetIdList[i - 1] = row["rentalPieceSetId" + i] === undefined ? null : row["rentalPieceSetId" + i];
    p.switchNpcFlagList = [];
    for (i = 1; i <= 10; i++) p.switchNpcFlagList[i - 1] = row["switchNpcFlag" + i] === undefined ? null : row["switchNpcFlag" + i];
    if (row.switchNpcEventId !== undefined) p.switchNpcEventId = row.switchNpcEventId;
    return p;
  }

  function pieceKey(slot, index) { return "userPieceId" + ("000" + slot + index).slice(-3); }
  function deckRow(prm, prior, sheets) {
    var row = clone(prior || {}), i, j, list, rentals, flags;
    row.userId = LOCAL_USER; /* never copy a captured player identity */
    row.deckType = prm.deckType;
    delete row.userCardId1; delete row.userCardId2; delete row.userCardId3; delete row.userCardId4;
    for (i = 1; i <= 10; i++) {
      delete row["userCardId" + i]; delete row["questPositionId" + i]; delete row["rentalPieceSetId" + i]; delete row["switchNpcFlag" + i];
      for (j = 1; j <= 4; j++) delete row[pieceKey(i, j)];
    }
    delete row.questEpisodeUserCardId; delete row.formationSheet;
    for (var k in prm) if (OWN.call(prm, k) && k !== "userId" && k !== "__row" && k !== "userCardIds" && k !== "questPositionIds" && k !== "userPieceIdLists" && k !== "rentalPieceSetIdList" && k !== "switchNpcFlagList" && k !== "episodeUserCardId") row[k] = clone(prm[k]);
    // Heart decks use owned cards only; do not retain/reintroduce a quest helper.
    if ([51,52,53,54].indexOf(row.deckType) >= 0) delete row.questPositionHelper;
    if (prm.episodeUserCardId !== undefined) row.questEpisodeUserCardId = prm.episodeUserCardId;
    var cards = isArray(prm.userCardIds) ? prm.userCardIds : [];
    var poses = isArray(prm.questPositionIds) ? prm.questPositionIds : [];
    var pieces = isArray(prm.userPieceIdLists) ? prm.userPieceIdLists : [];
    // FormationQuest saves member/position/name changes without a memoria field.
    // Omission preserves each retained owned card's equipment, not its old slot.
    // An explicit list (including empty lists/slots) remains the equip/clear intent.
    if (!OWN.call(prm, "userPieceIdLists") && prior) {
      pieces = cards.map(function (cardId) {
        var retained = [], oldSlot, piece;
        if (!cardId) return retained;
        for (oldSlot = 1; oldSlot <= 10; oldSlot++) if (prior["userCardId" + oldSlot] === cardId) {
          for (piece = 1; piece <= 4; piece++) {
            if (OWN.call(prior, pieceKey(oldSlot, piece))) retained[piece - 1] = prior[pieceKey(oldSlot, piece)];
          }
          break;
        }
        return retained;
      });
    }
    for (i = 0; i < cards.length && i < 10; i++) {
      if (!cards[i]) continue;
      row["userCardId" + (i + 1)] = cards[i];
      if (poses[i] !== undefined && poses[i] !== null) row["questPositionId" + (i + 1)] = poses[i];
      list = isArray(pieces[i]) ? pieces[i] : [];
      for (j = 0; j < list.length && j < 4; j++) if (list[j]) row[pieceKey(i + 1, j + 1)] = list[j];
    }
    rentals = prm.rentalPieceSetIdList;
    if (isArray(rentals)) for (i = 0; i < rentals.length && i < 10; i++) if (rentals[i] !== null && rentals[i] !== undefined) row["rentalPieceSetId" + (i + 1)] = rentals[i];
    flags = prm.switchNpcFlagList;
    if (isArray(flags)) for (i = 0; i < flags.length && i < 10; i++) if (flags[i] !== null && flags[i] !== undefined) row["switchNpcFlag" + (i + 1)] = flags[i];
    if (prm.switchNpcEventId !== undefined && prm.switchNpcEventId !== null) row.switchNpcEventId = prm.switchNpcEventId;
    if (prm.formationSheetId !== undefined && sheets[String(prm.formationSheetId)] !== undefined) row.formationSheet = clone(sheets[String(prm.formationSheetId)]);
    return row;
  }

  function normalize(initial) {
    var s = initial, i, row, p, key;
    if (typeof s === "string") s = JSON.parse(s);
    if (s !== undefined && s !== null && (typeof s !== "object" || isArray(s))) throw new Error("invalid_state");
    s = clone(s || {});
    if (s.state && typeof s.state === "object") s = clone(s.state);
    if (s.decks === undefined) s.decks = {};
    if (!s.decks || typeof s.decks !== "object" || isArray(s.decks)) throw new Error("invalid_decks");
    if (isArray(s.userDeckList)) {
      for (i = 0; i < s.userDeckList.length; i++) {
        p = rowToDeck(s.userDeckList[i]);
        if (p && !OWN.call(s.decks, String(p.deckType))) {
          p.__row = clone(s.userDeckList[i]);
          p.__row.userId = LOCAL_USER;
          s.decks[String(p.deckType)] = p;
        }
      }
    }
    if (s.adventures === undefined) s.adventures = {};
    if (!s.adventures || typeof s.adventures !== "object" || isArray(s.adventures)) throw new Error("invalid_adventures");
    if (isArray(s.userQuestAdventureList)) for (i = 0; i < s.userQuestAdventureList.length; i++) { row = s.userQuestAdventureList[i]; if (row && row.adventureId !== undefined && !OWN.call(s.adventures, String(row.adventureId))) s.adventures[String(row.adventureId)] = clone(row); }
    if (s.inventory === undefined) s.inventory = {};
    if (!s.inventory || typeof s.inventory !== "object" || isArray(s.inventory)) throw new Error("invalid_inventory");
    if (isArray(s.userItemList)) for (i = 0; i < s.userItemList.length; i++) { row = s.userItemList[i]; if (row && row.itemId !== undefined && !OWN.call(s.inventory, String(row.itemId))) s.inventory[String(row.itemId)] = clone(row); }
    if (s.pages === undefined) s.pages = {};
    if (!s.pages || typeof s.pages !== "object" || isArray(s.pages)) throw new Error("invalid_pages");
    // The internal maps are canonical after migration; captured page lists are not.
    delete s.userDeckList; delete s.userQuestAdventureList; delete s.userItemList;
    delete s.pages.userDeckList; delete s.pages.userQuestAdventureList; delete s.pages.userItemList;
    for (key in s.inventory) if (OWN.call(s.inventory, key)) s.inventory[key].userId = LOCAL_USER;
    for (key in s.adventures) if (OWN.call(s.adventures, key)) s.adventures[key].userId = LOCAL_USER;
    if (isArray(s.userStatusList)) for (i = 0; i < s.userStatusList.length; i++) s.userStatusList[i].userId = LOCAL_USER;
    return s;
  }

  function createRuntime(options) {
    options = options || {};
    var adapter = options.adapter || createMemoryAdapter(options.bootstrap || {});
    var loaded;
    loaded = adapter.load ? adapter.load() : options.bootstrap || {};
    if (loaded === undefined || loaded === null) loaded = options.bootstrap || {};
    var state = normalize(loaded);
    var sheets = state.formationSheets || {};

    function commit(mutator) {
      var next = clone(state);
      mutator(next);
      try {
        if (typeof adapter.save !== "function" || adapter.save(clone(next)) !== true) throw new Error("save did not confirm commit");
      } catch (e) { return fail("persistence_failed", String(e && e.message || e), 500); }
      state = next;
      return null;
    }
    function saveDeck(params, bulk) {
      var list = bulk ? params.userDeckList : [params];
      if (!isArray(list) || !list.length) return fail("invalid_deck_payload", undefined, 400);
      var rows = [], i, p;
      for (i = 0; i < list.length; i++) {
        p = list[i];
        if (!p || p.deckType === undefined || p.deckType === null) return fail("invalid_deck_payload", undefined, 400);
        rows.push(deckRow(p, state.decks[String(p.deckType)] && state.decks[String(p.deckType)].__row, sheets));
      }
      var error = commit(function (next) {
        for (var n = 0; n < list.length; n++) {
          var key = String(list[n].deckType), row = rows[n];
          next.decks[key] = { __row: row };
          for (var rk in list[n]) if (OWN.call(list[n], rk) && rk !== "__row" && rk !== "userId") next.decks[key][rk] = clone(list[n][rk]);
        }
      });
      if (error) return error;
      return ok({ resultCode: "success", userDeckList: rows });
    }
    function adventure(params, skipped) {
      var id = params.adventureId;
      if (id === undefined || id === null || id === "") return fail("invalid_adventure_payload", undefined, 400);
      var key = String(id), prior = state.adventures[key], row = clone(prior || {});
      row.userId = LOCAL_USER; row.adventureId = id; row.skipped = !!skipped;
      if (row.createdAt === undefined) row.createdAt = (options.now ? options.now() : new Date().toISOString());
      var error = commit(function (next) { next.adventures[key] = row; });
      if (error) return error;
      return ok({ userQuestAdventureList: [row] });
    }
    function page(params) {
      var value = params.value;
      if (value === undefined && params.body) { var b = parseParams(params.body); value = b && b.value; }
      var keys = isArray(value) ? value : (typeof value === "string" ? value.split(",") : []), out = {}, i, key;
      if (!keys.length) return fail("missing_value", undefined, 400);
      for (i = 0; i < keys.length; i++) {
        key = String(keys[i] || "").trim(); if (!key) continue;
        if (key === "userDeckList") { out[key] = deckList(); }
        else if (key === "userQuestAdventureList") { out[key] = adventureList(); }
        else if (key === "userItemList") { out[key] = inventoryList(); }
        else if (key === "userStatusList") out[key] = clone(state.userStatusList || []);
        else if (OWN.call(state.pages, key)) out[key] = clone(state.pages[key]);
        else if (OWN.call(state, key) && key !== "pages" && key !== "decks" && key !== "adventures" && key !== "inventory") out[key] = clone(state[key]);
        else return fail("unsupported_value", key, 404);
      }
      return ok(out);
    }
    function deckList() { var out = [], k, d; for (k in state.decks) if (OWN.call(state.decks, k)) { d = state.decks[k]; if (d && d.__row) out.push(clone(d.__row)); else { d = clone(d); delete d.__row; out.push(deckRow(d, null, sheets)); } } return out; }
    function adventureList() { var out = [], k; for (k in state.adventures) if (OWN.call(state.adventures, k)) out.push(clone(state.adventures[k])); return out; }
    function inventoryList() { var out = [], k; for (k in state.inventory) if (OWN.call(state.inventory, k)) out.push(clone(state.inventory[k])); return out; }
    function useItem(params) {
      var id = params.itemId, num = Number(params.num);
      if (id === undefined || !isFinite(num) || num <= 0 || Math.floor(num) !== num) return fail("invalid_item_payload", undefined, 400);
      var key = String(id), prior = state.inventory[key];
      if (!prior) return fail("unsupported_item", key, 404);
      // Only effects observed in the current frontend are implemented. No silent
      // quantity-only success for arbitrary items or unverified bulk semantics.
      if (key !== "CURE_AP" && key !== "CURE_AP_50" && key !== "CURE_BP") return fail("unsupported_item_effect", key, 404);
      if (num !== 1) return fail("unsupported_item_count", num, 400);
      var quantity = Number(prior.quantity);
      if (!isFinite(quantity) || quantity < num) return fail("insufficient_item", key, 409);
      var statuses = clone(state.userStatusList || []), current = null, maximum = null, si;
      var statusID = key === "CURE_BP" ? "BTP" : "ACP";
      for (si = 0; si < statuses.length; si++) {
        statuses[si].userId = LOCAL_USER;
        if (statuses[si].statusId === statusID) current = statuses[si];
        if (statuses[si].statusId === "MAX_" + statusID) maximum = statuses[si];
      }
      if (!current || !maximum || !isFinite(Number(current.point)) || !isFinite(Number(maximum.point)) || Number(maximum.point) <= 0 || Number(current.point) < 0) return fail("missing_item_status", statusID, 409);
      var points = Number(current.point), maxPoints = Number(maximum.point);
      if (points >= maxPoints * (key === "CURE_BP" ? 1 : 3)) return fail("item_effect_limit", statusID, 409);
      current.point = key === "CURE_BP" ? maxPoints : points + (key === "CURE_AP_50" ? 50 : maxPoints);
      var row = clone(prior); row.userId = LOCAL_USER; row.quantity = quantity - num;
      var error = commit(function (next) { next.inventory[key] = row; next.userStatusList = statuses; });
      if (error) return error;
      return ok({ userStatusList: statuses, resultCode: "success", userItemList: [row] });
    }
    function dispatch(method, path, params) {
      var m = String(method || "GET").toUpperCase(), pth = pathOnly(path), p = parseParams(params);
      if (!p) return fail("invalid_json", undefined, 400);
      if (p.value === undefined) {
        try { var qv = queryValue(path, "value"); if (qv !== undefined) p.value = qv; }
        catch (e) { return fail("invalid_query", undefined, 400); }
      }
      if (m === "POST" && pth === "/magica/api/userDeck/save") return saveDeck(p, false);
      if (m === "POST" && (pth === "/magica/api/userDeck/bulkSave" || pth === "/magica/api/userDeck/extermination/bulkSave")) return saveDeck(p, true);
      if (m === "POST" && pth === "/magica/api/userQuestAdventure/regist") return adventure(p, false);
      if (m === "POST" && pth === "/magica/api/userQuestAdventure/skip") return adventure(p, true);
      if (m === "POST" && pth === "/magica/api/userItem/use") return useItem(p);
      if ((m === "GET" || m === "POST") && /^\/magica\/api\/page\/[A-Za-z0-9_]+$/.test(pth)) return page(p);
      return fail("unsupported_route", m + " " + pth, 404);
    }
    /*
     * Public state hooks used by the response cache.  Keeping these behind the
     * same adapter/commit path is important: a captured page must survive a
     * process restart, and a failed write must not leave the in-memory mirror
     * ahead of disk.
     */
    function replaceState(next) {
      var normalized;
      try {
        normalized = normalize(next);
        if (typeof adapter.save !== "function" || adapter.save(clone(normalized)) !== true) throw new Error("save did not confirm commit");
      } catch (e) { return false; }
      state = normalized;
      sheets = state.formationSheets || {};
      return true;
    }
    function putPage(key, value) {
      if (key === "userDeckList" || key === "userItemList" || key === "userQuestAdventureList" || key === "userStatusList") return false;
      var error = commit(function (next) {
        if (!next.pages || typeof next.pages !== "object" || isArray(next.pages)) next.pages = {};
        next.pages[String(key)] = clone(value);
      });
      return !error;
    }
    return {
      dispatch: dispatch,
      getState: function () { return clone(state); },
      replaceState: replaceState,
      putPage: putPage,
      adapter: adapter
    };
  }

  return { createRuntime: createRuntime, createMemoryAdapter: createMemoryAdapter, clone: clone };
}));
