/**
 * Phase 3-C 単体テスト（新弾5セット hBP09 / hBP10 / hEB01 / hSD20 / hSD21 必須フック・状態変数完全網羅）
 */

import { CardKind } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { EffectContext } from '../core/effects/context.js';
import { compileCard, parseCardFilterMeta } from '../core/effects/text-compiler.js';

function fakeCard(overrides = {}) {
  return {
    id: overrides.id || overrides.number || 'C3-001',
    number: overrides.number || 'C3-001',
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
    buzz: !!overrides.buzz,
    ...overrides,
  };
}

function cheer(color = '白', id = `CH_${color}_${Math.random().toString(36).slice(2, 6)}`) {
  return fakeCard({
    id,
    number: `CHEER-${color}`,
    name: `${color}エール`,
    kind: CardKind.CHEER,
    rawType: 'エール',
    color,
    bloomLevel: null,
    hp: null,
    arts: [],
  });
}

function makeDeck(oshiNum = 'OSHI-0', prefix = '', overrides = {}) {
  const oshi = fakeCard({
    id: `${prefix}${oshiNum}`,
    number: oshiNum,
    name: overrides.oshiName || `推し${oshiNum}`,
    kind: CardKind.OSHI,
    rawType: '推しホロメン',
    life: overrides.life ?? 5,
    bloomLevel: null,
    arts: [],
    oshiSkills: overrides.oshiSkills || [],
  });
  const deck = overrides.deck || Array.from({ length: 24 }, (_, i) => fakeCard({
    id: `${prefix}D_${i}`,
    number: overrides.cardNumber || `MEM-${i}`,
    name: overrides.cardName || `メン${i}`,
    hp: overrides.hp ?? 100,
    bloomLevel: 'Debut',
  }));
  const cheerDeck = overrides.cheerDeck || Array.from({ length: 20 }, (_, i) => fakeCard({
    id: `${prefix}C_${i}`,
    number: `CHEER-${i % 2}`,
    name: i % 2 === 0 ? '白エール' : '青エール',
    kind: CardKind.CHEER,
    rawType: 'エール',
    color: i % 2 === 0 ? '白' : '青',
    bloomLevel: null,
    hp: null,
    arts: [],
  }));
  return { oshi, deck, cheerDeck, errors: [] };
}

function makeEngine({ reg = new EffectRegistry(), seed = 42, deck0 = null, deck1 = null, firstPlayer = 0, stepPauses = false } = {}) {
  return new Engine({
    decks: [deck0 || makeDeck('OSHI-A', 'a_'), deck1 || makeDeck('OSHI-B', 'b_')],
    seed,
    firstPlayer,
    registry: reg,
    stepPauses,
    confirmOptionalEffects: false,
    onChange: () => {},
  });
}

function setupQuickPlaying(e, { turn = 2, turnPlayer = 0, step = 'main', firstPlayer = 0 } = {}) {
  const s = e.state;
  s.phase = 'playing';
  s.firstPlayer = firstPlayer;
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
    p.life = p.cheerDeck.splice(0, p.oshi.life || 5);
    p.initialLife = p.life.length;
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

function drivePending(e, pickFn = null, max = 30) {
  let guard = 0;
  while (e.state.pending && guard++ < max) {
    const p = e.state.pending;
    if (p.type === 'main' || p.type === 'performance') break;
    const picked = pickFn ? pickFn(p) : null;
    e.apply(picked || p.options[0].id);
  }
}

export async function runPhase3CTests() {
  const results = [];
  const failed = [];

  function test(name, fn) {
    try {
      fn();
      results.push({ name, ok: true });
    } catch (err) {
      results.push({ name, ok: false, error: err?.stack || err?.message || String(err) });
      failed.push(name);
    }
  }

  function assert(cond, msg = 'assertion failed') {
    if (!cond) throw new Error(msg);
  }

  function assertEq(actual, expected, msg = '') {
    if (actual !== expected) {
      throw new Error(`${msg ? msg + ': ' : ''}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    }
  }

  // 1. oshiStageSkill.artsCostReduce (hBP09-001)
  test('1. oshiStageSkill.artsCostReduce (hBP09-001 大空スバル)', () => {
    const reg = new EffectRegistry();
    reg.register('hBP09-001', {
      oshiStageSkill: {
        artsCostReduce(holomem, eng) {
          return eng._nameIs(holomem.stack[0], '大空スバル') ? [{ color: '白', amount: 1 }] : [];
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'hBP09-001', kind: CardKind.OSHI, life: 5 });
    p0.center = e._createHolomem(fakeCard({ number: 'SUB', name: '大空スバル', arts: [{ name: '突撃', dmg: 60, cost: ['白', '白'] }] }), 0);
    p0.collab = e._createHolomem(fakeCard({ number: 'OTH', name: '他人', arts: [{ name: '突撃', dmg: 60, cost: ['白', '白'] }] }), 0);
    p0.center.cheers = [cheer('白', 'w1')];
    p0.collab.cheers = [cheer('白', 'w2')];

    const acts = e._performanceActions();
    assert(acts.some((a) => a.kind === 'art' && a.zone === 'center'), 'スバルは白-1軽減で白1枚で撃てる');
    assert(!acts.some((a) => a.kind === 'art' && a.zone === 'collab'), '他人は軽減されない');
  });

  // 2. oshiStageSkill.onBatonTouch (hBP09-002)
  test('2. oshiStageSkill.onBatonTouch (hBP09-002 轟はじめ)', () => {
    const reg = new EffectRegistry();
    let infoSeen = null;
    reg.register('hBP09-002', {
      oshiStageSkill: {
        onBatonTouch(ctx, info) {
          infoSeen = info;
          if (ctx.engine._nameIs(info.from.stack[0], '轟はじめ')) ctx.millToHoloPower(1);
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'hBP09-002', kind: CardKind.OSHI, life: 5 });
    const hajime = e._createHolomem(fakeCard({ number: 'HJM', name: '轟はじめ', batonTouch: ['無色'] }), 0);
    hajime.cheers = [cheer('白', 'b1')];
    p0.center = hajime;
    const deckTop = p0.deck[0];
    e._queueMainPending();
    const batonAct = e.actions().find((a) => a.kind === 'baton');
    assert(!!batonAct, 'バトンタッチ可能');
    e.apply(batonAct.id);
    drivePending(e);
    assert(!!infoSeen && infoSeen.from === hajime, 'onBatonTouch に { from, to } が渡る');
    assertEq(p0.holoPower[p0.holoPower.length - 1], deckTop, 'デッキ上1枚がホロパワー(LIFO)へ');
  });

  // 3. oshiStageSkill.onSupportPlayed (hBP09-003)
  test('3. oshiStageSkill.onSupportPlayed (hBP09-003 白銀ノエル)', () => {
    const reg = new EffectRegistry();
    let playedCard = null;
    reg.register('hBP09-003', {
      oshiStageSkill: {
        onSupportPlayed(ctx, card) {
          playedCard = card;
          if (card.name === '牛丼') ctx.draw(1);
        },
      },
    });
    reg.register('GYUDON', { support: { *run() {} } });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'hBP09-003', kind: CardKind.OSHI, life: 5 });
    const gyudon = fakeCard({ id: 'GD1', number: 'GYUDON', name: '牛丼', kind: CardKind.SUPPORT, supportType: 'アイテム', bloomLevel: null });
    p0.hand.push(gyudon);
    e._queueMainPending();
    const supAct = e.actions().find((a) => a.kind === 'support');
    const handBefore = p0.hand.length;
    e.apply(supAct.id);
    drivePending(e);
    assertEq(playedCard, gyudon, 'onSupportPlayed に使用カードが渡る');
    assertEq(p0.hand.length, handBefore, '牛丼(-1) + 1ドロー(+1)');
  });

  // 4. oshiStageSkill.onAttached (hBP09-004) — both supportAttach and effect attachSupportWithTrigger
  test('4. oshiStageSkill.onAttached (hBP09-004 カエラ: 通常装着 & 効果装着)', () => {
    const reg = new EffectRegistry();
    const calls = [];
    reg.register('hBP09-004', {
      oshiStageSkill: {
        onAttached(ctx, { host, card }) {
          calls.push({ host, card });
          if ((card.tags || []).includes("カエラ'sアームズ")) ctx.draw(2);
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'hBP09-004', kind: CardKind.OSHI, life: 5 });
    const tool1 = fakeCard({ id: 'KT1', number: 'KT-1', name: 'ハンマー', kind: CardKind.SUPPORT, supportType: 'ツール', tags: ["カエラ'sアームズ"], bloomLevel: null });
    p0.hand.push(tool1);
    e._queueMainPending();
    const attAct = e.actions().find((a) => a.kind === 'supportAttach' && a.pos.zone === 'center');
    assert(!!attAct, 'ツール装着可能');
    e.apply(attAct.id);
    drivePending(e);
    assertEq(calls.length, 1, '通常装着で1回発火');
    assertEq(calls[0].host, p0.center, 'host が渡る');
    assertEq(calls[0].card, tool1, 'card が渡る');
    assertEq(p0.hand.length, 2, '2ドロー実行');

    // 効果経由 attachSupportWithTrigger でも発火すること
    const tool2 = fakeCard({ id: 'KT2', number: 'KT-2', name: 'ツルハシ', kind: CardKind.SUPPORT, supportType: 'ツール', tags: ["カエラ'sアームズ"], bloomLevel: null });
    const ctx = new EffectContext(e, 0, { sourceCard: p0.center.stack[0], sourceHolomem: p0.center });
    driveGen(ctx.attachSupportWithTrigger(tool2, p0.back[0]));
    assertEq(calls.length, 2, '効果経由装着でも oshiStageSkill.onAttached が発火');
    assertEq(calls[1].host, p0.back[0]);
    assertEq(calls[1].card, tool2);
  });

  // 5. oshiStageSkill.reArtsDifferentName (hBP09-005 常闇トワ / Q709)
  test('5. oshiStageSkill.reArtsDifferentName (hBP09-005 常闇トワ: 別名のみ・コスト再確認・次ターン回復)', () => {
    const reg = new EffectRegistry();
    reg.register('hBP09-005', {
      oshiStageSkill: {
        reArtsDifferentName(h, eng, idx) {
          return eng.state.players[idx].center === h && eng._nameIs(h.stack[0], '常闇トワ');
        },
      },
    });
    reg.register('TOWA_ART', {
      arts: {
        'ショット': {
          *run(ctx) {
            if (ctx.player._dropCheerOnShot) ctx.sourceHolomem.cheers.pop();
          },
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'hBP09-005', kind: CardKind.OSHI, life: 5 });
    p0.center = e._createHolomem(fakeCard({
      number: 'TOWA_ART', name: '常闇トワ', hp: 150,
      arts: [
        { name: 'ショット', dmg: 20, cost: ['青'] },
        { name: 'マグナム', dmg: 30, cost: ['青', '青'] },
      ],
    }), 0);
    p0.collab = e._createHolomem(fakeCard({
      number: 'ALLY', name: '味方', arts: [{ name: 'ペチ', dmg: 10, cost: [] }],
    }), 0);
    p0.center.cheers = [cheer('青', 'tb1'), cheer('青', 'tb2')];
    e.state.players[1].center.stack[0].hp = 300;
    e._queuePerformancePending();

    const firstShot = e.actions().find((a) => a.kind === 'art' && a.zone === 'center' && a.artIndex === 0);
    e.apply(firstShot.id);
    drivePending(e);
    const reOpts = e.actions();
    assert(reOpts.some((a) => a.kind === 'art' && a.reArts && a.artIndex === 1), '異なるアーツ名「マグナム」が使用可');
    assert(!reOpts.some((a) => a.kind === 'art' && a.artIndex === 0), '同じアーツ名「ショット」は不可');
    assert(!reOpts.some((a) => a.kind === 'art' && a.zone === 'collab'), '再アーツ保留中はコラボ割り込み不可');
    assert(reOpts.some((a) => a.kind === 'declineReArts'), '放棄オプションがある');

    const secondArt = reOpts.find((a) => a.kind === 'art' && a.reArts && a.artIndex === 1);
    e.apply(secondArt.id);
    drivePending(e);
    assertEq(p0.artsUsedCountThisTurn, 2, '再アーツも artsUsedCountThisTurn に加算 (Q712-713)');
    assertEq(e.state.players[1].center.damage, 50, '20 + 30 = 50');
    assertEq(p0._oshiReArtsUsedThisTurn, true, 'ターン1回フラグが立つ');

    // 次ターンでリセットされること + コスト不足時は詰まないこと
    e._startTurn(0);
    assertEq(p0._oshiReArtsUsedThisTurn, false, '次ターン開始時に _oshiReArtsUsedThisTurn がリセットされる');
    p0._dropCheerOnShot = true;
    p0.center.cheers = [cheer('青', 'tb3'), cheer('青', 'tb4')];
    e.state.step = 'performance';
    e.state.perfUsed = { center: false, collab: false };
    e.state.perfUsedBy = { center: null, collab: null };
    p0.center._artsUsedThisPerf = false;
    e.state.reArtsPending = null;
    e._queuePerformancePending();
    const shotAgain = e.actions().find((a) => a.kind === 'art' && a.zone === 'center' && a.artIndex === 0);
    e.apply(shotAgain.id);
    drivePending(e);
    // エール不足で「マグナム」が払えないので reArtsPending が解除され、コラボ/pass に進める
    assertEq(e.state.reArtsPending, null, '別名アーツのコスト不足時は reArtsPending が自動解除される');
    assert(e.actions().some((a) => a.kind === 'pass'), '詰まずにエンドステップへ進める');
  });

  // 6. oshiStageSkill.onArtsNth & artsUsedCountThisTurn (hBP10-001 獅白ぼたん / Q712-713)
  test('6. oshiStageSkill.onArtsNth & artsUsedCountThisTurn (hBP10-001 獅白ぼたん)', () => {
    const reg = new EffectRegistry();
    const counts = [];
    reg.register('hBP10-001', {
      oshiStageSkill: {
        onArtsNth(ctx, { count, sourceHolomem, artName }) {
          counts.push({ count, name: sourceHolomem.stack[0].name, artName });
          if (count === 3) ctx.draw(1);
        },
        artsPlus(holomem, eng, idx) {
          const p = eng.state.players[idx];
          return p.artsUsedCountThisTurn === 4 ? 30 : 0;
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'hBP10-001', kind: CardKind.OSHI, life: 5 });
    p0.center = e._createHolomem(fakeCard({ number: 'B1', name: '獅白ぼたん', arts: [{ name: '射撃', dmg: 10, cost: [] }] }), 0);
    p0.collab = e._createHolomem(fakeCard({ number: 'B2', name: '獅白ぼたん', arts: [{ name: '連射', dmg: 10, cost: [] }] }), 0);
    e.state.players[1].center.stack[0].hp = 500;
    e.state.modifiers.push(
      { duration: 'turn', kind: 'reArts', ownerIdx: 0, used: false, targetUids: [p0.center.uid] },
      { duration: 'turn', kind: 'reArts', ownerIdx: 0, used: false, targetUids: [p0.collab.uid] },
    );
    const hand0 = p0.hand.length;
    e._queuePerformancePending();

    // 1回目(center) -> 2回目(center reArts) -> 3回目(collab) -> 4回目(collab reArts)
    e.apply(e.actions().find((a) => a.kind === 'art' && a.zone === 'center').id);
    drivePending(e);
    e.apply(e.actions().find((a) => a.kind === 'art' && a.reArts && a.zone === 'center').id);
    drivePending(e);
    e.apply(e.actions().find((a) => a.kind === 'art' && a.zone === 'collab').id);
    drivePending(e);
    assertEq(p0.hand.length, hand0 + 1, '3回目アーツで1ドロー');
    e.apply(e.actions().find((a) => a.kind === 'art' && a.reArts && a.zone === 'collab').id);
    drivePending(e);
    assertEq(p0.artsUsedCountThisTurn, 4, '再アーツ含む全4回カウント');
    assertEq(counts.map((c) => c.count).join(','), '1,2,3,4', 'onArtsNth に 1,2,3,4 が順に渡る');
    assertEq(e.state.players[1].center.damage, 10 + 10 + 10 + 40, '4回目アーツのみ+30');
  });

  // 7. oshiStageSkill.extraCheerStep (hBP10-002 アユンダ・リス)
  test('7. oshiStageSkill.extraCheerStep (hBP10-002 アユンダ・リス)', () => {
    const reg = new EffectRegistry();
    reg.register('hBP10-002', {
      oshiStageSkill: {
        extraCheerStep: {
          canTrigger: (eng, idx) => !!eng.state.players[idx].center && eng._nameIs(eng.state.players[idx].center.stack[0], 'アユンダ・リス'),
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'cheer' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'hBP10-002', kind: CardKind.OSHI, life: 5 });
    p0.center.stack[0] = fakeCard({ number: 'RIS', name: 'アユンダ・リス', hp: 100 });
    const cdBefore = p0.cheerDeck.length;
    e._cheerStep();
    drivePending(e);
    assertEq(e.state.step, 'main', '追加エールステップ後にメインへ進む');
    assertEq(cdBefore - p0.cheerDeck.length, 2, 'エールステップがちょうど2回実行された');
    assertEq(p0.extraCheerStepUsedThisTurn, true);
  });

  // 8. oshiStageSkill.onGameStart (hBP10-004 らでん 6.2.1.12) & initialLife (hBP10-005 一条莉々華)
  test('8. onGameStart (hBP10-004 らでん / 6.2.1.12) & initialLife=10 (hBP10-005 一条莉々華)', () => {
    const reg = new EffectRegistry();
    let order = [];
    reg.register('hBP10-004', {
      oshiStageSkill: {
        *onGameStart(ctx) {
          order.push(`start_${ctx.playerIdx}_faceDown=${ctx.player.center.faceDown}`);
          ctx.millToHoloPower(10);
        },
      },
    });
    const d0 = makeDeck('hBP10-004', 'r0_');
    const d1 = makeDeck('hBP10-005', 'r1_', { life: 10 });
    const e = makeEngine({ reg, deck0: d0, deck1: d1, firstPlayer: 0, seed: 9 });
    e.start();
    drivePending(e, (p) => {
      if (p.type === 'redraw') return 'no';
      if (p.type === 'placementBack') return 'done';
      return p.options[0].id;
    }, 60);
    assertEq(order.length, 1, 'onGameStart が実行された');
    assertEq(order[0], 'start_0_faceDown=true', 'カードを表にする(6.2.1.13)前に実行');
    assertEq(e.state.players[0].holoPower.length, 10, 'デッキ上10枚がホロパワーへ');
    assertEq(e.state.players[1].life.length, 10, 'hBP10-005 ライフ10設定');
    assertEq(e.state.players[1].initialLife, 10, 'initialLife に 10 が記録');
  });

  // 9. oshiStageSkill.onPerformanceStepStart (hEB01-002 宝鐘マリン)
  test('9. oshiStageSkill.onPerformanceStepStart (hEB01-002 宝鐘マリン)', () => {
    const reg = new EffectRegistry();
    let fired = false;
    reg.register('hEB01-002', {
      oshiStageSkill: {
        *onPerformanceStepStart(ctx) {
          if (ctx.playerIdx !== ctx.state.turnPlayer) return;
          fired = true;
          if (ctx.player.collab && ctx.player.center) {
            yield* ctx.reBloom(ctx.player.center, { optional: false });
          }
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 3, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'hEB01-002', kind: CardKind.OSHI, life: 5 });
    p0.center = e._createHolomem(fakeCard({ number: 'MR1', name: '宝鐘マリン', bloomLevel: '1st', hp: 150 }), 1);
    p0.center.bloomedTurn = 3;
    p0.collab = e._createHolomem(fakeCard({ number: 'ALLY', name: '同行者' }), 1);
    const marine2nd = fakeCard({ id: 'MR2', number: 'MR2', name: '宝鐘マリン', color: '青', bloomLevel: '2nd', hp: 210 });
    p0.hand.push(marine2nd);
    e._performanceStep();
    drivePending(e);
    assert(fired, 'onPerformanceStepStart が発火');
    assertEq(p0.center.stack[0], marine2nd, 'reBloom で2ndに再Bloom成功');
  });

  // 10. oshiStageSkill.revealCountBonus (hEB01-003 博衣こより: lookTopDeck / lookTopDeckAndPick / revealTopDeckAndProcess 非二重加算)
  test('10. oshiStageSkill.revealCountBonus (hEB01-003 博衣こより)', () => {
    const reg = new EffectRegistry();
    let seenArgs = null;
    reg.register('hEB01-003', {
      oshiStageSkill: {
        revealCountBonus(ctx, info) {
          seenArgs = info;
          return 2;
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'hEB01-003', kind: CardKind.OSHI, life: 5 });
    const srcCard = p0.center.stack[0];
    const ctx = new EffectContext(e, 0, { sourceCard: srcCard, sourceHolomem: p0.center });

    const direct = ctx.lookTopDeck(3);
    assertEq(direct.length, 5, 'lookTopDeck(3) + bonus 2 = 5');
    assertEq(seenArgs?.sourceCard, srcCard, 'sourceCard が渡る');
    assertEq(seenArgs?.sourceHolomem, p0.center, 'sourceHolomem が渡る');
    ctx.deckToBottom(direct);

    const pickRes = driveGen(ctx.lookTopDeckAndPick({ count: 3, pick: 0, rest: 'bottom', orderRest: false }));
    assertEq(pickRes.looked.length, 5, 'lookTopDeckAndPick でも二重加算せず 3 + 2 = 5');

    const revRes = driveGen(ctx.revealTopDeckAndProcess({ count: 2, match: () => false, rest: 'bottom' }));
    assertEq(revRes.revealed.length, 4, 'revealTopDeckAndProcess でも二重加算せず 2 + 2 = 4');
  });

  // 11. oshiStageSkill.onCollab (hSD20-001 キョーコ / hSD21-001 めら: Q753-754 同時誘発任意順)
  test('11. oshiStageSkill.onCollab (Q753-754 コラボエフェクトと同時誘発・任意順選択)', () => {
    const reg = new EffectRegistry();
    const order = [];
    reg.register('hSD20-001', {
      oshiStageSkill: {
        onCollab(ctx, info) {
          order.push(`oshi:${info.card.name}`);
          assert(ctx.collabInfo.holomem === info.holomem, 'ctx.collabInfo と第2引数が一致');
        },
      },
    });
    reg.register('COLLAB_MEM', {
      collabEffect: {
        name: 'コラボ技',
        *run() { order.push('collabEffect'); },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'hSD20-001', kind: CardKind.OSHI, life: 5 });
    p0.back = [e._createHolomem(fakeCard({ number: 'COLLAB_MEM', name: '百灯キョーコ' }), 0)];
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'collab').id);
    assert(e.state.pending && e.state.pending.options.length === 2, 'コラボエフェクトと推しスキルで順序選択が発生');
    const oshiOpt = e.state.pending.options.find((o) => o.label.includes('推しステージスキル'));
    e.apply(oshiOpt.id);
    drivePending(e);
    assertEq(order.join(','), 'oshi:百灯キョーコ,collabEffect', '選んだ順（推し→コラボ）で解決');
  });

  // 12. attached.cheerColorAlias (hBP09-108)
  test('12. attached.cheerColorAlias (hBP09-108 ブレイクマイク: アーツ・バトン双方)', () => {
    const reg = new EffectRegistry();
    reg.register('hBP09-108', {
      attached: {
        cheerColorAlias(h, c) {
          return c.color === '青' ? ['紫'] : [];
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(fakeCard({
      number: 'TW2', name: '常闇トワ', batonTouch: ['紫'],
      arts: [{ name: '紫技', dmg: 60, cost: ['紫'] }],
    }), 0);
    const blue = cheer('青', 'blue1');
    p0.center.cheers = [blue];
    p0.center.attachments.push(fakeCard({ number: 'hBP09-108', name: 'ブレイクマイク', kind: CardKind.SUPPORT, supportType: 'ツール' }));
    const ctx = new EffectContext(e, 0, { sourceHolomem: p0.center });
    assert(ctx.cheerEffectiveColors(p0.center, blue).has('紫'), 'ctx.cheerEffectiveColors に紫を含む');
    assert(e._canPayArtCost(p0.center, ['紫'], 0), '青1枚で紫アーツコスト充足');
    assert(e._canPayCheers(p0.center.cheers, ['紫'], p0.center, 0), '青1枚で紫バトンコスト充足');
    e._queueMainPending();
    assert(e.actions().some((a) => a.kind === 'baton'), 'バトンタッチ選択肢が出る');
  });

  // 13. attached.onHostArtsUse (hEB01-033 / hBP10-102 / Q776 ホスト発生源)
  test('13. attached.onHostArtsUse (Q776 能力追加ダメージ発生源はホスト)', () => {
    const reg = new EffectRegistry();
    let seenSource = null;
    let seenAttackInfo = null;
    reg.register('HOST_MEM', {
      auraSpecialDmgPlus: (src, sH) => (src === sH ? 20 : 0),
      triggers: {
        *onSpecialDamageDealt(ctx) { seenSource = ctx.specialDealt.source; },
      },
    });
    reg.register('hBP10-102', {
      attached: {
        *onHostArtsUse(ctx, attackInfo) {
          seenAttackInfo = attackInfo;
          const opp = ctx.holomems('opp')[0];
          yield* ctx.dealSpecialDamage(opp, 10);
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(fakeCard({ number: 'HOST_MEM', name: 'つづり', arts: [{ name: '撃つ', dmg: 10, cost: [] }] }), 0);
    p0.center.attachments.push(fakeCard({ number: 'hBP10-102', name: 'ライフル', kind: CardKind.SUPPORT, supportType: 'ツール' }));
    e.state.players[1].center.stack[0].hp = 200;
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art').id);
    drivePending(e);
    assert(!!seenAttackInfo && seenAttackInfo.artName === '撃つ', 'attackInfo が第2引数で渡る');
    assertEq(seenSource, p0.center, 'ダメージ発生源がホストホロメン扱い (Q776)');
    assertEq(e.state.players[1].center.damage, 10 + 10 + 20, 'アーツ10 + 特殊10 + ホスト特殊補正20 = 40');
  });

  // 14. attached.onHostCollab & attached.onHostDown (hBP10-099 / hBP10-101)
  test('14. attached.onHostCollab & attached.onHostDown (hBP10-099 / hBP10-101)', () => {
    const reg = new EffectRegistry();
    let collabArg = null;
    let downArg = null;
    reg.register('hBP10-101', {
      attached: {
        onHostCollab(ctx, info) { collabArg = info; ctx.draw(1); },
        onHostDown(ctx, info) {
          downArg = info;
          const idx = info.holomem.attachments.indexOf(ctx.sourceCard);
          if (idx >= 0) {
            info.holomem.attachments.splice(idx, 1);
            ctx.player.deck.push(ctx.sourceCard);
          }
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    const ptera = fakeCard({ id: 'PT1', number: 'hBP10-101', name: 'プテラノドン', kind: CardKind.SUPPORT, supportType: 'ツール', bloomLevel: null });
    p0.back[0].attachments.push(ptera);
    const targetH = p0.back[0];
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'collab').id);
    drivePending(e);
    assert(!!collabArg && collabArg.holomem === targetH, 'onHostCollab に collabInfo が渡る');

    targetH.damage = 999;
    e._checkTiming(() => {});
    drivePending(e);
    assert(!!downArg && downArg.holomem === targetH, 'onHostDown に downedInfo が渡る');
    assert(p0.deck.includes(ptera) && !p0.archive.includes(ptera), 'ダウン時にプテラノドンをデッキ下へ戻せる');
  });

  // 15. attached.onOpponentDown (hSD20-014 / hSD21-008)
  test('15. attached.onOpponentDown (hSD20-014 / hSD21-008: 11.3.1.1)', () => {
    const reg = new EffectRegistry();
    let downedArg = null;
    reg.register('hSD21-008', {
      attached: {
        onOpponentDown(ctx, info) {
          downedArg = info;
          ctx.draw(1);
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(fakeCard({ number: 'MR', name: '熱千めら', arts: [{ name: '強打', dmg: 200, cost: [] }] }), 0);
    p0.center.attachments.push(fakeCard({ number: 'hSD21-008', name: '拍子木', kind: CardKind.SUPPORT, supportType: 'ツール' }));
    const oppCenter = e.state.players[1].center;
    const handBefore = p0.hand.length;
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art').id);
    drivePending(e);
    assert(!!downedArg && downedArg.holomem === oppCenter, 'onOpponentDown がダウン処理内で発火し downedInfo が渡る');
    assertEq(p0.hand.length, handBefore + 1, '1ドロー実行');
  });

  // 16. attached.canUseArts & attached.downLifeAdd (hBP10-100 / Q812-813)
  test('16. attached.canUseArts & attached.downLifeAdd (hBP10-100 ティラノサウルス)', () => {
    const reg = new EffectRegistry();
    reg.register('hBP10-100-FN', {
      attached: {
        canUseArts: (h, _art, eng, idx) => !!eng.state.players[idx].collab,
        downLifeAdd: () => 2,
      },
    });
    reg.register('hBP10-100-NUM', {
      attached: {
        downLifeAdd: 2,
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(fakeCard({ number: 'AKI', name: 'アキ', buzz: true, hp: 200, arts: [{ name: '噛む', dmg: 100, cost: [] }] }), 0);
    p0.center.attachments.push(fakeCard({ number: 'hBP10-100-FN', name: 'ティラノサウルス', kind: CardKind.SUPPORT, supportType: 'ツール' }));
    assert(!e._performanceActions().some((a) => a.kind === 'art' && a.zone === 'center'), 'コラボ不在時はアーツ不可');
    p0.collab = e._createHolomem(fakeCard({ number: 'B', name: '同行' }), 0);
    assert(e._performanceActions().some((a) => a.kind === 'art' && a.zone === 'center'), 'コラボ存在時はアーツ可');

    // Buzz(2) + downLifeAdd(2) = ライフダメージ4
    const lifeBefore = p0.life.length;
    p0.center.damage = 999;
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(lifeBefore - p0.life.length, 4, 'Buzz(2) + downLifeAdd(2) = 4');

    // 数値指定 downLifeAdd: 2 もサポート
    const p1 = e.state.players[1];
    p1.center.attachments.push(fakeCard({ number: 'hBP10-100-NUM', name: '数値ティラノ', kind: CardKind.SUPPORT, supportType: 'ツール' }));
    const p1LifeBefore = p1.life.length;
    p1.center.damage = 999;
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(p1LifeBefore - p1.life.length, 3, '通常(1) + 数値downLifeAdd(2) = 3');
  });

  // 17. triggers.onPerformanceStepEnd & oppPerformance expiration order (hBP09-109/110, hEB01-034, hBP10-037)
  test('17. triggers.onPerformanceStepEnd & oppPerformance 期限順 (7.6.5-6)', () => {
    const reg = new EffectRegistry();
    let seenModDuringPerfEnd = false;
    reg.register('hEB01-034', {
      triggers: {
        onPerformanceStepEnd(ctx) {
          seenModDuringPerfEnd = ctx.state.modifiers.some((m) => m.duration === 'oppPerformance');
        },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    e.state.players[0].center.attachments.push(fakeCard({ number: 'hEB01-034', name: 'なんでも爆解！', kind: CardKind.SUPPORT, supportType: 'ツール' }));
    e.state.modifiers.push({ kind: 'lifeImmuneOpponentAbility', ownerIdx: 1, duration: 'oppPerformance' });
    e._queuePerformancePending();
    e.apply('pass');
    drivePending(e);
    assert(seenModDuringPerfEnd, 'onPerformanceStepEnd 中は oppPerformance 修正が有効');
    assert(!e.state.modifiers.some((m) => m.duration === 'oppPerformance'), 'パフォーマンスステップ終了後に oppPerformance 修正が消滅');
  });

  // 18. triggers.onArtsDamageReceived (hBP09-008/011/014, hBP10-044/069)
  test('18. triggers.onArtsDamageReceived (単発ダメージ渡し & 選択型ジェネレータ)', () => {
    const reg = new EffectRegistry();
    const hits = [];
    reg.register('RECV_MEM', {
      triggers: {
        *onArtsDamageReceived(ctx, meta) {
          const ok = yield ctx.confirm('反撃する？', 'する', 'しない');
          hits.push({ dmg: meta.dmg, attacker: meta.attacker.stack[0].name, artName: meta.art.name, ok });
        },
      },
    });
    reg.register('RECV_TOOL', {
      attached: {
        onArtsDamageReceived(_ctx, meta) { hits.push({ fromTool: true, dmg: meta.dmg }); },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    e.state.players[0].center = e._createHolomem(fakeCard({ number: 'ATK', name: '攻撃者', arts: [{ name: '強打', dmg: 70, cost: [] }] }), 0);
    e.state.players[1].center = e._createHolomem(fakeCard({ number: 'RECV_MEM', name: '防御者', hp: 200 }), 0);
    e.state.players[1].center.attachments.push(fakeCard({ number: 'RECV_TOOL', name: '被弾ツール', kind: CardKind.SUPPORT, supportType: 'ツール' }));
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art').id);
    drivePending(e);
    assert(hits.some((h) => h.dmg === 70 && h.attacker === '攻撃者' && h.artName === '強打'), 'ホロメンの onArtsDamageReceived が単発ダメージで発火');
    assert(hits.some((h) => h.fromTool && h.dmg === 70), '装着カードの attached.onArtsDamageReceived も発火');
  });

  // 19. triggers.onArchivedFromHoloPower (hBP10-052: ホロパワー内の自身 & 推しスキルコスト支払い)
  test('19. triggers.onArchivedFromHoloPower (hBP10-052 自身回収 & 推しスキルコスト支払い経路)', () => {
    const reg = new EffectRegistry();
    reg.register('hBP10-052', {
      triggers: {
        onArchivedFromHoloPower(ctx, card) {
          if (ctx.playerIdx === ctx.state.turnPlayer) {
            ctx.removeFromArchive(card);
            ctx.addToHand(card, { reveal: true });
          }
        },
      },
    });
    reg.register('OSHI_PAY', { oshiSkill: { *run() {} } });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({
      number: 'OSHI_PAY', kind: CardKind.OSHI, life: 5,
      oshiSkills: [{ name: '消費', cost: 1, text: 'テスト' }],
    });
    const raden = fakeCard({ id: 'RDN', number: 'hBP10-052', name: '儒烏風亭らでん' });
    p0.holoPower = [raden]; // ステージには居ない！
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'oshiSkill').id);
    drivePending(e);
    assert(p0.hand.includes(raden) && !p0.archive.includes(raden), '推しスキルコストでアーカイブされた hBP10-052 自身が手札に戻る');

    // archiveHoloPowerTop 経由でも自身発火
    p0.hand.splice(p0.hand.indexOf(raden), 1);
    p0.holoPower = [raden];
    const ctx = new EffectContext(e, 0);
    driveGen(ctx.archiveHoloPowerTop(1));
    assert(p0.hand.includes(raden) && !p0.archive.includes(raden), 'archiveHoloPowerTop 経由でも自身発火して手札に戻る');
  });

  // 20. triggers.onSupportArchived (hBP09-079, hBP10-079)
  test('20. triggers.onSupportArchived (通常サポート / デッキ戻し抑止 / 手札・装着破棄 / zone限定)', () => {
    const reg = new EffectRegistry();
    const seen = [];
    reg.register('hBP10-079', {
      triggers: {
        onSupportArchived: {
          zone: ['collab'],
          run(_ctx, card) { seen.push(card.name); },
        },
      },
    });
    reg.register('SAKE', { support: { *run() {} } });
    reg.register('SAKE_RET', { support: { *run(ctx) { ctx.markReturnSelfToDeck(); } } });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.collab = e._createHolomem(fakeCard({ number: 'hBP10-079', name: '雪花ラミィ' }), 0);
    p0.hand.push(fakeCard({ id: 'S1', number: 'SAKE', name: '酒1', kind: CardKind.SUPPORT, supportType: 'イベント', bloomLevel: null }));
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'support').id);
    drivePending(e);
    assertEq(seen.join(','), '酒1', 'collab位置でサポートアーカイブ時発火');

    // デッキ戻し時は発火しない
    p0.hand.push(fakeCard({ id: 'S2', number: 'SAKE_RET', name: '戻酒', kind: CardKind.SUPPORT, supportType: 'イベント', bloomLevel: null }));
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'support').id);
    drivePending(e);
    assertEq(seen.join(','), '酒1', 'markReturnSelfToDeck 時は発火しない');

    // 手札コストでサポート破棄
    const s3 = fakeCard({ id: 'S3', number: 'SAKE', name: '捨酒', kind: CardKind.SUPPORT, supportType: 'イベント', bloomLevel: null });
    p0.hand.push(s3);
    const ctx = new EffectContext(e, 0);
    driveGen(ctx.archiveHandCard(s3));
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(seen.join(','), '酒1,捨酒', 'archiveHandCard でもサポートアーカイブ時発火');

    // バックに移動すると zone:['collab'] ガードで発火しない
    p0.back.push(p0.collab);
    p0.collab = null;
    const s4 = fakeCard({ id: 'S4', number: 'SAKE', name: '後酒', kind: CardKind.SUPPORT, supportType: 'イベント', bloomLevel: null });
    p0.hand.push(s4);
    driveGen(ctx.archiveHandCard(s4));
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(seen.join(','), '酒1,捨酒', 'バック移動後は zone 限定で発火しない');
  });

  // 21. bloomLevelAlias (hBP09-022 / Q705-706, Q766)
  test('21. bloomLevelAlias (hBP09-022: 元レベル維持 + 2nd 扱い + ownerIdx 隔離)', () => {
    const e = makeEngine();
    setupQuickPlaying(e, { turn: 3, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.center = e._createHolomem(fakeCard({ number: 'WTM', name: '角巻わため', bloomLevel: 'Debut', hp: 100 }), 1);
    p1.center = e._createHolomem(fakeCard({ number: 'WTM2', name: '角巻わため', bloomLevel: 'Debut', hp: 100 }), 1);
    e.state.modifiers.push({ kind: 'bloomLevelAlias', level: '2nd', ownerIdx: 0, targetUids: [p0.center.uid], duration: 'turn' });
    assert(e._hasBloomLevel(p0.center, 'Debut'), '元の Debut を維持');
    assert(e._hasBloomLevel(p0.center, '2nd'), '2nd としても扱う');
    assert(!e._hasBloomLevel(p1.center, '2nd'), '相手には漏れない');
    const card2nd = fakeCard({ id: 'W2', number: 'W2', name: '角巻わため', bloomLevel: '2nd', hp: 200 });
    assert(e._canBloom(p0.center, card2nd), '2nd 扱いなので 2nd にBloom可能 (Q705)');
  });

  // 22. cheerCountMultiplier (hBP10-084 / Q799-802 非重複・色限定・コスト＆アーカイブカウント双方)
  test('22. cheerCountMultiplier (hBP10-084: 非重複・色限定・コスト&アーカイブ枚数双方)', () => {
    const reg = new EffectRegistry();
    reg.register('hBP10-084', {
      cheerCountMultiplier: (_h, _eng, _idx, c) => (!c || c.color === '黄' ? 2 : 1),
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(fakeCard({ number: 'hBP10-084', name: '虎金妃笑虎', arts: [{ name: '黄技', dmg: 100, cost: ['黄', '黄', '無色'] }] }), 0);
    const y1 = cheer('黄', 'y1');
    const w1 = cheer('白', 'w1');
    p0.center.cheers = [y1, w1];
    e.state.modifiers.push({ kind: 'cheerCountMultiplier', multiplier: 2, color: '黄', ownerIdx: 0, targetUids: [p0.center.uid], duration: 'turn' });
    assertEq(e.effects.cheerCountMultiplier(p0.center, 0, y1), 2, '非重複で最大2');
    assertEq(e.effects.cheerCountMultiplier(p0.center, 0, w1), 1, '白エールは1枚のまま');
    assertEq(e._cheerCountValue(p0.center, 0), 3, '黄(2) + 白(1) = 3');
    assert(e._canPayArtCost(p0.center, ['黄', '黄', '無色'], 0), '黄1(2扱い) + 白1(1扱い) でコスト充足');

    // アーカイブ枚数カウント (payCost selfCheer)
    const ctx = new EffectContext(e, 0, { sourceHolomem: p0.center });
    const paid = driveGen(ctx.payCost({ type: 'selfCheer', match: { color: '黄' }, count: 2 }), [y1]);
    assert(paid.paid, '黄1枚のアーカイブでコスト2支払い成功 (Q799-802)');
    assertEq(paid.count, 2, 'カウントは2');
    assertEq(paid.items.length, 1, '物理カードは1枚のみアーカイブ');
  });

  // 23. singleHitThreshold (hBP09-088, hBP10-010 / Q714-717 単発判定)
  test('23. singleHitThreshold (hBP09-088: 200以上無効 / hBP10-010: 30-50無効 / 単発判定)', () => {
    const e = makeEngine();
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p1 = e.state.players[1];
    e.state.modifiers.push({ kind: 'singleHitThreshold', ownerIdx: 1, targetUids: [p1.center.uid], min: 200, duration: 'turn' });
    assertEq(e._applyDamageReceived(p1.center, 200, 'arts', e.state.players[0].center), 0, '単発200は受けない');
    assertEq(e._applyDamageReceived(p1.center, 100, 'arts', e.state.players[0].center), 100, '100は受ける');
    assertEq(e._applyDamageReceived(p1.center, 100, 'arts', e.state.players[0].center), 100, '2発目の100も受ける(合算ではない)');
    assertEq(e._applyDamageReceived(p1.center, 200, 'arts', e.state.players[0].center, { ignoreReduction: true }), 200, 'noReduce時は貫通');

    e.state.modifiers = [{ kind: 'singleHitThreshold', ownerIdx: 1, targetUids: [p1.center.uid], min: 30, max: 50, duration: 'turn' }];
    assertEq(e._applyDamageReceived(p1.center, 20, 'arts', null), 20);
    assertEq(e._applyDamageReceived(p1.center, 40, 'arts', null), 0);
    assertEq(e._applyDamageReceived(p1.center, 60, 'arts', null), 60);
  });

  // 24. onBeforeDownProcess (hBP10-092 / Q818-819 ダウン処理前の交代)
  test('24. onBeforeDownProcess (hBP10-092: ダウン処理前交代→交代後位置で能力判定)', () => {
    const reg = new EffectRegistry();
    let zoneSeenAtOnDown = null;
    reg.register('POS_MEM', {
      triggers: {
        onDown(_ctx, info) { zoneSeenAtOnDown = info.zone; },
      },
    });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p1 = e.state.players[1];
    p1.center = e._createHolomem(fakeCard({ number: 'POS_MEM', name: '被ダウン', hp: 100 }), 0);
    const oldBack = p1.back[0];
    e.state.modifiers.push({
      kind: 'onBeforeDownProcess',
      ownerIdx: 1,
      targetUids: [p1.center.uid],
      *run(ctx) {
        yield* ctx.swapStage('self', { zone: 'center' }, { zone: 'back' });
      },
    });
    p1.center.damage = 100;
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(zoneSeenAtOnDown, 'back', '交代後のバック位置で onDown が判定される (Q818-819)');
    assertEq(p1.center, oldBack, '元のバックがセンターに繰り上がっている');
    assertEq(p1.back.length, 0, '交代後のバック枠からダウン除去された');
  });

  // 25. delayedTriggers & forcePerformanceStep (hBP10-095, hBP10-096 / Q807-811)
  test('25. delayedTriggers & forcePerformanceStep (hBP10-095 / hBP10-096)', () => {
    const reg = new EffectRegistry();
    const fired = [];
    reg.register('hBP10-095', {
      delayedEffects: {
        restCenter(ctx) {
          fired.push(`095:${ctx.sourceHolomem?.uid}`);
        },
      },
    });
    const e = makeEngine({ reg, firstPlayer: 0 });
    setupQuickPlaying(e, { turn: 1, turnPlayer: 0, step: 'main', firstPlayer: 0 });
    const p0 = e.state.players[0];
    p0.forcePerformanceStep = true;
    const ctx0 = new EffectContext(e, 0);
    ctx0.scheduleDelayedTrigger({
      timing: 'nextSelfPerfStart',
      label: '096遅延',
      *run() { fired.push('096:selfPerfStart'); },
    });
    e._performanceStep();
    drivePending(e);
    assertEq(e.state.step, 'performance', '先攻1Tでも forcePerformanceStep でパフォ突入 (Q811)');
    assert(fired.includes('096:selfPerfStart'), 'nextSelfPerfStart 時限誘発が発火');

    // nextOppPerfStart + targetUid 解決
    ctx0.scheduleDelayedTrigger({
      timing: 'nextOppPerfStart',
      cardNumber: 'hBP10-095',
      abilityKey: 'restCenter',
      targetUid: p0.center.uid,
    });
    e.state.turn = 2;
    e.state.turnPlayer = 1;
    e._performanceStep();
    drivePending(e);
    assert(fired.includes(`095:${p0.center.uid}`), 'nextOppPerfStart が targetUid を sourceHolomem へ解決して発火');
  });

  // 26. skipResetRest (hBP09-020)
  test('26. skipResetRest (hBP09-020: リセットステップでお休みしない)', () => {
    const reg = new EffectRegistry();
    reg.register('hBP09-020', { skipResetRest: true });
    const e = makeEngine({ reg });
    setupQuickPlaying(e, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    const h = e._createHolomem(fakeCard({ number: 'hBP09-020', name: '轟はじめ' }), 0);
    p0.collab = h;
    e._resetStep();
    drivePending(e);
    assertEq(p0.collab, null);
    assertEq(h.rested, false, 'def.skipResetRest でコラボ→バック移動時にお休みしない');

    // modifier kind:'skipResetRest' でも有効
    const h2 = e._createHolomem(fakeCard({ number: 'NRM', name: '通常' }), 0);
    p0.collab = h2;
    e.state.modifiers.push({ kind: 'skipResetRest', ownerIdx: 0, targetUids: [h2.uid], duration: 'turn' });
    e._resetStep();
    drivePending(e);
    assertEq(h2.rested, false, 'modifier kind:skipResetRest でもお休みしない');
  });

  // 27. support.allowFirstTurn (hEB01-032)
  test('27. support.allowFirstTurn (hEB01-032: 先攻1T LIMITED 例外)', () => {
    const reg = new EffectRegistry();
    reg.register('hEB01-032', {
      support: {
        allowFirstTurn: (ctx) => ctx.player.oshi?.name === 'ときのそら',
        *run(ctx) { ctx.draw(1); },
      },
    });
    reg.register('NORM_LIM', {
      support: { *run(ctx) { ctx.draw(1); } },
    });
    const e = makeEngine({ reg, firstPlayer: 0 });
    setupQuickPlaying(e, { turn: 1, turnPlayer: 0, step: 'main', firstPlayer: 0 });
    const p0 = e.state.players[0];
    p0.oshi.name = 'ときのそら';
    const special = fakeCard({ id: 'SP1', number: 'hEB01-032', name: 'STAR STAR☆T', kind: CardKind.SUPPORT, supportType: 'イベント', limited: true, bloomLevel: null });
    const normal = fakeCard({ id: 'NL1', number: 'NORM_LIM', name: '普通LIMITED', kind: CardKind.SUPPORT, supportType: 'イベント', limited: true, bloomLevel: null });
    p0.hand = [special, normal];
    const acts = e._mainActions();
    assert(acts.some((a) => a.kind === 'support' && a.handIndex === 0), 'allowFirstTurn=true の LIMITED は先攻1Tで使用可');
    assert(!acts.some((a) => a.kind === 'support' && a.handIndex === 1), '通常 LIMITED は先攻1Tで使用不可');
  });

  // 28. ctx.playJanken (hSD20-013 / hBP03-071 互換 / 引き分け再試行上限)
  test('28. ctx.playJanken (決定RNG / 対話モード / 引き分け再試行上限)', () => {
    const e1 = makeEngine({ seed: 12345 });
    const e2 = makeEngine({ seed: 12345 });
    const r1 = driveGen(new EffectContext(e1, 0).playJanken());
    const r2 = driveGen(new EffectContext(e2, 0).playJanken());
    assert(r1 === 'win' || r1 === 'lose', '決定RNGモードは勝敗を返す');
    assertEq(r1, r2, '同一シードで再現性がある');

    // 対話モード: あいこ(0,0) → 勝ち(0,1)
    const eInt = makeEngine();
    const resInt = driveGen(new EffectContext(eInt, 0).playJanken({ interactive: true }), [0, 0, 0, 1]);
    assertEq(resInt, 'win', '対話モードであいこ後グーvsチョキ=win');

    // 引き分け再試行上限ガード (14.1)
    const eTie = makeEngine();
    eTie.rng = () => 0; // 常にグー vs グー
    const resTie = driveGen(new EffectContext(eTie, 0).playJanken({ maxRounds: 5 }));
    assertEq(resTie, 'draw', '上限到達で draw を返して停止');
  });

  // 29. text-compiler.js 軽微取りこぼし修正検証
  test('29. text-compiler.js (#タグを持つ2ndホロメン / レベル〈名〉 / ［］ / #タグを持つ[AかB] / 公開し省略)', () => {
    const meta = parseCardFilterMeta('#Adventを持つ[Debutホロメンか1stホロメン]');
    assert(!!meta && typeof meta.filter === 'function', '#Adventを持つ[Debutホロメンか1stホロメン] が解析できる');
    assert(meta.filter(fakeCard({ tags: ['Advent'], bloomLevel: '1st' })), '1st Advent に一致');
    assert(!meta.filter(fakeCard({ tags: ['Advent'], bloomLevel: '2nd' })), '2nd Advent は不一致');

    const c1 = compileCard({
      number: 'T-TC1',
      kind: 'holomen',
      keywords: [{ subtype: 'コラボエフェクト', name: '探す', text: '自分のデッキから、［1st〈獅白ぼたん〉と〈アケコン〉］1枚ずつを公開し、手札に加える。そしてデッキをシャッフルする。' }],
      arts: [{ name: '技', text: '自分のステージに#歌を持つ2ndホロメンがいるなら、相手のホロメン1人に特殊ダメージ20を与える。' }],
    });
    assert(!!c1?.collabEffect, '全角［］＋1st〈名前〉がコンパイルできる');
    assert(!!c1?.arts?.['技'], '#歌を持つ2ndホロメンがいるなら がコンパイルできる');

    const c2 = compileCard({
      number: 'T-TC2',
      kind: 'holomen',
      keywords: [{ subtype: 'ブルームエフェクト', name: '見る', text: '自分のデッキの上から3枚を見る。その中から、サポート1枚を手札に加える。そして残ったカードを好きな順でデッキの下に戻す。' }],
    });
    assert(!!c2?.bloomEffect, '公開し、省略形の lookTop pickFromLooked がコンパイルできる');
  });

  return { results, failed, metrics: `Phase 3-C Tests: ${results.length - failed.length}/${results.length} PASSED` };
}
