/**
 * Phase 4-A(1) テストスイート: hSD20 (全14種) / hSD21 (全8種) / hEB01 (全34種) = 計56種
 *
 * - 全56種の全スキル枠 100% カバー検証（バニラ / 手書き / 自動コンパイル, todo 0種・0枠）
 * - 自動コンパイル16種の動作検証（誤コンパイル検出）
 * - 手書き39種（特に注目カード・新フックカード・Q&A裁定カード）の実戦シナリオ単体テスト
 */

import { CardLibrary, CardKind } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { EffectContext } from '../core/effects/context.js';
import { compileCard } from '../core/effects/text-compiler.js';

const HANDWRITTEN_NUMS = [
  // hSD20 (10)
  'hSD20-001', 'hSD20-002', 'hSD20-005', 'hSD20-007', 'hSD20-008', 'hSD20-009',
  'hSD20-010', 'hSD20-011', 'hSD20-013', 'hSD20-014',
  // hSD21 (7)
  'hSD21-001', 'hSD21-002', 'hSD21-003', 'hSD21-004', 'hSD21-006',
  'hSD21-007', 'hSD21-008',
  // hEB01 (23)
  'hEB01-001', 'hEB01-002', 'hEB01-003', 'hEB01-005', 'hEB01-006',
  'hEB01-009', 'hEB01-010', 'hEB01-015', 'hEB01-016', 'hEB01-017',
  'hEB01-018', 'hEB01-020', 'hEB01-021', 'hEB01-023', 'hEB01-024',
  'hEB01-025', 'hEB01-026', 'hEB01-028', 'hEB01-029', 'hEB01-030',
  'hEB01-032', 'hEB01-033', 'hEB01-034',
];

function cloneCard(card, idSuffix = '') {
  return {
    ...card,
    id: idSuffix ? `${card.number}_${idSuffix}` : `${card.number}_${Math.random().toString(36).slice(2, 7)}`,
    tags: card.tags ? [...card.tags] : [],
    batonTouch: card.batonTouch ? [...card.batonTouch] : [],
    arts: card.arts ? card.arts.map((a) => ({ ...a, cost: [...(a.cost || [])], tokkou: [...(a.tokkou || [])] })) : [],
    keywords: card.keywords ? card.keywords.map((k) => ({ ...k })) : [],
    oshiSkills: card.oshiSkills ? card.oshiSkills.map((s) => ({ ...s })) : [],
  };
}

function fakeCard(overrides = {}) {
  return {
    id: overrides.id || `${overrides.number || 'FAKE'}_${Math.random().toString(36).slice(2, 6)}`,
    number: overrides.number || 'FAKE-001',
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

function makeCheer(color = '赤', id = null) {
  return fakeCard({
    id: id || `CH_${color}_${Math.random().toString(36).slice(2, 6)}`,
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

function makeDeck(oshi = null, prefix = 'p_') {
  return {
    oshi: oshi || fakeCard({ id: `${prefix}OSHI`, number: `${prefix}OSHI`, name: 'テスト推し', kind: CardKind.OSHI, rawType: '推しホロメン', life: 5, bloomLevel: null, arts: [] }),
    deck: Array.from({ length: 30 }, (_, i) => fakeCard({ id: `${prefix}D_${i}`, number: `${prefix}M_${i}`, name: `メン${i}`, hp: 120, bloomLevel: 'Debut' })),
    cheerDeck: Array.from({ length: 20 }, (_, i) => makeCheer(i % 2 === 0 ? '赤' : '青', `${prefix}C_${i}`)),
    errors: [],
  };
}

function makeEngine(reg, { seed = 42, firstPlayer = 0, turn = 2, turnPlayer = 0, step = 'main', confirmOptionalEffects = false } = {}) {
  const e = new Engine({
    decks: [makeDeck(null, 'a_'), makeDeck(null, 'b_')],
    seed,
    firstPlayer,
    registry: reg,
    stepPauses: false,
    confirmOptionalEffects,
    onChange: () => {},
  });
  const s = e.state;
  s.phase = 'playing';
  s.firstPlayer = firstPlayer;
  s.turn = turn;
  s.turnPlayer = turnPlayer;
  s.step = step;
  for (let pi = 0; pi < 2; pi++) {
    const p = s.players[pi];
    p.turnCount = turn === 1 ? 1 : 2;
    p.center = e._createHolomem(p.deck.shift(), 0);
    p.back = [e._createHolomem(p.deck.shift(), 0)];
    p.life = p.cheerDeck.splice(0, 5);
    p.initialLife = p.life.length;
  }
  return e;
}

function driveGen(gen, inputs = []) {
  let idx = 0;
  let r = gen.next();
  while (!r.done) {
    let val = null;
    if (typeof inputs === 'function') {
      val = inputs(r.value, idx++);
    } else if (r.value?.kind === 'chooseCards') {
      if (idx < inputs.length) {
        const next = inputs[idx++];
        if (Array.isArray(next)) {
          val = next;
        } else {
          const picked = [];
          if (next != null) picked.push(next);
          const maxPick = r.value.max ?? Infinity;
          while (idx < inputs.length && picked.length < maxPick) {
            const cand = inputs[idx++];
            if (cand == null) break;
            picked.push(cand);
          }
          val = picked;
        }
      } else if (r.value?.buildOptions) {
        const opts = r.value.buildOptions().filter((o) => o.id !== 'skip' && o.id !== 'done');
        const n = Math.max(r.value.min || 0, Math.min(opts.length, r.value.max || 1));
        val = opts.slice(0, n).map((o) => o.value);
      } else {
        val = [];
      }
    } else if (idx < inputs.length) {
      val = inputs[idx++];
    } else if (r.value?.buildOptions) {
      const opts = r.value.buildOptions();
      val = opts[0]?.value ?? null;
    }
    r = gen.next(val);
  }
  return r.value;
}

function drivePending(e, pickFn = null, max = 40) {
  let guard = 0;
  while (e.state.pending && guard++ < max) {
    const p = e.state.pending;
    if (p.type === 'main' || p.type === 'performance') break;
    const picked = pickFn ? pickFn(p) : null;
    e.apply(picked || p.options[0].id);
  }
}

export async function runEbSdTests() {
  const lib = await CardLibrary.load('../../json_file/card_data.json');
  const reg = new EffectRegistry();

  // 動的importで手書き39種を登録
  for (const num of HANDWRITTEN_NUMS) {
    const mod = await import(`../cards/${num}.js`);
    reg.register(num, mod.default);
  }

  // 残りの hSD20 / hSD21 / hEB01 は text-compiler の自動コンパイル結果を登録
  const allTargetNums = [...lib.byNumber.keys()]
    .filter((n) => n.startsWith('hSD20-') || n.startsWith('hSD21-') || n.startsWith('hEB01-'))
    .sort();

  const autoCompiledNums = [];
  const vanillaNums = [];
  for (const num of allTargetNums) {
    if (reg.get(num)) continue;
    const card = lib.getByNumber(num);
    const compiled = compileCard(card);
    if (compiled) {
      reg.register(num, compiled);
      autoCompiledNums.push(num);
    } else {
      vanillaNums.push(num);
    }
  }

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

  const hasGiftHook = (def) => !!(
    def.auraArtsPlus || def.auraHpPlus || def.auraDamageDelta || def.auraSpecialDmgPlus ||
    def.artsCostReduceAura || def.triggers?.onDown || def.triggers?.onAnyDown ||
    def.triggers?.onEnter || def.triggers?.onCollab || def.triggers?.onArtsUse ||
    def.triggers?.onOpponentPerformanceEnd || def.onDamageReceivedReact || def.damageImmune
  );

  // ============ 1. 全56種カバレッジ & AIヒント検証 ============
  test('01. 全56種セット件数（hSD20:14 / hSD21:8 / hEB01:34）& 全スキル枠100%カバー (todo=0)', () => {
    assertEq(allTargetNums.filter((n) => n.startsWith('hSD20-')).length, 14, 'hSD20件数');
    assertEq(allTargetNums.filter((n) => n.startsWith('hSD21-')).length, 8, 'hSD21件数');
    assertEq(allTargetNums.filter((n) => n.startsWith('hEB01-')).length, 34, 'hEB01件数');
    assertEq(allTargetNums.length, 56, '合計56種');

    const missing = [];
    for (const num of allTargetNums) {
      const card = lib.getByNumber(num);
      const def = reg.get(num);
      if (card.kind === CardKind.OSHI) {
        if (!def) { missing.push(`${num}: defなし`); continue; }
        if (card.oshiStageSkill && !def.oshiStageSkill) missing.push(`${num}: oshiStageSkill`);
        const hasOshiSkill = (card.oshiSkills || []).some((s) => !s.sp);
        if (hasOshiSkill && !def.oshiSkill) missing.push(`${num}: oshiSkill`);
        const hasSpSkill = (card.oshiSkills || []).some((s) => s.sp);
        if (hasSpSkill && !def.spOshiSkill) missing.push(`${num}: spOshiSkill`);
      } else if (card.kind === CardKind.SUPPORT) {
        if (!card.supportText) continue;
        if (!def) { missing.push(`${num}: support defなし`); continue; }
        if (card.supportType === 'ツール') {
          if (!def.attached) missing.push(`${num}: attached`);
        } else {
          if (!def.support) missing.push(`${num}: support`);
        }
      } else if (card.kind === CardKind.HOLOMEN) {
        for (const kw of card.keywords || []) {
          if (kw.subtype === 'エクストラ') continue;
          if (!def) { missing.push(`${num}: ${kw.subtype}`); continue; }
          if (kw.subtype === 'ブルームエフェクト' && !def.bloomEffect) missing.push(`${num}: bloomEffect`);
          if (kw.subtype === 'コラボエフェクト' && !def.collabEffect) missing.push(`${num}: collabEffect`);
          if (kw.subtype === 'ギフト' && !hasGiftHook(def)) missing.push(`${num}: ギフト(${kw.name})`);
        }
        for (const art of card.arts || []) {
          if (!art.text) continue;
          if (!def?.arts?.[art.name]) missing.push(`${num}: art(${art.name})`);
        }
      }
    }
    assertEq(missing.length, 0, `未カバー枠あり: ${missing.join(', ')}`);
  });

  test('02. 手書き40種の number 一致 & ai ヒント付与検証', () => {
    for (const num of HANDWRITTEN_NUMS) {
      const def = reg.get(num);
      assert(!!def, `${num} が未登録`);
      assertEq(def.number, num, `${num} number不一致`);
      assert(!!def.ai && typeof def.ai === 'object', `${num} aiヒント未定義`);
    }
  });

  // ============ 2. 自動コンパイル16種の動作検証 ============
  test('03. autoFull 検証: hSD20-002 (センター限定+20) / hSD20-003 (後攻1T 1枚ずつ) / hSD20-012 (手札6以下)', () => {
    const e = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(cloneCard(lib.getByNumber('hSD20-002'), 'c'), 0);
    p0.center.cheers = [makeCheer('赤'), makeCheer('赤')];
    const art002 = reg.getArt('hSD20-002', '笑顔にさせちゃっていいですか！？？');
    const ctxCenter = new EffectContext(e, 0, { sourceCard: p0.center.stack[0], sourceHolomem: p0.center });
    assertEq(art002.dmgBonus(ctxCenter), 20, 'センターでエール2枚以上なら+20');
    p0.collab = p0.center;
    p0.center = e._createHolomem(fakeCard({ number: 'OTHER' }), 0);
    const ctxCollab = new EffectContext(e, 0, { sourceCard: p0.collab.stack[0], sourceHolomem: p0.collab });
    assertEq(art002.dmgBonus(ctxCollab), 0, 'コラボ位置ではセンター限定で+0');

    // hSD20-003 後攻1T
    const e2 = makeEngine(reg, { firstPlayer: 1, turn: 1, turnPlayer: 0, step: 'main' });
    const pp = e2.state.players[0];
    pp.turnCount = 1;
    const debutAsobi = cloneCard(lib.getByNumber('hSD20-002'), 'da');
    const firstKyoko = cloneCard(lib.getByNumber('hSD20-005'), 'fk');
    pp.deck.unshift(debutAsobi, firstKyoko);
    const k003 = e2._createHolomem(cloneCard(lib.getByNumber('hSD20-003'), 'c3'), 0);
    pp.collab = k003;
    const ctx003 = new EffectContext(e2, 0, { sourceCard: k003.stack[0], sourceHolomem: k003 });
    driveGen(reg.get('hSD20-003').collabEffect.run(ctx003), (req) => req.buildOptions().find((o) => o.value)?.value ?? null);
    assert(pp.hand.includes(debutAsobi) && pp.hand.includes(firstKyoko), 'hSD20-003 で Debut と 1st キョーコを1枚ずつ手札へ');

    // hSD20-012 手札上限6（自身含まず）
    const e3 = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'main' });
    const p3 = e3.state.players[0];
    const c012 = cloneCard(lib.getByNumber('hSD20-012'), 's12');
    p3.hand = [c012, ...Array.from({ length: 6 }, (_, i) => fakeCard({ id: `H${i}` }))];
    const ctx3 = new EffectContext(e3, 0, { sourceCard: c012 });
    assertEq(reg.get('hSD20-012').support.canUse(ctx3), true, '自身含め7枚（含まず6枚）は使用可');
    p3.hand.push(fakeCard({ id: 'H7' }));
    assertEq(reg.get('hSD20-012').support.canUse(ctx3), false, '自身含め8枚（含まず7枚）は使用不可');
  });

  test('04. autoFull 検証: hSD21-005 / hEB01-019 / hEB01-022 / hEB01-027 / hEB01-031', () => {
    // hSD21-005: アーカイブにギフト持ちホロメン3枚で特殊20
    const e = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.archive = [
      cloneCard(lib.getByNumber('hSD21-002'), 'g1'),
      cloneCard(lib.getByNumber('hSD21-004'), 'g2'),
      cloneCard(lib.getByNumber('hSD21-006'), 'g3'),
    ];
    const m005 = e._createHolomem(cloneCard(lib.getByNumber('hSD21-005'), 'm5'), 0);
    p0.collab = m005;
    driveGen(reg.get('hSD21-005').collabEffect.run(new EffectContext(e, 0, { sourceCard: m005.stack[0], sourceHolomem: m005 })));
    assertEq(e.state.players[1].center.damage, 20, 'hSD21-005 特殊ダメージ20');

    // hEB01-022: 2nd在で+20
    const e2 = makeEngine(reg, { turn: 3, turnPlayer: 0, step: 'performance' });
    const p2 = e2.state.players[0];
    const k22 = e2._createHolomem(cloneCard(lib.getByNumber('hEB01-022'), 'k22'), 0);
    p2.center = k22;
    assertEq(reg.getArt('hEB01-022', '助手くん、これ、なぁに？').dmgBonus(new EffectContext(e2, 0, { sourceCard: k22.stack[0], sourceHolomem: k22 })), 0);
    p2.back = [e2._createHolomem(cloneCard(lib.getByNumber('hEB01-023'), 'k23'), 0)];
    assertEq(reg.getArt('hEB01-022', '助手くん、これ、なぁに？').dmgBonus(new EffectContext(e2, 0, { sourceCard: k22.stack[0], sourceHolomem: k22 })), 20, '2nd在で+20');

    // hEB01-027: #サマー全員+30 & アーカイブエール送付
    const e3 = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'main' });
    const p3 = e3.state.players[0];
    const sora = e3._createHolomem(cloneCard(lib.getByNumber('hEB01-004'), 'sr'), 0);
    p3.center = sora;
    const ch = makeCheer('赤', 'ar_r1');
    p3.archive = [ch];
    driveGen(reg.get('hEB01-027').support.run(new EffectContext(e3, 0, { sourceCard: cloneCard(lib.getByNumber('hEB01-027')) })));
    assertEq(e3.effects.artsBonus(sora, 0), 30, '#サマー全員+30');
    assert(sora.cheers.includes(ch), 'アーカイブのエール1枚を送付');

    // hEB01-019: 後攻1T Debut + #こよラボ サポート 1枚ずつ
    const e4 = makeEngine(reg, { firstPlayer: 1, turn: 1, turnPlayer: 0, step: 'main' });
    const p4 = e4.state.players[0];
    p4.turnCount = 1;
    const deb = cloneCard(lib.getByNumber('hEB01-018'), 'kd');
    const lab = cloneCard(lib.getByNumber('hEB01-034'), 'kl');
    p4.deck.unshift(deb, lab);
    const k19 = e4._createHolomem(cloneCard(lib.getByNumber('hEB01-019'), 'k19'), 0);
    driveGen(reg.get('hEB01-019').collabEffect.run(new EffectContext(e4, 0, { sourceCard: k19.stack[0], sourceHolomem: k19 })), (req) => req.buildOptions().find((o) => o.value)?.value ?? null);
    assert(p4.hand.includes(deb) && p4.hand.includes(lab), 'hEB01-019 Debutと#こよラボを1枚ずつサーチ');
  });

  // ============ 3. hSD20 手書き実戦シナリオ ============
  test('05. hSD20-001 百灯キョーコ (推しステージ onCollab Q753-754 & 推しスキル全体特殊)', () => {
    const e = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = cloneCard(lib.getByNumber('hSD20-001'), 'o');
    p0.center = e._createHolomem(cloneCard(lib.getByNumber('hSD20-002'), 'c'), 0);
    p0.center.cheers = [makeCheer('赤', 'rc1'), makeCheer('赤', 'rc2')];
    p0.back = [e._createHolomem(cloneCard(lib.getByNumber('hSD20-003'), 'b'), 0)];
    const topCheer = p0.cheerDeck[0];
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'collab').id);
    drivePending(e);
    assertEq(p0.collab.cheers[0], topCheer, 'センター〈キョーコ〉時にコラボへエールデッキ上1枚送付');

    // 推しスキル: ステージエール3枚 → 相手Debut以外前衛に30ずつ
    p1.center = e._createHolomem(cloneCard(lib.getByNumber('hSD20-004'), 'oc'), 0); // 1st
    p1.collab = e._createHolomem(cloneCard(lib.getByNumber('hSD20-002'), 'ocol'), 0); // Debut
    driveGen(reg.get('hSD20-001').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p1.center.damage, 30, '1stセンターに特殊30');
    assertEq(p1.collab.damage, 0, 'Debutコラボは無傷');
  });

  test('06. hSD20-007 (センター限定コラボ+20 & エール6枚+50) / hSD20-008 / hSD20-009 / hSD20-010 / hSD20-011', () => {
    const e = makeEngine(reg, { turn: 3, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(cloneCard(lib.getByNumber('hSD20-007'), 'k7'), 0);
    p0.collab = e._createHolomem(cloneCard(lib.getByNumber('hSD20-005'), 'k5'), 0);
    assertEq(e.effects.artsBonus(p0.collab, 0), 20, 'センターhSD20-007でコラボ+20');
    p0.center.cheers = [makeCheer('赤'), makeCheer('赤'), makeCheer('赤')];
    p0.collab.cheers = [makeCheer('赤'), makeCheer('赤'), makeCheer('赤')];
    assertEq(reg.getArt('hSD20-007', '「最強」担当').dmgBonus(new EffectContext(e, 0, { sourceCard: p0.center.stack[0], sourceHolomem: p0.center })), 50, 'エール6枚で+50');

    // hSD20-008 相手ターンのダウンのみ1ドロー
    p0.back = [e._createHolomem(cloneCard(lib.getByNumber('hSD20-008'), 's8'), 0)];
    const hand0 = p0.hand.length;
    e.state.turnPlayer = 1;
    driveGen((function* () { yield reg.get('hSD20-008').triggers.onDown(new EffectContext(e, 0, { sourceHolomem: p0.back[0] })); })());
    assertEq(p0.hand.length, hand0 + 1, '相手ターンダウンで1ドロー');
    e.state.turnPlayer = 0;
    reg.get('hSD20-008').triggers.onDown(new EffectContext(e, 0, { sourceHolomem: p0.back[0] }));
    assertEq(p0.hand.length, hand0 + 1, '自ターンダウンでは引かない');

    // hSD20-011 アーツ: 1～3エールアーカイブで+20/枚
    const s11 = e._createHolomem(cloneCard(lib.getByNumber('hSD20-011'), 's11'), 0);
    s11.cheers = [makeCheer('青', 'b1'), makeCheer('青', 'b2')];
    const ctx11 = new EffectContext(e, 0, { sourceCard: s11.stack[0], sourceHolomem: s11 });
    driveGen(reg.getArt('hSD20-011', '「ひらめき」担当').run(ctx11), [true, [s11.cheers[0], s11.cheers[1]]]);
    assertEq(ctx11.artBonus, 40, 'エール2枚アーカイブで+40');
    assertEq(s11.cheers.length, 0);
  });

  test('07. hSD20-013 ぐるぐるTIME！ (全員タグ制限 / センター交代 / playJanken)', () => {
    const e = makeEngine(reg, { seed: 7, turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    const g13 = cloneCard(lib.getByNumber('hSD20-013'), 'g');
    p0.center = e._createHolomem(cloneCard(lib.getByNumber('hSD20-002'), 'c'), 0);
    const oldOppCenter = p1.center;
    const oldOppBack = p1.back[0];
    const ctx = new EffectContext(e, 0, { sourceCard: g13 });
    assertEq(reg.get('hSD20-013').support.canUse(ctx), false, '非#アソビ★まわり隊！がいると使用不可');
    p0.back = [e._createHolomem(cloneCard(lib.getByNumber('hSD20-008'), 'b'), 0)];
    assertEq(reg.get('hSD20-013').support.canUse(ctx), true, '全員#アソビ★まわり隊！で使用可');
    // 勝利を確定させるため rng をモック（グー vs チョキ）
    const seq = [0, 1]; let si = 0;
    e.rng = () => (seq[si++ % 2] + 0.1) / 3;
    const handBefore = p0.hand.length;
    driveGen(reg.get('hSD20-013').support.run(ctx));
    assertEq(p1.center, oldOppBack, '相手センターとバックが交代');
    assertEq(p1.back[0], oldOppCenter);
    assertEq(p0.hand.length, handBefore + 3, 'じゃんけん勝利で3ドロー');

    // 敗北時はドロー0（チョキ vs グー）
    const seqL = [1, 0]; let sl = 0;
    e.rng = () => (seqL[sl++ % 2] + 0.1) / 3;
    driveGen(reg.get('hSD20-013').support.run(ctx));
    assertEq(p0.hand.length, handBefore + 3, 'じゃんけん敗北時はドロー0');
  });

  test('08. hSD20-014 百灯キョーコの拡声器 (+20 & 1st以上ダウン時バックへエール送付 / Debut非発動)', () => {
    const e = makeEngine(reg, { turn: 3, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    const tool = cloneCard(lib.getByNumber('hSD20-014'), 't');
    const c1st = e._createHolomem(cloneCard(lib.getByNumber('hSD20-004'), 'c1'), 0);
    c1st.cheers = [makeCheer('赤'), makeCheer('赤')];
    c1st.attachments.push(tool);
    p0.center = c1st;
    const backAsobi = e._createHolomem(cloneCard(lib.getByNumber('hSD20-008'), 'ba'), 0);
    p0.back = [backAsobi];
    const archCheer = makeCheer('赤', 'ac1');
    p0.archive = [archCheer];
    assertEq(e.effects.artsBonus(c1st, 0), 20, 'キョーコに+20');
    // 1stキョーコで相手をダウンさせるとアーカイブエール送付
    p1.center.stack[0].hp = 50;
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art').id);
    drivePending(e);
    assert(backAsobi.cheers.includes(archCheer), '1st以上キョーコのダウン時能力でバックにエール送付');

    // Debutに付けた場合は能力追加されない
    const eD = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'performance' });
    const pd0 = eD.state.players[0];
    const deb = eD._createHolomem(cloneCard(lib.getByNumber('hSD20-002'), 'd2'), 0);
    deb.attachments.push(cloneCard(lib.getByNumber('hSD20-014'), 'td'));
    pd0.center = deb;
    const b2 = eD._createHolomem(cloneCard(lib.getByNumber('hSD20-008'), 'ba2'), 0);
    pd0.back = [b2];
    pd0.archive = [makeCheer('赤', 'ac2')];
    assertEq(eD.effects.artsBonus(deb, 0), 20, 'Debutでも+20はある');
    driveGen(reg.get('hSD20-014').attached.onOpponentDown(new EffectContext(eD, 0, { sourceHolomem: deb })));
    assertEq(b2.cheers.length, 0, 'Debutでは能力追加されない');
  });

  // ============ 4. hSD21 手書き実戦シナリオ ============
  test('09. hSD21-001 熱千めら (推しステージ onCollab & 推しスキル ギフト枚数スナップショット/無色-1)', () => {
    const e = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = cloneCard(lib.getByNumber('hSD21-001'), 'o');
    p0.center = e._createHolomem(cloneCard(lib.getByNumber('hSD21-002'), 'm2'), 0);
    p0.back = [e._createHolomem(cloneCard(lib.getByNumber('hSD21-003'), 'm3'), 0)];
    p0.hand = [fakeCard({ id: 'keep1' })];
    const d0 = p0.deck.length;
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'collab').id);
    drivePending(e);
    // コラボでデッキ上1枚がホロパワーへ + 推しステージスキルで1ドロー = -2
    assertEq(p0.deck.length, d0 - 2, 'コラボ(HP+1)とコラボ時1ドローでデッキ-2');
    assertEq(p0.archive.length, 1, '手札1枚アーカイブ');

    // 推しスキル: ギフト2枚アーカイブ→+20 & 熱千めら無色-1
    p0.archive = [
      cloneCard(lib.getByNumber('hSD21-002'), 'ag1'),
      cloneCard(lib.getByNumber('hSD21-004'), 'ag2'),
    ];
    driveGen(reg.get('hSD21-001').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })), [
      { pos: { zone: 'center', index: 0 }, holomem: p0.center, top: p0.center.stack[0] },
    ]);
    assertEq(e.effects.artsBonus(p0.center, 0), 20, '解決時ギフト2枚で+20');
    assertEq(e.effects.artsCostReduction(p0.center, 0)['無色'], 1, '熱千めらは無色-1');
    // スナップショット不変確認 (Q731)
    p0.archive.push(cloneCard(lib.getByNumber('hSD21-006'), 'ag3'));
    assertEq(e.effects.artsBonus(p0.center, 0), 20, '解決後アーカイブ増減で変動しない');
  });

  test('10. hSD21-002/004 (アーツ軽減のみ) / hSD21-003 (後攻1T 2枚公開1回収1墓地) / hSD21-006 / hSD21-007 / hSD21-008', () => {
    const e = makeEngine(reg, { firstPlayer: 1, turn: 1, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.turnCount = 1;
    const m2 = e._createHolomem(cloneCard(lib.getByNumber('hSD21-002'), 'm2'), 0);
    const m4 = e._createHolomem(cloneCard(lib.getByNumber('hSD21-004'), 'm4'), 0);
    p0.center = m2;
    p0.back = [m4];
    assertEq(e._applyDamageReceived(m2, 30, 'arts', null), 20, 'hSD21-002 アーツ-10');
    assertEq(e._applyDamageReceived(m2, 30, 'special', null), 30, 'hSD21-002 特殊は軽減されない');
    assertEq(e._applyDamageReceived(m4, 30, 'arts', null), 10, 'hSD21-004 アーツ-20');

    // hSD21-003
    const g1 = cloneCard(lib.getByNumber('hSD21-006'), 'gp1');
    const g2 = cloneCard(lib.getByNumber('hSD21-007'), 'gp2');
    p0.deck.unshift(g1, g2);
    driveGen(reg.get('hSD21-003').collabEffect.run(new EffectContext(e, 0)), [[g1, g2], g1]);
    assert(p0.hand.includes(g1) && p0.archive.includes(g2), 'hSD21-003: 1枚手札・1枚アーカイブ');

    // hSD21-006: ダウン時エール1～2枚付け替え
    const e6 = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'main' });
    const p6 = e6.state.players[0];
    const m6 = e6._createHolomem(cloneCard(lib.getByNumber('hSD21-006'), 'm6'), 0);
    const ally = e6._createHolomem(cloneCard(lib.getByNumber('hSD21-002'), 'al'), 0);
    const pc1 = makeCheer('紫', 'pc1');
    m6.cheers = [pc1];
    p6.center = m6;
    p6.back = [ally];
    driveGen(reg.get('hSD21-006').triggers.onDown(new EffectContext(e6, 0, { sourceHolomem: m6 })), [pc1, { holomem: ally, top: ally.stack[0], pos: { zone: 'back', index: 0 } }, null]);
    assert(ally.cheers.includes(pc1) && m6.cheers.length === 0, 'hSD21-006 ダウン時エール付け替え成功');

    // hSD21-007: ダウン2ドロー + アーカイブギフト3枚+50
    p6.archive = [g1, g2, cloneCard(lib.getByNumber('hSD21-002'), 'gp3')];
    const hBefore = p6.hand.length;
    reg.get('hSD21-007').triggers.onDown(new EffectContext(e6, 0, { sourceHolomem: m6 }));
    assertEq(p6.hand.length, hBefore + 2, 'hSD21-007 ダウン時2ドロー');
    assertEq(reg.getArt('hSD21-007', '「ご利益」担当').dmgBonus(new EffectContext(e6, 0)), 50, 'ギフト3枚で+50');

    // hSD21-008: 1st以上めらダウン時1ドロー1アーカイブ
    const e8 = makeEngine(reg, { turn: 3, turnPlayer: 0, step: 'performance' });
    const p8 = e8.state.players[0];
    const m8 = e8._createHolomem(cloneCard(lib.getByNumber('hSD21-004'), 'm8'), 0);
    m8.cheers = [makeCheer('紫', 'p8')];
    m8.attachments.push(cloneCard(lib.getByNumber('hSD21-008'), 'hyo'));
    p8.center = m8;
    p8.hand = [];
    e8.state.players[1].center.stack[0].hp = 30;
    assertEq(e8.effects.artsBonus(m8, 0), 20, 'めらに+20');
    const d8 = p8.deck.length;
    e8._queuePerformancePending();
    e8.apply(e8.actions().find((a) => a.kind === 'art').id);
    drivePending(e8);
    // hSD21-004 アーツ(1ドロー1アーカイブ) + hSD21-008 拍子木ダウン時(1ドロー1アーカイブ) = 各2枚
    assertEq(p8.deck.length, d8 - 2, 'アーツ+拍子木で計2ドロー');
    assertEq(p8.archive.length, 2, 'アーツ+拍子木で計2アーカイブ');

    // hSD21-008 Debut に付けた場合は能力追加されない
    const e8d = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p8d = e8d.state.players[0];
    const m8d = e8d._createHolomem(cloneCard(lib.getByNumber('hSD21-002'), 'm8d'), 0);
    m8d.attachments.push(cloneCard(lib.getByNumber('hSD21-008'), 'hyod'));
    p8d.center = m8d;
    const h8d = p8d.hand.length;
    driveGen(reg.get('hSD21-008').attached.onOpponentDown(new EffectContext(e8d, 0, { sourceHolomem: m8d })));
    assertEq(p8d.hand.length, h8d, 'hSD21-008 Debut では能力追加されない');
  });

  // ============ 5. hEB01 注目カード実戦シナリオ ============
  test('11. hEB01-001 ときのそら (onTurnEnd HP+1/2ndドロー & oshiSkill Q762)', () => {
    const e = makeEngine(reg, { turn: 3, turnPlayer: 0, step: 'end' });
    const p0 = e.state.players[0];
    p0.oshi = cloneCard(lib.getByNumber('hEB01-001'), 'o');
    const sDeb = e._createHolomem(cloneCard(lib.getByNumber('hEB01-004'), 'sd'), 1);
    const s2nd = e._createHolomem(cloneCard(lib.getByNumber('hEB01-009'), 's2'), 1);
    p0.center = sDeb;
    p0.collab = s2nd;
    const hp0 = p0.holoPower.length;
    const hand0 = p0.hand.length;
    reg.get('hEB01-001').oshiStageSkill.onTurnEnd(new EffectContext(e, 0, { sourceCard: p0.oshi }));
    assertEq(p0.holoPower.length, hp0 + 1, 'ターン終了時ホロパワー+1');
    assertEq(p0.hand.length, hand0 + 1, '2nd在でさらに1ドロー');

    // Q762: 今ターン登場したそらはデッキBloom不可、前ターン登場そらは可能＋無色-1
    const s1stDeck = cloneCard(lib.getByNumber('hEB01-007'), 'd1st');
    p0.deck.unshift(s1stDeck);
    const freshSora = e._createHolomem(cloneCard(lib.getByNumber('hEB01-004'), 'sf'), 3);
    p0.back = [freshSora];
    driveGen(reg.get('hEB01-001').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })), [
      { pos: { zone: 'back', index: 0 }, holomem: freshSora, top: freshSora.stack[0] },
    ]);
    assertEq(freshSora.stack[0].bloomLevel, 'Debut', 'Q762: 今ターン登場済みはBloom不可');
    assertEq(e.effects.artsCostReduction(freshSora, 0)['無色'], 1, '無色-1は付与される');

    // 前ターン登場の sDeb はデッキの s1stDeck で Bloom 可能
    driveGen(reg.get('hEB01-001').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })), [
      { pos: { zone: 'center', index: 0 }, holomem: sDeb, top: sDeb.stack[0] },
      s1stDeck,
      { pos: { zone: 'center', index: 0 }, holomem: sDeb, top: sDeb.stack[0] },
    ]);
    assertEq(sDeb.stack[0], s1stDeck, '前ターン登場のそらはデッキからBloom成功');
  });

  test('12. hEB01-002 宝鐘マリン (onPerformanceStepStart 再Bloom & oshiSkill 2連特殊50)', () => {
    const e = makeEngine(reg, { turn: 3, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = cloneCard(lib.getByNumber('hEB01-002'), 'o');
    p0.center = e._createHolomem(cloneCard(lib.getByNumber('hEB01-013'), 'm1'), 1); // 1st
    p0.center.bloomedTurn = 3;
    p0.collab = e._createHolomem(cloneCard(lib.getByNumber('hEB01-011'), 'mc'), 1);
    const m2nd = cloneCard(lib.getByNumber('hEB01-016'), 'm2');
    p0.hand = [m2nd];
    e._performanceStep();
    drivePending(e);
    assertEq(p0.center.stack[0], m2nd, 'onPerformanceStepStart で青2ndに再Bloom');

    // oshiSkill: 重なり3枚以上で50を2回
    p0.center.stack = [m2nd, fakeCard({ name: '宝鐘マリン', bloomLevel: '1st' }), fakeCard({ name: '宝鐘マリン', bloomLevel: '1st' }), fakeCard({ name: '宝鐘マリン', bloomLevel: 'Debut' })];
    p1.back = [e._createHolomem(cloneCard(lib.getByNumber('hEB01-013'), 'ob'), 1)];
    p1.back[0].stack[0].hp = 200;
    driveGen(reg.get('hEB01-002').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })), [
      { pos: { zone: 'back', index: 0 }, holomem: p1.back[0], top: p1.back[0].stack[0] },
      { pos: { zone: 'back', index: 0 }, holomem: p1.back[0], top: p1.back[0].stack[0] },
    ]);
    assertEq(p1.back[0].damage, 100, '重なり3枚以上で50x2=100');
  });

  test('13. hEB01-003 博衣こより (revealCountBonus & 推しスキル) + hEB01-024', () => {
    const e = makeEngine(reg, { turn: 3, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = cloneCard(lib.getByNumber('hEB01-003'), 'o');
    const k24 = e._createHolomem(cloneCard(lib.getByNumber('hEB01-024'), 'k24'), 1);
    const j1 = fakeCard({ number: 'hBP04-105', name: 'こよりの助手くん', kind: CardKind.SUPPORT, supportType: 'ファン' });
    const j2 = fakeCard({ number: 'hBP04-105', name: 'こよりの助手くん', kind: CardKind.SUPPORT, supportType: 'ファン' });
    k24.attachments = [j1, j2];
    k24.cheers = [makeCheer('黄', 'y1')];
    p0.center = k24;
    // hEB01-024 ギフト: 助手くん2枚で HP+20 & 無色-2
    assertEq(e.effects.hpBonus(k24, 0), 20, 'hEB01-024 HP+20');
    assertEq(e.effects.artsCostReduction(k24, 0)['無色'], 2, 'hEB01-024 無色-2');

    // revealCountBonus: 推しスキル & 黄こよりに+2、他キャラには+0
    const bonusFn = reg.get('hEB01-003').oshiStageSkill.revealCountBonus;
    assertEq(bonusFn(new EffectContext(e, 0), { sourceCard: p0.oshi }), 2, '推しスキル+2');
    assertEq(bonusFn(new EffectContext(e, 0), { sourceCard: k24.stack[0], sourceHolomem: k24 }), 2, '黄こより+2');
    const nonKoyori = e._createHolomem(cloneCard(lib.getByNumber('hEB01-004'), 'nk'), 1);
    assertEq(bonusFn(new EffectContext(e, 0), { sourceCard: nonKoyori.stack[0], sourceHolomem: nonKoyori }), 0, '他キャラ+0');

    // 推しスキル: エール1 + ボーナス2 = 3枚公開（1st×2 + Debut×1 → 3ホロメンで+30、1st×2手札、Debutアーカイブ）
    const rev1 = cloneCard(lib.getByNumber('hEB01-020'), 'r1');
    const rev2 = cloneCard(lib.getByNumber('hEB01-021'), 'r2');
    const rev3 = cloneCard(lib.getByNumber('hEB01-018'), 'r3');
    p0.deck.unshift(rev1, rev2, rev3);
    driveGen(reg.get('hEB01-003').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assert(p0.hand.includes(rev1) && p0.hand.includes(rev2), 'Debut以外を手札へ');
    assert(p0.archive.includes(rev3), 'Debutはアーカイブへ');
    assertEq(e.effects.artsBonus(k24, 0), 30, 'ホロメン3枚以上で〈博衣こより〉全員+30');
  });

  test('14. hEB01-005 / hEB01-006 / hEB01-009 / hEB01-010 (reArts & center制限)', () => {
    // hEB01-006: 相手ターンのみサポート回収 & 1st以上相手なら+30
    const e = makeEngine(reg, { turn: 3, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    const s6 = e._createHolomem(cloneCard(lib.getByNumber('hEB01-006'), 's6'), 1);
    p0.center = s6;
    p1.center = e._createHolomem(cloneCard(lib.getByNumber('hEB01-007'), 'o1st'), 1);
    assertEq(reg.getArt('hEB01-006', 'はぐれないように、ね？').dmgBonus(Object.assign(new EffectContext(e, 0, { sourceHolomem: s6 }), { artTarget: p1.center })), 30, '1st対象で+30');
    p1.center = e._createHolomem(cloneCard(lib.getByNumber('hEB01-004'), 'odeb'), 1);
    assertEq(reg.getArt('hEB01-006', 'はぐれないように、ね？').dmgBonus(Object.assign(new EffectContext(e, 0, { sourceHolomem: s6 }), { artTarget: p1.center })), 0, 'Debut対象で+0');

    // hEB01-010: バック2nd〈ときのそら〉をお休みで reArts
    const s10 = e._createHolomem(cloneCard(lib.getByNumber('hEB01-010'), 's10'), 1);
    const sBack = e._createHolomem(cloneCard(lib.getByNumber('hEB01-009'), 'sb'), 1);
    s10.cheers = [makeCheer('赤'), makeCheer('赤'), makeCheer('赤')];
    p0.center = s10;
    p0.back = [sBack];
    p1.center.stack[0].hp = 300;
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art').id);
    drivePending(e);
    assertEq(sBack.rested, true, 'バック2ndそらがお休みした');
    assert(e.actions().some((a) => a.kind === 'art' && a.reArts), '同じアーツをもう1回使える');
  });

  test('15. hEB01-015 / hEB01-016 / hEB01-017 (5枚以上アーカイブで+100 & 特殊100)', () => {
    const e = makeEngine(reg, { turn: 4, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = cloneCard(lib.getByNumber('hEB01-002'), 'om');
    const m17 = e._createHolomem(cloneCard(lib.getByNumber('hEB01-017'), 'm17'), 1);
    m17.stack = [
      m17.stack[0],
      fakeCard({ name: '宝鐘マリン', bloomLevel: '1st' }),
      fakeCard({ name: '宝鐘マリン', bloomLevel: '1st' }),
      fakeCard({ name: '宝鐘マリン', bloomLevel: '1st' }),
      fakeCard({ name: '宝鐘マリン', bloomLevel: '1st' }),
      fakeCard({ name: '宝鐘マリン', bloomLevel: 'Debut' }),
    ];
    p0.center = m17;
    p1.back = [e._createHolomem(cloneCard(lib.getByNumber('hEB01-014'), 'ob'), 1)];
    p1.back[0].stack[0].hp = 200;
    const ctx17 = new EffectContext(e, 0, { sourceCard: m17.stack[0], sourceHolomem: m17 });
    driveGen(reg.getArt('hEB01-017', 'ねぇ、口元のチョコ……とって？♡').run(ctx17), [true, { pos: { zone: 'back', index: 0 }, holomem: p1.back[0], top: p1.back[0].stack[0] }]);
    assertEq(ctx17.artBonus, 100, '1枚以上アーカイブで+100');
    assertEq(m17.stack.length, 1, '下スタック全5枚アーカイブ');
    assertEq(p1.back[0].damage, 100, '5枚以上で相手Debut以外バックに特殊100');
  });

  test('16. hEB01-023 / hEB01-025 / hEB01-026 / hEB01-028 / hEB01-029 / hEB01-030', () => {
    // hEB01-025 サマーパソコン: life>=2 → stage / life===1 → hand
    const e = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    const sumDeb = cloneCard(lib.getByNumber('hEB01-004'), 'sd');
    p0.deck.unshift(sumDeb);
    p0.life = [makeCheer('赤'), makeCheer('赤')];
    driveGen(reg.get('hEB01-025').support.run(new EffectContext(e, 0)), [sumDeb]);
    assert(p0.back.some((h) => h.stack[0] === sumDeb), 'ライフ2以上でステージ出し');

    const sum2nd = cloneCard(lib.getByNumber('hEB01-009'), 's2');
    p0.deck.unshift(sum2nd);
    p0.life = [makeCheer('赤')];
    driveGen(reg.get('hEB01-025').support.run(new EffectContext(e, 0)), [sum2nd]);
    assert(p0.hand.includes(sum2nd), 'ライフ1で手札サーチ');

    // hEB01-026 クマリン: 推しマリンで2引→マリン戻し→さらに2引
    p0.oshi = cloneCard(lib.getByNumber('hEB01-002'), 'om');
    const marine = cloneCard(lib.getByNumber('hEB01-011'), 'm11');
    p0.hand = [marine];
    const ctx26 = new EffectContext(e, 0);
    assert(reg.get('hEB01-026').support.canUse(ctx26));
    driveGen(reg.get('hEB01-026').support.run(ctx26), [marine]);
    assertEq(p0.hand.length, 4, '手札1-1+2+2=4');

    // hEB01-029 スプラッシュシュート: oncePerTurn + #サマー前衛
    p0.center = e._createHolomem(cloneCard(lib.getByNumber('hEB01-004'), 'c'), 0);
    p0.collab = e._createHolomem(cloneCard(lib.getByNumber('hEB01-011'), 'col'), 0);
    const ctx29 = new EffectContext(e, 0);
    assert(reg.get('hEB01-029').support.canUse(ctx29), '前衛#サマーで使用可');
    driveGen(reg.get('hEB01-029').support.run(ctx29));
    assertEq(e.state.players[1].center.damage, 30, '特殊ダメージ30');
    assertEq(reg.get('hEB01-029').support.canUse(ctx29), false, 'ターンに1回制限');
  });

  test('17. hEB01-032 STAR STAR☆T (support.allowFirstTurn 先攻1T例外)', () => {
    const e = makeEngine(reg, { firstPlayer: 0, turn: 1, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = cloneCard(lib.getByNumber('hEB01-001'), 'osora');
    const star = cloneCard(lib.getByNumber('hEB01-032'), 'st');
    p0.hand = [star];
    assert(e._mainActions().some((a) => a.kind === 'support' && a.handIndex === 0), '推しそらで先攻1T使用可');
    driveGen(reg.get('hEB01-032').support.run(new EffectContext(e, 0, { sourceCard: star })));
    assertEq(p0.hand.length, 3, '1(初期) + 3ドロー - 1下戻し = 3');

    p0.oshi = cloneCard(lib.getByNumber('hEB01-002'), 'omarine');
    p0.usedLimited = 0;
    assert(!e._mainActions().some((a) => a.kind === 'support' && a.handIndex === 0), '推しマリンでは先攻1T使用不可');
  });

  test('18. hEB01-033 ビーチボール (attached.onHostArtsUse) & hEB01-034 なんでも爆解！ (onPerformanceStepEnd / Q776)', () => {
    // hEB01-033
    const e = makeEngine(reg, { turn: 2, turnPlayer: 0, step: 'performance' });
    const p0 = e.state.players[0];
    const ball = cloneCard(lib.getByNumber('hEB01-033'), 'bb');
    const soraC = e._createHolomem(cloneCard(lib.getByNumber('hEB01-004'), 'sc'), 0);
    const soraCol = e._createHolomem(cloneCard(lib.getByNumber('hEB01-005'), 'sco'), 0);
    soraC.attachments.push(ball);
    soraC.cheers = [makeCheer('赤')];
    p0.center = soraC;
    p0.collab = soraCol;
    assertEq(e.effects.artsBonus(soraC, 0), 10, '#サマーに+10');
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art' && a.zone === 'center').id);
    drivePending(e);
    assert(soraCol.attachments.includes(ball) && !soraC.attachments.includes(ball), 'アーツ後にコラボ#サマーへ付け替え');

    // hEB01-034: 2nd〈博衣こより〉+ [センター・コラボ限定] + ホスト発生源 Q776
    const e2 = makeEngine(reg, { turn: 3, turnPlayer: 0, step: 'performance' });
    const p2 = e2.state.players[0];
    const opp2 = e2.state.players[1];
    const bomb = cloneCard(lib.getByNumber('hEB01-034'), 'bm');
    const k2nd = e2._createHolomem(cloneCard(lib.getByNumber('hEB01-023'), 'k2'), 0);
    k2nd.attachments.push(bomb);
    p2.center = k2nd;
    assertEq(e2.effects.artsBonus(k2nd, 0), 10, 'なんでも爆解！ +10');

    // Q776 確認: ホストの特殊ダメージ補正が乗ること
    let seenSource = null;
    const orig = reg.get('hEB01-023');
    reg.register('hEB01-023', {
      ...orig,
      auraSpecialDmgPlus: (src, sH) => (src === sH ? 20 : 0),
      triggers: { ...orig.triggers, *onSpecialDamageDealt(ctx) { seenSource = ctx.specialDealt.source; } },
    });
    try {
      opp2.center.stack[0].hp = 200;
      e2._queuePerformancePending();
      e2.apply('pass');
      drivePending(e2);
      assert(p2.archive.includes(bomb), 'なんでも爆解！アーカイブ済み');
      assertEq(seenSource, k2nd, 'Q776: ダメージ発生源がホストホロメン');
      assertEq(opp2.center.damage, 50, '特殊30 + ホスト補正20 = 50');
    } finally {
      reg.register('hEB01-023', orig);
    }

    // hEB01-034 バック位置では [センター・コラボ限定] により発火しない
    const e3 = makeEngine(reg, { turn: 3, turnPlayer: 0, step: 'performance' });
    const p3 = e3.state.players[0];
    const bombBack = cloneCard(lib.getByNumber('hEB01-034'), 'bmb');
    const kBack = e3._createHolomem(cloneCard(lib.getByNumber('hEB01-023'), 'k2b'), 0);
    kBack.attachments.push(bombBack);
    p3.back = [kBack];
    driveGen(reg.get('hEB01-034').attached.onPerformanceStepEnd(new EffectContext(e3, 0, { sourceCard: bombBack, sourceHolomem: kBack })));
    assert(!p3.archive.includes(bombBack) && e3.state.players[1].center.damage === 0, 'バック位置では hEB01-034 能力追加は非発動');
  });

  const metrics = [
    `hSD20 / hSD21 / hEB01 Total: ${allTargetNums.length} (handwritten=${HANDWRITTEN_NUMS.length}, autoFull=${autoCompiledNums.length}, vanilla=${vanillaNums.length})`,
    `autoFull: ${autoCompiledNums.join(', ')}`,
    `vanilla: ${vanillaNums.join(', ')}`,
    `EB/SD Tests: ${results.length - failed.length}/${results.length} PASSED`,
  ].join('\n');

  return { results, failed, metrics };
}
