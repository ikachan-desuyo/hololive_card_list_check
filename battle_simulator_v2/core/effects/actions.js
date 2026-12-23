/**
 * 高レベル汎用アクションAPI群 (Phase 3-A / 設計書 §2.3)
 *
 * すべてのアクションが内部で以下を自動保証する:
 *   1. 非公開領域サーチの「見つからなかったことにする」(4.1.2.3)
 *   2. 前段不発・候補0件・非選択でも強制シャッフル (5.6.1.1 / Q751)
 *   3. ステージ上限6ガード (4.6.2.1)
 *   4. 領域保存則 & _unreveal（解決領域にカードを残さない）
 *   5. 公開ログ & UIフラッシュ (flashReveal)
 *   6. KnowledgeTracker 自動通知（engine.state?.knowledge 存在時）
 *   7. 同一対象付け替え無処理 (5.17.4.1) & 装着ルール検査 (_canAttachSupport)
 */

import { STAGE_LIMIT } from '../constants.js';
import {
  pushHoloPower,
  pushHoloPowerBottom,
  popHoloPower,
  popLife,
  isFrontlineMoveBlocked,
} from '../zones.js';
import { KnowledgeTracker } from '../knowledge.js';
import {
  matchCard,
  matchHolomem,
  filterHolomems,
  getEffectiveCheerCount,
} from './matchers.js';

// ---------- 内部ヘルパー ----------

function playerOf(ctx, side = 'self') {
  const idx = side === 'opp' ? 1 - ctx.playerIdx : ctx.playerIdx;
  return { idx, player: ctx.engine.state.players[idx] };
}

function toList(v) {
  return Array.isArray(v) ? v : (v != null ? [v] : []);
}

function resolveRange({ count = 1, min, max, upTo = false } = {}) {
  const hi = max != null ? max : count;
  const lo = min != null ? min : (upTo ? 0 : hi);
  return { min: Math.max(0, lo), max: Math.max(0, hi) };
}

function cardDistinctKey(card, distinctBy) {
  if (!card || !distinctBy) return null;
  if (typeof distinctBy === 'function') return distinctBy(card);
  return card[distinctBy];
}

function isFrontlineLocked(ctx, holomem) {
  return isFrontlineMoveBlocked(ctx?.engine?.state, holomem);
}

function notifyIf(ctx, fn, payload) {
  const k = ctx?.engine?.state?.knowledge;
  if (k) fn(k, payload);
}

function revealBonus(ctx) {
  const oshiStage = ctx.engine?._oshiStage?.(ctx.playerIdx);
  if (!oshiStage?.revealCountBonus) return 0;
  return oshiStage.revealCountBonus(ctx, {
    sourceCard: ctx.sourceCard,
    sourceHolomem: ctx.sourceHolomem,
  }) || 0;
}

function removeFromArray(arr, item) {
  const i = arr.indexOf(item);
  if (i !== -1) arr.splice(i, 1);
  return i !== -1;
}

function unrevealFrom(player, card) {
  if (!player?.revealed) return;
  removeFromArray(player.revealed, card);
}

function deckCandidates(ctx, player, match, pickedKeys = null, distinctBy = null) {
  const arr = player.deck.filter((c) => {
    if (distinctBy && pickedKeys && pickedKeys.has(cardDistinctKey(c, distinctBy))) return false;
    return matchCard(ctx, c, match);
  });
  Object.defineProperty(arr, '_fromDeck', { value: true, enumerable: false });
  return arr;
}

function shuffleSelfDeck(ctx, { notify = true } = {}) {
  ctx.engine._shuffle(ctx.player.deck);
  ctx.player._deckViewedNeedsShuffle = false;
  ctx.log(`${ctx.player.name}: デッキをシャッフル`);
  if (notify) {
    notifyIf(ctx, KnowledgeTracker.notifyShuffleDeck, {
      ownerIdx: ctx.playerIdx,
      deckCards: ctx.player.deck,
    });
  }
}

function shuffleSideCheerDeck(ctx, side = 'self', { notify = true } = {}) {
  const { idx, player } = playerOf(ctx, side);
  ctx.engine._shuffle(player.cheerDeck);
  ctx.log(`${player.name}: エールデッキをシャッフル`);
  if (notify) {
    notifyIf(ctx, KnowledgeTracker.notifyShuffleCheerDeck, {
      ownerIdx: idx,
      cheerCards: player.cheerDeck,
    });
  }
}

// ---------- グループ1: デッキサーチ・閲覧・ドロー系 ----------

/**
 * デッキサーチ → 手札 (§2.3)
 * 4.1.2.3 (optional: true) + Q751 強制シャッフル + Knowledge 通知
 */
export function* searchDeckToHand(ctx, opts = {}) {
  const {
    match = null,
    distinctBy = null,
    reveal = true,
    shuffle = true,
    title = 'デッキから手札に加えるカードを選択',
    skipLabel = '見つからなかったことにする',
  } = opts;
  const { min, max } = resolveRange(opts);
  const picked = [];
  const pickedKeys = new Set();
  const p = ctx.player;
  p._deckViewedNeedsShuffle = true;
  try {
    if (max > 1) {
      const candidates = deckCandidates(ctx, p, match, null, null);
      const chosen = yield ctx.chooseCards({
        cards: candidates,
        min: 0,
        max,
        distinctBy,
        deckSearch: true,
        displayCards: [...p.deck],
        title: `${title}（0〜${max}枚）`,
        intent: 'gain',
        skipLabel,
      });
      for (const card of toList(chosen)) {
        if (!card) continue;
        ctx.removeFromDeck(card);
        if (distinctBy) pickedKeys.add(cardDistinctKey(card, distinctBy));
        if (reveal) ctx.flashReveal(card);
        ctx.addToHand(card, { reveal, _skipKnowledge: true });
        picked.push(card);
      }
    } else {
      for (let i = 0; i < max; i++) {
        const candidates = deckCandidates(ctx, p, match, pickedKeys, distinctBy);
        const card = yield ctx.chooseCard({
          cards: candidates,
          title,
          optional: true,
          skipLabel: i >= min ? skipLabel : '見つからなかったことにする',
          deckSearch: true,
          displayCards: [...p.deck],
        });
        if (!card) break;
        ctx.removeFromDeck(card);
        if (distinctBy) pickedKeys.add(cardDistinctKey(card, distinctBy));
        if (reveal) ctx.flashReveal(card);
        ctx.addToHand(card, { reveal, _skipKnowledge: true });
        picked.push(card);
      }
    }
  } finally {
    if (shuffle) {
      shuffleSelfDeck(ctx, { notify: false });
      notifyIf(ctx, KnowledgeTracker.notifyDeckSearch, {
        ownerIdx: ctx.playerIdx,
        picked,
        dest: 'hand',
        reveal,
        remainingDeck: p.deck,
        oppHandLength: p.hand.length,
      });
    } else {
      notifyIf(ctx, KnowledgeTracker.notifyDeckSearch, {
        ownerIdx: ctx.playerIdx,
        picked,
        dest: 'hand',
        reveal,
        remainingDeck: p.deck,
        oppHandLength: p.hand.length,
      });
    }
  }
  return picked;
}

/**
 * 複数条件「1枚ずつ」デッキサーチ → 手札 (§2.3)
 * 各枠ごとに 4.1.2.3 + 最後に1回シャッフル (Q751)
 */
export function* searchDeckToHandEach(ctx, opts = {}) {
  const { specs = [], reveal = true, shuffle = true } = opts;
  const picked = [];
  const p = ctx.player;
  p._deckViewedNeedsShuffle = true;
  try {
    for (const sp of specs) {
      const count = sp.count ?? 1;
      const title = sp.title || 'デッキから手札に加えるカードを選択';
      const skipLabel = sp.skipLabel || '見つからなかったことにする';
      for (let i = 0; i < count; i++) {
        const candidates = deckCandidates(ctx, p, sp.match);
        const card = yield ctx.chooseCard({
          cards: candidates,
          title,
          optional: true,
          skipLabel,
          deckSearch: true,
          displayCards: [...p.deck],
        });
        if (!card) break;
        ctx.removeFromDeck(card);
        if (reveal) ctx.flashReveal(card);
        ctx.addToHand(card, { reveal, _skipKnowledge: true });
        picked.push(card);
      }
    }
  } finally {
    if (shuffle) shuffleSelfDeck(ctx, { notify: false });
    notifyIf(ctx, KnowledgeTracker.notifyDeckSearch, {
      ownerIdx: ctx.playerIdx,
      picked,
      dest: 'hand',
      reveal,
      remainingDeck: p.deck,
      oppHandLength: p.hand.length,
    });
  }
  return picked;
}

/**
 * デッキサーチ → ステージ (§2.3)
 * ステージ上限6ガード + 4.1.2.3 + Q751 強制シャッフル
 */
export function* searchDeckToStage(ctx, opts = {}) {
  const {
    match = null,
    maxStageCount = STAGE_LIMIT,
    reveal = true,
    shuffle = true,
    triggerEnter = false,
    title = 'ステージに出すカードを選択',
    skipLabel = '見つからなかったことにする',
  } = opts;
  const { max } = resolveRange(opts);
  const limit = Math.min(STAGE_LIMIT, maxStageCount);
  const placed = [];
  const pickedCards = [];
  const p = ctx.player;
  p._deckViewedNeedsShuffle = true;
  try {
    const remainingSlots = Math.max(0, limit - ctx.engine._stageCount(p));
    if (max > 1 && remainingSlots > 1) {
      const takeMax = Math.min(max, remainingSlots);
      const candidates = deckCandidates(ctx, p, match);
      const chosen = yield ctx.chooseCards({
        cards: candidates,
        min: 0,
        max: takeMax,
        deckSearch: true,
        displayCards: [...p.deck],
        title: `${title}（0〜${takeMax}枚）`,
        intent: 'gain',
        skipLabel,
      });
      for (const card of toList(chosen)) {
        if (!card || ctx.engine._stageCount(p) >= limit) break;
        ctx.removeFromDeck(card);
        if (reveal) ctx.flashReveal(card);
        if (triggerEnter) {
          const h = yield* ctx.putToBackWithTrigger(card);
          if (h) { placed.push(h); pickedCards.push(card); }
        } else if (ctx.putToBack(card)) {
          placed.push(p.back[p.back.length - 1]);
          pickedCards.push(card);
        }
      }
    } else {
      for (let i = 0; i < max; i++) {
        if (ctx.engine._stageCount(p) >= limit) break;
        const candidates = deckCandidates(ctx, p, match);
        const card = yield ctx.chooseCard({
          cards: candidates,
          title: max > 1 ? `${title}（${i + 1}/${max}）` : title,
          optional: true,
          skipLabel,
          deckSearch: true,
          displayCards: [...p.deck],
        });
        if (!card) break;
        if (ctx.engine._stageCount(p) >= limit) break;
        ctx.removeFromDeck(card);
        if (reveal) ctx.flashReveal(card);
        if (triggerEnter) {
          const h = yield* ctx.putToBackWithTrigger(card);
          if (h) { placed.push(h); pickedCards.push(card); }
        } else if (ctx.putToBack(card)) {
          placed.push(p.back[p.back.length - 1]);
          pickedCards.push(card);
        }
      }
    }
  } finally {
    if (shuffle) shuffleSelfDeck(ctx, { notify: false });
    notifyIf(ctx, KnowledgeTracker.notifyDeckSearch, {
      ownerIdx: ctx.playerIdx,
      picked: pickedCards,
      dest: 'stage',
      reveal,
      remainingDeck: p.deck,
    });
  }
  return placed;
}

/**
 * デッキサーチ → ホロメンへ装着 (§2.3)
 * _canAttachSupport 検査 + 4.1.2.3 + Q751 強制シャッフル
 */
export function* searchDeckToAttach(ctx, opts = {}) {
  const {
    match = null,
    target = null,
    count = 1,
    reveal = true,
    shuffle = true,
    triggerAttach = true,
    title = 'デッキから付けるカードを選択',
    skipLabel = '見つからなかったことにする',
  } = opts;
  const attached = [];
  const p = ctx.player;
  p._deckViewedNeedsShuffle = true;
  try {
    for (let i = 0; i < count; i++) {
      const targetEntries = filterHolomems(ctx, ctx.holomems('self'), target);
      if (targetEntries.length === 0) break;
      const candidates = deckCandidates(ctx, p, (c, cctx) => {
        if (!matchCard(cctx, c, match)) return false;
        if (c.kind === 'cheer') return true;
        return targetEntries.some((e) => ctx.engine._canAttachSupport(e.holomem, c));
      });
      const card = yield ctx.chooseCard({
        cards: candidates,
        title: count > 1 ? `${title}（${i + 1}/${count}）` : title,
        optional: true,
        skipLabel,
        deckSearch: true,
        displayCards: [...p.deck],
      });
      if (!card) break;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => matchHolomem(ctx, e, target) && (card.kind === 'cheer' || ctx.engine._canAttachSupport(e.holomem, card)),
        title: `${card.name} を付けるホロメンを選択`,
      });
      if (!entry) break;
      ctx.removeFromDeck(card);
      if (reveal) ctx.flashReveal(card);
      if (card.kind === 'cheer') ctx.attachCheer(card, entry.holomem);
      else if (triggerAttach) yield* ctx.attachSupportWithTrigger(card, entry.holomem, { fromZone: 'deck' });
      else ctx.attachSupport(card, entry.holomem);
      attached.push({ card, holomem: entry.holomem });
    }
  } finally {
    if (shuffle) shuffleSelfDeck(ctx, { notify: false });
    notifyIf(ctx, KnowledgeTracker.notifyDeckSearch, {
      ownerIdx: ctx.playerIdx,
      picked: attached.map((a) => a.card),
      dest: 'attach',
      reveal,
      remainingDeck: p.deck,
    });
  }
  return attached;
}

/**
 * デッキサーチ → アーカイブ (§2.3)
 */
export function* searchDeckToArchive(ctx, opts = {}) {
  const {
    match = null,
    reveal = true,
    shuffle = true,
    title = 'デッキからアーカイブするカードを選択',
    skipLabel = '見つからなかったことにする',
  } = opts;
  const { max } = resolveRange(opts);
  const archived = [];
  const p = ctx.player;
  p._deckViewedNeedsShuffle = true;
  try {
    if (max > 1) {
      const candidates = deckCandidates(ctx, p, match);
      const chosen = yield ctx.chooseCards({
        cards: candidates,
        min: 0,
        max,
        deckSearch: true,
        displayCards: [...p.deck],
        title: `${title}（0〜${max}枚）`,
        intent: 'discard',
        skipLabel,
      });
      for (const card of toList(chosen)) {
        if (!card) continue;
        ctx.removeFromDeck(card);
        if (reveal) ctx.flashReveal(card);
        p.archive.push(card);
        ctx.log(`${p.name}: ${card.name} をデッキからアーカイブ`);
        archived.push(card);
      }
    } else {
      for (let i = 0; i < max; i++) {
        const candidates = deckCandidates(ctx, p, match);
        const card = yield ctx.chooseCard({
          cards: candidates,
          title,
          optional: true,
          skipLabel,
          deckSearch: true,
          displayCards: [...p.deck],
        });
        if (!card) break;
        ctx.removeFromDeck(card);
        if (reveal) ctx.flashReveal(card);
        p.archive.push(card);
        ctx.log(`${p.name}: ${card.name} をデッキからアーカイブ`);
        archived.push(card);
      }
    }
    if (archived.length > 0) ctx.recordDeckArchive(archived.length);
  } finally {
    if (shuffle) shuffleSelfDeck(ctx, { notify: false });
    notifyIf(ctx, KnowledgeTracker.notifyDeckSearch, {
      ownerIdx: ctx.playerIdx,
      picked: archived,
      dest: 'archive',
      reveal,
      remainingDeck: p.deck,
    });
  }
  return archived;
}

/**
 * デッキ上 N 枚閲覧 → ピック＆残り処理 (§2.3)
 * oshiStageSkill.revealCountBonus 自動加算 + 領域保存則 + Knowledge 記録
 */
export function* lookTopDeckAndPick(ctx, opts = {}) {
  const {
    count = 1,
    useRevealBonus = true,
    match = null,
    specs = null,
    each = false,
    dest = 'hand',
    rest = 'bottom',
    orderRest = true,
    revealPicked = true,
    upTo = true,
    title = '手札に加えるカードを選択',
    skipLabel = '加えない',
  } = opts;
  const p = ctx.player;
  const effectiveCount = Math.max(0, count + (useRevealBonus ? revealBonus(ctx) : 0));
  const looked = ctx.lookTopDeck(effectiveCount, { useRevealBonus: false });
  const pool = [...looked];
  const picked = [];

  try {
    if (specs && specs.length > 0) {
      for (const sp of specs) {
        const spCount = sp.count ?? 1;
        for (let i = 0; i < spCount; i++) {
          const candidates = pool.filter((c) => matchCard(ctx, c, sp.match));
          if (candidates.length === 0) break;
          const card = yield ctx.chooseCard({
            cards: candidates,
            title: sp.title || title,
            optional: upTo,
            skipLabel,
            displayCards: pool,
          });
          if (!card) break;
          removeFromArray(pool, card);
          picked.push(card);
        }
      }
    } else {
      const pickCount = opts.max != null ? opts.max : (opts.pick != null ? opts.pick : 1);
      const minPick = opts.min != null ? opts.min : (upTo ? 0 : pickCount);
      if (pickCount > 1) {
        const candidates = pool.filter((c) => matchCard(ctx, c, match));
        if (candidates.length > 0) {
          const effMax = Math.min(pickCount, candidates.length);
          const effMin = upTo ? 0 : Math.min(minPick, candidates.length);
          const chosen = yield ctx.chooseCards({
            cards: candidates,
            min: effMin,
            max: effMax,
            title: effMax > 1 ? `${title}（${effMin === effMax ? effMax : `${effMin}〜${effMax}`}枚）` : title,
            displayCards: pool,
            intent: 'gain',
            skipLabel,
          });
          for (const card of toList(chosen)) {
            if (!card) continue;
            removeFromArray(pool, card);
            picked.push(card);
          }
        }
      } else {
        for (let i = 0; i < pickCount; i++) {
          const candidates = pool.filter((c) => matchCard(ctx, c, match));
          if (candidates.length === 0) break;
          const card = yield ctx.chooseCard({
            cards: candidates,
            title,
            optional: i >= minPick,
            skipLabel,
            displayCards: pool,
          });
          if (!card) break;
          removeFromArray(pool, card);
          picked.push(card);
        }
      }
    }

    for (const card of picked) {
      if (revealPicked) ctx.flashReveal(card);
      if (dest === 'hand') {
        ctx.addToHand(card, { reveal: revealPicked, _skipKnowledge: true });
      } else if (dest === 'archive') {
        ctx._unreveal(card);
        p.archive.push(card);
        ctx.recordDeckArchive(1);
        ctx.log(`${p.name}: ${card.name} をアーカイブした`);
      } else if (dest === 'holoPower') {
        ctx._unreveal(card);
        pushHoloPower(p, card);
        ctx.log(`${p.name}: ${card.name} をホロパワーに置いた`);
      } else if (dest === 'stage') {
        ctx._unreveal(card);
        if (!ctx.putToBack(card)) pool.push(card);
      }
    }

    let ordered = [...pool];
    if (pool.length > 0) {
      if (rest === 'bottom') {
        ordered = orderRest && pool.length > 1
          ? yield* ctx.orderCardsFlow(pool, 'デッキの下に戻す順番')
          : [...pool];
        ctx.deckToBottom(ordered, { _skipKnowledge: true });
        ctx.log(`残り${ordered.length}枚をデッキの下に戻した`);
      } else if (rest === 'top') {
        ordered = orderRest && pool.length > 1
          ? yield* ctx.orderCardsFlow(pool, 'デッキの上に戻す順番')
          : [...pool];
        ctx.deckToTop(ordered, { _skipKnowledge: true });
        ctx.log(`残り${ordered.length}枚をデッキの上に戻した`);
      } else if (rest === 'archive') {
        for (const card of pool) {
          ctx._unreveal(card);
          p.archive.push(card);
        }
        ctx.recordDeckArchive(pool.length);
        ctx.log(`残り${pool.length}枚をアーカイブした`);
      } else if (rest === 'shuffle') {
        for (const card of pool) ctx._unreveal(card);
        p.deck.push(...pool);
        shuffleSelfDeck(ctx, { notify: false });
      }
    }
    pool.length = 0;

    notifyIf(ctx, KnowledgeTracker.notifyLookTopDeck, {
      ownerIdx: ctx.playerIdx,
      looked,
      picked,
      rest: ordered,
      dest,
      restDest: rest,
      revealPicked,
      oppHandLength: p.hand.length,
    });
    return { looked, picked, rest: ordered };
  } finally {
    // 領域保存則ガード: 例外等で revealed に残ったカードをデッキ下へ戻す
    if (pool.length > 0) {
      ctx.deckToBottom(pool, { _skipKnowledge: true });
    }
  }
}

/**
 * デッキ上 N 枚全員公開 → 一致カード移動＆残り処理 (§2.3)
 */
export function* revealTopDeckAndProcess(ctx, opts = {}) {
  const {
    count = 1,
    useRevealBonus = true,
    match = null,
    dest = 'hand',
    rest = 'archive',
  } = opts;
  const p = ctx.player;
  const effectiveCount = Math.max(0, count + (useRevealBonus ? revealBonus(ctx) : 0));
  const revealed = ctx.lookTopDeck(effectiveCount, { useRevealBonus: false });
  const matched = [];
  const restCards = [];

  for (const card of revealed) {
    ctx.flashReveal(card);
    if (matchCard(ctx, card, match)) matched.push(card);
    else restCards.push(card);
  }
  if (revealed.length > 0) {
    ctx.log(`${p.name}: デッキの上から${revealed.length}枚を公開（${revealed.map((c) => c.name).join(' / ')}）`);
  }

  for (const card of matched) {
    if (dest === 'hand') {
      ctx.addToHand(card, { reveal: true, _skipKnowledge: true });
    } else if (dest === 'archive') {
      ctx._unreveal(card);
      p.archive.push(card);
      ctx.recordDeckArchive(1);
    } else if (dest === 'holoPower') {
      ctx._unreveal(card);
      pushHoloPower(p, card);
    }
  }

  if (restCards.length > 0) {
    if (rest === 'archive') {
      for (const card of restCards) {
        ctx._unreveal(card);
        p.archive.push(card);
      }
      ctx.recordDeckArchive(restCards.length);
    } else if (rest === 'bottom') {
      ctx.deckToBottom(restCards, { _skipKnowledge: true });
    } else if (rest === 'top') {
      ctx.deckToTop(restCards, { _skipKnowledge: true });
    } else if (rest === 'shuffle') {
      for (const card of restCards) ctx._unreveal(card);
      p.deck.push(...restCards);
      shuffleSelfDeck(ctx, { notify: false });
    }
  }

  notifyIf(ctx, KnowledgeTracker.notifyRevealTopDeck, {
    ownerIdx: ctx.playerIdx,
    revealed,
    matched,
    rest: restCards,
    dest,
    restDest: rest,
    oppHandLength: p.hand.length,
  });
  return { revealed, matched, rest: restCards };
}

/** 同期ドロー（side: 'self' | 'opp' | 'both'） */
export function drawCards(ctx, n, { side = 'self', _skipKnowledge = false } = {}) {
  const drawFor = (idx) => {
    const p = ctx.engine.state.players[idx];
    const drawn = [];
    for (let i = 0; i < n && p.deck.length > 0; i++) {
      const c = p.deck.shift();
      p.hand.push(c);
      drawn.push(c);
    }
    ctx.log(`${p.name}: ${drawn.length}枚ドロー（${drawn.map((c) => c.name).join(' / ')}）`);
    if (!_skipKnowledge) {
      notifyIf(ctx, KnowledgeTracker.notifyDraw, {
        ownerIdx: idx,
        cards: drawn,
        fromBottom: false,
        oppHandLength: p.hand.length,
      });
    }
    return drawn;
  };
  if (side === 'both') {
    const self = drawFor(ctx.playerIdx);
    const opp = drawFor(1 - ctx.playerIdx);
    return { self, opp };
  }
  return drawFor(side === 'opp' ? 1 - ctx.playerIdx : ctx.playerIdx);
}

/** デッキの一番下からN枚引く (5.7.4 / Q730) */
export function drawFromBottom(ctx, n = 1, { side = 'self' } = {}) {
  const { idx, player } = playerOf(ctx, side);
  const drawn = [];
  for (let i = 0; i < n && player.deck.length > 0; i++) {
    const c = player.deck.pop();
    player.hand.push(c);
    drawn.push(c);
  }
  ctx.log(`${player.name}: デッキの下から${drawn.length}枚ドロー`);
  notifyIf(ctx, KnowledgeTracker.notifyDraw, {
    ownerIdx: idx,
    cards: drawn,
    fromBottom: true,
    oppHandLength: player.hand.length,
  });
  return drawn;
}

/** 手札が targetHandSize 枚になるまで引く */
export function drawUntil(ctx, targetHandSize, { side = 'self' } = {}) {
  const { player } = playerOf(ctx, side);
  const need = Math.max(0, targetHandSize - player.hand.length);
  return need > 0 ? drawCards(ctx, need, { side }) : [];
}

/** 逐次1枚ずつ引く（最大 max 枚 5.7.3） */
export function* drawUpTo(ctx, max, { title = 'さらに1枚引きますか？' } = {}) {
  const drawn = [];
  for (let i = 0; i < max && ctx.player.deck.length > 0; i++) {
    const ok = yield ctx.confirm(`${title}（${i}/${max}）`, '引く', '引かない');
    if (!ok) break;
    drawn.push(...drawCards(ctx, 1));
  }
  return drawn;
}

/** 逐次1枚ずつデッキ上を見る（5.9.2） */
export function* lookTopDeckUpTo(ctx, max, opts = {}) {
  const { dest = 'hand', rest = 'bottom', title = 'もう1枚見ますか？' } = opts;
  const looked = [];
  for (let i = 0; i < max && ctx.player.deck.length > 0; i++) {
    if (i > 0) {
      const ok = yield ctx.confirm(`${title}（${i}/${max}）`, '見る', 'やめる');
      if (!ok) break;
    }
    const [card] = ctx.lookTopDeck(1, { useRevealBonus: false });
    if (!card) break;
    looked.push(card);
    if (dest === 'hand') ctx.addToHand(card, { reveal: false, _skipKnowledge: true });
    else if (rest === 'bottom') ctx.deckToBottom([card], { _skipKnowledge: true });
    else ctx.deckToTop([card], { _skipKnowledge: true });
  }
  return looked;
}

// ---------- グループ2: ホロパワー・ライフ・エールデッキ系 (LIFO) ----------

/** デッキ上からホロパワーへ積む（1枚ずつ LIFO 4.1.3.2） */
export function millToHoloPower(ctx, n = 1, { side = 'self' } = {}) {
  const { idx, player } = playerOf(ctx, side);
  const moved = [];
  for (let i = 0; i < n && player.deck.length > 0; i++) {
    const c = player.deck.shift();
    pushHoloPower(player, c);
    moved.push(c);
  }
  if (moved.length > 0) {
    ctx.log(`${player.name}: デッキの上から${moved.length}枚をホロパワーに置いた`);
    notifyIf(ctx, KnowledgeTracker.notifyHoloPowerPush, {
      ownerIdx: idx,
      cards: moved,
      from: 'deck',
      reveal: false,
    });
  }
  return moved;
}

/** ホロパワー上からアーカイブ (LIFO) + onArchivedFromHoloPower 誘発 */
export function* archiveHoloPowerTop(ctx, n = 1, { side = 'self' } = {}) {
  const { idx, player } = playerOf(ctx, side);
  const removed = popHoloPower(player, n);
  if (removed.length > 0) {
    player.archive.push(...removed);
    ctx.log(`${player.name}: ホロパワーの上から${removed.length}枚をアーカイブ`);
    notifyIf(ctx, KnowledgeTracker.notifyHoloPowerPop, {
      ownerIdx: idx,
      cards: removed,
      dest: 'archive',
      reveal: true,
    });
    for (const card of removed) {
      const selfTrig = ctx.engine.registry.get(card?.number)?.triggers?.onArchivedFromHoloPower;
      if (selfTrig) {
        const res = selfTrig(ctx.engine._effectContext(idx, { sourceCard: card }), card);
        if (res && typeof res.next === 'function') yield* res;
      }
      for (const sh of ctx.engine._stageHolomems(player)) {
        const trig = ctx.engine.registry.get(sh.stack[0].number)?.triggers?.onArchivedFromHoloPower;
        if (trig) {
          const res = trig(ctx.engine._effectContext(idx, { sourceHolomem: sh, sourceCard: sh.stack[0] }), card);
          if (res && typeof res.next === 'function') yield* res;
        }
        for (const att of sh.attachments || []) {
          const at = ctx.engine.registry.get(att.number)?.triggers?.onArchivedFromHoloPower;
          if (at) {
            const res = at(ctx.engine._effectContext(idx, { sourceHolomem: sh, sourceCard: att }), card);
            if (res && typeof res.next === 'function') yield* res;
          }
        }
      }
    }
  }
  return removed;
}

/** ホロパワー全閲覧 → ピック＆シャッフル (Q789) */
export function* lookHoloPowerAndPick(ctx, opts = {}) {
  const {
    match = null,
    reveal = true,
    shuffle = true,
    dest = 'hand',
    title = 'ホロパワーから選ぶカードを選択',
    skipLabel = '選ばない',
  } = opts;
  const { min, max } = opts.count != null
    ? resolveRange(opts)
    : { min: opts.min ?? 0, max: opts.max ?? 1 };
  const p = ctx.player;
  const picked = [];
  try {
    if (max > 1) {
      const candidates = p.holoPower.filter((c) => matchCard(ctx, c, match));
      if (candidates.length > 0) {
        const chosen = yield ctx.chooseCards({
          cards: candidates,
          min: Math.min(min, candidates.length),
          max: Math.min(max, candidates.length),
          title: `${title}（${Math.min(min, candidates.length)}〜${Math.min(max, candidates.length)}枚）`,
          displayCards: [...p.holoPower],
          deckSearch: false,
          intent: 'gain',
          skipLabel,
        });
        for (const card of toList(chosen)) {
          if (!card) continue;
          removeFromArray(p.holoPower, card);
          if (reveal) ctx.flashReveal(card);
          if (dest === 'hand') ctx.addToHand(card, { reveal, _skipKnowledge: true });
          else if (dest === 'archive') p.archive.push(card);
          picked.push(card);
        }
      }
    } else {
      for (let i = 0; i < max; i++) {
        const candidates = p.holoPower.filter((c) => matchCard(ctx, c, match));
        if (candidates.length === 0) break;
        const card = yield ctx.chooseCard({
          cards: candidates,
          title,
          optional: i >= min,
          skipLabel,
          displayCards: [...p.holoPower],
          deckSearch: false,
        });
        if (!card) break;
        removeFromArray(p.holoPower, card);
        if (reveal) ctx.flashReveal(card);
        if (dest === 'hand') ctx.addToHand(card, { reveal, _skipKnowledge: true });
        else if (dest === 'archive') p.archive.push(card);
        picked.push(card);
      }
    }
  } finally {
    if (shuffle) {
      ctx.engine._shuffle(p.holoPower);
      ctx.log(`${p.name}: ホロパワーをシャッフル`);
    }
    notifyIf(ctx, KnowledgeTracker.notifyLookHoloPower, {
      ownerIdx: ctx.playerIdx,
      picked,
      dest,
      reveal,
      shuffle,
      allHoloPower: p.holoPower,
      oppHandLength: p.hand.length,
    });
  }
  return picked;
}

/** ホロパワー上公開 → 下戻し / アーカイブ / 維持 (hBP04-053) */
export function* revealTopHoloPower(ctx, n = 1, { rest = 'bottom', side = 'self' } = {}) {
  const { idx, player } = playerOf(ctx, side);
  const cards = popHoloPower(player, n);
  for (const card of cards) {
    ctx.flashReveal(card);
    ctx.log(`${player.name}: ホロパワーの上を公開（${card.name}）`);
  }
  if (rest === 'bottom') {
    for (const card of cards) pushHoloPowerBottom(player, card);
  } else if (rest === 'archive') {
    player.archive.push(...cards);
  } else {
    for (let i = cards.length - 1; i >= 0; i--) pushHoloPower(player, cards[i]);
  }
  notifyIf(ctx, KnowledgeTracker.notifyRevealTopHoloPower, {
    ownerIdx: idx,
    cards,
    rest,
  });
  return cards;
}

/** ライフ上からエールデッキの下へ (LIFO / hBP10-005) */
export function returnLifeTopToCheerDeckBottom(ctx, n = 1, { side = 'self', reveal = false } = {}) {
  const { idx, player } = playerOf(ctx, side);
  const moved = [];
  for (let i = 0; i < n; i++) {
    const c = popLife(player);
    if (!c) break;
    player.cheerDeck.push(c);
    moved.push(c);
  }
  if (moved.length > 0) {
    ctx.log(`${player.name}: ライフの上から${moved.length}枚をエールデッキの下に戻した`);
    notifyIf(ctx, KnowledgeTracker.notifyLifeToCheerDeckBottom, {
      ownerIdx: idx,
      cards: moved,
      reveal,
    });
  }
  return moved;
}

/** エールデッキ上から複数枚送る (5.21.2) */
export function sendCheersFromCheerDeckTop(ctx, targetHolomem, { count = 1, side = 'self' } = {}) {
  const { idx, player } = playerOf(ctx, side);
  const sent = [];
  for (let i = 0; i < count && player.cheerDeck.length > 0; i++) {
    const cheer = player.cheerDeck.shift();
    ctx.log(`${player.name}: エールデッキから ${cheer.name} を公開`);
    ctx.flashReveal(cheer);
    ctx.attachCheer(cheer, targetHolomem);
    sent.push(cheer);
  }
  if (sent.length > 0) {
    notifyIf(ctx, KnowledgeTracker.notifyObserved, { ownerIdx: idx, cards: sent });
  }
  return sent;
}

/**
 * エールデッキサーチ → 送付 (§2.3)
 * 4.1.2.3 (optional: true) + Q751 強制シャッフル + distribute / eachTarget 対応
 */
export function* searchCheerDeckAndSend(ctx, opts = {}) {
  const {
    match = { kind: 'cheer' },
    target = null,
    distribute = false,
    eachTarget = false,
    reveal = true,
    shuffle = true,
    side = 'self',
    title = 'エールデッキから送るエールを選択',
    skipLabel = '見つからなかったことにする',
  } = opts;
  const allowSkip = opts.optional !== undefined ? opts.optional : true;
  const { min, max } = resolveRange(opts);
  const { idx, player } = playerOf(ctx, side);
  const sent = [];
  const usedTargets = new Set();
  try {
    let fixedTarget = null;
    for (let i = 0; i < max; i++) {
      const eligibleTargets = filterHolomems(
        ctx,
        ctx.holomems(side),
        (e) => matchHolomem(ctx, e, target) && (!eachTarget || !usedTargets.has(e.holomem)),
      );
      if (eligibleTargets.length === 0) break;
      const candidates = player.cheerDeck.filter((c) => matchCard(ctx, c, match));
      const cheer = yield ctx.chooseCard({
        cards: candidates,
        title: max > 1 ? `${title}（${i + 1}/${max}）` : title,
        optional: allowSkip || i >= min,
        skipLabel: i >= min ? (i > 0 ? '終了する' : skipLabel) : skipLabel,
        displayCards: [...player.cheerDeck],
        deckSearch: false,
        intent: 'cheerPick',
        ...(fixedTarget?.pos ? { cheerDestPos: fixedTarget.pos } : {}),
        cheerTargetPositions: eligibleTargets.map((e) => e.pos),
        ...(side === 'opp' ? { side } : {}),
      });
      if (!cheer) break;
      let destEntry = !distribute && !eachTarget && fixedTarget ? fixedTarget : null;
      if (!destEntry) {
        destEntry = yield ctx.chooseHolomem({
          side,
          filter: (e) => matchHolomem(ctx, e, target) && (!eachTarget || !usedTargets.has(e.holomem)),
          title: 'エールを送るホロメンを選択',
          intent: 'cheerTarget',
        });
      }
      if (!destEntry) break;
      if (!distribute && !eachTarget && opts.singleTarget) fixedTarget = destEntry;
      removeFromArray(player.cheerDeck, cheer);
      if (reveal) {
        ctx.log(`${player.name}: エールデッキから ${cheer.name} を公開`);
        ctx.flashReveal(cheer);
      }
      ctx.attachCheer(cheer, destEntry.holomem);
      usedTargets.add(destEntry.holomem);
      sent.push({ cheer, holomem: destEntry.holomem });
    }
  } finally {
    if (shuffle) shuffleSideCheerDeck(ctx, side, { notify: false });
    notifyIf(ctx, KnowledgeTracker.notifyCheerDeckSearch, {
      ownerIdx: idx,
      sent: sent.map((s) => s.cheer),
      reveal,
      shuffle,
      remainingCheerDeck: player.cheerDeck,
    });
  }
  return sent;
}

/** エールデッキ上閲覧 → 選択送付＆残り処理 (hBP10-021) */
export function* lookTopCheerDeckAndSend(ctx, opts = {}) {
  const {
    count = 1,
    pick = 1,
    target = null,
    rest = 'bottom',
    orderRest = true,
    side = 'self',
    upTo = false,
  } = opts;
  const { idx, player } = playerOf(ctx, side);
  const looked = ctx.lookTopCheerDeck(count);
  const pool = [...looked];
  const sent = [];
  const maxPick = opts.max != null ? opts.max : pick;
  const minPick = opts.min != null ? opts.min : (upTo ? 0 : maxPick);

  try {
    for (let i = 0; i < maxPick && pool.length > 0; i++) {
      const targetEntries = filterHolomems(ctx, ctx.holomems(side), target);
      const cheer = yield ctx.chooseCard({
        cards: pool,
        title: '送るエールを選択',
        optional: i >= minPick,
        skipLabel: '送らない',
        displayCards: pool,
        intent: 'cheerPick',
        ...(targetEntries.length === 1 ? { cheerDestPos: targetEntries[0].pos } : {}),
        cheerTargetPositions: targetEntries.map((e) => e.pos),
        ...(side === 'opp' ? { side } : {}),
      });
      if (!cheer) break;
      const entry = yield ctx.chooseHolomem({
        side,
        filter: (e) => matchHolomem(ctx, e, target),
        title: `${cheer.name} を送るホロメンを選択`,
        intent: 'cheerTarget',
      });
      if (!entry) break;
      removeFromArray(pool, cheer);
      ctx.sendRevealedCheer(cheer, entry.holomem);
      sent.push({ cheer, holomem: entry.holomem });
    }
    let ordered = [...pool];
    if (pool.length > 0) {
      if (rest === 'bottom') {
        ordered = orderRest && pool.length > 1
          ? yield* ctx.orderCardsFlow(pool, 'エールデッキの下に戻す順番')
          : [...pool];
        ctx.cheerDeckToBottom(ordered);
      } else if (rest === 'archive') {
        for (const c of pool) { unrevealFrom(player, c); player.archive.push(c); }
      } else if (rest === 'shuffle') {
        for (const c of pool) unrevealFrom(player, c);
        player.cheerDeck.push(...pool);
        shuffleSideCheerDeck(ctx, side, { notify: false });
      }
    }
    pool.length = 0;
    notifyIf(ctx, KnowledgeTracker.notifyLookTopCheerDeck, {
      ownerIdx: idx,
      looked,
      sent: sent.map((s) => s.cheer),
      rest: ordered,
      restDest: rest,
    });
    return { looked, sent, rest: ordered };
  } finally {
    if (pool.length > 0) ctx.cheerDeckToBottom(pool);
  }
}

/** エールデッキ上からアーカイブ (hBP09-046, hBP10-082) */
export function archiveCheerDeckTop(ctx, n = 1, { side = 'self' } = {}) {
  const { idx, player } = playerOf(ctx, side);
  const archived = [];
  for (let i = 0; i < n && player.cheerDeck.length > 0; i++) {
    const c = player.cheerDeck.shift();
    player.archive.push(c);
    archived.push(c);
  }
  if (archived.length > 0) {
    ctx.log(`${player.name}: エールデッキの上から${archived.length}枚をアーカイブ`);
    notifyIf(ctx, KnowledgeTracker.notifyObserved, { ownerIdx: idx, cards: archived });
    if (side === 'self') {
      player.cheerArchivedThisTurn = true;
      for (const sh of ctx.engine._stageHolomems(player)) {
        const fn = ctx.engine.registry.get(sh.stack[0].number)?.onSelfCheerArchived;
        if (fn) fn(sh, ctx.engine, idx);
      }
    }
  }
  return archived;
}

/** ステージ/アーカイブのエールをエールデッキの下に戻す (hBP09-014, hBP09-097) */
export function* returnCheerToCheerDeckBottom(ctx, opts = {}) {
  const {
    from = 'stage',
    target = null,
    match = { kind: 'cheer' },
    all = false,
    side = 'self',
    chooser = 'self',
    optional = false,
  } = opts;
  const { min, max } = resolveRange(opts);
  const { idx, player } = playerOf(ctx, side);
  const returned = [];

  if (from === 'archive') {
    if (all) {
      const cheers = player.archive.filter((c) => matchCard(ctx, c, match));
      for (const c of cheers) {
        removeFromArray(player.archive, c);
        player.cheerDeck.push(c);
        returned.push(c);
      }
    } else if (max > 1) {
      const cheers = player.archive.filter((c) => matchCard(ctx, c, match));
      if (cheers.length > 0) {
        const effMin = optional ? 0 : Math.min(min, cheers.length);
        const effMax = Math.min(max, cheers.length);
        const req = ctx.chooseCards({
          cards: cheers,
          min: effMin,
          max: effMax,
          allowEmpty: optional,
          title: `エールデッキに戻すエールを選択（${effMin === effMax ? effMax : `${effMin}〜${effMax}`}枚）`,
          intent: 'discard',
          skipLabel: '戻さない',
        });
        if (chooser === 'opp') req.player = 1 - ctx.playerIdx;
        const chosen = yield req;
        for (const c of toList(chosen)) {
          if (!c) continue;
          if (removeFromArray(player.archive, c)) {
            player.cheerDeck.push(c);
            returned.push(c);
          }
        }
      }
    } else {
      for (let i = 0; i < max; i++) {
        const cheers = player.archive.filter((c) => matchCard(ctx, c, match));
        if (cheers.length === 0) break;
        const c = yield ctx.chooseCard({
          cards: cheers,
          title: 'エールデッキに戻すエールを選択',
          optional: optional || i >= min,
          skipLabel: '終了する',
        });
        if (!c) break;
        removeFromArray(player.archive, c);
        player.cheerDeck.push(c);
        returned.push(c);
      }
    }
  } else {
    const entries = filterHolomems(ctx, ctx.holomems(side), target);
    if (all) {
      for (const e of entries) {
        const matched = e.holomem.cheers.filter((c) => matchCard(ctx, c, match));
        for (const c of matched) {
          removeFromArray(e.holomem.cheers, c);
          player.cheerDeck.push(c);
          returned.push(c);
        }
      }
    } else if (max > 1) {
      const pairs = [];
      for (const e of entries) {
        for (const c of e.holomem.cheers) {
          if (matchCard(ctx, c, match)) pairs.push({ cheer: c, holomem: e.holomem, pos: e.pos });
        }
      }
      if (pairs.length > 0) {
        const effMin = optional ? 0 : Math.min(min, pairs.length);
        const effMax = Math.min(max, pairs.length);
        const req = ctx.chooseCards({
          cards: pairs.map((pr) => pr.cheer),
          min: effMin,
          max: effMax,
          allowEmpty: optional,
          title: `エールデッキの下に戻すエールを選択（${effMin === effMax ? effMax : `${effMin}〜${effMax}`}枚）`,
          intent: 'cheerSource',
          cheerSourcePos: pairs.map((pr) => pr.pos),
          side,
          skipLabel: '戻さない',
        });
        if (chooser === 'opp') req.player = 1 - ctx.playerIdx;
        const chosen = yield req;
        for (const c of toList(chosen)) {
          const idxPair = pairs.findIndex((pr) => pr.cheer === c);
          if (idxPair < 0) continue;
          const [pair] = pairs.splice(idxPair, 1);
          removeFromArray(pair.holomem.cheers, c);
          player.cheerDeck.push(c);
          returned.push(c);
        }
      }
    } else {
      for (let i = 0; i < max; i++) {
        const pairs = [];
        for (const e of entries) {
          for (const c of e.holomem.cheers) {
            if (matchCard(ctx, c, match)) pairs.push({ cheer: c, holomem: e.holomem, pos: e.pos });
          }
        }
        if (pairs.length === 0) break;
        const req = ctx.chooseCard({
          cards: pairs.map((pr) => pr.cheer),
          title: `エールデッキの下に戻すエールを選択（${i + 1}/${max}）`,
          optional: optional || i >= min,
          skipLabel: '終了する',
          intent: 'cheerSource',
          cheerSourcePos: pairs.map((pr) => pr.pos),
          side,
        });
        if (chooser === 'opp') req.player = 1 - ctx.playerIdx;
        const c = yield req;
        if (!c) break;
        const pair = pairs.find((pr) => pr.cheer === c);
        if (!pair) break;
        removeFromArray(pair.holomem.cheers, c);
        player.cheerDeck.push(c);
        returned.push(c);
      }
    }
  }

  if (returned.length > 0) {
    ctx.log(`${player.name}: エール${returned.length}枚をエールデッキの下に戻した`);
    notifyIf(ctx, KnowledgeTracker.notifyCheerToCheerDeckBottom, { ownerIdx: idx, cards: returned });
  }
  return returned;
}

// ---------- グループ3: アーカイブ回収・操作系 ----------

/** アーカイブ → 手札回収 (§2.3) */
export function* recoverFromArchiveToHand(ctx, opts = {}) {
  const {
    match = null,
    optional = false,
    side = 'self',
    title = 'アーカイブから手札に戻すカードを選択',
    skipLabel = '戻さない',
  } = opts;
  const { min, max } = resolveRange(opts);
  const { idx, player } = playerOf(ctx, side);
  const recovered = [];

  if (max > 1) {
    const candidates = player.archive.filter((c) => matchCard(ctx, c, match));
    if (candidates.length > 0) {
      const effMin = Math.min(min, candidates.length);
      const effMax = Math.min(max, candidates.length);
      const chosen = yield ctx.chooseCards({
        cards: candidates,
        min: effMin,
        max: effMax,
        allowEmpty: optional,
        title: `${title}（${effMin === effMax ? effMax : `${effMin}〜${effMax}`}枚）`,
        intent: 'gain',
        skipLabel,
      });
      for (const card of toList(chosen)) {
        if (!card) continue;
        if (removeFromArray(player.archive, card)) {
          player.hand.push(card);
          ctx.log(`${player.name}: ${card.name} をアーカイブから手札に戻した`);
          recovered.push(card);
        }
      }
    }
  } else {
    for (let i = 0; i < max; i++) {
      const candidates = player.archive.filter((c) => matchCard(ctx, c, match));
      if (candidates.length === 0) break;
      const card = yield ctx.chooseCard({
        cards: candidates,
        title,
        optional: optional || i >= min,
        skipLabel,
      });
      if (!card) break;
      removeFromArray(player.archive, card);
      player.hand.push(card);
      ctx.log(`${player.name}: ${card.name} をアーカイブから手札に戻した`);
      recovered.push(card);
    }
  }
  if (recovered.length > 0) {
    notifyIf(ctx, KnowledgeTracker.notifyArchiveToHand, {
      ownerIdx: idx,
      cards: recovered,
      oppHandLength: player.hand.length,
    });
  }
  return recovered;
}

export const recoverArchiveToHand = recoverFromArchiveToHand;

/** アーカイブから複数条件1枚ずつ手札回収 (hBP09-103) */
export function* recoverArchiveToHandEach(ctx, opts = {}) {
  const { specs = [], optional = false, side = 'self' } = opts;
  const { idx, player } = playerOf(ctx, side);
  const recovered = [];
  for (const sp of specs) {
    const count = sp.count ?? 1;
    for (let i = 0; i < count; i++) {
      const candidates = player.archive.filter((c) => matchCard(ctx, c, sp.match));
      if (candidates.length === 0) break;
      const card = yield ctx.chooseCard({
        cards: candidates,
        title: sp.title || 'アーカイブから手札に戻すカードを選択',
        optional,
        skipLabel: '戻さない',
      });
      if (!card) break;
      removeFromArray(player.archive, card);
      player.hand.push(card);
      ctx.log(`${player.name}: ${card.name} をアーカイブから手札に戻した`);
      recovered.push(card);
    }
  }
  if (recovered.length > 0) {
    notifyIf(ctx, KnowledgeTracker.notifyArchiveToHand, {
      ownerIdx: idx,
      cards: recovered,
      oppHandLength: player.hand.length,
    });
  }
  return recovered;
}

/** アーカイブ → ステージ (hBP09-045) */
export function* recoverArchiveToStage(ctx, opts = {}) {
  const {
    match = null,
    count = 1,
    maxStageCount = STAGE_LIMIT,
    optional = false,
    triggerEnter = false,
    title = 'アーカイブからステージに出すカードを選択',
  } = opts;
  const limit = Math.min(STAGE_LIMIT, maxStageCount);
  const placed = [];
  const p = ctx.player;
  const remainingSlots = Math.max(0, limit - ctx.engine._stageCount(p));
  if (count > 1 && remainingSlots > 1) {
    const candidates = p.archive.filter((c) => matchCard(ctx, c, match));
    if (candidates.length > 0) {
      const effMax = Math.min(count, remainingSlots, candidates.length);
      const effMin = optional ? 0 : effMax;
      const chosen = yield ctx.chooseCards({
        cards: candidates,
        min: effMin,
        max: effMax,
        allowEmpty: optional,
        title: `${title}（${effMin === effMax ? effMax : `${effMin}〜${effMax}`}枚）`,
        intent: 'gain',
        skipLabel: '出さない',
      });
      for (const card of toList(chosen)) {
        if (!card || ctx.engine._stageCount(p) >= limit) break;
        ctx.removeFromArchive(card);
        if (triggerEnter) {
          const h = yield* ctx.putToBackWithTrigger(card);
          if (h) placed.push(h);
        } else if (ctx.putToBack(card)) {
          placed.push(p.back[p.back.length - 1]);
        }
      }
    }
  } else {
    for (let i = 0; i < count; i++) {
      if (ctx.engine._stageCount(p) >= limit) break;
      const candidates = p.archive.filter((c) => matchCard(ctx, c, match));
      if (candidates.length === 0) break;
      const card = yield ctx.chooseCard({
        cards: candidates,
        title,
        optional,
        skipLabel: '出さない',
      });
      if (!card) break;
      if (ctx.engine._stageCount(p) >= limit) break;
      ctx.removeFromArchive(card);
      if (triggerEnter) {
        const h = yield* ctx.putToBackWithTrigger(card);
        if (h) placed.push(h);
      } else if (ctx.putToBack(card)) {
        placed.push(p.back[p.back.length - 1]);
      }
    }
  }
  return placed;
}

/** アーカイブ → 装着 (hBP10-018, hBP10-030) */
export function* recoverArchiveToAttach(ctx, opts = {}) {
  const {
    match = null,
    target = null,
    distribute = false,
    optional = true,
    triggerAttach = true,
    title = 'アーカイブから付けるカードを選択',
  } = opts;
  const { min, max } = resolveRange(opts);
  const attached = [];
  const p = ctx.player;
  let fixedEntry = null;
  for (let i = 0; i < max; i++) {
    const targetEntries = filterHolomems(ctx, ctx.holomems('self'), target);
    if (targetEntries.length === 0) break;
    const candidates = p.archive.filter((c) => {
      if (!matchCard(ctx, c, match)) return false;
      if (c.kind === 'cheer') return true;
      return targetEntries.some((e) => ctx.engine._canAttachSupport(e.holomem, c));
    });
    if (candidates.length === 0) break;
    const allCheers = candidates.length > 0 && candidates.every((c) => c.kind === 'cheer');
    const card = yield ctx.chooseCard({
      cards: candidates,
      title: max > 1 ? `${title}（${i + 1}/${max}）` : title,
      optional: optional || i >= min,
      skipLabel: '付けない',
      ...(allCheers ? {
        intent: 'cheerPick',
        ...( !distribute && fixedEntry?.pos ? { cheerDestPos: fixedEntry.pos } : {}),
        cheerTargetPositions: targetEntries.map((e) => e.pos),
      } : {}),
    });
    if (!card) break;
    const entry = !distribute && fixedEntry && (card.kind === 'cheer' || ctx.engine._canAttachSupport(fixedEntry.holomem, card))
      ? fixedEntry
      : yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => matchHolomem(ctx, e, target) && (card.kind === 'cheer' || ctx.engine._canAttachSupport(e.holomem, card)),
        title: `${card.name} を付けるホロメンを選択`,
      });
    if (!entry) break;
    if (!distribute) fixedEntry = entry;
    ctx.removeFromArchive(card);
    if (card.kind === 'cheer') ctx.attachCheer(card, entry.holomem);
    else if (triggerAttach) yield* ctx.attachSupportWithTrigger(card, entry.holomem, { fromZone: 'archive' });
    else ctx.attachSupport(card, entry.holomem);
    attached.push({ card, holomem: entry.holomem });
  }
  return attached;
}

/**
 * アーカイブからエールを送る (§2.3)
 * all / distribute / eachTarget / singleTarget 対応
 */
export function* sendCheerFromArchive(ctx, opts = {}) {
  const {
    match = { kind: 'cheer' },
    target = null,
    all = false,
    distribute = false,
    eachTarget = false,
    singleTarget = false,
    side = 'self',
    optional = false,
    title = 'アーカイブから送るエールを選択',
  } = opts;
  const { min, max } = resolveRange(opts);
  const { player } = playerOf(ctx, side);
  const sent = [];
  const usedTargets = new Set();

  let fixedEntry = null;
  if (all) {
    const cheers = player.archive.filter((c) => matchCard(ctx, c, match));
    for (const cheer of cheers) {
      const eligible = filterHolomems(
        ctx,
        ctx.holomems(side),
        (e) => matchHolomem(ctx, e, target) && (!eachTarget || !usedTargets.has(e.holomem)),
      );
      if (eligible.length === 0) break;
      const entry = fixedEntry || (eligible.length === 1 && !distribute
        ? eligible[0]
        : yield ctx.chooseHolomem({
          side,
          filter: (e) => matchHolomem(ctx, e, target) && (!eachTarget || !usedTargets.has(e.holomem)),
          title: `${cheer.name} を送るホロメンを選択`,
          intent: 'cheerTarget',
        }));
      if (!entry) break;
      if (singleTarget) fixedEntry = entry;
      removeFromArray(player.archive, cheer);
      ctx.attachCheer(cheer, entry.holomem);
      usedTargets.add(entry.holomem);
      sent.push({ cheer, holomem: entry.holomem });
    }
    return sent;
  }

  for (let i = 0; i < max; i++) {
    const cheers = player.archive.filter((c) => matchCard(ctx, c, match));
    if (cheers.length === 0) break;
    const eligible = filterHolomems(
      ctx,
      ctx.holomems(side),
      (e) => matchHolomem(ctx, e, target) && (!eachTarget || !usedTargets.has(e.holomem)),
    );
    if (eligible.length === 0) break;
    const cheer = yield ctx.chooseCard({
      cards: cheers,
      title: max > 1 ? `${title}（${i + 1}/${max}）` : title,
      optional: optional || i >= min,
      skipLabel: '終了する',
      intent: 'cheerPick',
      ...(singleTarget && fixedEntry?.pos ? { cheerDestPos: fixedEntry.pos } : {}),
      cheerTargetPositions: eligible.map((e) => e.pos),
      ...(side === 'opp' ? { side } : {}),
    });
    if (!cheer) break;
    const entry = singleTarget && fixedEntry
      ? fixedEntry
      : yield ctx.chooseHolomem({
        side,
        filter: (e) => matchHolomem(ctx, e, target) && (!eachTarget || !usedTargets.has(e.holomem)),
        title: 'エールを送るホロメンを選択',
        intent: 'cheerTarget',
      });
    if (!entry) break;
    if (singleTarget) fixedEntry = entry;
    removeFromArray(player.archive, cheer);
    ctx.attachCheer(cheer, entry.holomem);
    usedTargets.add(entry.holomem);
    sent.push({ cheer, holomem: entry.holomem });
  }
  return sent;
}

/**
 * 手札/アーカイブ/ステージからデッキへ戻す (§2.3)
 * order: true なら orderCardsFlow を自動実行＆Knowledge 記録
 */
export function* returnCardsToDeck(ctx, opts = {}) {
  const {
    from = 'hand',
    match = null,
    all = false,
    dest = 'bottom',
    order = true,
    reveal = false,
    side = 'self',
    chooser = 'self',
    optional = false,
    title = 'デッキに戻すカードを選択',
  } = opts;
  const { min, max } = resolveRange(opts);
  const { idx, player } = playerOf(ctx, side);
  let returned = [];

  if (from === 'stage') {
    const entries = filterHolomems(ctx, ctx.holomems(side), match);
    const toReturn = all ? entries : [];
    if (!all) {
      for (let i = 0; i < max; i++) {
        const remaining = entries.filter((e) => ctx.engine._stageHolomems(player).includes(e.holomem));
        if (remaining.length === 0) break;
        const req = ctx.chooseHolomem({
          side,
          filter: (e) => matchHolomem(ctx, e, match),
          title,
          optional: optional || i >= min,
          intent: 'returnToDeck',
        });
        if (chooser === 'opp') req.player = 1 - ctx.playerIdx;
        const entry = yield req;
        if (!entry) break;
        toReturn.push(entry);
      }
    }
    for (const entry of toReturn) {
      const cards = yield* ctx.returnHolomemToDeck(entry.holomem, { bottom: dest !== 'top' });
      returned.push(...cards);
    }
    if (dest === 'shuffle') {
      ctx.engine._shuffle(player.deck);
      notifyIf(ctx, KnowledgeTracker.notifyShuffleDeck, { ownerIdx: idx, deckCards: player.deck });
    }
    return returned;
  }

  const sourceArr = from === 'archive' ? player.archive : player.hand;
  if (all) {
    const matched = sourceArr.filter((c) => matchCard(ctx, c, match));
    for (const c of matched) {
      removeFromArray(sourceArr, c);
      returned.push(c);
    }
  } else if (max > 1) {
    const candidates = sourceArr.filter((c) => matchCard(ctx, c, match));
    if (candidates.length > 0) {
      const effMin = Math.min(min, candidates.length);
      const effMax = Math.min(max, candidates.length);
      const req = ctx.chooseCards({
        cards: candidates,
        min: effMin,
        max: effMax,
        allowEmpty: optional,
        title: `${title}（${effMin === effMax ? effMax : `${effMin}〜${effMax}`}枚）`,
        intent: from === 'hand' ? 'discard' : 'gain',
        skipLabel: '戻さない',
      });
      if (chooser === 'opp') req.player = 1 - ctx.playerIdx;
      const chosen = yield req;
      for (const card of toList(chosen)) {
        if (!card) continue;
        if (removeFromArray(sourceArr, card)) returned.push(card);
      }
    }
  } else {
    for (let i = 0; i < max; i++) {
      const candidates = sourceArr.filter((c) => matchCard(ctx, c, match));
      if (candidates.length === 0) break;
      const req = ctx.chooseCard({
        cards: candidates,
        title,
        optional: optional || i >= min,
        skipLabel: '終了する',
        intent: from === 'hand' ? 'discard' : undefined,
      });
      if (chooser === 'opp') req.player = 1 - ctx.playerIdx;
      const card = yield req;
      if (!card) break;
      removeFromArray(sourceArr, card);
      returned.push(card);
    }
  }

  if (returned.length === 0) return [];
  if (order && returned.length > 1 && (dest === 'bottom' || dest === 'top')) {
    returned = yield* ctx.orderCardsFlow(returned, `デッキの${dest === 'bottom' ? '下' : '上'}に戻す順番`);
  }
  if (dest === 'bottom') {
    player.deck.push(...returned);
  } else if (dest === 'top') {
    player.deck.unshift(...returned);
  } else if (dest === 'shuffle') {
    player.deck.push(...returned);
    ctx.engine._shuffle(player.deck);
  }
  ctx.log(`${player.name}: ${returned.length}枚をデッキの${dest === 'bottom' ? '下' : dest === 'top' ? '上' : '中（シャッフル）'}に戻した`);
  notifyIf(ctx, KnowledgeTracker.notifyReturnCardsToDeck, {
    ownerIdx: idx,
    cards: returned,
    from,
    dest,
    reveal,
    oppHandLength: player.hand.length,
  });
  return returned;
}

// ---------- グループ4: ステージ移動・エール付け替え・コスト支払い系 ----------

/** エール付け替え (5.17.4.1 同一対象無処理保証) */
export function* moveCheers(ctx, opts = {}) {
  const {
    from = null,
    to = null,
    match = { kind: 'cheer' },
    distribute = false,
    optional = true,
    excludeSameHost = true,
    title = '付け替えるエールを選択',
  } = opts;
  const { min, max } = resolveRange(opts);
  const moved = [];
  let fixedTo = null;

  for (let i = 0; i < max; i++) {
    const sourceEntries = filterHolomems(ctx, ctx.holomems('self'), from);
    const destEntriesAll = filterHolomems(ctx, ctx.holomems('self'), to);
    const pairs = [];
    for (const se of sourceEntries) {
      for (const cheer of se.holomem.cheers) {
        if (!matchCard(ctx, cheer, match)) continue;
        if (excludeSameHost && !destEntriesAll.some((de) => de.holomem !== se.holomem)) continue;
        pairs.push({ cheer, from: se.holomem, pos: se.pos });
      }
    }
    if (pairs.length === 0) break;
    const cheer = yield ctx.chooseCard({
      cards: pairs.map((pr) => pr.cheer),
      title: max > 1 ? `${title}（${i + 1}/${max}）` : title,
      optional: optional || i >= min,
      skipLabel: '付け替えない',
      intent: 'cheerSource',
      cheerSourcePos: pairs.map((pr) => pr.pos),
      side: 'self',
    });
    if (!cheer) break;
    const pair = pairs.find((pr) => pr.cheer === cheer);
    if (!pair) break;
    const destEntry = !distribute && fixedTo && (!excludeSameHost || fixedTo.holomem !== pair.from)
      ? fixedTo
      : yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => matchHolomem(ctx, e, to) && (!excludeSameHost || e.holomem !== pair.from),
        title: '付け替え先のホロメンを選択',
        intent: 'cheerTarget',
      });
    if (!destEntry) break;
    if (!distribute && opts.singleTarget) fixedTo = destEntry;
    if (pair.from === destEntry.holomem) continue; // 5.17.4.1
    ctx.moveCheer(cheer, pair.from, destEntry.holomem);
    moved.push({ cheer, from: pair.from, to: destEntry.holomem });
  }
  return moved;
}

/** 汎用コスト支払い (10.4.2.2 事前可否チェック + 置換フック自動提示) */
export function* payCost(ctx, spec = {}) {
  const {
    type,
    match = null,
    from = null,
    all = false,
    optional = false,
    ability = true,
    title = null,
    condMet = undefined,
    costReward = undefined,
  } = spec;
  const { min, max } = resolveRange(spec);
  const p = ctx.player;
  const items = [];
  const confirmMeta = {
    ...(condMet !== undefined ? { condMet: !!condMet } : {}),
    ...(costReward ? { costReward: { ...costReward } } : {}),
    ...(condMet !== undefined || costReward ? { sourceHolomem: ctx.sourceHolomem || null, costType: type, costMin: min, costMax: max } : {}),
  };

  if (type === 'hand') {
    const avail = p.hand.filter((c) => matchCard(ctx, c, match));
    if (avail.length < min) return { paid: false, items: [], count: 0 };
    if (optional && min > 0) {
      const ok = yield ctx.confirm(title || `手札${min}枚をアーカイブして発動しますか？`, '発動する', '発動しない', confirmMeta);
      if (!ok) return { paid: false, items: [], count: 0 };
    }
    const takeMax = all ? avail.length : max;
    const hasHandReplace = ability
      && p.holoPower.length > 0
      && !!ctx.engine.registry?.get(p.oshi?.number)?.handArchiveCostReplace;
    if (takeMax > 1 && !all && !hasHandReplace) {
      const pool = p.hand.filter((c) => matchCard(ctx, c, match));
      const effMin = Math.min(min, pool.length);
      const effMax = Math.min(takeMax, pool.length);
      const chosen = yield ctx.chooseCards({
        cards: pool,
        min: effMin,
        max: effMax,
        title: title || `アーカイブする手札を選択（${effMin === effMax ? effMax : `${effMin}〜${effMax}`}枚）`,
        intent: 'discard',
        ...(spec.discardForArchiveBloom ? { discardForArchiveBloom: true } : {}),
        ...(costReward ? { costReward } : {}),
      });
      for (const card of toList(chosen)) {
        if (!card) continue;
        if (ability) yield* ctx.archiveHandCard(card);
        else {
          ctx.removeFromHand(card);
          p.archive.push(card);
          if (card.kind === 'support') ctx.engine._enqueueSupportArchived?.(ctx.playerIdx, card);
          notifyIf(ctx, KnowledgeTracker.notifyHandArchived, {
            ownerIdx: ctx.playerIdx,
            card,
            oppHandLength: p.hand.length,
          });
        }
        items.push(card);
      }
      return { paid: items.length >= min, items, count: items.length };
    }
    for (let i = 0; i < takeMax; i++) {
      const pool = p.hand.filter((c) => matchCard(ctx, c, match));
      if (pool.length === 0) break;
      const card = yield ctx.chooseCard({
        cards: pool,
        title: title || `アーカイブする手札を選択（${i + 1}/${takeMax}）`,
        optional: i >= min,
        skipLabel: 'これ以上払わない',
        intent: 'discard',
        ...(spec.discardForArchiveBloom ? { discardForArchiveBloom: true } : {}),
        ...(costReward ? { costReward } : {}),
      });
      if (!card) break;
      if (ability) yield* ctx.archiveHandCard(card);
      else {
        ctx.removeFromHand(card);
        p.archive.push(card);
        if (card.kind === 'support') ctx.engine._enqueueSupportArchived?.(ctx.playerIdx, card);
        notifyIf(ctx, KnowledgeTracker.notifyHandArchived, {
          ownerIdx: ctx.playerIdx,
          card,
          oppHandLength: p.hand.length,
        });
      }
      items.push(card);
    }
    return { paid: items.length >= min, items, count: items.length };
  }

  if (type === 'holoPower') {
    if (p.holoPower.length < min) return { paid: false, items: [], count: 0 };
    if (optional && min > 0) {
      const ok = yield ctx.confirm(title || `ホロパワー${min}枚をアーカイブして発動しますか？`, '発動する', '発動しない', confirmMeta);
      if (!ok) return { paid: false, items: [], count: 0 };
    }
    const archived = yield* archiveHoloPowerTop(ctx, all ? p.holoPower.length : max);
    return { paid: archived.length >= min, items: archived, count: archived.length };
  }

  if (type === 'selfCheer' || type === 'stageCheer') {
    const getHosts = () => {
      if (type === 'selfCheer') {
        if (!ctx.sourceHolomem) return [];
        const entry = ctx.holomems('self').find((e) => e.holomem === ctx.sourceHolomem);
        return entry ? [entry] : [{ holomem: ctx.sourceHolomem, pos: null }];
      }
      return filterHolomems(ctx, ctx.holomems('self'), from);
    };
    const allPairs = () => {
      const out = [];
      for (const h of getHosts()) {
        for (const c of h.holomem.cheers || []) {
          if (matchCard(ctx, c, match)) out.push({ cheer: c, holomem: h.holomem, pos: h.pos || null });
        }
      }
      return out;
    };
    const getReplacements = () => {
      if (ability === false || !ctx.sourceHolomem) return [];
      return (ctx.sourceHolomem.attachments || []).filter((att) => {
        const rep = ctx.engine.registry.get(att.number)?.cheerArchiveReplace;
        if (!rep) return false;
        if (!rep.canReplace) return true;
        return allPairs().some((pr) => rep.canReplace(pr.cheer, ctx.sourceHolomem, ctx.engine));
      });
    };
    const cheerWeight = (holomem, cheer) => (
      ctx.engine.effects?.cheerCountMultiplier
        ? (ctx.engine.effects.cheerCountMultiplier(holomem, ctx.playerIdx, cheer) || 1)
        : 1
    );
    const initial = allPairs();
    const initialReps = getReplacements();
    const initialWeight = initial.reduce((sum, pr) => sum + cheerWeight(pr.holomem, pr.cheer), 0)
      + initialReps.length;
    if (initialWeight < min) return { paid: false, items: [], count: 0 };
    if (optional && min > 0) {
      const costTitle = title || `エール${min}枚をアーカイブして発動しますか？`;
      const spMatch = costTitle.match(/特殊ダメージ\s*(\d+)/);
      const artMatch = costTitle.match(/アーツ[+＋]\s*(\d+)/);
      const ok = yield ctx.confirm(costTitle, '発動する', '発動しない', {
        intent: 'optionalCheerCost',
        cheerCostType: type,
        cheerCostCount: min,
        cheerCostFrom: from || null,
        sourceHolomem: ctx.sourceHolomem || null,
        ...(condMet !== undefined ? { condMet: !!condMet } : {}),
        ...(costReward ? { costReward: { ...costReward } } : {}),
        bonusSpecialDamage: spec.bonusSpecialDamage ?? costReward?.bonusSpecialDmg ?? (spMatch ? Number(spMatch[1]) : null),
        bonusArtsDamage: spec.bonusArtsDamage ?? costReward?.bonusArtDmgFlat ?? (artMatch ? Number(artMatch[1]) : null),
        allBackTarget: /バック[^。]*全員/.test(costTitle),
        centerOnlyTarget: /相手(?:の)?センター/.test(costTitle) && !/バック|コラボ/.test(costTitle),
        backOnlyTarget: /相手(?:の)?バック/.test(costTitle) && !/センター|コラボ/.test(costTitle),
      });
      if (!ok) return { paid: false, items: [], count: 0 };
    }
    let counted = 0;
    if (all) {
      for (const pair of initial) {
        const w = cheerWeight(pair.holomem, pair.cheer);
        yield* ctx.archiveCheer(pair.holomem, pair.cheer, { ability });
        items.push(pair.cheer);
        counted += w;
      }
      return { paid: counted >= min, items, count: counted };
    }
    const allUniformWeight = initial.every((pr) => cheerWeight(pr.holomem, pr.cheer) === 1);
    if (max > 1 && allUniformWeight && initial.length >= min && initialReps.length === 0) {
      const effMin = Math.min(min, initial.length);
      const effMax = Math.min(max, initial.length);
      const chosen = yield ctx.chooseCards({
        cards: initial.map((pr) => pr.cheer),
        min: effMin,
        max: effMax,
        title: title || `アーカイブするエールを選択（${effMin === effMax ? effMax : `${effMin}〜${effMax}`}枚）`,
        intent: 'cheerSource',
        cheerSourcePos: initial.map((pr) => pr.pos),
        side: 'self',
      });
      const remPairs = [...initial];
      for (const cheer of toList(chosen)) {
        const pi = remPairs.findIndex((pr) => pr.cheer === cheer);
        if (pi < 0) continue;
        const [pair] = remPairs.splice(pi, 1);
        yield* ctx.archiveCheer(pair.holomem, cheer, { ability });
        items.push(cheer);
        counted += 1;
      }
      return { paid: counted >= min, items, count: counted };
    }
    for (let i = 0; i < max && counted < max; i++) {
      const pool = allPairs();
      const repPool = pool.length === 0 ? getReplacements() : [];
      if (pool.length === 0 && repPool.length === 0) break;
      if (pool.length === 0) {
        const rep = yield ctx.chooseCard({
          cards: repPool,
          title: title || `エールのかわりにアーカイブするカードを選択（${counted}/${max}）`,
          optional: counted >= min,
          skipLabel: 'これ以上払わない',
          intent: 'discard',
        });
        if (!rep) break;
        const ai = ctx.sourceHolomem.attachments.indexOf(rep);
        if (ai !== -1) {
          ctx.sourceHolomem.attachments.splice(ai, 1);
          p.archive.push(rep);
          ctx.log(`${ctx.sourceHolomem.stack[0].name}: エールのかわりに${rep.name}をアーカイブ`);
          items.push(rep);
          counted += 1;
        }
        continue;
      }
      const cheer = yield ctx.chooseCard({
        cards: pool.map((pr) => pr.cheer),
        title: title || `アーカイブするエールを選択（${counted}/${max}）`,
        optional: counted >= min,
        skipLabel: 'これ以上払わない',
        intent: 'cheerSource',
        cheerSourcePos: pool.map((pr) => pr.pos),
        side: 'self',
      });
      if (!cheer) break;
      const pair = pool.find((pr) => pr.cheer === cheer);
      if (!pair) break;
      const w = cheerWeight(pair.holomem, cheer);
      yield* ctx.archiveCheer(pair.holomem, cheer, { ability });
      items.push(cheer);
      counted += w;
    }
    return { paid: counted >= min, items, count: counted };
  }

  if (type === 'stackedLower') {
    const h = ctx.sourceHolomem;
    if (!h) return { paid: false, items: [], count: 0 };
    const lower = () => h.stack.slice(1).filter((c) => matchCard(ctx, c, match));
    if (lower().length < min) return { paid: false, items: [], count: 0 };
    if (optional && min > 0) {
      const ok = yield ctx.confirm(title || `重なっているホロメン${min}枚をアーカイブして発動しますか？`, '発動する', '発動しない', confirmMeta);
      if (!ok) return { paid: false, items: [], count: 0 };
    }
    if (max > 1) {
      const pool = lower();
      const effMin = Math.min(min, pool.length);
      const effMax = Math.min(max, pool.length);
      const chosen = yield ctx.chooseCards({
        cards: pool,
        min: effMin,
        max: effMax,
        title: title || `アーカイブする重なっているホロメンを選択（${effMin === effMax ? effMax : `${effMin}〜${effMax}`}枚）`,
        intent: 'discard',
      });
      for (const card of toList(chosen)) {
        if (!card) continue;
        if (removeFromArray(h.stack, card)) {
          p.archive.push(card);
          ctx.log(`${p.name}: ${card.name} をアーカイブした（コスト）`);
          items.push(card);
        }
      }
      return { paid: items.length >= min, items, count: items.length };
    }
    for (let i = 0; i < max; i++) {
      const pool = lower();
      if (pool.length === 0) break;
      const card = yield ctx.chooseCard({
        cards: pool,
        title: title || `アーカイブする重なっているホロメンを選択（${i + 1}/${max}）`,
        optional: i >= min,
        skipLabel: 'これ以上払わない',
        intent: 'discard',
      });
      if (!card) break;
      removeFromArray(h.stack, card);
      p.archive.push(card);
      ctx.log(`${p.name}: ${card.name} をアーカイブした（コスト）`);
      items.push(card);
    }
    return { paid: items.length >= min, items, count: items.length };
  }

  if (type === 'attachment') {
    const hosts = from ? filterHolomems(ctx, ctx.holomems('self'), from) : ctx.holomems('self');
    const getPairs = () => {
      const out = [];
      for (const h of hosts) {
        for (const a of h.holomem.attachments || []) {
          if (matchCard(ctx, a, match)) out.push({ card: a, holomem: h.holomem });
        }
      }
      return out;
    };
    if (getPairs().length < min) return { paid: false, items: [], count: 0 };
    if (optional && min > 0) {
      const ok = yield ctx.confirm(title || `装着カード${min}枚をアーカイブして発動しますか？`, '発動する', '発動しない', confirmMeta);
      if (!ok) return { paid: false, items: [], count: 0 };
    }
    if (max > 1) {
      const pool = getPairs();
      const effMin = Math.min(min, pool.length);
      const effMax = Math.min(max, pool.length);
      const chosen = yield ctx.chooseCards({
        cards: pool.map((pr) => pr.card),
        min: effMin,
        max: effMax,
        title: title || `アーカイブする装着カードを選択（${effMin === effMax ? effMax : `${effMin}〜${effMax}`}枚）`,
        intent: 'discard',
      });
      const remPairs = [...pool];
      for (const card of toList(chosen)) {
        const pi = remPairs.findIndex((pr) => pr.card === card);
        if (pi < 0) continue;
        const [pair] = remPairs.splice(pi, 1);
        removeFromArray(pair.holomem.attachments, card);
        p.archive.push(card);
        if (card.kind === 'support') ctx.engine._enqueueSupportArchived?.(ctx.playerIdx, card);
        items.push(card);
      }
      return { paid: items.length >= min, items, count: items.length };
    }
    for (let i = 0; i < max; i++) {
      const pool = getPairs();
      if (pool.length === 0) break;
      const card = yield ctx.chooseCard({
        cards: pool.map((pr) => pr.card),
        title: title || 'アーカイブする装着カードを選択',
        optional: i >= min,
        skipLabel: 'これ以上払わない',
      });
      if (!card) break;
      const pair = pool.find((pr) => pr.card === card);
      removeFromArray(pair.holomem.attachments, card);
      p.archive.push(card);
      if (card.kind === 'support') ctx.engine._enqueueSupportArchived?.(ctx.playerIdx, card);
      items.push(card);
    }
    return { paid: items.length >= min, items, count: items.length };
  }

  if (type === 'restHolomem') {
    const filter = (e) => !e.holomem.rested && matchHolomem(ctx, e, from);
    if (ctx.holomems('self', filter).length < min) return { paid: false, items: [], count: 0 };
    if (optional && min > 0) {
      const ok = yield ctx.confirm(title || `ホロメン${min}人をお休みにして発動しますか？`, '発動する', '発動しない', confirmMeta);
      if (!ok) return { paid: false, items: [], count: 0 };
    }
    for (let i = 0; i < max; i++) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => !e.holomem.rested && matchHolomem(ctx, e, from),
        title: title || 'お休みにするホロメンを選択',
        optional: i >= min,
      });
      if (!entry) break;
      entry.holomem.rested = true;
      items.push(entry.holomem);
    }
    return { paid: items.length >= min, items, count: items.length };
  }

  if (type === 'cheerDeckTop') {
    if (p.cheerDeck.length < min) return { paid: false, items: [], count: 0 };
    if (optional && min > 0) {
      const ok = yield ctx.confirm(title || `エールデッキの上から${min}枚をアーカイブして発動しますか？`, '発動する', '発動しない', confirmMeta);
      if (!ok) return { paid: false, items: [], count: 0 };
    }
    const archived = archiveCheerDeckTop(ctx, max);
    return { paid: archived.length >= min, items: archived, count: archived.length };
  }

  if (type === 'archiveToDeckBottom') {
    const avail = p.archive.filter((c) => matchCard(ctx, c, match));
    if (avail.length < min) return { paid: false, items: [], count: 0 };
    const ret = yield* returnCardsToDeck(ctx, { from: 'archive', match, min, max, dest: 'bottom', title });
    return { paid: ret.length >= min, items: ret, count: ret.length };
  }

  return { paid: false, items: [], count: 0 };
}

/** 相手の装着カード1枚をアーカイブ (hBP09-010, hBP10-086) */
export function* archiveOppAttachment(ctx, opts = {}) {
  const { match = null, chooser = 'self', optional = false, title = 'アーカイブする相手の装着カードを選択' } = opts;
  const opp = ctx.opponent;
  const pairs = [];
  for (const e of ctx.holomems('opp')) {
    for (const a of e.holomem.attachments || []) {
      if (matchCard(ctx, a, match)) pairs.push({ card: a, holomem: e.holomem });
    }
  }
  if (pairs.length === 0) return null;
  const req = ctx.chooseCard({
    cards: pairs.map((pr) => pr.card),
    title,
    optional,
    skipLabel: '選ばない',
  });
  if (chooser === 'opp') req.player = 1 - ctx.playerIdx;
  const card = yield req;
  if (!card) return null;
  const pair = pairs.find((pr) => pr.card === card);
  removeFromArray(pair.holomem.attachments, card);
  opp.archive.push(card);
  ctx.log(`${opp.name}: ${card.name} をアーカイブした`);
  return card;
}

/** ステージのホロメン/装着カードを手札へバウンス (hBP09-037, hEB01-006) */
export function* bounceToHand(ctx, holomem, opts = {}) {
  const { includeStack = true, includeAttachments = false, attachmentMatch = null } = opts;
  const ownerIdx = ctx.engine.state.players.findIndex((p) => ctx.engine._stageHolomems(p).includes(holomem));
  if (ownerIdx < 0) return [];
  const owner = ctx.engine.state.players[ownerIdx];
  const bounced = [];

  if (includeAttachments) {
    const keep = [];
    for (const att of holomem.attachments || []) {
      if (!attachmentMatch || matchCard(ctx, att, attachmentMatch)) {
        owner.hand.push(att);
        bounced.push(att);
      } else {
        keep.push(att);
      }
    }
    holomem.attachments = keep;
  }

  if (includeStack) {
    if (holomem.cheers?.length || holomem.attachments?.length) {
      owner.archive.push(...(holomem.cheers || []), ...(holomem.attachments || []));
      holomem.cheers = [];
      holomem.attachments = [];
    }
    if (owner.center === holomem) owner.center = null;
    else if (owner.collab === holomem) owner.collab = null;
    else removeFromArray(owner.back, holomem);
    owner.hand.push(...holomem.stack);
    bounced.push(...holomem.stack);
    ctx.log(`${holomem.stack[0]?.name} を手札に戻した`);
  }

  if (bounced.length > 0) {
    notifyIf(ctx, KnowledgeTracker.notifyBounceToHand, {
      ownerIdx,
      cards: bounced,
      oppHandLength: owner.hand.length,
    });
  }
  return bounced;
}

/** ステージ交代 (5.10.2 / 5.29 cannotMoveFrontline 共通検査) */
export function* swapStage(ctx, side, fromSpec, toSpec, { allowMoveIfEmpty = false, title = '交代するホロメンを選択' } = {}) {
  const { idx, player } = playerOf(ctx, side);
  const enqueueMoveToCollab = (h) => {
    if (idx !== ctx.state.turnPlayer) return;
    const moveTrig = ctx.engine.registry.get(h.stack[0].number)?.triggers?.onMoveToCollab;
    if (moveTrig) {
      ctx.engine._enqueueTrigger({
        ownerIdx: idx,
        run: moveTrig,
        label: `${h.stack[0].name}: コラボポジション移動時`,
        opts: { playerIdx: idx, sourceCard: h.stack[0], sourceHolomem: h, effectCategory: 'trigger', effectTitle: 'コラボポジション移動時' },
      });
    }
  };
  const fromEntries = filterHolomems(ctx, ctx.holomems(side), fromSpec);
  const toEntries = filterHolomems(ctx, ctx.holomems(side), toSpec);
  if (fromEntries.length === 0) return false;
  if (toEntries.length === 0 && !allowMoveIfEmpty) return false;

  const fromEntry = fromEntries.length === 1
    ? fromEntries[0]
    : yield ctx.chooseHolomem({ side, filter: (e) => fromEntries.some((c) => c.holomem === e.holomem), title });
  if (!fromEntry) return false;
  if ((fromEntry.pos.zone === 'center' || fromEntry.pos.zone === 'collab') && isFrontlineLocked(ctx, fromEntry.holomem)) {
    ctx.log(`${fromEntry.top.name} は前衛から移動できない`);
    return false;
  }

  if (toEntries.length === 0 && allowMoveIfEmpty) {
    if (!player.collab && fromEntry.pos.zone === 'back') {
      removeFromArray(player.back, fromEntry.holomem);
      player.collab = fromEntry.holomem;
      ctx.log(`${fromEntry.top.name} をコラボポジションへ移動`);
      enqueueMoveToCollab(fromEntry.holomem);
      return true;
    }
    return false;
  }

  const toCandidates = toEntries.filter((e) => e.holomem !== fromEntry.holomem);
  if (toCandidates.length === 0) return false;
  const toEntry = toCandidates.length === 1
    ? toCandidates[0]
    : yield ctx.chooseHolomem({ side, filter: (e) => toCandidates.some((c) => c.holomem === e.holomem), title });
  if (!toEntry) return false;
  if ((toEntry.pos.zone === 'center' || toEntry.pos.zone === 'collab') && isFrontlineLocked(ctx, toEntry.holomem)) {
    ctx.log(`${toEntry.top.name} は前衛から移動できない`);
    return false;
  }

  const setAt = (pos, h) => {
    if (pos.zone === 'center') player.center = h;
    else if (pos.zone === 'collab') player.collab = h;
    else player.back[pos.index] = h;
  };
  setAt(fromEntry.pos, toEntry.holomem);
  setAt(toEntry.pos, fromEntry.holomem);
  ctx.log(`${fromEntry.top.name} と ${toEntry.top.name} を交代させた`);
  if (toEntry.pos.zone === 'collab' && fromEntry.pos.zone !== 'collab') enqueueMoveToCollab(fromEntry.holomem);
  if (fromEntry.pos.zone === 'collab' && toEntry.pos.zone !== 'collab') enqueueMoveToCollab(toEntry.holomem);
  return true;
}

/** Debut ホロメンに戻す (5.15 / Q775) */
export function* returnToDebut(ctx, holomem) {
  const ownerIdx = ctx.engine.state.players.findIndex((p) => ctx.engine._stageHolomems(p).includes(holomem));
  if (ownerIdx < 0) return false;
  const debutIdx = (holomem.stack || []).findIndex((c) => c.bloomLevel === 'Debut');
  if (debutIdx < 0) return false;
  const owner = ctx.engine.state.players[ownerIdx];
  holomem.damage = 0;
  const debut = holomem.stack[debutIdx];
  const others = holomem.stack.filter((_, i) => i !== debutIdx);
  const returned = [...others, ...(holomem.attachments || [])];
  owner.hand.push(...returned);
  holomem.stack = [debut];
  holomem.attachments = [];
  ctx.log(`${debut.name} をDebutホロメンに戻した`);
  if (returned.length > 0) {
    notifyIf(ctx, KnowledgeTracker.notifyBounceToHand, {
      ownerIdx,
      cards: returned,
      oppHandLength: owner.hand.length,
    });
  }
  return true;
}

// ---------- グループ5: バフ・特殊ダメージ・回復・ダイス・Bloom・制御系 ----------

/**
 * ターン修正バフ付与（2026-03-13 裁定: 解決時対象スナップショット固定）
 */
export function* addTurnBuff(ctx, opts = {}) {
  const {
    target = null,
    select = 'all',
    count = 1,
    kind = 'artsPlus',
    amount = 0,
    duration = 'turn',
    matchKind = undefined,
    description = undefined,
    side = 'self',
    title = `効果（${kind}）の対象を選択`,
    extra = {},
  } = opts;
  const ownerIdx = side === 'opp' ? 1 - ctx.playerIdx : ctx.playerIdx;
  let targets = [];

  if (select === 'self') {
    if (ctx.sourceHolomem) targets = [ctx.sourceHolomem];
  } else if (select === 'all') {
    targets = filterHolomems(ctx, ctx.holomems(side), target).map((e) => e.holomem);
  } else {
    for (let i = 0; i < count; i++) {
      const entry = yield ctx.chooseHolomem({
        side,
        filter: (e) => matchHolomem(ctx, e, target) && !targets.includes(e.holomem),
        title,
      });
      if (!entry) break;
      targets.push(entry.holomem);
    }
  }

  if (targets.length === 0) return [];
  const targetUids = targets.map((h) => h.uid).filter((u) => u != null);
  const mod = {
    duration,
    kind,
    amount,
    ownerIdx,
    ...(matchKind ? { matchKind } : {}),
    ...(duration === 'oppTurn' ? { untilTurn: ctx.state.turn + 1 } : {}),
    ...(duration === 'duringOppTurn' ? { fromTurn: ctx.state.turn + 1, untilTurn: ctx.state.turn + 1 } : {}),
    ...(targetUids.length === targets.length ? { targetUids } : {}),
    match: (h) => targets.includes(h),
    description: description || `${kind}${typeof amount === 'number' ? (amount >= 0 ? `+${amount}` : amount) : ''}`,
    ...extra,
  };
  ctx.addTurnModifier(mod);
  return targets;
}

export const buffHolomems = addTurnBuff;

/** 特殊ダメージ付与 (§2.3) */
export function* dealSpecialDamageTo(ctx, opts = {}) {
  const {
    target = null,
    side = 'opp',
    amount = 0,
    count = 1,
    select = 'choose',
    noLifeOnDown = false,
    title = `特殊ダメージ${amount}を与える相手ホロメンを選択`,
  } = opts;
  const results = [];
  const applyOne = function* (entry, extraOpts = {}) {
    const before = entry.holomem.damage || 0;
    const defIdx = ctx.engine.state.players.findIndex((p) => ctx.engine._stageHolomems(p).includes(entry.holomem));
    yield* ctx.dealSpecialDamage(entry, amount, { noLifeOnDown, ...extraOpts });
    const dealt = Math.max(0, (entry.holomem.damage || 0) - before);
    results.push({ target: entry, dealt });
    return { entry, dealt, defIdx };
  };
  const offerBatchOshi = function* (batchResults) {
    const oppHits = batchResults.filter((r) => r.defIdx >= 0 && r.defIdx !== ctx.playerIdx && r.dealt > 0);
    if (oppHits.length > 0) {
      const last = oppHits[oppHits.length - 1];
      const sourceIsOshi = !ctx.sourceHolomem && !!ctx.sourceCard && ctx.sourceCard === ctx.player.oshi;
      yield* ctx._offerSpecialDamageDealtOshiSkill({
        source: ctx.sourceHolomem || null,
        sourceOshiCard: sourceIsOshi ? ctx.sourceCard : null,
        target: last.entry.holomem,
        amount: last.dealt,
        batchCount: oppHits.length,
      });
    }
  };

  // side: 'both' 対応 (hBP10-003 等)
  if (side === 'both' || (target && typeof target === 'object' && target.side === 'both')) {
    const spec = target && typeof target === 'object' && target.side === 'both' ? { ...target, side: undefined } : target;
    const entries = [
      ...filterHolomems(ctx, ctx.holomems('self'), spec),
      ...filterHolomems(ctx, ctx.holomems('opp'), spec),
    ];
    const defer = entries.length > 1;
    const batchResults = [];
    for (const entry of entries) {
      batchResults.push(yield* applyOne(entry, defer ? { deferOshiSpecialDealt: true } : {}));
    }
    if (defer) yield* offerBatchOshi(batchResults);
    return results;
  }

  if (select === 'all') {
    const entries = filterHolomems(ctx, ctx.holomems(side), target);
    const defer = entries.length > 1;
    const batchResults = [];
    for (const entry of entries) {
      batchResults.push(yield* applyOne(entry, defer ? { deferOshiSpecialDealt: true } : {}));
    }
    if (defer) yield* offerBatchOshi(batchResults);
    return results;
  }
  if (select === 'unique') {
    const entry = filterHolomems(ctx, ctx.holomems(side), target)[0];
    if (entry) yield* applyOne(entry);
    return results;
  }

  const chosen = new Set();
  for (let i = 0; i < count; i++) {
    const entry = yield ctx.chooseHolomem({
      side,
      filter: (e) => matchHolomem(ctx, e, target) && !chosen.has(e.holomem),
      title: count > 1 ? `${title}（${i + 1}/${count}）` : title,
      intent: 'specialDamage',
      specialAmount: amount,
      noLifeOnDown: !!noLifeOnDown,
      sourceHolomem: ctx.sourceHolomem,
      sourceCard: ctx.sourceCard,
    });
    if (!entry) break;
    chosen.add(entry.holomem);
    yield* applyOne(entry);
  }
  return results;
}

/** HP 回復 (5.23 / healAmountDelta 反映) */
export function* healHolomems(ctx, opts = {}) {
  const {
    target = null,
    amount = 0,
    count = 1,
    select = 'choose',
    times = 1,
    side = 'self',
    title = `HPを${amount}回復するホロメンを選択`,
  } = opts;
  let totalHealed = 0;
  const doHeal = (h) => {
    const before = h.damage || 0;
    ctx.heal(h, Math.max(0, amount));
    totalHealed += Math.max(0, before - (h.damage || 0));
  };

  for (let t = 0; t < times; t++) {
    if (select === 'self') {
      if (ctx.sourceHolomem) doHeal(ctx.sourceHolomem);
    } else if (select === 'all') {
      for (const e of filterHolomems(ctx, ctx.holomems(side), target)) {
        if ((e.holomem.damage || 0) > 0) doHeal(e.holomem);
      }
    } else {
      for (let i = 0; i < count; i++) {
        const entry = yield ctx.chooseHolomem({
          side,
          filter: (e) => matchHolomem(ctx, e, target) && (e.holomem.damage || 0) > 0,
          title,
        });
        if (!entry) break;
        doHeal(entry.holomem);
      }
    }
  }
  return totalHealed;
}

export const healTargets = healHolomems;

/** サイコロ分岐フロー (5.24.4 公式順保証) */
export function* rollDiceFlow(ctx, opts = {}) {
  const { count = 1, optional = false, branches = [], perSum = null, title = 'サイコロを振りますか？' } = opts;
  if (optional) {
    const ok = yield ctx.confirm(title, '振る', '振らない');
    if (!ok) return [];
  }
  const values = count > 1
    ? (yield* ctx.rollDiceMany(count))
    : [yield* ctx.rollDice()];

  if (perSum) {
    const sum = values.reduce((a, b) => a + b, 0);
    const res = perSum(ctx, sum, values);
    if (res && typeof res.next === 'function') yield* res;
  }
  for (const v of values) {
    for (const br of branches) {
      if (br.test(v)) {
        const res = br.run(ctx, v, values);
        if (res && typeof res.next === 'function') yield* res;
      }
    }
  }
  return values;
}

export const rollDiceCheck = rollDiceFlow;

/** デッキ/手札/アーカイブから統一 _canBloom 経由で Bloom (§2.3) */
export function* bloomFromZone(ctx, opts = {}) {
  const {
    from = 'hand',
    target = null,
    match = null,
    ignorePlacedThisTurn = false,
    ignoreBloomedThisTurn = false,
    ignoreLevel = false,
    optional = true,
    shuffle = true,
    bloomSourceSkill = null,
    title = 'Bloomさせるホロメンカードを選択',
  } = opts;
  const p = ctx.player;
  const bloomOpts = {
    ignorePlacedThisTurn,
    ignoreBloomedThisTurn,
    ignoreLevel,
    ownerIdx: ctx.playerIdx,
  };
  const zoneArr = from === 'deck' ? p.deck : (from === 'archive' ? p.archive : p.hand);
  let bloomed = false;
  if (from === 'deck') p._deckViewedNeedsShuffle = true;

  try {
    const targetEntries = filterHolomems(ctx, ctx.holomems('self'), target);
    const candidates = zoneArr.filter(
      (c) =>
        c.kind === 'holomen' &&
        matchCard(ctx, c, match) &&
        targetEntries.some((e) => ctx.engine._canBloom(e.holomem, c, bloomOpts)),
    );
    if (from === 'deck') Object.defineProperty(candidates, '_fromDeck', { value: true, enumerable: false });
    if (candidates.length === 0) return false;

    const card = yield ctx.chooseCard({
      cards: candidates,
      title,
      optional,
      skipLabel: from === 'deck' ? '見つからなかったことにする' : 'Bloomしない',
      deckSearch: from === 'deck',
      displayCards: from === 'deck' ? [...p.deck] : [],
      intent: 'gain',
    });
    if (!card) return false;

    const entry = yield ctx.chooseHolomem({
      side: 'self',
      filter: (e) => matchHolomem(ctx, e, target) && ctx.engine._canBloom(e.holomem, card, bloomOpts),
      title: `${card.name} でBloomさせるホロメンを選択`,
    });
    if (!entry) return false;

    removeFromArray(zoneArr, card);
    entry.holomem.stack.unshift(card);
    entry.holomem.bloomedTurn = ctx.state.turn;
    if (from === 'archive') p.bloomedFromArchiveThisTurn = true;
    bloomed = true;
    ctx.log(`${entry.holomem.stack[1].name} → ${card.name}〔${card.bloomLevel}〕にBloom（${from}から）`);

    const def = ctx.engine.registry.get(card.number)?.bloomEffect;
    if (def) {
      const effCtx = ctx.engine._effectContext(ctx.playerIdx, {
        sourceCard: card,
        sourceHolomem: entry.holomem,
        effectCategory: 'bloom',
        effectTitle: def.name || 'ブルームエフェクト',
        bloomSourceSkill,
      });
      if (!def.canUse || def.canUse(effCtx)) {
        ctx.log(`《ブルームエフェクト》${def.name}`);
        ctx.engine.pushFxEvent?.('bloomEffect', {
          ownerIdx: ctx.playerIdx,
          cardNumber: card.number ?? null,
          cardName: card.name ?? '',
          skillName: def.name || 'ブルームエフェクト',
        });
        yield* def.run(effCtx);
      }
    }
  } finally {
    if (from === 'deck' && shuffle) shuffleSelfDeck(ctx);
  }
  return bloomed;
}

/** モード選択 (10.7.2.2.1: 実行不能モードを自動除外) */
export function* chooseMode(ctx, modes = [], { title = '能力を1つ選択' } = {}) {
  const usable = modes
    .map((m, index) => ({ ...m, index }))
    .filter((m) => !m.canUse || m.canUse(ctx));
  if (usable.length === 0) return null;
  const sourceMeta = typeof ctx?._buildSourceMeta === 'function'
    ? ctx._buildSourceMeta()
    : {
      cardNumber: ctx?.sourceCard?.number ?? ctx?.sourceHolomem?.stack?.[0]?.number ?? null,
      cardName: ctx?.sourceCard?.name ?? ctx?.sourceHolomem?.stack?.[0]?.name ?? null,
      ownerIdx: ctx?.playerIdx ?? null,
      category: ctx?.effectCategory ?? null,
      skillName: ctx?.effectTitle ?? null,
    };
  const picked = yield {
    kind: 'chooseMode',
    player: ctx.playerIdx,
    title,
    sourceMeta,
    buildOptions: () => usable.map((m) => ({
      id: `mode_${m.index}`,
      label: m.label,
      value: m,
    })),
  };
  if (!picked) return null;
  const res = picked.run(ctx);
  if (res && typeof res.next === 'function') yield* res;
  return picked.index;
}

/**
 * じゃんけん共通フロー (hSD20-013 / 既存 hBP03-071 型互換 / 14.1 再試行上限ガード)
 *   - interactive: true  → プレイヤー選択型（hBP03-071 互換）
 *   - interactive: false → シード付き決定RNG型（設計書 §1.4 / §2.3 既定）
 * 戻り値: 'win' | 'lose' | 'draw'
 */
const JANKEN_HANDS = ['グー', 'チョキ', 'パー'];

export function* playJanken(ctx, opts = {}) {
  const { maxRounds = 30, interactive = false, title = 'じゃんけん' } = opts;
  for (let round = 0; round < maxRounds; round++) {
    let myHand;
    let oppHand;
    if (interactive) {
      myHand = yield {
        kind: 'confirm',
        player: ctx.playerIdx,
        title: `${title}（${round + 1}回目）: 手を選ぶ`,
        buildOptions: () => JANKEN_HANDS.map((h, i) => ({ id: `me${i}`, label: h, value: i })),
      };
      oppHand = yield {
        kind: 'confirm',
        player: 1 - ctx.playerIdx,
        title: `${title}（${round + 1}回目）: 手を選ぶ`,
        buildOptions: () => JANKEN_HANDS.map((h, i) => ({ id: `op${i}`, label: h, value: i })),
      };
    } else {
      const rng = ctx.engine?.rng || Math.random;
      myHand = Math.floor(rng() * 3) % 3;
      oppHand = Math.floor(rng() * 3) % 3;
    }
    ctx.log(`${title}（${round + 1}回目）: 自分=${JANKEN_HANDS[myHand]} / 相手=${JANKEN_HANDS[oppHand]}`);
    if (myHand === oppHand) {
      ctx.log('あいこ → もう一度');
      continue;
    }
    const won = ((myHand + 1) % 3 === oppHand);
    ctx.log(won ? 'じゃんけんに勝った！' : 'じゃんけんに負けた');
    return won ? 'win' : 'lose';
  }
  ctx.log(`⚠️ じゃんけん再試行上限(${maxRounds}回)に達したため引き分け (14.1)`);
  return 'draw';
}

/** [ターンに1回] ラッパー */
export function* withOncePerTurn(ctx, key, fn) {
  if (ctx.oncePerTurnUsed(key)) return undefined;
  ctx.markOncePerTurn(key);
  const res = fn(ctx);
  if (res && typeof res.next === 'function') return yield* res;
  return res;
}

export { getEffectiveCheerCount };
