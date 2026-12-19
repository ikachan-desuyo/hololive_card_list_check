/**
 * Phase 3-A 網羅的ユニットテスト
 *   1. core/effects/matchers.js（多色・全色・無色除外・別名・マルチBloom・maxBy・領域限定4種）
 *   2. core/knowledge.js（トップ閲覧→ボトム/トップ戻し順序記憶・シャッフル消去・公開回収追跡・uid二重カウント防止・structuredClone安全）
 *   3. core/effects/actions.js & context.js（4.1.2.3 非発見・Q751 強制シャッフル・ステージ上限6・保存則・各アクション・スナップショット固定）
 *   4. core/effects/registry.js（def.zone / def.ai スキーマ）
 *   5. core/effects/text-compiler.js（既存バグ修正 + 15パターン拡張 + card_data.json 自動コンパイルカバレッジ計測）
 */

import { CardLibrary, CardKind } from '../core/cards.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { EffectContext } from '../core/effects/context.js';
import { Engine } from '../core/engine.js';
import {
  matchCard,
  matchHolomem,
  filterHolomems,
  hasColorCard,
  hasColorHolomem,
  hasBloomLevel,
  parseZoneGuard,
  checkAreaGuard,
  inSourceZone,
} from '../core/effects/matchers.js';
import {
  KnowledgeTracker,
  createKnowledgeState,
} from '../core/knowledge.js';
import {
  compileCard,
  compileSentence,
  parseCardFilter,
} from '../core/effects/text-compiler.js';

// ---------- テストユーティリティ ----------

function assert(cond, msg = 'assertion failed') {
  if (!cond) throw new Error(msg);
}
function assertEq(actual, expected, msg = '') {
  if (actual !== expected) {
    throw new Error(`${msg ? msg + ': ' : ''}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}
function assertDeepEq(actual, expected, msg = '') {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${msg ? msg + ': ' : ''}expected ${b}, got ${a}`);
}

let uidSeq = 1;
function fakeCard(overrides = {}) {
  const id = uidSeq++;
  return {
    id: `FAKE_${id}`,
    uid: `u_${id}`,
    number: overrides.number || `TST-${String(id).padStart(3, '0')}`,
    name: overrides.name || `カード${id}`,
    kind: overrides.kind || CardKind.HOLOMEN,
    color: overrides.color !== undefined ? overrides.color : '白',
    hp: overrides.hp ?? 100,
    bloomLevel: overrides.bloomLevel !== undefined ? overrides.bloomLevel : 'Debut',
    batonTouch: overrides.batonTouch || ['無色'],
    tags: overrides.tags || [],
    buzz: !!overrides.buzz,
    limited: !!overrides.limited,
    supportType: overrides.supportType || null,
    keywords: overrides.keywords || [],
    arts: overrides.arts || [],
    supportText: overrides.supportText || null,
    nameAliases: overrides.nameAliases || undefined,
    bloomLevelAliases: overrides.bloomLevelAliases || undefined,
    unlimitedInDeck: overrides.unlimitedInDeck || undefined,
    ...overrides,
  };
}

function fakeCheer(color, uid = null) {
  const id = uidSeq++;
  return {
    id: `CH_${color}_${id}`,
    uid: uid || `ch_${id}`,
    number: `Y-${color}`,
    name: `${color}エール`,
    kind: CardKind.CHEER,
    color,
  };
}

function createTestEngine(seed = 1, registry = new EffectRegistry()) {
  const mkDeck = (name, oshiColor = '白', oshiName = 'テスト推し') => ({
    oshi: fakeCard({ number: `OSHI-${name}`, name: oshiName, kind: CardKind.OSHI, color: oshiColor, life: 5 }),
    deck: Array.from({ length: 15 }, (_, i) => fakeCard({ number: `D-${i}`, name: `山札${i}`, bloomLevel: 'Debut', color: '白' })),
    cheerDeck: Array.from({ length: 10 }, (_, i) => fakeCheer(i % 2 === 0 ? '白' : '赤')),
  });
  const e = new Engine({
    seed,
    registry,
    decks: [mkDeck('P0', '白', 'ときのそら'), mkDeck('P1', '青', '相手推し')],
    names: ['P0', 'P1'],
    firstPlayer: 0,
    stepPauses: false,
  });
  e.state.phase = 'playing';
  e.state.step = 'main';
  e.state.turn = 2;
  e.state.turnPlayer = 0;
  for (const p of e.state.players) {
    p.turnCount = 2;
    p.life = Array.from({ length: 5 }, (_, i) => fakeCheer('白', `life_${p.name}_${i}`));
    p.holoPower = [];
    p.hand = [];
    p.archive = [];
    p.revealed = [];
    p.back = [];
    p.collab = null;
  }
  e.state.players[0].center = e._createHolomem(fakeCard({ number: 'C0', name: 'ときのそら', color: '白', hp: 120, bloomLevel: 'Debut' }), 1);
  e.state.players[1].center = e._createHolomem(fakeCard({ number: 'C1', name: '相手Debut', color: '青', hp: 100, bloomLevel: 'Debut' }), 1);
  return e;
}

function runGenSync(engine, genOrFn, ctx, pickFn = null) {
  const gen = typeof genOrFn === 'function' ? genOrFn(ctx) : genOrFn;
  let step = gen.next();
  let guard = 0;
  while (!step.done) {
    if (++guard > 100) throw new Error('generator infinite loop guard hit');
    const req = step.value;
    const opts = req.buildOptions ? req.buildOptions() : [];
    let choice;
    if (pickFn) {
      choice = pickFn(req, opts, guard);
    } else {
      choice = opts.length > 0 ? opts[0].value : null;
    }
    step = gen.next(choice);
  }
  return step.value;
}

function totalCardsOf(p) {
  const stage = [p.center, p.collab, ...p.back].filter(Boolean);
  const stageCards = stage.reduce((s, h) => s + h.stack.length + h.cheers.length + h.attachments.length, 0);
  return p.deck.length + p.hand.length + p.archive.length + p.revealed.length +
    p.holoPower.length + p.life.length + p.cheerDeck.length + stageCards;
}

export async function runPhase3ATests() {
  const results = [];
  const test = (name, fn) => {
    try {
      fn();
      results.push({ name, ok: true });
    } catch (e) {
      results.push({ name, ok: false, error: e.message });
    }
  };
  const testAsync = async (name, fn) => {
    try {
      await fn();
      results.push({ name, ok: true });
    } catch (e) {
      results.push({ name, ok: false, error: e.message });
    }
  };

  // =========================================================================
  // 1. matchers.js
  // =========================================================================

  test('matchers: 多色・無色除外・全色扱い・sameColorAs/diffColorFrom', () => {
    const e = createTestEngine(1);
    const p0 = e.state.players[0];
    const multi = fakeCard({ name: '白緑ホロメン', color: '白緑', bloomLevel: '1st' });
    const colorless = fakeCard({ name: '無色ホロメン', color: '無色', bloomLevel: 'Debut' });
    const red = fakeCard({ name: '赤ホロメン', color: '赤', bloomLevel: 'Debut' });
    const hMulti = e._createHolomem(multi, 1);
    const hColorless = e._createHolomem(colorless, 1);
    const hRed = e._createHolomem(red, 1);
    p0.back = [hMulti, hColorless, hRed];
    const ctx = new EffectContext(e, 0, { sourceHolomem: hMulti });

    assert(hasColorCard(e, multi, '白') && hasColorCard(e, multi, '緑'), '多色 白緑 が白・緑両方に一致すべき');
    assert(!hasColorCard(e, multi, '赤'), '多色 白緑 が赤に一致すべきでない');
    assert(!hasColorCard(e, colorless, '白'), '無色が白に一致すべきでない (2.4.2.2)');
    assert(matchCard(ctx, multi, { allColors: ['白', '緑'] }), 'allColors AND 一致');
    assert(!matchCard(ctx, multi, { allColors: ['白', '赤'] }), 'allColors 不一致');
    assert(matchCard(ctx, multi, { sameColorAs: 'oshi' }), '白緑 は白推しと同色');
    assert(!matchCard(ctx, colorless, { sameColorAs: 'oshi' }), '無色は sameColorAs 常に false');
    assert(matchCard(ctx, multi, { diffColorFrom: 'oshi' }), '白緑 は白推しと異なる色(緑)を持つ');
    assert(!matchCard(ctx, colorless, { diffColorFrom: 'oshi' }), '無色は diffColorFrom 常に false');
    assert(matchCard(ctx, red, { diffColorFrom: 'oshi' }), '赤 は白推しと異色');

    // 全色扱い継続効果（非無色カードに付与した場合も無色要求には一致しない 2.4.2.2）
    e.state.modifiers.push({ duration: 'turn', kind: 'treatedAllColors', match: (h) => h === hColorless || h === hRed });
    assert(hasColorHolomem(e, hColorless, '青'), '全色扱いホロメンは青を持つ');
    assert(matchHolomem(ctx, { pos: { zone: 'back', index: 1 }, holomem: hColorless, top: colorless }, { sameColorAs: 'oshi' }), '全色扱いは sameColorAs true');
    assert(!matchHolomem(ctx, { pos: { zone: 'back', index: 2 }, holomem: hRed, top: red }, { color: '無色' }), '全色扱いでも無色要求には一致しない');
  });

  test('matchers: 別名エクストラ (nameAliases)・sameNameAs 双方向・マルチBloomレベル (hBP09-022)', () => {
    const e = createTestEngine(2);
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ kind: CardKind.OSHI, name: 'AZKi', color: '白' });
    const soraz = fakeCard({ name: 'SorAZ', nameAliases: ['ときのそら', 'AZKi'], bloomLevel: '1st', color: '白' });
    const hWatame = e._createHolomem(fakeCard({ name: '角巻わため', bloomLevel: '1st', color: '黄' }), 1);
    const hSpot = e._createHolomem(fakeCard({ name: 'Spotメン', bloomLevel: 'Spot', color: '白' }), 1);
    p0.back = [hWatame, hSpot];
    const ctx = new EffectContext(e, 0, {});

    assert(matchCard(ctx, soraz, { name: 'AZKi' }), 'SorAZ は別名 AZKi で一致');
    assert(matchCard(ctx, soraz, { sameNameAs: 'oshi' }), 'SorAZ は AZKi 推しと sameNameAs 一致');
    assert(matchCard(ctx, fakeCard({ name: 'AZKi' }), { sameNameAs: soraz }), 'AZKi は SorAZ と逆方向でも sameNameAs 一致');
    assert(!matchCard(ctx, soraz, { excludeName: 'ときのそら' }), 'excludeName は別名も除外');

    // マルチBloomレベル継続効果 (hBP09-022)
    assert(!hasBloomLevel(e, hWatame, '2nd'), '付与前は 2nd ではない');
    e.state.modifiers.push({ duration: 'turn', kind: 'bloomLevelAlias', level: '2nd', match: (h) => h === hWatame });
    assert(hasBloomLevel(e, hWatame, '1st') && hasBloomLevel(e, hWatame, '2nd'), 'マルチBloomで 1st/2nd 両方扱い');
    assert(matchCard(ctx, hWatame.stack[0], { minLevel: '2nd' }, { holomem: hWatame }), 'minLevel: 2nd も一致');
    assert(!matchCard(ctx, hSpot.stack[0], { minLevel: '1st' }, { holomem: hSpot }), 'Spot は minLevel: 1st に含まない');
  });

  test('matchers: タグ/キーワード/部分一致/論理合成/関数後方互換', () => {
    const e = createTestEngine(3);
    const card = fakeCard({
      name: 'コラボパソコン',
      kind: CardKind.SUPPORT,
      supportType: 'アイテム',
      tags: ['道具'],
      keywords: [{ subtype: 'ギフト', name: 'G', text: '' }, { subtype: 'コラボエフェクト', name: 'C', text: '' }],
      batonTouch: ['無色', '無色'],
    });
    const ctx = new EffectContext(e, 0, {});
    assert(matchCard(ctx, card, { supportType: 'アイテム', nameIncludes: 'パソコン', tag: '#道具', hasGift: true, hasCollabEffect: true, hasBloomEffect: false }), '複合 CardMatch 一致');
    assert(matchCard(ctx, card, { batonColorlessCount: { gte: 2 } }), 'batonColorlessCount gte');
    assert(matchCard(ctx, card, { allOf: [{ kind: 'support' }, { not: { limited: true } }] }), 'allOf/not 一致');
    assert(matchCard(ctx, card, (c) => c.name.startsWith('コラボ')), '関数フィルタ後方互換');
  });

  test('matchers: HolomemMatch / maxBy タイ全員 / cheerColorAlias / cheerCountMultiplier', () => {
    const reg = new EffectRegistry();
    reg.register('TOOL-ALIAS', {
      number: 'TOOL-ALIAS',
      attached: {
        cheerColorAlias: (_h, ch) => (ch.color === '赤' ? ['青'] : []),
      },
    });
    const e = createTestEngine(4, reg);
    const p0 = e.state.players[0];
    const hA = e._createHolomem(fakeCard({ name: 'A', hp: 150, color: '赤' }), 1);
    const hB = e._createHolomem(fakeCard({ name: 'B', hp: 150, color: '青' }), 1);
    const hC = e._createHolomem(fakeCard({ name: 'C', hp: 100, color: '白' }), 1);
    hA.damage = 50; // remain 100
    hB.damage = 50; // remain 100 (tie!)
    hC.damage = 10; // remain 90
    hA.attachments.push(fakeCard({ number: 'TOOL-ALIAS', kind: CardKind.SUPPORT, supportType: 'ツール', name: 'ブレイクマイク' }));
    hA.cheers.push(fakeCheer('赤'));
    p0.center = hA;
    p0.collab = hB;
    p0.back = [hC];
    const ctx = new EffectContext(e, 0, { sourceHolomem: hA });

    const maxHpEntries = filterHolomems(ctx, ctx.holomems('self'), { maxBy: 'remainHp' });
    assertEq(maxHpEntries.length, 2, 'remainHp 最大タイ全員(2人)を返すこと');
    assert(maxHpEntries.some((x) => x.holomem === hA) && maxHpEntries.some((x) => x.holomem === hB), 'A と B が返ること');

    // 装着ツール cheerColorAlias
    assert(matchHolomem(ctx, { pos: { zone: 'center', index: 0 }, holomem: hA, top: hA.stack[0] }, { hasCheer: { color: '青' } }), '装着ツールの cheerColorAlias で赤エールが青扱い');
    // cheerCountMultiplier (非重複 max: 2と3があれば3)
    e.state.modifiers.push({ duration: 'turn', kind: 'cheerCountMultiplier', multiplier: 2, match: (h) => h === hA });
    e.state.modifiers.push({ duration: 'turn', kind: 'cheerCountMultiplier', multiplier: 3, match: (h) => h === hA });
    assert(matchHolomem(ctx, { pos: { zone: 'center', index: 0 }, holomem: hA, top: hA.stack[0] }, { hasCheer: { color: '赤', eq: 3 } }), 'cheerCountMultiplier 非重複max=3 が反映');
    // not combinator inside matchHolomem
    assert(!matchHolomem(ctx, { pos: { zone: 'center', index: 0 }, holomem: hA, top: hA.stack[0] }, { not: { hasAttachment: { supportType: 'ツール' } } }), 'not hasAttachment');
    assert(matchHolomem(ctx, { pos: { zone: 'collab', index: 0 }, holomem: hB, top: hB.stack[0] }, { not: { hasAttachment: { supportType: 'ツール' } } }), 'B はツール未装着');
  });

  test('matchers: AreaGuard (13.5 領域限定4パターン)', () => {
    const g1 = parseZoneGuard('[センターポジション限定]自分のデッキを1枚引く。');
    assertDeepEq(g1.zones, ['center']);
    assertEq(g1.text, '自分のデッキを1枚引く。');
    const g2 = parseZoneGuard('[コラボポジション限定]本文');
    assertDeepEq(g2.zones, ['collab']);
    const g3 = parseZoneGuard('[センターポジション・コラボポジション限定]本文');
    assertDeepEq(g3.zones, ['center', 'collab']);
    const g4 = parseZoneGuard('[バックポジション限定]本文');
    assertDeepEq(g4.zones, ['back']);
    const g0 = parseZoneGuard('通常本文');
    assertEq(g0.zones, null);

    const e = createTestEngine(5);
    const ctxCenter = new EffectContext(e, 0, { sourceHolomem: e.state.players[0].center });
    assert(checkAreaGuard(ctxCenter, ['center']), 'center で許可');
    assert(inSourceZone(ctxCenter, 'center', 'collab'), 'inSourceZone 可変引数');
    assert(!checkAreaGuard(ctxCenter, ['collab']), 'collab 限定は center で不可');
  });

  // =========================================================================
  // 2. knowledge.js
  // =========================================================================

  test('knowledge: プレーンデータ構造 (structuredClone 安全)', () => {
    const k = createKnowledgeState();
    const cloned = structuredClone(k);
    assertDeepEq(cloned, k, 'structuredClone が完全一致');
  });

  test('knowledge: トップ閲覧→ボトム戻し順序記憶・シャッフル消去・公開回収追跡', () => {
    const k = createKnowledgeState();
    const c1 = fakeCard({ number: 'A-1', uid: 'p0_1' });
    const c2 = fakeCard({ number: 'B-2', uid: 'p0_2' });
    const c3 = fakeCard({ number: 'C-3', uid: 'p0_3' });

    KnowledgeTracker.notifyLookTopDeck(k, {
      ownerIdx: 0,
      looked: [c1, c2, c3],
      picked: [c1],
      rest: [c3, c2], // 好きな順で c3, c2 の順に下戻し（c2が最下段）
      restDest: 'bottom',
      revealPicked: true,
      oppHandLength: 4,
    });
    assertDeepEq(k.viewers[0].zones[0].deckBottom, ['C-3', 'B-2'], '自分は戻した正確な順序を記憶');
    assertDeepEq(k.viewers[1].zones[0].deckBottom, [null, null], '相手は未知プレースホルダ2枚のみ');
    assertEq(k.viewers[1].oppHandKnown.length, 1, '相手は公開ピック1枚を手札既知に記録');
    assertEq(k.viewers[1].oppHandKnown[0].cardNumber, 'A-1');
    assertEq(k.viewers[1].oppHandUnknownCount, 3, '手札4 - 既知1 = 未知3');

    // ボトムドローで最下段(B-2)が消費される
    KnowledgeTracker.notifyDraw(k, { ownerIdx: 0, cards: [c2], fromBottom: true, oppHandLength: 5 });
    assertDeepEq(k.viewers[0].zones[0].deckBottom, ['C-3'], 'ボトムドローで末尾 B-2 を pop');

    // シャッフルで位置記憶が消去され、deckKnownSet は保持
    k.viewers[0].zones[0].deckKnownSet = { 'C-3': 1 };
    KnowledgeTracker.notifyShuffleDeck(k, { ownerIdx: 0 });
    assertDeepEq(k.viewers[0].zones[0].deckBottom, [], 'シャッフルで deckBottom 消去');
    assertDeepEq(k.viewers[1].zones[0].deckBottom, [], '相手側も deckBottom 消去');
    assertDeepEq(k.viewers[0].zones[0].deckKnownSet, { 'C-3': 1 }, 'deckKnownSet は保持');

    // アーカイブ回収 → 相手視点の手札既知へ追加
    const rec = fakeCard({ number: 'R-1', uid: 'p0_rec' });
    KnowledgeTracker.notifyArchiveToHand(k, { ownerIdx: 0, cards: [rec], oppHandLength: 6 });
    assert(k.viewers[1].oppHandKnown.some((x) => x.cardNumber === 'R-1' && x.source === 'recover'), 'アーカイブ回収を相手が追跡');
  });

  test('knowledge: 物理 uid による二重カウント防止 & 非公開戻し不確定化 & マリガン', () => {
    const k = createKnowledgeState();
    const copy1 = fakeCard({ number: 'DUP-1', uid: 'p1_copy1' });
    const copy2 = fakeCard({ number: 'DUP-1', uid: 'p1_copy2' });

    // copy1 を公開サーチ → 強制マリガンで再公開しても観測数は 1 のまま！
    KnowledgeTracker.notifyDeckSearch(k, { ownerIdx: 1, picked: [copy1], dest: 'hand', reveal: true, oppHandLength: 1 });
    assertEq(k.viewers[0].observedOppCards['DUP-1'], 1);
    KnowledgeTracker.notifyMulligan(k, { ownerIdx: 1, hand: [copy1], forced: true });
    assertEq(k.viewers[0].observedOppCards['DUP-1'], 1, '同一物理 uid は二重カウントされない');
    assertEq(k.viewers[0].oppHandKnown.length, 0, 'マリガンで oppHandKnown クリア');

    // 別物理カード copy2 が見えたら 2 になる
    KnowledgeTracker.notifyObserved(k, { ownerIdx: 1, cards: [copy2] });
    assertEq(k.viewers[0].observedOppCards['DUP-1'], 2, '別物理 uid は正しく加算される');

    // 非公開戻しで oppHandKnown が過信されないよう保守的に解除される
    KnowledgeTracker.notifyBounceToHand(k, { ownerIdx: 1, cards: [copy2], oppHandLength: 2 });
    assertEq(k.viewers[0].oppHandKnown.length, 1);
    KnowledgeTracker.notifyReturnCardsToDeck(k, { ownerIdx: 1, cards: [copy2], from: 'hand', dest: 'bottom', reveal: false, oppHandLength: 1 });
    assertEq(k.viewers[0].oppHandKnown.length, 0, '非公開手札戻しで保守的に既知解除');
    assert(k.viewers[0].oppHandUncertaintyEpoch >= 1, 'uncertainty epoch が加算');

    // 公開トップ戻し → 次ドローで相手も手札既知へ移動
    KnowledgeTracker.notifyReturnCardsToDeck(k, { ownerIdx: 1, cards: [copy1], from: 'archive', dest: 'top', reveal: true });
    assertDeepEq(k.viewers[0].zones[1].deckTop, ['DUP-1']);
    KnowledgeTracker.notifyDraw(k, { ownerIdx: 1, cards: [copy1], fromBottom: false, oppHandLength: 2 });
    assert(k.viewers[0].oppHandKnown.some((x) => x.cardNumber === 'DUP-1'), '既知トップのドローを手札既知へ追跡');

    // structuredClone で引き続き問題なし
    const cloned = structuredClone(k);
    assertEq(cloned.viewers[0].observedOppCards['DUP-1'], 2);
  });

  // =========================================================================
  // 3. actions.js & context.js
  // =========================================================================

  test('actions: searchDeckToHand (4.1.2.3 非発見 / Q751 強制シャッフル / distinctBy / Knowledge)', () => {
    const e = createTestEngine(10);
    e.state.knowledge = createKnowledgeState();
    const p0 = e.state.players[0];
    let shuffleCalls = 0;
    const origShuffle = e._shuffle.bind(e);
    e._shuffle = (arr) => { shuffleCalls++; return origShuffle(arr); };

    const a1 = fakeCard({ number: 'S-A1', name: '同名A', tags: ['X'], bloomLevel: '1st' });
    const a2 = fakeCard({ number: 'S-A2', name: '同名A', tags: ['X'], bloomLevel: '1st' });
    const b1 = fakeCard({ number: 'S-B1', name: '別名B', tags: ['X'], bloomLevel: '1st' });
    p0.deck = [a1, a2, b1, fakeCard({ number: 'OTHER', name: '対象外' })];
    const totalBefore = totalCardsOf(p0);
    const ctx = new EffectContext(e, 0, {});

    // distinctBy: 'name' で 2 枚選択（1画面 chooseCards 一括選択: min:0 / max:2 / distinctBy:'name'）
    const picked = runGenSync(e, (c) => c.searchDeckToHand({
      match: { tag: 'X' }, count: 2, distinctBy: 'name',
    }), ctx, (req, opts) => {
      if (req.kind === 'chooseCards') {
        assertEq(req.min, 0, '4.1.2.3 min=0 が必須');
        assertEq(req.max, 2, 'max=2');
        assertEq(req.distinctBy, 'name', 'distinctBy: name');
        assertEq(req.deckSearch, true, 'deckSearch: true');
        return [a1, b1];
      }
      assert(opts.some((o) => o.id === 'skip' && o.label === '見つからなかったことにする'), '4.1.2.3 skip が必須');
      if (opts.filter((o) => o.id !== 'skip').length === 1) {
        assertEq(opts[0].value.name, '別名B', 'distinctBy: name で同名Aが除外されること');
      }
      return opts[0].value;
    });
    assertEq(picked.length, 2);
    assertEq(shuffleCalls, 1, 'サーチ後に1回だけシャッフル');
    assertEq(totalCardsOf(p0), totalBefore, 'カード保存則');
    assertEq(e.state.knowledge.viewers[1].oppHandKnown.length, 2, 'Knowledge が公開サーチ2枚を記録');

    // 候補0件でも Q751 強制シャッフル
    shuffleCalls = 0;
    const none = runGenSync(e, (c) => c.searchDeckToHand({ match: { name: '存在しないカード' }, count: 1 }), ctx, (req, opts) => {
      assert(opts.some((o) => o.id === 'skip'), '候補0件でも 4.1.2.3 skip');
      return null;
    });
    assertEq(none.length, 0);
    assertEq(shuffleCalls, 1, '候補0件でも Q751 強制シャッフル必須');
  });

  test('actions: searchDeckToHandEach & searchDeckToStage (上限6ガード) & lookTopDeckAndPick (revealCountBonus)', () => {
    const reg = new EffectRegistry();
    reg.register('OSHI-BONUS', {
      number: 'OSHI-BONUS',
      oshiStageSkill: { revealCountBonus: () => 2 },
    });
    const e = createTestEngine(11, reg);
    e.state.knowledge = createKnowledgeState();
    const p0 = e.state.players[0];
    p0.oshi = fakeCard({ number: 'OSHI-BONUS', kind: CardKind.OSHI, name: 'こより' });
    const f1 = fakeCard({ number: 'FW', name: 'フワワ', bloomLevel: 'Debut' });
    const m1 = fakeCard({ number: 'MC', name: 'モココ', bloomLevel: 'Debut' });
    const d1 = fakeCard({ number: 'D1', name: '追加1', bloomLevel: 'Debut' });
    const d2 = fakeCard({ number: 'D2', name: '追加2', bloomLevel: 'Debut' });
    const d3 = fakeCard({ number: 'D3', name: '追加3', bloomLevel: 'Debut' });
    p0.deck = [f1, m1, d1, d2, d3];
    const totalBefore = totalCardsOf(p0);
    const ctx = new EffectContext(e, 0, {});

    // searchDeckToHandEach
    const eachPicked = runGenSync(e, (c) => c.searchDeckToHandEach({
      specs: [{ match: { name: 'フワワ' } }, { match: { name: 'モココ' } }],
    }), ctx);
    assertEq(eachPicked.length, 2, '各1枚ずつ取得');
    assertEq(totalCardsOf(p0), totalBefore);

    // searchDeckToStage 上限6ガード（既にセンター1 + バック4 = 5枠 → 最大1体のみ）
    p0.back = Array.from({ length: 4 }, (_, i) => e._createHolomem(fakeCard({ name: `既存${i}` }), 1));
    p0.deck = [d1, d2, d3];
    const placed = runGenSync(e, (c) => c.searchDeckToStage({ match: { kind: 'holomen' }, count: 3 }), ctx);
    assertEq(placed.length, 1, 'ステージ上限6により1体のみ配置');
    assertEq(e._stageCount(p0), 6, 'ステージ数が6を超えない');

    // lookTopDeckAndPick + revealCountBonus (+2 => count 2+2 = 4枚閲覧)
    const x1 = fakeCard({ number: 'X1', name: '見る1', color: '青' });
    const x2 = fakeCard({ number: 'X2', name: '見る2', color: '白' });
    const x3 = fakeCard({ number: 'X3', name: '見る3', color: '白' });
    const x4 = fakeCard({ number: 'X4', name: '見る4', color: '白' });
    const x5 = fakeCard({ number: 'X5', name: '残り山', color: '白' });
    p0.deck = [x1, x2, x3, x4, x5];
    const res = runGenSync(e, (c) => c.lookTopDeckAndPick({
      count: 2, pick: 1, match: { color: '青' }, dest: 'hand', rest: 'bottom', orderRest: false,
    }), ctx);
    assertEq(res.looked.length, 4, 'revealCountBonus(+2) が加算され4枚見た');
    assertEq(res.picked[0].number, 'X1');
    assertEq(p0.revealed.length, 0, 'revealed にカードが残らない');
    assertDeepEq(e.state.knowledge.viewers[0].zones[0].deckBottom, ['X2', 'X3', 'X4'], 'ボトム戻し順序を Knowledge に記録');
  });

  test('actions: ホロパワーLIFO・エールデッキサーチ・アーカイブ回収・割り振り・コスト支払い', () => {
    const reg = new EffectRegistry();
    let hpTriggerCard = null;
    reg.register('HP-WATCH', {
      number: 'HP-WATCH',
      triggers: {
        onArchivedFromHoloPower(_ctx, card) { hpTriggerCard = card; },
      },
    });
    const e = createTestEngine(12, reg);
    e.state.knowledge = createKnowledgeState();
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(fakeCard({ number: 'HP-WATCH', name: 'らでん' }), 1);
    const ctx = new EffectContext(e, 0, { sourceHolomem: p0.center });

    // millToHoloPower & archiveHoloPowerTop (LIFO)
    const top1 = p0.deck[0];
    const top2 = p0.deck[1];
    ctx.millToHoloPower(2);
    const popped = runGenSync(e, (c) => c.archiveHoloPowerTop(1), ctx);
    assertEq(popped[0], top2, 'LIFO: 後から置かれた top2 が先に出る');
    assertEq(hpTriggerCard, top2, 'onArchivedFromHoloPower が発火');
    assertEq(p0.holoPower[0], top1, 'top1 が残る');

    // lookHoloPowerAndPick
    let hpShuffled = 0;
    const origShuf = e._shuffle.bind(e);
    e._shuffle = (arr) => { if (arr === p0.holoPower) hpShuffled++; return origShuf(arr); };
    const hpPicked = runGenSync(e, (c) => c.lookHoloPowerAndPick({ match: null, min: 0, max: 1 }), ctx);
    assertEq(hpPicked.length, 1);
    assertEq(hpShuffled, 1, 'ホロパワーシャッフル実行');

    // recoverFromArchiveToHand & sendCheerFromArchive (distribute)
    p0.collab = e._createHolomem(fakeCard({ name: 'コラボ' }), 1);
    const recCard = fakeCard({ number: 'REC', name: '回収対象' });
    const chA = fakeCheer('赤');
    const chB = fakeCheer('青');
    p0.archive = [recCard, chA, chB];
    const recOut = runGenSync(e, (c) => c.recoverFromArchiveToHand({ match: { name: '回収対象' }, count: 1 }), ctx);
    assertEq(recOut[0], recCard);
    let pickStep = 0;
    const sent = runGenSync(e, (c) => c.sendCheerFromArchive({ target: null, count: 2, distribute: true }), ctx, (req, opts) => {
      if (req.kind === 'chooseHolomem') return opts[pickStep++ % opts.length].value;
      return opts[0].value;
    });
    assertEq(sent.length, 2, '2枚割り振り送付');
    assertEq(p0.center.cheers.length, 1);
    assertEq(p0.collab.cheers.length, 1);

    // payCost: 不足時は { paid: false } で状態不変 (10.4.2.2)
    p0.hand = [fakeCard({ name: '手札1' })];
    const unpaid = runGenSync(e, (c) => c.payCost({ type: 'hand', count: 2 }), ctx);
    assertEq(unpaid.paid, false, '手札不足は paid:false');
    assertEq(p0.hand.length, 1, '状態不変');

    // moveCheers: 5.17.4.1 同一対象無処理
    const sameRes = ctx.moveCheer(p0.center.cheers[0], p0.center, p0.center);
    assertEq(sameRes, false, '同一対象付け替えは無処理');
  });

  test('actions: addTurnBuff スナップショット固定 (2026-03-13) / dealSpecialDamageTo / healHolomems / chooseMode / swapStage 移動禁止', () => {
    const e = createTestEngine(13);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    const ctx = new EffectContext(e, 0, { sourceHolomem: p0.center });

    // addTurnBuff: 解決後に追加したホロメンには乗らない！
    runGenSync(e, (c) => c.addTurnBuff({ target: { color: '白' }, select: 'all', kind: 'artsPlus', amount: 30 }), ctx);
    assertEq(e.effects.artsBonus(p0.center, 0), 30, '解決時対象に+30');
    const later = e._createHolomem(fakeCard({ name: '後出し', color: '白' }), 2);
    p0.back.push(later);
    assertEq(e.effects.artsBonus(later, 0), 0, '後出しホロメンには乗らない (2026-03-13)');

    // dealSpecialDamageTo
    const dmgRes = runGenSync(e, (c) => c.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: 20, select: 'unique' }), ctx);
    assertEq(dmgRes[0].dealt, 20);
    assertEq(p1.center.damage, 20);

    // healHolomems + healAmountDelta
    p0.center.damage = 80;
    e.state.modifiers.push({ duration: 'turn', kind: 'healAmountDelta', ownerIdx: 0, amount: 30 });
    const healed = runGenSync(e, (c) => c.healHolomems({ select: 'self', amount: 20 }), ctx);
    assertEq(healed, 50, 'healAmountDelta(+30) 込みで 20+30=50 回復');

    // chooseMode (10.7.2.2.1: 実行不能モード除外)
    let ranMode = -1;
    const modeIdx = runGenSync(e, (c) => c.chooseMode([
      { label: '不可', canUse: () => false, run() { ranMode = 0; } },
      { label: '可', canUse: () => true, run() { ranMode = 1; } },
    ]), ctx);
    assertEq(modeIdx, 1, '実行可能モード1のみ選択');
    assertEq(ranMode, 1);

    // swapStage cannotMoveFrontline ガード (5.29)
    e.state.modifiers.push({ duration: 'turn', kind: 'cannotMoveFrontline', match: (h) => h === p0.center });
    const swapped = runGenSync(e, (c) => c.swapStage('self', { zone: 'center' }, { zone: 'back' }), ctx);
    assertEq(swapped, false, 'cannotMoveFrontline で交代不可');
    assertEq(ctx.moveToBack(p0.center), false, 'cannotMoveFrontline で moveToBack も不可');
  });

  test('registry: def.zone / def.ai 標準スキーマの受け渡し', () => {
    const reg = new EffectRegistry();
    reg.register('META-1', {
      number: 'META-1',
      zone: ['center', 'collab'],
      bloomEffect: { name: 'B', zone: ['center'], *run() {} },
      ai: {
        supportValue: () => 50,
        roleTags: ['search', 'draw'],
        synergyWith: { tags: ['恐竜'] },
      },
    });
    assertDeepEq(reg.getZone('META-1'), ['center', 'collab']);
    assertDeepEq(reg.getZone('META-1', 'bloomEffect'), ['center'], 'スロット側 zone 優先');
    assertDeepEq(reg.getZone('META-1', 'collabEffect'), ['center', 'collab'], '未指定スロットは card zone 継承');
    const ai = reg.getAiHints('META-1');
    assertEq(typeof ai.playValue, 'function', 'supportValue → playValue 互換');
    assertDeepEq(ai.roleTags, ['search', 'draw']);
    assertDeepEq(ai.synergyWith.tags, ['恐竜']);
  });

  // =========================================================================
  // 4. text-compiler.js（15パターン拡張 + カバレッジ計測）
  // =========================================================================

  test('text-compiler: 15パターン拡張（構文 & 実行検証）', () => {
    const e = createTestEngine(20);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // パターン1 & 2: [領域限定] + [ターンに1回] / 末尾ターン1回
    const c1 = compileCard(fakeCard({
      number: 'TC-1',
      keywords: [{
        subtype: 'ブルームエフェクト',
        name: 'テストB',
        text: '[センターポジション限定]自分のデッキを1枚引く。自分のブルームエフェクト「テストB」はターンに1回しか使えない。',
      }],
    }));
    assert(c1?.bloomEffect, 'P1/P2 コンパイル成功');
    assertDeepEq(c1.bloomEffect.zone, ['center'], 'P1 zone 出力');
    assertEq(c1.bloomEffect.oncePerTurn, true, 'P2 oncePerTurn 出力');
    // back では発動しない
    const backH = e._createHolomem(fakeCard({ name: 'バック' }), 1);
    p0.back = [backH];
    const handBefore = p0.hand.length;
    runGenSync(e, c1.bloomEffect.run, new EffectContext(e, 0, { sourceHolomem: backH }));
    assertEq(p0.hand.length, handBefore, 'P1 バックでは領域限定で発動しない');
    // center で1回目発動、2回目は oncePerTurn でブロック
    runGenSync(e, c1.bloomEffect.run, new EffectContext(e, 0, { sourceHolomem: p0.center }));
    assertEq(p0.hand.length, handBefore + 1, 'P1 センターで1回目ドロー');
    runGenSync(e, c1.bloomEffect.run, new EffectContext(e, 0, { sourceHolomem: p0.center }));
    assertEq(p0.hand.length, handBefore + 1, 'P2 2回目はターン1回で抑止');

    // パターン3 & 4: 「なら」語尾 + 後攻1T限定
    const c4 = compileCard(fakeCard({
      number: 'TC-4',
      keywords: [{ subtype: 'コラボエフェクト', name: '後攻', text: '自分が後攻で最初のターンなら、自分のデッキを1枚引く。' }],
    }));
    assert(c4?.collabEffect, 'P3/P4 コンパイル成功');
    e.state.firstPlayer = 1;
    p0.turnCount = 1;
    const hBefore4 = p0.hand.length;
    runGenSync(e, c4.collabEffect.run, new EffectContext(e, 0, { sourceHolomem: p0.center }));
    assertEq(p0.hand.length, hBefore4 + 1, 'P4 後攻1Tでドロー');

    // パターン5: 推し名/色/同名フィルタ
    assert(compileSentence('自分の推しホロメンが〈ときのそら〉なら、自分のデッキを1枚引く'), 'P5 推し名なら');
    assert(compileSentence('自分の推しホロメンの色が緑か青か黄なら、自分のデッキを1枚引く'), 'P5 推し色なら');
    const sameNameF = parseCardFilter('自分の推しホロメンと同じカード名のホロメン');
    assert(sameNameF({ kind: 'holomen', name: 'ときのそら' }, new EffectContext(e, 0, {})), 'P5 推し同名フィルタ');

    // パターン6: このアーツの対象が〜なら
    const c6 = compileCard(fakeCard({
      number: 'TC-6',
      arts: [{ name: '対象特化', text: 'このアーツの対象が相手の1st以上のコラボホロメンなら、このアーツ+70。' }],
    }));
    assert(c6?.arts?.['対象特化']?.dmgBonus, 'P6 コンパイル成功');
    const oppCollab1st = e._createHolomem(fakeCard({ name: '相手1st', bloomLevel: '1st' }), 1);
    p1.collab = oppCollab1st;
    const ctx6 = new EffectContext(e, 0, { sourceHolomem: p0.center });
    ctx6.artTarget = oppCollab1st;
    assertEq(c6.arts['対象特化'].dmgBonus(ctx6), 70, 'P6 対象1stコラボで+70');

    // パターン7: 部分名 / ギフト所持 / コラボエフェクト所持 / エクストラ所持 / 異なるカード名
    const fPart = parseCardFilter('カード名に「パソコン」を含むアイテム');
    assert(fPart({ kind: 'support', supportType: 'アイテム', name: 'ふつうのパソコン' }), 'P7 部分一致');
    const fGift = parseCardFilter('ギフトを持つホロメン');
    assert(fGift({ kind: 'holomen', keywords: [{ subtype: 'ギフト' }] }), 'P7 ギフト所持');
    const fCollab = parseCardFilter('コラボエフェクトを持つホロメン');
    assert(fCollab({ kind: 'holomen', keywords: [{ subtype: 'コラボエフェクト' }] }), 'P7 コラボエフェクト所持');
    const fExtra = parseCardFilter('エクストラを持つホロメン');
    assert(fExtra({ kind: 'holomen', unlimitedInDeck: true }), 'P7 エクストラ所持');
    const fDist = parseCardFilter('異なるカード名のDebutホロメン');
    assertEq(fDist._distinctBy, 'name', 'P7 異なるカード名メタ');

    // パターン8: [AとB]1枚ずつサーチ
    const c8 = compileCard(fakeCard({
      number: 'TC-8',
      kind: CardKind.SUPPORT,
      supportType: 'イベント',
      supportText: '自分のデッキから、[〈フワワ・アビスガード〉と〈モココ・アビスガード〉]1枚ずつを公開し、手札に加える。そしてデッキをシャッフルする。',
    }));
    assert(c8?.support, 'P8 コンパイル成功');

    // パターン9: デッキをN枚引き、手札M枚をデッキの下に戻す
    const c9 = compileCard(fakeCard({
      number: 'TC-9',
      keywords: [{ subtype: 'ブルームエフェクト', name: '回転', text: '自分のデッキを2枚引き、手札1枚をデッキの下に戻す。' }],
    }));
    assert(c9?.bloomEffect, 'P9 コンパイル成功');
    const dLen9 = p0.deck.length;
    const hLen9 = p0.hand.length;
    runGenSync(e, c9.bloomEffect.run, new EffectContext(e, 0, { sourceHolomem: p0.center }));
    assertEq(p0.hand.length, hLen9 + 1, 'P9 2引1戻で手札+1');
    assertEq(p0.deck.length, dLen9 - 1, 'P9 デッキ-1');

    // パターン10: 枚数スケール & エール比較
    const c10 = compileCard(fakeCard({
      number: 'TC-10',
      arts: [{ name: 'スケール', text: '自分のアーカイブの赤エール1枚につき、このアーツ+10。自分のステージのエールの枚数が相手より少ないなら、このアーツ+20。' }],
    }));
    assert(c10?.arts?.['スケール']?.dmgBonus, 'P10 コンパイル成功');
    p0.archive.push(fakeCheer('赤'), fakeCheer('赤'));
    p1.center.cheers.push(fakeCheer('青'));
    assertEq(c10.arts['スケール'].dmgBonus(new EffectContext(e, 0, { sourceHolomem: p0.center })), 40, 'P10 10*2 + 20 = 40');

    // パターン11: 任意アーカイブコスト（可変・デッキ上・ホロパワー）
    assert(compileSentence('自分の手札1～2枚をアーカイブできる：アーカイブしたカード1枚につき、このアーツ+20'), 'P11 手札1-2枚コスト');
    assert(compileSentence('自分のデッキの上から1～2枚をアーカイブできる：アーカイブしたカード1枚につき、自分のデッキを1枚引く'), 'P11 デッキ上コスト');
    assert(compileSentence('自分のホロパワー1枚をアーカイブできる：自分のデッキを1枚引く'), 'P11 ホロパワーコスト');

    // パターン12: 割り振り
    assert(compileSentence('自分のアーカイブの青エール1～2枚を選び、自分の#Adventを持つホロメンに割り振って送る'), 'P12 割り振り送付');
    assert(compileSentence('自分のステージのエール1～2枚を選び、自分のホロメンに割り振って付け替えられる'), 'P12 割り振り付け替え');

    // パターン13: サポート前置条件拡大（推し・複数推しOR・ステージ全員・コラボ在・ライフ差・複合）
    const c13 = compileCard(fakeCard({
      number: 'TC-13',
      kind: CardKind.SUPPORT,
      supportType: 'イベント',
      supportText: 'このカードは、自分の推しホロメンが〈ときのそら〉か〈AZKi〉で、自分のコラボホロメンがいる時にしか使えない。自分のデッキを1枚引く。',
    }));
    assert(c13?.support?.canUse, 'P13 複合前置条件 canUse 生成');
    p0.collab = null;
    assertEq(c13.support.canUse(new EffectContext(e, 0, {})), false, 'P13 コラボ不在で使用不可');
    p0.collab = e._createHolomem(fakeCard({ name: 'コラボ' }), 1);
    assertEq(c13.support.canUse(new EffectContext(e, 0, {})), true, 'P13 条件充足で使用可');
    const origOshi = p0.oshi;
    p0.oshi = fakeCard({ kind: CardKind.OSHI, name: '別人' });
    assertEq(c13.support.canUse(new EffectContext(e, 0, {})), false, 'P13 複数推しOR 不一致で使用不可');
    p0.oshi = fakeCard({ kind: CardKind.OSHI, name: 'AZKi' });
    assertEq(c13.support.canUse(new EffectContext(e, 0, {})), true, 'P13 複数推しOR 2件目で一致');
    p0.oshi = origOshi;

    // パターン14: このホロメンに(色エール|ツール|〈X〉)が付いている(時|なら)
    const c14 = compileCard(fakeCard({
      number: 'TC-14',
      arts: [{ name: 'エール条件', text: 'このホロメンに赤エールが付いているなら、自分のデッキを1枚引く。' }],
    }));
    assert(c14?.arts?.['エール条件']?.run, 'P14 コンパイル成功');

    // パターン15: サポート空振り防止 canUse 自動付与 (10.7.2.3.7)
    const c15 = compileCard(fakeCard({
      number: 'TC-15',
      kind: CardKind.SUPPORT,
      supportType: 'イベント',
      supportText: '自分のアーカイブの〈限界飯〉1枚を手札に戻す。',
    }));
    assert(c15?.support?.canUse, 'P15 空振り防止 canUse 自動付与');
    p0.archive = [];
    assertEq(c15.support.canUse(new EffectContext(e, 0, {})), false, 'P15 アーカイブ空なら使用不可');
    p0.archive = [fakeCard({ name: '限界飯' })];
    assertEq(c15.support.canUse(new EffectContext(e, 0, {})), true, 'P15 対象ありなら使用可');

    // サーチ系サポートの空振り防止はデッキ非公開のため deck.length > 0 のみ（情報リーク禁止）
    const c15s = compileCard(fakeCard({
      number: 'TC-15S',
      kind: CardKind.SUPPORT,
      supportType: 'イベント',
      supportText: '自分のデッキから、〈存在しない名前〉1枚を公開し、手札に加える。',
    }));
    assertEq(c15s.support.canUse(new EffectContext(e, 0, {})), true, 'P15 非公開サーチは deck.length>0 で使用可 (4.1.2.3)');
    p0.deck = [];
    assertEq(c15s.support.canUse(new EffectContext(e, 0, {})), false, 'P15 デッキ0枚なら使用不可');
  });

  // 実データ自動コンパイルカバレッジ計測
  let metrics = '';
  await testAsync('text-compiler: 実カードデータ (card_data.json) コンパイル回帰 & カバレッジ計測', async () => {
    const lib = await CardLibrary.load('../../json_file/card_data.json');
    let total = 0;
    let nonCheer = 0;
    let compiledAny = 0;
    let compiledSlots = 0;
    const sampleNums = [];
    for (const card of lib.byNumber.values()) {
      total++;
      if (card.kind === CardKind.CHEER) continue;
      nonCheer++;
      const def = compileCard(card);
      if (def) {
        compiledAny++;
        if (def.bloomEffect) compiledSlots++;
        if (def.collabEffect) compiledSlots++;
        if (def.support) compiledSlots++;
        if (def.attached) compiledSlots++;
        if (def.oshiSkill) compiledSlots++;
        if (def.spOshiSkill) compiledSlots++;
        if (def.arts) compiledSlots += Object.keys(def.arts).length;
        if (sampleNums.length < 15 && (card.number.startsWith('hBP09') || card.number.startsWith('hBP10') || card.number.startsWith('hEB01') || card.number.startsWith('hSD20') || card.number.startsWith('hSD21'))) {
          sampleNums.push(card.number);
        }
      }
    }
    assert(compiledAny >= 250, `コンパイル可能カード数が少なすぎる: ${compiledAny}`);
    metrics = `card_data.json 有効ユニーク種: ${total} (非エール: ${nonCheer})\n`
      + `compileCard 非nullカード数: ${compiledAny} / コンパイル済スキル枠総数: ${compiledSlots}\n`
      + `新弾コンパイル例: ${sampleNums.join(', ')}`;
    console.log('[Phase3A Metrics]\n' + metrics);
  });

  const failed = results.filter((r) => !r.ok);
  console.log(`PHASE 3-A: ${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) console.error('FAILED:', failed);
  return { results, failed, metrics };
}
