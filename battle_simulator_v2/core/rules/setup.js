/**
 * セットアップ・初期状態生成 (Phase 3-B / 総合ルール 6.2)
 *
 *   - 物理カード識別子 card.uid (p0_d0 / p1_c0 等) 付与 (§4.3)
 *   - ホロメン実体識別子 holomem.uid 付与 (§3.4 / §4.4)
 *   - initialLife 記録 (hBP10-005 等)
 *   - 初期手札ドロー・任意マリガン・強制マリガン公開・配置・ライフ設定・6.2.1.12 の KnowledgeTracker 結線
 */

import { STAGE_LIMIT, MULLIGAN_LIMIT, INITIAL_HAND, LOSS_REASONS } from '../constants.js';
import { CardKind } from '../cards.js';
import { shuffle } from '../rng.js';
import { setupLifeFromCheerDeck } from '../zones.js';
import { KnowledgeTracker } from '../knowledge.js';

function topCard(holomem) {
  return holomem.stack[0];
}

/** ステージのホロメン1人分（カードのスタック + 付帯情報）(4.4) */
export function createHolomem(card, turn, state = null) {
  let uid = null;
  if (state) {
    uid = state._nextHolomemUid || 1;
    state._nextHolomemUid = uid + 1;
  }
  return {
    uid,
    stack: [card],        // [0] が一番上（情報参照の基準 4.4.2.1）
    cheers: [],           // 付いているエール
    attachments: [],      // 付いているサポート（ツール/マスコット/ファン）
    damage: 0,            // 負っているダメージ (4.4.5)
    rested: false,        // お休み状態 (4.3.2)
    faceDown: false,
    placedTurn: turn,     // ステージに出たターン（Bloom条件 8.3.2）
    bloomedTurn: null,    // 最後にBloomしたターン
    skipResetRest: false, // リセットでお休みしないフラグ (hBP09-020)
  };
}

/** 物理カードにプレイヤー一意の決定論的 uid を保証する（呼び出し元の元オブジェクトを汚さない） */
function ensureCardUid(card, playerIdx, fallbackKey, seenUids) {
  if (!card) return card;
  const prefix = `p${playerIdx}_`;
  const existing = card.uid;
  let uid = existing;
  if (!uid || !uid.startsWith(prefix) || seenUids.has(uid)) {
    const base = existing ? existing.replace(/^p[01]_/, '') : fallbackKey;
    uid = `${prefix}${base}`;
    let dup = 1;
    while (seenUids.has(uid)) {
      uid = `${prefix}${base}_${dup++}`;
    }
    card = { ...card, uid };
  }
  seenUids.add(card.uid);
  return card;
}

export function createPlayerState(name, gameDeck, playerIdx = 0, seenUids = new Set()) {
  const oshi = ensureCardUid(gameDeck.oshi, playerIdx, 'o0', seenUids);
  const deck = (gameDeck.deck || []).map((c, i) => ensureCardUid(c, playerIdx, `d${i}`, seenUids));
  const cheerDeck = (gameDeck.cheerDeck || []).map((c, i) => ensureCardUid(c, playerIdx, `c${i}`, seenUids));
  return {
    name,
    oshi,
    deck,
    cheerDeck,
    hand: [],
    archive: [],
    holoPower: [],
    life: [],
    revealed: [],           // 解決領域 (4.16): 公開して移動先を選択中のカード
    center: null,
    collab: null,
    back: [],
    lifeDamage: 0,          // 未処理のライフダメージ (3.2)
    initialLife: 0,         // ゲーム開始時ライフ枚数 (hBP10-005 等)
    mulliganCount: 0,
    limitedPlayedThisTurn: 0,
    deckArchivedThisTurn: 0, // このターンに自分のデッキからアーカイブした枚数（hBP08-020）
    usedCollabThisTurn: false,
    usedBatonTouchThisTurn: false,
    artsUsedCountThisTurn: 0, // このターンに使用したアーツ回数（再アーツ含む / Q712-713）
    bloomedFromArchiveThisTurn: false, // アーカイブからBloomした履歴 (hBP09-072)
    extraCheerStepQueued: false,       // 追加エールステップ予約 (hBP10-002)
    extraCheerStepUsedThisTurn: false,
    forcePerformanceStep: false,       // 先攻1Tでも強制パフォ突入 (hBP10-096 / Q811)
    supportsPlayedThisTurn: [],        // このターンに使ったサポートのカード一覧
    downedCardsLastOppTurn: [],        // 直前の相手ターンにダウンした自分のホロメン一覧
    usedOshiSkillThisTurn: 0,
    usedSpOshiSkillThisGame: false,
    turnCount: 0,
  };
}

/** 先攻決定後のセットアップ手順: 引き直し(先攻→後攻) → マリガン(自動) → 配置(先攻→後攻) */
export function buildSetupQueue(first) {
  return [
    { kind: 'redraw', player: first },
    { kind: 'redraw', player: 1 - first },
    { kind: 'mulligan' },
    { kind: 'placementCenter', player: first },
    { kind: 'placementPenalty', player: first },
    { kind: 'placementBack', player: first },
    { kind: 'placementCenter', player: 1 - first },
    { kind: 'placementPenalty', player: 1 - first },
    { kind: 'placementBack', player: 1 - first },
    { kind: 'finishSetup' },
  ];
}

/** ゲーム開始（最初の決定ポイントまで進む） */
export function startGame(engine) {
  const s = engine.state;
  for (let pi = 0; pi < s.players.length; pi++) {
    const p = s.players[pi];
    shuffle(p.deck, engine.rng);
    shuffle(p.cheerDeck, engine.rng);
    if (s.knowledge) {
      KnowledgeTracker.notifyShuffleDeck(s.knowledge, { ownerIdx: pi, deckCards: p.deck });
      KnowledgeTracker.notifyShuffleCheerDeck(s.knowledge, { ownerIdx: pi, cheerCards: p.cheerDeck });
    }
    engine._drawCards(p, INITIAL_HAND);
  }
  if (s.firstPlayer == null) {
    engine._setupQueue = [{ kind: 'chooseFirstPlayer' }];
  } else {
    engine.log(`先攻: ${s.players[s.firstPlayer].name}`);
    engine._setupQueue = buildSetupQueue(s.firstPlayer);
  }
  advanceSetup(engine);
  engine.onChange();
}

export function advanceSetup(engine) {
  const s = engine.state;
  while (!s.pending && s.phase === 'setup') {
    const item = engine._setupQueue.shift();
    if (!item) return;
    switch (item.kind) {
      case 'chooseFirstPlayer': {
        const chooserIdx = engine.rng() < 0.5 ? 0 : 1;
        const otherIdx = 1 - chooserIdx;
        engine.log(`🎲 先攻・後攻の選択権: ${s.players[chooserIdx].name}（ランダム抽選）`);
        s.pending = {
          type: 'chooseFirstPlayer',
          player: chooserIdx,
          options: [
            {
              id: chooserIdx === 0 ? 'first_0' : 'first_1',
              label: `⚡ 先攻を選ぶ（${s.players[chooserIdx].name} 先攻）`,
              value: chooserIdx,
              role: 'first',
            },
            {
              id: chooserIdx === 0 ? 'first_1' : 'first_0',
              label: `🛡️ 後攻を選ぶ（${s.players[otherIdx].name} 先攻）`,
              value: otherIdx,
              role: 'second',
            },
          ],
        };
        break;
      }
      case 'redraw': {
        s.pending = {
          type: 'redraw', player: item.player,
          options: [
            { id: 'yes', label: '手札を全て引き直す' },
            { id: 'no', label: 'このままにする' },
          ],
        };
        break;
      }
      case 'mulligan':
        runMulligan(engine);
        break;
      case 'placementCenter': {
        const p = s.players[item.player];
        const debuts = p.hand
          .map((c, i) => ({ c, i }))
          .filter(({ c }) => c.kind === CardKind.HOLOMEN && c.bloomLevel === 'Debut');
        if (debuts.length === 0) break;
        s.pending = {
          type: 'placementCenter', player: item.player,
          options: debuts.map(({ c, i }) => ({
            id: `center_${i}`, label: `${c.name} をセンターに置く`, handIndex: i,
          })),
        };
        break;
      }
      case 'placementPenalty': {
        const p = s.players[item.player];
        const remaining = p.mulliganCount;
        if (remaining > 0 && p.hand.length > 0) {
          s.pending = makePenaltyPending(engine, item.player, remaining);
        }
        break;
      }
      case 'placementBack': {
        s.pending = makePlacementBackPending(engine, item.player);
        break;
      }
      case 'finishSetup':
        finishSetup(engine);
        break;
    }
  }
}

export function makePenaltyPending(engine, playerIdx, remaining) {
  const p = engine.state.players[playerIdx];
  return {
    type: 'placementPenalty', player: playerIdx, remaining,
    options: p.hand.map((c, i) => ({
      id: `bottom_${i}`, label: `${c.name} をデッキの下に戻す（残り${remaining}枚）`, handIndex: i,
    })),
  };
}

export function makePlacementBackPending(engine, playerIdx) {
  const p = engine.state.players[playerIdx];
  const placeable = p.hand
    .map((c, i) => ({ c, i }))
    .filter(({ c }) =>
      c.kind === CardKind.HOLOMEN &&
      (c.bloomLevel === 'Debut' || c.bloomLevel === 'Spot') &&
      engine._stageCount(p) < STAGE_LIMIT,
    );
  return {
    type: 'placementBack', player: playerIdx,
    options: [
      ...placeable.map(({ c, i }) => ({
        id: `back_${i}`, label: `${c.name} をバックに置く`, handIndex: i,
      })),
      { id: 'done', label: '配置を終える' },
    ],
  };
}

/** 強制マリガン (6.2.1.9): 手札にDebutが無い間、公開して引き直し。6回で敗北 */
export function runMulligan(engine) {
  const s = engine.state;
  const order = [s.firstPlayer, 1 - s.firstPlayer];
  let changed = true;
  while (changed) {
    changed = false;
    for (const idx of order) {
      const p = s.players[idx];
      const hasDebut = p.hand.some((c) => c.kind === CardKind.HOLOMEN && c.bloomLevel === 'Debut');
      if (!hasDebut) {
        if (p.mulliganCount >= MULLIGAN_LIMIT) {
          engine._setWinner(1 - idx, LOSS_REASONS.MULLIGAN_OUT, idx);
          return;
        }
        const revealedHand = [...p.hand];
        engine.log(`${p.name}: 手札にDebutホロメンが無いため引き直し（${p.mulliganCount + 1}回目）`);
        engine.log(`${p.name}: 手札を公開 → ${revealedHand.map((c) => c.name).join('、') || '-'}`);
        if (s.knowledge) {
          KnowledgeTracker.notifyMulligan(s.knowledge, {
            ownerIdx: idx,
            hand: revealedHand,
            forced: true,
          });
        }
        p.deck.push(...p.hand);
        p.hand = [];
        shuffle(p.deck, engine.rng);
        if (s.knowledge) {
          KnowledgeTracker.notifyShuffleDeck(s.knowledge, { ownerIdx: idx, deckCards: p.deck });
        }
        engine._drawCards(p, INITIAL_HAND);
        p.mulliganCount++;
        changed = true;
      }
    }
  }
}

export function finishSetup(engine) {
  const s = engine.state;
  // ライフ設定 (6.2.1.11 / 4.1.3.2): エールデッキの上から推しのライフ枚数（末尾が上＝LIFO）
  for (let pi = 0; pi < s.players.length; pi++) {
    const p = s.players[pi];
    const lifeCount = p.oshi.life || 0;
    setupLifeFromCheerDeck(p, lifeCount);
    p.initialLife = p.life.length;
    if (s.knowledge) {
      KnowledgeTracker.notifyLifeSetup(s.knowledge, { ownerIdx: pi, count: p.life.length });
    }
    engine.log(`${p.name}: ライフ${p.life.length}枚をセット（推し: ${p.oshi.name}）`);
  }
  // 6.2.1.12 [ver.1.10.0]: 「ゲーム開始前に」能力の解決（先攻→後攻の順 / Q777）
  runGameStartAbilities(engine, () => {
    // 裏向きカードを表に (6.2.1.13)
    for (let pi = 0; pi < s.players.length; pi++) {
      const p = s.players[pi];
      const revealedCards = [];
      if (p.center) {
        p.center.faceDown = false;
        revealedCards.push(topCard(p.center));
      }
      for (const h of p.back) {
        h.faceDown = false;
        revealedCards.push(topCard(h));
      }
      if (s.knowledge && revealedCards.length > 0) {
        KnowledgeTracker.notifyObserved(s.knowledge, { ownerIdx: pi, cards: revealedCards });
      }
    }
    s.phase = 'playing';
    engine._startTurn(s.firstPlayer);
  });
}

/** 6.2.1.12 [ver.1.10.0]: ゲーム開始前に実行する能力（先攻→後攻） */
export function runGameStartAbilities(engine, done) {
  const s = engine.state;
  const order = [s.firstPlayer, 1 - s.firstPlayer];
  const runNext = (i) => {
    if (i >= order.length) { done(); return; }
    const idx = order[i];
    const oshiStage = engine._oshiStage(idx);
    if (!oshiStage?.onGameStart) { runNext(i + 1); return; }
    engine.log(`${s.players[idx].name}: ゲーム開始前の能力を解決 (6.2.1.12)`);
    engine._runEffect(
      { run: oshiStage.onGameStart },
      { playerIdx: idx, sourceCard: s.players[idx].oshi },
      () => runNext(i + 1),
    );
  };
  runNext(0);
}

/** セットアップ決定ポイントの実行 */
export function executeSetupAction(engine, pending, action) {
  const s = engine.state;
  switch (pending.type) {
    case 'chooseFirstPlayer': {
      const first = action.id === 'random'
        ? (engine.rng() < 0.5 ? 0 : 1)
        : (action.value != null ? action.value : (action.id === 'first_0' ? 0 : 1));
      s.firstPlayer = first;
      const chooser = pending.player;
      if (action.id === 'random') {
        engine.log(`先攻: ${s.players[first].name}（ランダム）`);
      } else if (chooser != null) {
        const pickedRole = first === chooser ? '先攻' : '後攻';
        engine.log(`🎲 ${s.players[chooser].name} が【${pickedRole}】を選択 → 先攻: ${s.players[first].name}`);
      } else {
        engine.log(`先攻: ${s.players[first].name}（指定）`);
      }
      engine._setupQueue = buildSetupQueue(first);
      advanceSetup(engine);
      return true;
    }
    case 'redraw': {
      const p = s.players[pending.player];
      if (action.id === 'yes') {
        const oldHand = [...p.hand];
        p.deck.push(...p.hand);
        p.hand = [];
        if (s.knowledge) {
          KnowledgeTracker.notifyMulligan(s.knowledge, {
            ownerIdx: pending.player,
            hand: oldHand,
            forced: false,
          });
        }
        shuffle(p.deck, engine.rng);
        if (s.knowledge) {
          KnowledgeTracker.notifyShuffleDeck(s.knowledge, { ownerIdx: pending.player, deckCards: p.deck });
        }
        engine._drawCards(p, INITIAL_HAND);
        engine.log(`${p.name}: 手札を引き直した`);
      }
      advanceSetup(engine);
      return true;
    }
    case 'placementCenter': {
      const p = s.players[pending.player];
      const cand = p.hand[action.handIndex];
      if (!cand || cand.kind !== CardKind.HOLOMEN || cand.bloomLevel !== 'Debut' || p.center) {
        engine.log('⚠️ ルール違反の初期センター配置を拒否 (6.2.1.10.1)');
        return true;
      }
      const card = p.hand.splice(action.handIndex, 1)[0];
      p.center = engine._createHolomem(card, 0);
      p.center.faceDown = true;
      engine.log(`${p.name}: センターにホロメンを配置（裏向き）`);
      advanceSetup(engine);
      return true;
    }
    case 'placementPenalty': {
      const p = s.players[pending.player];
      const card = p.hand.splice(action.handIndex, 1)[0];
      p.deck.push(card);
      if (s.knowledge) {
        KnowledgeTracker.notifyReturnCardsToDeck(s.knowledge, {
          ownerIdx: pending.player,
          cards: [card],
          from: 'hand',
          dest: 'bottom',
          reveal: false,
          oppHandLength: p.hand.length,
        });
      }
      const remaining = pending.remaining - 1;
      if (remaining > 0 && p.hand.length > 0) {
        s.pending = makePenaltyPending(engine, pending.player, remaining);
      } else {
        advanceSetup(engine);
      }
      return true;
    }
    case 'placementBack': {
      const p = s.players[pending.player];
      if (action.id === 'done') {
        advanceSetup(engine);
      } else {
        const cand = p.hand[action.handIndex];
        if (!cand || cand.kind !== CardKind.HOLOMEN || (cand.bloomLevel !== 'Debut' && cand.bloomLevel !== 'Spot')
            || engine._stageCount(p) >= STAGE_LIMIT) {
          engine.log('⚠️ ルール違反の初期バック配置を拒否 (6.2.1.10.3 / 4.6.2.1)');
          s.pending = makePlacementBackPending(engine, pending.player);
          return true;
        }
        const card = p.hand.splice(action.handIndex, 1)[0];
        const h = engine._createHolomem(card, 0);
        h.faceDown = true;
        p.back.push(h);
        engine.log(`${p.name}: バックにホロメンを配置（裏向き）`);
        s.pending = makePlacementBackPending(engine, pending.player);
      }
      return true;
    }
    default:
      return false;
  }
}
