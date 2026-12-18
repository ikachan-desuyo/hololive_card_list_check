/**
 * 公開・既知情報トラッカー KnowledgeTracker (Phase 3-A / 設計書 §4.2–4.3)
 *
 * 厳守事項:
 *   - state.knowledge としてプレーンデータ（structuredClone 可能・クロージャ/Set/Map なし）で保持する。
 *   - 各プレイヤー視点 viewerIdx (0 or 1) ごとに、合法的に知り得た情報のみを記録する。
 *   - 物理識別子 card.uid を用いて「公開→戻し→再公開」による二重カウントを防止する。
 */

// ---------- データ生成 ----------

export function createZoneKnowledge() {
  return {
    deckTop: [],            // index 0 が一番上。未知は null
    deckBottom: [],         // 末尾が最下段。未知は null
    deckKnownSet: null,     // { [cardNumber]: count } | null
    cheerTop: [],           // index 0 が一番上。color または number、未知は null
    cheerBottom: [],        // 末尾が最下段。未知は null
    cheerKnownSet: null,    // { [colorOrNumber]: count } | null
    holoPowerTop: [],       // 末尾が最新 (LIFO)。未知は null
    holoPowerKnownSet: null,// { [cardNumber]: count } | null
    lifeTop: [],            // 末尾が最新 (LIFO)。未知は null
  };
}

export function createViewerKnowledge() {
  return {
    oppHandKnown: [],         // [{ cardNumber, exactId?, source }]
    oppHandUnknownCount: 0,
    zones: [
      createZoneKnowledge(),  // player 0
      createZoneKnowledge(),  // player 1
    ],
    observedOppCards: {},     // { [cardNumber]: count }
    observedOppCardUids: [],  // 物理カード uid（二重カウント防止）
    observedOppCheers: {},    // { [color]: count }
    observedOppCheerUids: [], // 物理エール uid（二重カウント防止）
    oppHandUncertaintyEpoch: 0,
  };
}

export function createKnowledgeState() {
  return {
    version: 1,
    viewers: [createViewerKnowledge(), createViewerKnowledge()],
  };
}

/** 必要時のみ state.knowledge を初期化して返す */
export function ensureKnowledgeState(state) {
  if (!state) return null;
  if (!state.knowledge) state.knowledge = createKnowledgeState();
  return state.knowledge;
}

// ---------- 内部ヘルパー ----------

function viewerOf(knowledge, viewerIdx) {
  return knowledge?.viewers?.[viewerIdx] || null;
}

function cardIdKey(card) {
  if (!card) return null;
  return card.number || card.color || card.name || null;
}

function cheerKey(card) {
  if (!card) return null;
  return card.color || card.number || null;
}

function countMap(cards, keyFn) {
  const map = {};
  for (const c of cards || []) {
    const k = keyFn(c);
    if (!k) continue;
    map[k] = (map[k] || 0) + 1;
  }
  return map;
}

function decKnownSet(map, key, amount = 1) {
  if (!map || !key) return;
  const next = (map[key] || 0) - amount;
  if (next <= 0) delete map[key];
  else map[key] = next;
}

function syncOppHandUnknown(viewer, oppHandLength) {
  if (viewer == null || oppHandLength == null) return;
  viewer.oppHandUnknownCount = Math.max(0, oppHandLength - viewer.oppHandKnown.length);
}

/** 相手カードを観測辞書へ記録（物理 uid により二重カウント防止） */
function recordObserved(viewer, ownerIdx, viewerIdx, card) {
  if (!viewer || !card || ownerIdx === viewerIdx) return;
  const uid = card.uid ?? null;
  if (card.kind === 'cheer') {
    if (uid != null) {
      if (viewer.observedOppCheerUids.includes(uid)) return;
      viewer.observedOppCheerUids.push(uid);
    }
    const k = cheerKey(card) || 'unknown';
    viewer.observedOppCheers[k] = (viewer.observedOppCheers[k] || 0) + 1;
    return;
  }
  if (uid != null) {
    if (viewer.observedOppCardUids.includes(uid)) return;
    viewer.observedOppCardUids.push(uid);
  }
  const k = cardIdKey(card) || 'unknown';
  viewer.observedOppCards[k] = (viewer.observedOppCards[k] || 0) + 1;
}

/** 相手手札の確定集合へ追加（同一物理 uid の重複防止） */
function addOppHandKnown(viewer, card, source, oppHandLength = null) {
  if (!viewer || !card) return;
  const uid = card.uid ?? null;
  if (uid != null && viewer.oppHandKnown.some((e) => e.exactId === uid)) {
    syncOppHandUnknown(viewer, oppHandLength);
    return;
  }
  const entry = { cardNumber: cardIdKey(card), source };
  if (uid != null) entry.exactId = uid;
  viewer.oppHandKnown.push(entry);
  if (oppHandLength != null) syncOppHandUnknown(viewer, oppHandLength);
}

/** 相手手札の確定集合から1枚消費（exactId 優先、無ければ cardNumber） */
function consumeOppHandKnown(viewer, card, { uncertain = false, oppHandLength = null } = {}) {
  if (!viewer) return;
  const uid = card?.uid ?? null;
  const num = cardIdKey(card);
  let idx = -1;
  if (uid != null) idx = viewer.oppHandKnown.findIndex((e) => e.exactId === uid);
  if (idx === -1 && num != null) idx = viewer.oppHandKnown.findIndex((e) => e.cardNumber === num);
  if (idx !== -1) {
    viewer.oppHandKnown.splice(idx, 1);
  } else if (uncertain && viewer.oppHandKnown.length > 0) {
    viewer.oppHandKnown.pop();
    viewer.oppHandUncertaintyEpoch += 1;
  }
  if (oppHandLength != null) syncOppHandUnknown(viewer, oppHandLength);
}

/** 非公開で手札から n 枚離れたときの保守的不確定化（過信防止 §4.3） */
function degradeOppHandUnknown(viewer, count, oppHandLength = null) {
  if (!viewer || count <= 0) return;
  viewer.oppHandUncertaintyEpoch += 1;
  const drop = Math.min(count, viewer.oppHandKnown.length);
  for (let i = 0; i < drop; i++) viewer.oppHandKnown.pop();
  if (oppHandLength != null) {
    if (viewer.oppHandKnown.length > oppHandLength) viewer.oppHandKnown.length = oppHandLength;
    syncOppHandUnknown(viewer, oppHandLength);
  }
}

function consumeTopSlots(arr, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(arr.length > 0 ? arr.shift() : null);
  }
  return out;
}

function consumeBottomSlots(arr, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(arr.length > 0 ? arr.pop() : null);
  }
  return out;
}

function pushKnownBottom(arr, values) {
  for (const v of values) arr.push(v);
}

function unshiftKnownTop(arr, values) {
  arr.unshift(...values);
}

// ---------- 公開イベント通知API (§4.2 情報開示マトリクス完全準拠) ----------

/** デッキサーチ通知（公開して手札/ステージ/装着/アーカイブ等） */
export function notifyDeckSearch(knowledge, {
  ownerIdx,
  picked = [],
  dest = 'hand',
  reveal = true,
  remainingDeck = null,
  oppHandLength = null,
} = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];

  if (selfZone) {
    selfZone.deckTop = [];
    selfZone.deckBottom = [];
    if (remainingDeck) selfZone.deckKnownSet = countMap(remainingDeck, cardIdKey);
  }
  if (oppZone) {
    oppZone.deckTop = [];
    oppZone.deckBottom = [];
  }
  for (const card of picked) {
    if (!remainingDeck && selfZone?.deckKnownSet) decKnownSet(selfZone.deckKnownSet, cardIdKey(card));
    if (reveal && oppV) {
      recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
      decKnownSet(oppZone?.deckKnownSet, cardIdKey(card));
      if (dest === 'hand') addOppHandKnown(oppV, card, 'search', oppHandLength);
    }
  }
  if (dest === 'hand' && !reveal && oppV) {
    if (oppHandLength != null) syncOppHandUnknown(oppV, oppHandLength);
    else oppV.oppHandUnknownCount += picked.length;
  }
}

/** トップN枚閲覧 → ピック＆残り戻し/アーカイブ/シャッフル通知 */
export function notifyLookTopDeck(knowledge, {
  ownerIdx,
  looked = [],
  picked = [],
  rest = [],
  dest = 'hand',
  restDest = 'bottom',
  revealPicked = true,
  oppHandLength = null,
} = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];

  if (selfZone) consumeTopSlots(selfZone.deckTop, looked.length);
  if (oppZone) consumeTopSlots(oppZone.deckTop, looked.length);

  for (const card of picked) {
    decKnownSet(selfZone?.deckKnownSet, cardIdKey(card));
    if (revealPicked && oppV) {
      recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
      decKnownSet(oppZone?.deckKnownSet, cardIdKey(card));
      if (dest === 'hand') addOppHandKnown(oppV, card, 'search', oppHandLength);
    }
  }
  if (dest === 'hand' && !revealPicked && oppV) {
    if (oppHandLength != null) syncOppHandUnknown(oppV, oppHandLength);
    else oppV.oppHandUnknownCount += picked.length;
  }

  if (restDest === 'bottom') {
    if (selfZone) pushKnownBottom(selfZone.deckBottom, rest.map(cardIdKey));
    if (oppZone) pushKnownBottom(oppZone.deckBottom, rest.map(() => null));
  } else if (restDest === 'top') {
    if (selfZone) unshiftKnownTop(selfZone.deckTop, rest.map(cardIdKey));
    if (oppZone) unshiftKnownTop(oppZone.deckTop, rest.map(() => null));
  } else if (restDest === 'archive') {
    for (const card of rest) {
      decKnownSet(selfZone?.deckKnownSet, cardIdKey(card));
      if (oppV) {
        recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
        decKnownSet(oppZone?.deckKnownSet, cardIdKey(card));
      }
    }
  } else if (restDest === 'shuffle') {
    if (selfZone) { selfZone.deckTop = []; selfZone.deckBottom = []; }
    if (oppZone) { oppZone.deckTop = []; oppZone.deckBottom = []; }
  }
}

/** トップN枚全員公開 → 一部移動＆残り処理通知 */
export function notifyRevealTopDeck(knowledge, {
  ownerIdx,
  revealed = [],
  matched = [],
  rest = [],
  dest = 'hand',
  restDest = 'archive',
  oppHandLength = null,
} = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];

  if (selfZone) consumeTopSlots(selfZone.deckTop, revealed.length);
  if (oppZone) consumeTopSlots(oppZone.deckTop, revealed.length);

  for (const card of revealed) {
    if (oppV) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
  }
  for (const card of matched) {
    decKnownSet(selfZone?.deckKnownSet, cardIdKey(card));
    decKnownSet(oppZone?.deckKnownSet, cardIdKey(card));
    if (dest === 'hand' && oppV) addOppHandKnown(oppV, card, 'reveal', oppHandLength);
  }
  if (restDest === 'bottom') {
    const keys = rest.map(cardIdKey);
    if (selfZone) pushKnownBottom(selfZone.deckBottom, keys);
    if (oppZone) pushKnownBottom(oppZone.deckBottom, keys);
  } else if (restDest === 'top') {
    const keys = rest.map(cardIdKey);
    if (selfZone) unshiftKnownTop(selfZone.deckTop, keys);
    if (oppZone) unshiftKnownTop(oppZone.deckTop, keys);
  } else if (restDest === 'archive') {
    for (const card of rest) {
      decKnownSet(selfZone?.deckKnownSet, cardIdKey(card));
      decKnownSet(oppZone?.deckKnownSet, cardIdKey(card));
    }
  } else if (restDest === 'shuffle') {
    if (selfZone) { selfZone.deckTop = []; selfZone.deckBottom = []; }
    if (oppZone) { oppZone.deckTop = []; oppZone.deckBottom = []; }
  }
}

/** デッキシャッフル通知（位置順序をクリア、集合は保持） */
export function notifyShuffleDeck(knowledge, { ownerIdx, deckCards = null } = {}) {
  if (!knowledge) return;
  for (let v = 0; v < 2; v++) {
    const z = viewerOf(knowledge, v)?.zones[ownerIdx];
    if (!z) continue;
    z.deckTop = [];
    z.deckBottom = [];
    if (v === ownerIdx && deckCards) z.deckKnownSet = countMap(deckCards, cardIdKey);
  }
}

/** エールデッキシャッフル通知 */
export function notifyShuffleCheerDeck(knowledge, { ownerIdx, cheerCards = null } = {}) {
  if (!knowledge) return;
  for (let v = 0; v < 2; v++) {
    const z = viewerOf(knowledge, v)?.zones[ownerIdx];
    if (!z) continue;
    z.cheerTop = [];
    z.cheerBottom = [];
    if (v === ownerIdx && cheerCards) z.cheerKnownSet = countMap(cheerCards, cheerKey);
  }
}

/** 通常ドロー / デッキボトムドロー通知 */
export function notifyDraw(knowledge, {
  ownerIdx,
  cards = [],
  fromBottom = false,
  oppHandLength = null,
} = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];

  for (const card of cards) {
    if (selfZone) {
      if (fromBottom) consumeBottomSlots(selfZone.deckBottom, 1);
      else consumeTopSlots(selfZone.deckTop, 1);
      decKnownSet(selfZone.deckKnownSet, cardIdKey(card));
    }
    if (oppV && oppZone) {
      const slot = (fromBottom ? consumeBottomSlots(oppZone.deckBottom, 1) : consumeTopSlots(oppZone.deckTop, 1))[0];
      if (slot != null) {
        // 公開戻し等でトップ/ボトムが確定していた場合は相手視点でも手札既知へ移動
        addOppHandKnown(oppV, { number: slot, uid: card?.uid }, 'reveal', oppHandLength);
        decKnownSet(oppZone.deckKnownSet, slot);
      } else {
        oppV.oppHandUnknownCount += 1;
      }
    }
  }
  if (oppV && oppHandLength != null) syncOppHandUnknown(oppV, oppHandLength);
}

/** 手札・アーカイブ・ステージからデッキへ戻す通知 */
export function notifyReturnCardsToDeck(knowledge, {
  ownerIdx,
  cards = [],
  from = 'hand',
  dest = 'bottom',
  reveal = false,
  oppHandLength = null,
} = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];

  if (from === 'hand' && oppV) {
    if (reveal) {
      for (const card of cards) {
        recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
        consumeOppHandKnown(oppV, card, { oppHandLength });
      }
    } else {
      degradeOppHandUnknown(oppV, cards.length, oppHandLength);
    }
  } else if ((from === 'archive' || from === 'stage') && oppV) {
    for (const card of cards) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
  }

  const selfKeys = cards.map(cardIdKey);
  const oppKeys = reveal || from === 'archive' || from === 'stage' ? selfKeys : cards.map(() => null);

  if (dest === 'bottom') {
    if (selfZone) pushKnownBottom(selfZone.deckBottom, selfKeys);
    if (oppZone) pushKnownBottom(oppZone.deckBottom, oppKeys);
  } else if (dest === 'top') {
    if (selfZone) unshiftKnownTop(selfZone.deckTop, selfKeys);
    if (oppZone) unshiftKnownTop(oppZone.deckTop, oppKeys);
  } else if (dest === 'shuffle') {
    if (selfZone) { selfZone.deckTop = []; selfZone.deckBottom = []; }
    if (oppZone) { oppZone.deckTop = []; oppZone.deckBottom = []; }
  }
  if (selfZone?.deckKnownSet && dest !== 'shuffle') {
    for (const k of selfKeys) {
      if (k) selfZone.deckKnownSet[k] = (selfZone.deckKnownSet[k] || 0) + 1;
    }
  }
}

/** アーカイブ → 手札回収通知（公開領域のため相手も確定既知） */
export function notifyArchiveToHand(knowledge, { ownerIdx, cards = [], oppHandLength = null } = {}) {
  if (!knowledge) return;
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  if (!oppV) return;
  for (const card of cards) {
    recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
    addOppHandKnown(oppV, card, 'recover', oppHandLength);
  }
  if (oppHandLength != null) syncOppHandUnknown(oppV, oppHandLength);
}

/** ステージ → 手札バウンス通知（公開領域のため相手も確定既知） */
export function notifyBounceToHand(knowledge, { ownerIdx, cards = [], oppHandLength = null } = {}) {
  if (!knowledge) return;
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  if (!oppV) return;
  for (const card of cards) {
    recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
    addOppHandKnown(oppV, card, 'bounce', oppHandLength);
  }
  if (oppHandLength != null) syncOppHandUnknown(oppV, oppHandLength);
}

/** ホロパワー積載通知 (LIFO: 末尾が上) */
export function notifyHoloPowerPush(knowledge, {
  ownerIdx,
  cards = [],
  from = 'deck',
  reveal = false,
  oppHandLength = null,
} = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];

  for (const card of cards) {
    if (from === 'deck') {
      const sSlot = selfZone ? consumeTopSlots(selfZone.deckTop, 1)[0] : null;
      const oSlot = oppZone ? consumeTopSlots(oppZone.deckTop, 1)[0] : null;
      if (selfZone) selfZone.holoPowerTop.push(sSlot);
      if (oppZone) oppZone.holoPowerTop.push(reveal ? cardIdKey(card) : oSlot);
      if (reveal && oppV) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
    } else if (from === 'hand') {
      if (selfZone) selfZone.holoPowerTop.push(cardIdKey(card));
      if (oppZone) oppZone.holoPowerTop.push(reveal ? cardIdKey(card) : null);
      if (oppV) {
        if (reveal) {
          recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
          consumeOppHandKnown(oppV, card, { oppHandLength });
        } else {
          degradeOppHandUnknown(oppV, 1, oppHandLength);
        }
      }
    } else {
      if (selfZone) selfZone.holoPowerTop.push(cardIdKey(card));
      if (oppZone) oppZone.holoPowerTop.push(reveal ? cardIdKey(card) : null);
      if (reveal && oppV) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
    }
  }
}

/** ホロパワー上取り出し通知 (LIFO: 末尾から消費) */
export function notifyHoloPowerPop(knowledge, {
  ownerIdx,
  cards = [],
  dest = 'archive',
  reveal = true,
  oppHandLength = null,
} = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];

  if (selfZone) consumeBottomSlots(selfZone.holoPowerTop, cards.length);
  if (oppZone) consumeBottomSlots(oppZone.holoPowerTop, cards.length);

  for (const card of cards) {
    decKnownSet(selfZone?.holoPowerKnownSet, cardIdKey(card));
    if ((reveal || dest === 'archive') && oppV) {
      recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
      decKnownSet(oppZone?.holoPowerKnownSet, cardIdKey(card));
      if (dest === 'hand' && reveal) addOppHandKnown(oppV, card, 'reveal', oppHandLength);
    }
  }
}

/** ホロパワー全閲覧 → ピック＆シャッフル通知 (Q789) */
export function notifyLookHoloPower(knowledge, {
  ownerIdx,
  picked = [],
  dest = 'hand',
  reveal = true,
  shuffle = true,
  allHoloPower = null,
  oppHandLength = null,
} = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];

  for (const card of picked) {
    decKnownSet(selfZone?.holoPowerKnownSet, cardIdKey(card));
    if (reveal && oppV) {
      recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
      decKnownSet(oppZone?.holoPowerKnownSet, cardIdKey(card));
      if (dest === 'hand') addOppHandKnown(oppV, card, 'search', oppHandLength);
    }
  }
  if (shuffle) {
    if (selfZone) {
      selfZone.holoPowerTop = [];
      if (allHoloPower) selfZone.holoPowerKnownSet = countMap(allHoloPower, cardIdKey);
    }
    if (oppZone) oppZone.holoPowerTop = [];
  }
}

/** ホロパワー上公開 → 下戻し / アーカイブ / 維持通知 (hBP04-053) */
export function notifyRevealTopHoloPower(knowledge, { ownerIdx, cards = [], rest = 'bottom' } = {}) {
  if (!knowledge) return;
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  for (let v = 0; v < 2; v++) {
    const z = viewerOf(knowledge, v)?.zones[ownerIdx];
    if (!z) continue;
    consumeBottomSlots(z.holoPowerTop, cards.length);
    const keys = cards.map(cardIdKey);
    if (rest === 'bottom') {
      // 最下段は index 0（LIFO規約）
      z.holoPowerTop.unshift(...[...keys].reverse());
    } else if (rest === 'stay') {
      z.holoPowerTop.push(...[...keys].reverse());
    } else if (rest === 'archive') {
      for (const k of keys) decKnownSet(z.holoPowerKnownSet, k);
    }
  }
  if (oppV) {
    for (const c of cards) recordObserved(oppV, ownerIdx, 1 - ownerIdx, c);
  }
}

/** ライフ上 → エールデッキ下戻し通知 (LIFO) */
export function notifyLifeToCheerDeckBottom(knowledge, { ownerIdx, cards = [], reveal = false } = {}) {
  if (!knowledge) return;
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  for (let v = 0; v < 2; v++) {
    const z = viewerOf(knowledge, v)?.zones[ownerIdx];
    if (!z) continue;
    consumeBottomSlots(z.lifeTop, cards.length);
    for (const card of cards) {
      z.cheerBottom.push(reveal ? cheerKey(card) : null);
    }
  }
  if (reveal && oppV) {
    for (const card of cards) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
  }
}

/** エールデッキサーチ → 公開送付通知 */
export function notifyCheerDeckSearch(knowledge, {
  ownerIdx,
  sent = [],
  reveal = true,
  shuffle = true,
  remainingCheerDeck = null,
} = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];

  for (const card of sent) {
    if (reveal && oppV) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
  }
  if (shuffle) {
    if (selfZone) {
      selfZone.cheerTop = [];
      selfZone.cheerBottom = [];
      if (remainingCheerDeck) selfZone.cheerKnownSet = countMap(remainingCheerDeck, cheerKey);
    }
    if (oppZone) {
      oppZone.cheerTop = [];
      oppZone.cheerBottom = [];
    }
  }
}

/** エールデッキ上閲覧 → 送付＆残り戻し/アーカイブ/シャッフル通知 */
export function notifyLookTopCheerDeck(knowledge, {
  ownerIdx,
  looked = [],
  sent = [],
  rest = [],
  restDest = 'bottom',
} = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];

  if (selfZone) consumeTopSlots(selfZone.cheerTop, looked.length);
  if (oppZone) consumeTopSlots(oppZone.cheerTop, looked.length);

  for (const card of sent) {
    decKnownSet(selfZone?.cheerKnownSet, cheerKey(card));
    if (oppV) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
  }
  if (restDest === 'bottom') {
    if (selfZone) pushKnownBottom(selfZone.cheerBottom, rest.map(cheerKey));
    if (oppZone) pushKnownBottom(oppZone.cheerBottom, rest.map(() => null));
  } else if (restDest === 'shuffle') {
    if (selfZone) { selfZone.cheerTop = []; selfZone.cheerBottom = []; }
    if (oppZone) { oppZone.cheerTop = []; oppZone.cheerBottom = []; }
  } else if (restDest === 'archive') {
    for (const card of rest) {
      decKnownSet(selfZone?.cheerKnownSet, cheerKey(card));
      if (oppV) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
    }
  }
}

/** 公開領域（ステージ/アーカイブ）のエール → エールデッキ下戻し通知 */
export function notifyCheerToCheerDeckBottom(knowledge, { ownerIdx, cards = [] } = {}) {
  if (!knowledge) return;
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  for (let v = 0; v < 2; v++) {
    const z = viewerOf(knowledge, v)?.zones[ownerIdx];
    if (!z) continue;
    for (const card of cards) z.cheerBottom.push(cheerKey(card));
  }
  if (oppV) {
    for (const card of cards) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
  }
}

/** マリガン通知（任意=非公開戻しシャッフル / 強制=全7枚公開後シャッフル 6.2.1.9） */
export function notifyMulligan(knowledge, { ownerIdx, hand = [], forced = false } = {}) {
  if (!knowledge) return;
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  if (forced && oppV) {
    for (const card of hand) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
  }
  if (oppV) {
    oppV.oppHandKnown = [];
    oppV.oppHandUnknownCount = 0;
  }
  notifyShuffleDeck(knowledge, { ownerIdx });
}

/** 手札から公開プレイ/使用された通知 */
export function notifyHandPlayed(knowledge, { ownerIdx, card, oppHandLength = null } = {}) {
  if (!knowledge || !card) return;
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  if (!oppV) return;
  recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
  consumeOppHandKnown(oppV, card, { oppHandLength });
}

/** 手札から公開アーカイブされた通知 */
export function notifyHandArchived(knowledge, { ownerIdx, card, oppHandLength = null } = {}) {
  notifyHandPlayed(knowledge, { ownerIdx, card, oppHandLength });
}

/** デッキからアーカイブされた通知 */
export function notifyDeckArchived(knowledge, { ownerIdx, cards = [], fromTop = true } = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];
  if (fromTop) {
    if (selfZone) consumeTopSlots(selfZone.deckTop, cards.length);
    if (oppZone) consumeTopSlots(oppZone.deckTop, cards.length);
  }
  for (const card of cards) {
    decKnownSet(selfZone?.deckKnownSet, cardIdKey(card));
    if (oppV) {
      recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
      decKnownSet(oppZone?.deckKnownSet, cardIdKey(card));
    }
  }
}

/** 汎用観測通知（公開エール送付・ステージ配置・Bloom 等） */
export function notifyObserved(knowledge, { ownerIdx, cards = [] } = {}) {
  if (!knowledge) return;
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  if (!oppV) return;
  for (const card of cards) recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
}

/** ライフセットアップ通知（エールデッキ上から count 枚をライフへ移動、両視点とも未知） */
export function notifyLifeSetup(knowledge, { ownerIdx, count = 0 } = {}) {
  if (!knowledge || count <= 0) return;
  for (let v = 0; v < 2; v++) {
    const z = viewerOf(knowledge, v)?.zones[ownerIdx];
    if (!z) continue;
    const moved = consumeTopSlots(z.cheerTop, count);
    // セットアップ時に上から引いた先頭が最下段(index 0)、末尾が最上段(LIFO)
    for (const slot of moved) z.lifeTop.push(slot);
  }
}

/** ライフ公開・取り出し通知 (LIFO: 末尾消費 + 相手視点で観測記録) */
export function notifyLifePop(knowledge, { ownerIdx, card } = {}) {
  if (!knowledge) return;
  for (let v = 0; v < 2; v++) {
    const z = viewerOf(knowledge, v)?.zones[ownerIdx];
    if (z) consumeBottomSlots(z.lifeTop, 1);
  }
  if (card) notifyObserved(knowledge, { ownerIdx, cards: [card] });
}

/** エールデッキ上から1枚公開して取り出し通知（エールステップ等） */
export function notifyCheerReveal(knowledge, { ownerIdx, card } = {}) {
  if (!knowledge) return;
  const selfV = viewerOf(knowledge, ownerIdx);
  const oppV = viewerOf(knowledge, 1 - ownerIdx);
  const selfZone = selfV?.zones[ownerIdx];
  const oppZone = oppV?.zones[ownerIdx];
  if (selfZone) consumeTopSlots(selfZone.cheerTop, 1);
  if (oppZone) consumeTopSlots(oppZone.cheerTop, 1);
  if (card) {
    decKnownSet(selfZone?.cheerKnownSet, cheerKey(card));
    if (oppV) {
      recordObserved(oppV, ownerIdx, 1 - ownerIdx, card);
      decKnownSet(oppZone?.cheerKnownSet, cheerKey(card));
    }
  }
}

/** 名前空間オブジェクト（KnowledgeTracker.notifyXxx 形式でも利用可能） */
export const KnowledgeTracker = {
  createZoneKnowledge,
  createViewerKnowledge,
  createKnowledgeState,
  ensureKnowledgeState,
  notifyDeckSearch,
  notifyLookTopDeck,
  notifyRevealTopDeck,
  notifyShuffleDeck,
  notifyShuffleCheerDeck,
  notifyDraw,
  notifyReturnCardsToDeck,
  notifyArchiveToHand,
  notifyBounceToHand,
  notifyHoloPowerPush,
  notifyHoloPowerPop,
  notifyLookHoloPower,
  notifyRevealTopHoloPower,
  notifyLifeToCheerDeckBottom,
  notifyCheerDeckSearch,
  notifyLookTopCheerDeck,
  notifyCheerToCheerDeckBottom,
  notifyMulligan,
  notifyHandPlayed,
  notifyHandArchived,
  notifyDeckArchived,
  notifyObserved,
  notifyLifeSetup,
  notifyLifePop,
  notifyCheerReveal,
};
