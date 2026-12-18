/**
 * Phase 3-B 単体テスト（モジュール分割基盤 / P1ルール基盤 / Knowledge結線 / engine.clone / ロールバック）
 */

import { CardKind } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { EffectContext } from '../core/effects/context.js';
import {
  createReplacementEvent,
  runSyncReplacements,
  arbitrateDamageReplacements,
} from '../core/effects/replacements.js';
import { LOSS_REASONS } from '../core/constants.js';

function fakeCard(overrides = {}) {
  return {
    id: overrides.id || overrides.number || 'TEST-001',
    number: overrides.number || 'TEST-001',
    name: overrides.name || 'テストホロメン',
    kind: overrides.kind || CardKind.HOLOMEN,
    rawType: overrides.rawType || 'ホロメン',
    color: overrides.color ?? '白',
    hp: overrides.hp ?? 100,
    bloomLevel: overrides.bloomLevel ?? 'Debut',
    batonTouch: overrides.batonTouch || ['無色'],
    tags: overrides.tags || [],
    arts: overrides.arts || [{ name: 'パンチ', dmg: 50, dmgPlus: false, cost: ['無色'], tokkou: [], text: '' }],
    keywords: overrides.keywords || [],
    oshiSkills: overrides.oshiSkills || [],
    supportType: overrides.supportType || null,
    limited: !!overrides.limited,
    life: overrides.life ?? null,
    ...overrides,
  };
}

function makeDeck(oshiNum = 'OSHI-0', prefix = '', overrides = {}) {
  const oshi = fakeCard({
    id: `${prefix}${oshiNum}`,
    number: oshiNum,
    name: `推し${oshiNum}`,
    kind: CardKind.OSHI,
    rawType: '推しホロメン',
    life: overrides.life ?? 5,
    bloomLevel: null,
    arts: [],
    oshiSkills: overrides.oshiSkills || [],
  });
  const deck = overrides.deck || Array.from({ length: 20 }, (_, i) => fakeCard({
    id: `${prefix}D_${i}`,
    number: overrides.cardNumber || `MEM-${i % 3}`,
    name: overrides.cardName || `メン${i % 3}`,
    hp: overrides.hp ?? 100,
    bloomLevel: 'Debut',
  }));
  const cheerDeck = overrides.cheerDeck || Array.from({ length: 12 }, (_, i) => fakeCard({
    id: `${prefix}C_${i}`,
    number: `CHEER-${i % 2}`,
    name: i % 2 === 0 ? '白エール' : '赤エール',
    kind: CardKind.CHEER,
    rawType: 'エール',
    color: i % 2 === 0 ? '白' : '赤',
    bloomLevel: null,
    hp: null,
    arts: [],
  }));
  return { oshi, deck, cheerDeck, errors: [] };
}

function makeEngine({ reg = new EffectRegistry(), seed = 42, deck0 = null, deck1 = null, firstPlayer = 0, stepPauses = false } = {}) {
  const e = new Engine({
    decks: [deck0 || makeDeck('OSHI-A', 'a_'), deck1 || makeDeck('OSHI-B', 'b_')],
    seed,
    firstPlayer,
    registry: reg,
    stepPauses,
    confirmOptionalEffects: false,
    onChange: () => {},
  });
  return e;
}

function driveToFirstMain(e) {
  e.start();
  let guard = 0;
  while (e.state.pending && e.state.pending.type !== 'main' && guard++ < 40) {
    const opts = e.actions();
    const pick = opts.find((o) => o.id === 'no')
      || opts.find((o) => o.id === 'done')
      || opts[0];
    e.apply(pick.id);
  }
  return e;
}

function setupQuickPlaying(e, { turn = 2, turnPlayer = 0, step = 'main' } = {}) {
  const s = e.state;
  s.phase = 'playing';
  s.firstPlayer = 0;
  s.turn = turn;
  s.turnPlayer = turnPlayer;
  s.step = step;
  for (let pi = 0; pi < 2; pi++) {
    const p = s.players[pi];
    p.turnCount = Math.max(1, turn);
    const c = p.deck.shift();
    const b = p.deck.shift();
    p.center = e._createHolomem(c, 0);
    p.back = [e._createHolomem(b, 0)];
    p.life = p.cheerDeck.splice(0, 5);
    p.initialLife = 5;
  }
  return e;
}

function driveGen(gen, inputs = []) {
  let idx = 0;
  let r = gen.next();
  while (!r.done) {
    const val = idx < inputs.length ? inputs[idx++] : null;
    r = gen.next(val);
  }
  return r.value;
}

export async function runPhase3BTests({ test, testAsync, assert, assertEq, lib }) {
  // 1. card.uid / holomem.uid
  test('Phase3B: CardLibrary.buildGameDeck と Engine が決定論的ユニーク uid / holomem.uid を付与する', () => {
    const firstDeck = {};
    let debutId = null;
    let oshiId = null;
    let cheerId = null;
    for (const [id, c] of lib.cards.entries()) {
      if (!oshiId && c.kind === CardKind.OSHI) oshiId = id;
      if (!debutId && c.kind === CardKind.HOLOMEN && c.bloomLevel === 'Debut') debutId = id;
      if (!cheerId && c.kind === CardKind.CHEER) cheerId = id;
      if (oshiId && debutId && cheerId) break;
    }
    firstDeck[oshiId] = 1;
    firstDeck[debutId] = 4;
    firstDeck[cheerId] = 3;

    const g1 = lib.buildGameDeck(firstDeck);
    const g2 = lib.buildGameDeck(firstDeck);
    assertEq(g1.deck.length, 4, 'deck size');
    assertEq(g1.deck[0].uid, g2.deck[0].uid, 'buildGameDeck uid deterministic');
    assertEq(new Set(g1.deck.map((c) => c.uid)).size, 4, 'duplicate cards must have unique uids');
    assertEq(new Set(g1.cheerDeck.map((c) => c.uid)).size, 3, 'duplicate cheers must have unique uids');
    assert(!!g1.oshi.uid, 'oshi uid required');

    // 同じ gameDeck オブジェクトを両プレイヤーに渡しても元オブジェクトを汚さず p0_/p1_ で完全分離
    const origUid = g1.deck[0].uid;
    const e = new Engine({ decks: [g1, g1], seed: 1, firstPlayer: 0, stepPauses: false });
    assertEq(g1.deck[0].uid, origUid, 'caller deck must not be mutated');
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    assert(p0.deck[0].uid.startsWith('p0_') && p1.deck[0].uid.startsWith('p1_'), 'player uid prefixes');
    const allUids = [
      p0.oshi.uid, ...p0.deck.map((c) => c.uid), ...p0.cheerDeck.map((c) => c.uid),
      p1.oshi.uid, ...p1.deck.map((c) => c.uid), ...p1.cheerDeck.map((c) => c.uid),
    ];
    assertEq(new Set(allUids).size, allUids.length, 'all physical card uids across both players must be unique');

    const h1 = e._createHolomem(p0.deck[0], 1);
    const h2 = e._createHolomem(p0.deck[1], 1);
    assert(Number.isInteger(h1.uid) && Number.isInteger(h2.uid) && h1.uid !== h2.uid, 'holomem uid must be unique int');
  });

  // 2. KnowledgeTracker engine wiring
  test('Phase3B: KnowledgeTracker がエンジン本体操作（ドロー/マリガン/ペナルティ/エール/コラボ/ライフ/公開配置）へ結線される', () => {
    const d0 = makeDeck('OSHI-K0', 'k0_');
    const d1 = makeDeck('OSHI-K1', 'k1_');
    // P1 初期手札を全サポートにして強制マリガン(6.2.1.9)を誘発するかどうかはシード依存のため、
    // 直接 _runMulligan を検証してから通常フローも確認する。
    const e = makeEngine({ deck0: d0, deck1: d1, seed: 77, firstPlayer: 0 });
    driveToFirstMain(e);
    const k = e.state.knowledge;
    assert(!!k && k.viewers.length === 2, 'state.knowledge must be initialized');
    const v0 = k.viewers[0];
    const v1 = k.viewers[1];
    // 初期配置公開 (6.2.1.13) + エール公開等で相手のカードを観測済み
    assert(Object.keys(v0.observedOppCards).length > 0, 'v0 should observe opp initial stage cards');
    assert(Object.keys(v1.observedOppCards).length > 0, 'v1 should observe opp initial stage cards');
    assertEq(v0.zones[1].lifeTop.length, e.state.players[1].life.length, 'lifeTop tracks life length');

    // メインの place / collab が KnowledgeTracker に反映される
    const p0 = e.state.players[0];
    const debut = fakeCard({ id: 'PLACE_TEST', number: 'PLC-1', name: '配置テスト', bloomLevel: 'Debut' });
    p0.hand.push(debut);
    e._queueMainPending();
    v1.oppHandKnown.push({ cardNumber: 'PLC-1', exactId: debut.uid, source: 'search' });
    const placeAct = e.actions().find((a) => a.kind === 'place' && p0.hand[a.handIndex] === debut);
    assert(!!placeAct, 'place action should exist');
    e.apply(placeAct.id);
    assert(!v1.oppHandKnown.some((x) => x.cardNumber === 'PLC-1'), 'place should consume oppHandKnown');
    assertEq(v1.observedOppCards['PLC-1'], 1, 'place should observe card');

    const hpBefore = v0.zones[0].holoPowerTop.length;
    const collabAct = e.actions().find((a) => a.kind === 'collab');
    assert(!!collabAct, 'collab action should exist');
    e.apply(collabAct.id);
    assertEq(v0.zones[0].holoPowerTop.length, hpBefore + 1, 'collab should push holoPowerTop');

    // 強制マリガン (6.2.1.9): 公開した7枚が観測済みになり、二重カウントされない
    const e2 = makeEngine({ seed: 5, firstPlayer: 0 });
    const p1 = e2.state.players[1];
    p1.hand = Array.from({ length: 7 }, (_, i) => fakeCard({
      id: `SUP_M_${i}`, uid: `p1_m_${i}`, number: 'SUP-MULL', name: 'サポマリ', kind: CardKind.SUPPORT, supportType: 'イベント', bloomLevel: null,
    }));
    const savedUid = p1.hand[0].uid;
    e2._runMulligan();
    assertEq(e2.state.knowledge.viewers[0].observedOppCards['SUP-MULL'], 7, 'forced mulligan reveals all 7 cards');
    assert(e2.state.knowledge.viewers[0].observedOppCardUids.includes(savedUid), 'uid recorded to prevent double count');
  });

  // 3. Integrated check timing (10.6.3) & TP priority + rule re-entry between triggers
  test('Phase3B: 統合チェックタイミング (10.6.3) — TP優先・任意順・各解決間にルール処理再入', () => {
    const e = makeEngine({ seed: 10 });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0 });
    const log = [];
    const p1 = e.state.players[1];
    p1.back.push(e._createHolomem(p1.deck.shift(), 0)); // attachLifeCheer を自動解決させないためバック2体
    const p1Center = p1.center;

    e._enqueueTrigger({
      ownerIdx: 1,
      label: 'NTP-1',
      *run() { log.push('NTP-1'); },
    });
    e._enqueueTrigger({
      ownerIdx: 0,
      label: 'TP-A',
      *run(ctx) {
        log.push('TP-A');
        p1Center.damage = ctx.engine.effectiveHp(p1Center); // 次CTのルール処理で即ダウンするはず！
      },
    });
    e._enqueueTrigger({
      ownerIdx: 0,
      label: 'TP-B',
      *run() {
        log.push(`TP-B(p1Center=${p1.center ? 'alive' : 'gone'})`);
      },
    });

    let done = false;
    e._checkTiming(() => { done = true; });
    // TP に2件あるので TP が順序選択できる
    assert(e.state.pending && e.state.pending.player === 0, 'TP must choose trigger order');
    assertEq(e.state.pending.options.length, 2, 'TP has 2 triggers');
    // TP-A を先に選ぶ
    e.apply(e.state.pending.options.find((o) => o.label === 'TP-A').id);
    // ルール処理でダウン → ライフダメージ決定ポイントが TP-B より先に割り込む！
    assert(e.state.pending && e.state.pending.type === 'attachLifeCheer', 'rule processing (down->life) must run before TP-B');
    e.apply(e.state.pending.options[0].id);
    assert(done, 'CT should finish after all triggers');
    assertEq(log[0], 'TP-A', 'TP-A first');
    assertEq(log[1], 'TP-B(p1Center=gone)', 'TP-B must see downed p1Center already processed');
    assertEq(log[2], 'NTP-1', 'NTP-1 must run after all TP triggers');
  });

  // 4. Down processing 11.3.1.1 (TP priority, no premature onOpponentDown, onBeforeDownProcess, downLifeDelta/Add)
  test('Phase3B: ダウン処理 (11.3.1.1) — onOpponentDown先行発火解消・TP優先・onBeforeDownProcess・downLifeDelta/Add', () => {
    const reg = new EffectRegistry();
    const order = [];
    reg.register('KILLER', {
      triggers: {
        *onOpponentDown(ctx) { order.push(`killer:onOppDown(alive=${!!ctx.engine._zoneOf(ctx.downedInfo.holomem)})`); },
      },
    });
    reg.register('VICTIM', {
      triggers: {
        *onDown(ctx) { order.push(`victim:onDown(zone=${ctx.downedInfo.zone})`); },
        *onBeforeDownProcess(ctx) {
          order.push('victim:beforeDown');
          const owner = ctx.engine.state.players[ctx.playerIdx];
          const b = owner.back[0];
          owner.back[0] = owner.center;
          owner.center = b;
        },
      },
      downLifeDelta: () => -1, // 通常1 - 1 = 0
    });
    reg.register('EXTRA_LIFE_TOOL', {
      attached: { downLifeAdd: () => 2 }, // +2 → 合計 2
    });

    // ケースA: 攻撃者(P0)が TP の時、dealSpecialDamage 直後にはまだ onOpponentDown が発火しない
    const e = makeEngine({ reg, seed: 11 });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0 });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.center.stack[0] = fakeCard({ number: 'KILLER', name: 'キラー', hp: 100 });
    p1.center.stack[0] = fakeCard({ number: 'VICTIM', name: 'ビクティム', hp: 50 });
    p1.center.attachments.push(fakeCard({ number: 'EXTRA_LIFE_TOOL', name: '恐竜', kind: CardKind.SUPPORT, supportType: 'ツール' }));
    const ctx = new EffectContext(e, 0, { sourceHolomem: p0.center, sourceCard: p0.center.stack[0] });
    driveGen(ctx.dealSpecialDamage({ pos: { zone: 'center', index: 0 }, holomem: p1.center, top: p1.center.stack[0] }, 50));
    assertEq(order.length, 0, 'onOpponentDown MUST NOT fire immediately on special damage');

    let lifeAdded = -1;
    e._checkTiming(() => { lifeAdded = p1.lifeDamage; });
    while (e.state.pending) e.apply(e.state.pending.options[0].id);
    assertEq(order[0], 'victim:beforeDown', 'onBeforeDownProcess runs first');
    assertEq(order[1], 'killer:onOppDown(alive=true)', 'TP killer onOpponentDown runs before NTP victim onDown');
    assertEq(order[2], 'victim:onDown(zone=back)', 'NTP victim onDown runs after swap and sees new zone=back');
    // base(1) + downLifeDelta(-1) + downLifeAdd(+2) = 2
    assertEq(p1.life.length, 3, 'life loss must be 1 - 1 + 2 = 2 (5 -> 3)');

    // ケースB: ダウン側が TP の時、victim:onDown が killer:onOpponentDown より先
    order.length = 0;
    const e2 = makeEngine({ reg, seed: 12 });
    setupQuickPlaying(e2, { turn: 2, turnPlayer: 1 }); // P1 が TP
    e2.state.players[0].center.stack[0] = fakeCard({ number: 'KILLER', name: 'キラー', hp: 100 });
    e2.state.players[1].center.stack[0] = fakeCard({ number: 'VICTIM', name: 'ビクティム', hp: 50 });
    const ctx2 = new EffectContext(e2, 0, { sourceHolomem: e2.state.players[0].center, sourceCard: e2.state.players[0].center.stack[0] });
    driveGen(ctx2.dealSpecialDamage({ pos: { zone: 'center', index: 0 }, holomem: e2.state.players[1].center, top: e2.state.players[1].center.stack[0] }, 50));
    e2._checkTiming(() => {});
    while (e2.state.pending) e2.apply(e2.state.pending.options[0].id);
    assertEq(order[1], 'victim:onDown(zone=back)', 'TP victim onDown must run before NTP killer onOpponentDown');
    assertEq(order[2], 'killer:onOppDown(alive=true)', 'NTP killer onOpponentDown must run second');
  });

  // 5. Step boundaries, 7.6.5-6 perf end loop, 7.7.6 end retry, delayedTriggers, extraTurnQueue LIFO, extraCheerStep, forcePerformanceStep
  test('Phase3B: ステップ境界フック・7.6.5-6パフォ終了ループ・7.7.6エンドやり直し・extraTurnQueue(LIFO)・delayedTriggers・extraCheerStep', () => {
    const reg = new EffectRegistry();
    const events = [];
    reg.register('HOOK_MEM', {
      triggers: {
        *onResetStepStart() { events.push('resetStart'); },
        *onResetStepEnd() { events.push('resetEnd'); },
        *onDrawStepStart() { events.push('drawStart'); },
        *onDrawStepEnd() { events.push('drawEnd'); },
        *onCheerStepStart() { events.push('cheerStart'); },
        *onCheerStepEnd() { events.push('cheerEnd'); },
        *onMainStepStart() { events.push('mainStart'); },
        *onMainStepEnd() { events.push('mainEnd'); },
        *onPerformanceStepStart() { events.push('perfStart'); },
        *onEndStepStart() { events.push('endStart'); },
      },
    });
    reg.register('PERF_END_TOOL', {
      attached: {
        *onPerformanceStepEnd(ctx) {
          events.push('tool:perfEnd');
          // 2ループ目で別の endOfTurn を仕込まず1回だけ発火するか確認
          ctx.scheduleEndOfTurn(function* () { events.push('endDelayed'); }, '遅延終了効果');
        },
      },
    });
    reg.register('EXTRA_CHEER_OSHI', {
      oshiStageSkill: {
        extraCheerStep: { canTrigger: () => true },
      },
    });

    const e = makeEngine({ reg, seed: 20 });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0 });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'EXTRA_CHEER_OSHI', kind: CardKind.OSHI, life: 5 });
    p0.center.stack[0] = fakeCard({ number: 'HOOK_MEM', name: 'フック', hp: 100 });
    p0.center.attachments.push(fakeCard({ number: 'PERF_END_TOOL', name: '爆発ツール', kind: CardKind.SUPPORT, supportType: 'ツール' }));
    e.state.delayedTriggers.push({
      ownerIdx: 1,
      timing: 'nextOppPerfStart',
      label: '相手パフォ開始遅延',
      *run() { events.push('delayed:oppPerfStart'); },
    });
    // 追加ターン LIFO: 先に P1 を積み、次に P0 を積む → P0 が先に行動し、その次に P1！
    e.queueExtraTurn(1);
    e.queueExtraTurn(0);

    // ターン進行: reset -> draw -> cheer (2回!) -> main -> pass -> perf -> pass -> end -> extraTurn(P0)!
    e._resetStep();
    let guard = 0;
    while (e.state.pending && guard++ < 60 && !(e.state.turn === 3 && e.state.pending.type === 'main')) {
      const opts = e.actions();
      if (e.state.pending.type === 'main' || e.state.pending.type === 'performance') {
        e.apply('pass');
      } else {
        e.apply(opts[0].id);
      }
    }

    assert(events.includes('resetStart') && events.includes('resetEnd'), 'reset boundary hooks');
    assert(events.includes('drawStart') && events.includes('drawEnd'), 'draw boundary hooks');
    assertEq(events.filter((x) => x === 'cheerStart').length, 4, 'extraCheerStep should run cheer step twice per turn (turn2 + extra turn3)');
    assert(events.includes('mainStart') && events.includes('mainEnd'), 'main boundary hooks');
    assert(events.includes('perfStart') && events.includes('delayed:oppPerfStart'), 'perfStart & delayedTriggers');
    assertEq(events.filter((x) => x === 'tool:perfEnd').length, 1, 'tool onPerformanceStepEnd fires once per perf end');
    assert(events.includes('endStart') && events.includes('endDelayed'), 'endStart & delayed end effect');
    assertEq(e.state.turnPlayer, 0, 'extraTurnQueue LIFO: P0 should go first');
    assertEq(e.state.extraTurnQueue.length, 1, 'P1 extra turn remains queued');
    assertEq(e.state.extraTurnQueue[0], 1, 'remaining extra turn belongs to P1');

    // 先攻1T強制パフォーマンス突入 (hBP10-096 / Q811)
    const eFirst = makeEngine({ seed: 21, firstPlayer: 0 });
    setupQuickPlaying(eFirst, { turn: 1, turnPlayer: 0, step: 'main' });
    eFirst.state.players[0].forcePerformanceStep = true;
    eFirst._performanceStep();
    assertEq(eFirst.state.step, 'performance', 'forcePerformanceStep must enter performance on turn 1');
  });

  // 6. 4-layer continuous effects (10.10.1)
  test('Phase3B: 継続効果4層レイヤー (10.10.1) — bloomLevelAlias / damageImmune / noReduce特殊ダメ / singleHitThreshold / oppPerformance / cheerCountMultiplier', () => {
    const reg = new EffectRegistry();
    reg.register('BUFF_TOOL', {
      attached: {
        cheerColorAlias: (h, c) => (c.color === '白' ? ['青'] : []),
        cheerCountMultiplier: () => 2,
      },
    });
    const e = makeEngine({ reg, seed: 30 });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0 });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.center.stack[0] = fakeCard({ number: 'M0', name: '白メン', hp: 100, bloomLevel: '1st', arts: [{ name: '大技', dmg: 60, cost: ['青', '青'] }] });
    p0.center.attachments.push(fakeCard({ number: 'BUFF_TOOL', name: '倍率マイク', kind: CardKind.SUPPORT, supportType: 'ツール' }));
    p0.center.cheers = [fakeCard({ id: 'W1', name: '白エール', kind: CardKind.CHEER, color: '白' })];

    // cheerCountMultiplier (非重複最大2) + attached.cheerColorAlias (白→青)
    e.state.modifiers.push({ kind: 'cheerCountMultiplier', amount: 2, ownerIdx: 0, targetUids: [p0.center.uid], duration: 'turn' });
    assertEq(e.effects.cheerCountMultiplier(p0.center, 0), 2, 'cheerCountMultiplier must be non-stacking max');
    assert(e._canPayArtCost(p0.center, ['青', '青'], 0), '1 white cheer with x2 + alias blue pays [blue, blue]');

    // bloomLevelAlias (hBP09-022)
    e.state.modifiers.push({ kind: 'bloomLevelAlias', level: '2nd', targetUids: [p1.center.uid], duration: 'turn' });
    assert(e._hasBloomLevel(p1.center, '1st') || e._hasBloomLevel(p1.center, 'Debut'), 'original level retained');
    assert(e._hasBloomLevel(p1.center, '2nd'), 'aliased 2nd level active');
    assert(!e._hasBloomLevel(p1.back[0], '2nd'), 'targetUids must only match targeted holomem');

    // damageImmune (ignoreByNoReduce: true vs false) + noReduce on special damage
    e.state.modifiers.push({ kind: 'damageImmune', ownerIdx: 1, targetUids: [p1.center.uid], ignoreByNoReduce: true, duration: 'turn' });
    const ctx = new EffectContext(e, 0, { sourceHolomem: p0.center, sourceCard: p0.center.stack[0] });
    driveGen(ctx.dealSpecialDamage({ pos: { zone: 'center', index: 0 }, holomem: p1.center, top: p1.center.stack[0] }, 40));
    assertEq(p1.center.damage, 0, 'damageImmune blocks normal special damage');
    driveGen(ctx.dealSpecialDamage({ pos: { zone: 'center', index: 0 }, holomem: p1.center, top: p1.center.stack[0] }, 40, { noReduce: true }));
    assertEq(p1.center.damage, 40, 'noReduce bypasses ignoreByNoReduce:true damageImmune on special damage');

    // singleHitThreshold (30-50 blocked)
    e.state.modifiers = [{ kind: 'singleHitThreshold', ownerIdx: 1, targetUids: [p1.center.uid], min: 30, max: 50, duration: 'turn' }];
    assertEq(e._applyDamageReceived(p1.center, 40, 'arts', p0.center), 0, 'singleHitThreshold blocks 40 in [30,50]');
    assertEq(e._applyDamageReceived(p1.center, 60, 'arts', p0.center), 60, 'singleHitThreshold allows 60 outside [30,50]');

    // duration: 'oppPerformance' survives expireTurnModifiers, expires at expirePerformanceModifiers
    e.state.modifiers = [{ kind: 'damageImmune', ownerIdx: 1, duration: 'oppPerformance' }];
    e.effects.expireTurnModifiers();
    assertEq(e.state.modifiers.length, 1, 'oppPerformance mod must survive turn end');
    e.effects.expirePerformanceModifiers(1);
    assertEq(e.state.modifiers.length, 0, 'oppPerformance mod must expire at opp performance end');

    // healAmountDelta + spOshiCostOverride + artsCostAllColorless
    e.state.modifiers.push(
      { kind: 'healAmountDelta', ownerIdx: 1, targetUids: [p1.center.uid], amount: 20, duration: 'turn' },
      { kind: 'artsCostAllColorless', ownerIdx: 0, targetUids: [p0.center.uid], duration: 'turn' },
      { kind: 'spOshiCostOverride', ownerIdx: 0, cost: 1, duration: 'turn' },
    );
    ctx.heal(p1.center, 10);
    assertEq(p1.center.damage, 10, 'heal 10 + 20 = 30 reduces 40 -> 10');
    assertEq(e._effectiveArtCost(p0.center, ['赤', '青'], 0).join(','), '無色,無色', 'artsCostAllColorless converts cost');
    assertEq(e._effectiveOshiCost({ sp: true, cost: 3 }, 0), 1, 'spOshiCostOverride overrides SP cost');
  });

  // 7. Replacement effect arbitration (10.11.2, 10.11.2.3, 10.11.2.4)
  test('Phase3B: 置換効果調停 (10.11.2) — 1回制限・与える→受ける順・複数候補時の影響プレイヤー選択', () => {
    // 1回制限
    let calls = 0;
    const ev = createReplacementEvent('damage', { amount: 100 });
    runSyncReplacements(ev, [
      { id: 'r1', apply: (x) => { calls++; x.amount += 10; } },
      { id: 'r1', apply: (x) => { calls++; x.amount += 999; } },
    ]);
    assertEq(calls, 1, 'same replacement id must apply at most once');
    assertEq(ev.amount, 110, 'only first application counted');

    // 10.11.2.4: 与える置換(+20) → 受ける置換(÷2) = (100+20)/2 = 60
    const e = makeEngine({ seed: 40 });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0 });
    const trace = [];
    e.state.modifiers.push(
      {
        kind: 'damageReplaceDealt', ownerIdx: 0, description: '与える+20',
        apply: (x) => { trace.push('giver'); return x.amount + 20; },
      },
      {
        kind: 'damageReplaceReceived', ownerIdx: 1, description: '受ける÷2',
        apply: (x) => { trace.push('recvA'); return Math.floor(x.amount / 2); },
      },
      {
        kind: 'damageReplaceReceived', ownerIdx: 1, description: '受ける-10',
        apply: (x) => { trace.push('recvB'); return x.amount - 10; },
      },
    );

    let result = null;
    arbitrateDamageReplacements({
      engine: e,
      target: e.state.players[1].center,
      amount: 100,
      kind: 'arts',
      sourceHolomem: e.state.players[0].center,
      giverIdx: 0,
      receiverIdx: 1,
      onDone: (dmg) => { result = dmg; },
    });
    // 受ける置換が2件あるので、P1（影響を受けるプレイヤー）に順序選択が発生する
    assertEq(trace[0], 'giver', 'giver replacement must run before receiver replacements');
    assert(e.state.pending && e.state.pending.player === 1, 'receiver chooses order among multiple receiver replacements');
    // recvA(÷2) → recvB(-10) を選ぶ: (100 + 20) / 2 - 10 = 50
    e.apply(e.state.pending.options.find((o) => o.label === '受ける÷2').id);
    assertEq(trace.join(','), 'giver,recvA,recvB', 'replacement execution order');
    assertEq(result, 50, 'damage result must be (100+20)/2-10 = 50');
  });

  // 8. Movement block 5.29
  test('Phase3B: 移動禁止 (5.29 cannotMoveFrontline) — バトン/moveToBack/moveToBackRestedSkipReset/swapStage 全適用 & ownerIdx遵守', () => {
    const e = makeEngine({ seed: 50 });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 1 });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p1.center.cheers = [fakeCard({ id: 'W1', name: '白エール', kind: CardKind.CHEER, color: '白' })];
    e.state.modifiers.push({ kind: 'cannotMoveFrontline', ownerIdx: 1, untilTurn: 2 });

    // P1 バトンタッチ不可
    assert(!e._mainActions().some((a) => a.kind === 'baton'), 'baton must be blocked for locked P1');
    // P1 moveToBack / moveToBackRestedSkipReset 不可
    const ctx1 = new EffectContext(e, 1, {});
    assert(!ctx1.moveToBack(p1.center), 'moveToBack must be blocked');
    const ctx0 = new EffectContext(e, 0, {});
    assert(!ctx0.moveToBackRestedSkipReset(p1.center), 'moveToBackRestedSkipReset must be blocked on locked P1');
    // ただし所有者でない P0 の前衛はブロックされない！
    assert(ctx0.moveToBack(p0.center), 'caster own frontline must NOT be blocked');
    // swapStage 不可
    const swapped = driveGen(ctx1.swapStage('self', { zone: 'center' }, { zone: 'back' }));
    assert(!swapped, 'swapStage involving locked frontline must be blocked');
  });

  // 9. Loop guard (14.1)
  test('Phase3B: 永久循環ガード (14.1) — 強制無限ループは引き分けで停止する', () => {
    const e = makeEngine({ seed: 60 });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0 });
    function loopTrig(ctx) {
      ctx.engine._enqueueTrigger({ ownerIdx: 0, run: loopTrig, label: '無限' });
      return (function* () {})();
    }
    e._enqueueTrigger({ ownerIdx: 0, run: loopTrig, label: '無限' });
    e._checkTiming(() => {});
    assertEq(e.state.phase, 'ended', 'loop guard must end game');
    assertEq(e.state.winner, 'draw', 'forced loop must result in draw');
    assertEq(e.state.lossReason, LOSS_REASONS.LOOP_DRAW, 'lossReason should be LOOP_DRAW');
  });

  // 10. engine.clone() independence, determinism, closure safety, mid-generator fallback, cost rollback
  test('Phase3B: engine.clone() 独立性・非汚染・RNG分離・決定論一致・コスト不能ロールバック (10.4.2.2)', () => {
    const reg = new EffectRegistry();
    reg.register('ROLLBACK_MEM', {
      activatedAbilities: [{
        name: '失敗する起動能力',
        oncePerTurn: true,
        *run(ctx) {
          // 途中でコスト支払い（手札破棄）した後に支払い不能になってロールバック！
          const card = ctx.player.hand.pop();
          if (card) ctx.player.archive.push(card);
          ctx.rollbackCost();
        },
      }],
    });
    const e = makeEngine({ reg, seed: 777 });
    driveToFirstMain(e);
    const snapLogs = e.state.logs.length;
    const snapDeck0 = e.state.players[0].deck.map((c) => c.uid).join(',');
    const snapRng = e.rng.getState();

    // 高速複製（非ジェネレータ点 main）
    const c1 = e.clone();
    const c2 = e.clone();
    assertEq(c1.state.players[0].deck.map((c) => c.uid).join(','), snapDeck0, 'cloned deck matches');
    assertEq(c1.rng.getState(), snapRng, 'cloned rng matches');

    // c1 を操作しても元エンジン e は完全非汚染
    c1._shuffle(c1.state.players[0].deck);
    c1.apply('pass');
    assertEq(e.state.logs.length, snapLogs, 'orig logs untouched');
    assertEq(e.state.players[0].deck.map((c) => c.uid).join(','), snapDeck0, 'orig deck untouched');
    assertEq(e.rng.getState(), snapRng, 'orig rng untouched');
    assertEq(e.state.step, 'main', 'orig step untouched');

    // 決定論一致: c2 と e に同じ手列を適用すると結果が完全一致
    e._shuffle(e.state.players[0].deck);
    c2._shuffle(c2.state.players[0].deck);
    e.apply('pass');
    c2.apply('pass');
    assertEq(
      e.state.players[0].deck.map((c) => c.uid).join(','),
      c2.state.players[0].deck.map((c) => c.uid).join(','),
      'determinism: deck order identical after same action',
    );
    assertEq(e.rng.getState(), c2.rng.getState(), 'determinism: rng identical after same action');

    // レガシー closure match: (h) => h === chosen を持つ修飾子も clone 上で動作する
    const eMod = makeEngine({ seed: 88 });
    setupQuickPlaying(eMod, { turn: 2, turnPlayer: 0 });
    const chosen = eMod.state.players[0].center;
    eMod.state.modifiers.push({ kind: 'artsPlus', amount: 30, ownerIdx: 0, duration: 'turn', match: (h) => h === chosen });
    const eModClone = eMod.clone();
    assertEq(eModClone.effects.artsBonus(eModClone.state.players[0].center, 0), 30, 'cloned closure match must hit cloned holomem');
    assertEq(eModClone.effects.artsBonus(eModClone.state.players[0].back[0], 0), 0, 'cloned closure match must not hit other holomem');

    // コスト不能ロールバック (10.4.2.2): 手札・アーカイブ・oncePerTurn が完全復元される
    const eRb = makeEngine({ reg, seed: 99 });
    setupQuickPlaying(eRb, { turn: 2, turnPlayer: 0 });
    const p0 = eRb.state.players[0];
    p0.center.stack[0] = fakeCard({ number: 'ROLLBACK_MEM', name: 'ロールバックメン', hp: 100 });
    p0.hand = [fakeCard({ id: 'H1', number: 'H-1', name: '手札1' })];
    eRb._queueMainPending();
    const handBefore = p0.hand.length;
    const archBefore = p0.archive.length;
    const act = eRb.actions().find((a) => a.kind === 'activatedAbility');
    assert(!!act, 'activatedAbility should be available');
    eRb.apply(act.id);
    assertEq(eRb.state.players[0].hand.length, handBefore, 'hand must be rolled back');
    assertEq(eRb.state.players[0].archive.length, archBefore, 'archive must be rolled back');
    assert(eRb.actions().some((a) => a.kind === 'activatedAbility'), 'oncePerTurn must be rolled back so ability is still usable');
  });

  // 11. Mid-generator clone fallback + AreaGuard (13.5) + allowFirstTurn (8.6.2)
  test('Phase3B: mid-generator clone() フォールバック・AreaGuard(13.5)・support.allowFirstTurn(8.6.2)', () => {
    const reg = new EffectRegistry();
    reg.register('MID_SUP', {
      support: {
        allowFirstTurn: () => true,
        *run(ctx) {
          const picked = yield ctx.chooseCard({ cards: [ctx.player.deck[0], ctx.player.deck[1]], title: '選択' });
          if (picked) ctx.log(`chosen:${picked.name}`);
        },
      },
    });
    reg.register('ZONE_MEM', {
      activatedAbilities: [{
        name: 'センター限定',
        zone: ['center'],
        *run() {},
      }],
    });
    const d0 = makeDeck('OSHI-Z0', 'z0_');
    d0.deck[0] = fakeCard({ id: 'z0_SUP', number: 'MID_SUP', name: '先攻1T限定許可', kind: CardKind.SUPPORT, supportType: 'イベント', limited: true, bloomLevel: null });
    const e = makeEngine({ reg, deck0: d0, seed: 123, firstPlayer: 0 });
    driveToFirstMain(e);
    const p0 = e.state.players[0];
    // 先攻1Tでも allowFirstTurn により提示される
    const supAct = e.actions().find((a) => a.kind === 'support');
    assert(!!supAct, 'support with allowFirstTurn must be playable on first turn going first');
    // AreaGuard: バックにあるとセンター限定起動能力は提示されない
    p0.back.push(e._createHolomem(fakeCard({ number: 'ZONE_MEM', name: 'ゾーンメン' }), 1));
    e._queueMainPending();
    assert(!e.actions().some((a) => a.kind === 'activatedAbility'), 'center-only ability hidden on back');
    // センターに置けば提示される
    p0.center.stack[0] = fakeCard({ number: 'ZONE_MEM', name: 'ゾーンメン' });
    e._queueMainPending();
    assert(e.actions().some((a) => a.kind === 'activatedAbility'), 'center-only ability visible on center');

    // ジェネレータ中断中の clone() フォールバック（クラッシュせず再構築）
    e.apply(supAct.id);
    assertEq(e.state.pending?.type, 'effectChoice', 'now mid-generator');
    const cMid = e.clone();
    assert(cMid.state.pending?.type === 'effectChoice', 'mid-generator clone reconstructed pending');
  });
}
