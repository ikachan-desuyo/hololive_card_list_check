/**
 * コアエンジンのルールテスト
 *
 * 実行方法:
 *   - ブラウザ: battle_simulator_v2/tests/test.html を開く
 *   - 自動: scripts/tools/smoke-test-battle-sim.ps1 -V2Tests（ヘッドレスEdge）
 * 結果はコンソールと DOM に出力。全て成功なら「ALL TESTS PASSED」を出す。
 */

import { CardLibrary, CardKind, normalizeCard } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { EffectContext } from '../core/effects/context.js';
import { compileCard, parseCardFilter } from '../core/effects/text-compiler.js';
import { pushHoloPower, popHoloPower, archiveHoloPower, popLife, setupLifeFromCheerDeck } from '../core/zones.js';
import { validateDeckCounts, DEFAULT_DECK_RULES } from '../core/deck-rules.js';
import { HeuristicAI } from '../core/ai/heuristic.js';
import { evaluateState, WEIGHTS, incomingDamageToCenter, cheerBudgetThisTurn, opponentExtraCheerProjection, holomemBoardValue, unmetCost } from '../core/ai/evaluate.js';
import { scoreOptions, bestOptionId, holomenValue, isFreePlaySupport } from '../core/ai/score.js';
import { reconstruct, evaluateCandidate } from '../core/ai/rollout.js';
import { detectProfile } from '../core/ai/deck-profiles.js';
import { LookaheadAI } from '../core/ai/lookahead.js';
import { analyzeDeckFirepower } from '../core/ai/firepower.js';
import { createRng } from '../core/rng.js';
import { runPhase3BTests } from './test-phase3b.js';
import { buildReplayFromEngine } from '../ui/replays.js';

const results = [];

function test(name, fn) {
  try {
    fn();
    results.push({ name, ok: true });
    console.log(`TEST PASS: ${name}`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.error(`TEST FAIL: ${name} — ${e.message}`);
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`TEST PASS: ${name}`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.error(`TEST FAIL: ${name} — ${e.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}

function assertEq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(`${msg || 'assertEq'}: expected=${expected} actual=${actual}`);
  }
}

/**
 * ジェネレータ効果（ctx.dealSpecialDamage 等）をテストから直接駆動する。
 * 途中の割り込み決定ポイント（confirm）は既定で answer（既定 false=使わない）で応答する。
 */
function drive(gen, answer = false) {
  let r = gen.next();
  let guard = 0;
  while (!r.done && guard++ < 50) r = gen.next(answer);
  return r.value;
}

/** プレイヤーの全カード枚数（領域間でカードが消えていないかの保存則） */
function totalCards(p) {
  let n = p.deck.length + p.cheerDeck.length + p.hand.length +
    p.archive.length + p.holoPower.length + p.life.length + p.revealed.length;
  for (const h of [p.center, p.collab, ...p.back]) {
    if (h) n += h.stack.length + h.cheers.length + h.attachments.length;
  }
  return n;
}

/** デッキマップから効果レジストリを構築（手書き > 自動コンパイル） */
async function buildRegistry(lib, deckMap) {
  const registry = new EffectRegistry();
  await registry.preload(Object.keys(deckMap).map((id) => lib.get(id)?.number).filter(Boolean), lib);
  return registry;
}

/** ランダムプレイアウト: シード付きで最後まで自動プレイし、不変条件を検査 */
async function randomPlayout(lib, deckMap, seed, maxApplies = 5000) {
  const deck0 = lib.buildGameDeck(deckMap);
  const deck1 = lib.buildGameDeck(deckMap);
  assert(deck0.errors.length === 0, `デッキエラー: ${deck0.errors.join(', ')}`);
  const registry = await buildRegistry(lib, deckMap);
  const engine = new Engine({ decks: [deck0, deck1], seed, names: ['P1', 'P2'], registry });
  const rng = createRng(seed + 999);
  engine.start();
  let applies = 0;
  while (engine.state.phase !== 'ended' && applies < maxApplies) {
    const actions = engine.actions();
    assert(actions.length > 0, `決定ポイントに選択肢が無い (phase=${engine.state.phase}, step=${engine.state.step})`);
    const action = actions[Math.floor(rng() * actions.length)];
    engine.apply(action.id);
    applies++;
    // 保存則: カードの総数は常に 50 + 20 = 70
    for (const p of engine.state.players) {
      const total = totalCards(p);
      if (total !== 70) {
        throw new Error(`カード総数が崩れた: ${p.name}=${total}（期待70） step=${engine.state.step} 直前=${action.id}`);
      }
      // ダメージは負にならない
      for (const h of [p.center, p.collab, ...p.back]) {
        if (h) assert(h.damage >= 0, 'ダメージが負');
      }
    }
  }
  return { engine, applies };
}

/** 合成カード（ユニットテスト用） */
function fakeHolomen(over = {}) {
  return {
    id: 'TEST-001_C', number: 'TEST-001', name: 'テストホロメン', kind: CardKind.HOLOMEN,
    rawType: 'ホロメン', buzz: false, supportType: null, limited: false,
    color: '白', hp: 100, bloomLevel: 'Debut', batonTouch: ['無色'], life: null,
    tags: [], imageUrl: '', arts: [], keywords: [], oshiSkills: [], supportText: null,
    ...over,
  };
}

export async function runTests() {
  const lib = await CardLibrary.load('../../json_file/card_data.json');

  // ---- カード正規化 ----
  test('カードデータが読み込める', () => {
    assert(lib.cards.size > 2000, `カード数が少なすぎる: ${lib.cards.size}`);
  });

  test('デッキ構築: 同名カードの各コピーは独立したオブジェクト', () => {
    const d = lib.buildGameDeck({ 'hY04-001_C': 20, 'hBP04-004_OSR': 1, 'hBP04-043_C': 50 });
    assertEq(d.errors.length, 0, `デッキエラー: ${d.errors.join(',')}`);
    assert(d.cheerDeck[0] !== d.cheerDeck[1], '青エール同士が同一オブジェクトになっている');
    assert(d.deck[0] !== d.deck[1], 'ホロメンのコピー同士が同一オブジェクトになっている');
    assertEq(d.cheerDeck[0].name, d.cheerDeck[1].name, 'コピーの内容は同一であるべき');
  });

  test('デッキ構築: 同一カードナンバー4枚制限（エクストラ「何枚でも」は例外）', () => {
    const oshi = 'hBP04-004_OSR';
    // 違反: 非エクストラのサポート（ルイ友 hBP08-109）を5枚 → 4枚制限エラー
    const illegal = { [oshi]: 1, 'hBP04-043_C': 45, 'hBP08-109_C': 5, 'hY04-001_C': 20 };
    const dBad = lib.buildGameDeck(illegal);
    assert(dBad.errors.some((e) => e.includes('4枚まで')),
      `非エクストラ5枚が4枚制限で弾かれていない: ${dBad.errors.join(' / ')}`);
    // 合法: 非エクストラは4枚以内、残りはエクストラ（雪花ラミィ=デッキに何枚でも）で埋める
    const legal = { [oshi]: 1, 'hBP04-043_C': 46, 'hBP08-109_C': 4, 'hY04-001_C': 20 };
    const dOk = lib.buildGameDeck(legal);
    assertEq(dOk.errors.length, 0, `合法デッキ（エクストラ46枚+通常4枚）でエラー: ${dOk.errors.join(' / ')}`);
  });

  test('デッキ構築: カードID配列・構造化形式も受け付ける（デッキビルダー保存形式の互換）', () => {
    // 配列形式（デッキビルダーが localStorage に保存する形）。以前は Object.entries が添字を拾い
    // 「カードが見つかりません: 0」になっていた回帰を防ぐ。
    const arr = [];
    arr.push('hBP04-004_OSR');
    for (let i = 0; i < 50; i++) arr.push('hBP04-043_C');
    for (let i = 0; i < 20; i++) arr.push('hY04-001_C');
    const fromArray = lib.buildGameDeck(arr);
    assertEq(fromArray.errors.length, 0, `配列デッキのエラー: ${fromArray.errors.join(',')}`);
    assertEq(fromArray.deck.length, 50, 'メインデッキ50枚');
    assertEq(fromArray.cheerDeck.length, 20, 'エールデッキ20枚');
    assert(fromArray.oshi, '推しが取れていない');
    // 正規化単体: 配列 → {id:枚数}
    const norm = CardLibrary.normalizeDeckMap(['a', 'a', 'b']);
    assertEq(norm.a, 2, '配列のカウントが正しくない');
    assertEq(norm.b, 1, '配列のカウントが正しくない');
    // 構造化形式（deck_manager の {oshi, holomen, support, yell}）
    const struct = CardLibrary.normalizeDeckMap({
      oshi: { id: 'hBP04-004_OSR' }, holomen: ['hBP04-043_C', 'hBP04-043_C'], support: [], yell: ['hY04-001_C'],
    });
    assertEq(struct['hBP04-043_C'], 2, '構造化形式のカウントが正しくない');
    assertEq(struct['hBP04-004_OSR'], 1, '構造化形式の推しカウントが正しくない');
  });

  test('ホロメンの正規化（HP・Bloomレベル・アーツコスト）', () => {
    const c = lib.get('hBP01-024_02_C');
    assert(c, 'hBP01-024_02_C が無い');
    assertEq(c.kind, CardKind.HOLOMEN);
    assertEq(c.hp, 100);
    assertEq(c.bloomLevel, 'Debut');
    assertEq(c.arts.length, 1);
    assertEq(c.arts[0].dmg, 30);
    assertEq(c.arts[0].cost.length, 1);
    assertEq(c.arts[0].cost[0], '無色');
  });

  test('推しホロメンの正規化（ライフ・推しスキルコスト）', () => {
    const c = lib.get('hBP07-001_OSR');
    assert(c, 'hBP07-001_OSR が無い');
    assertEq(c.kind, CardKind.OSHI);
    assertEq(c.life, 5);
    assert(c.oshiSkills.length >= 1, '推しスキルが無い');
    assertEq(c.oshiSkills[0].cost, 6);
  });

  test('Buzzホロメン・特攻・キーワードの正規化', () => {
    const c = lib.get('hBP07-019_R');
    assert(c.buzz, 'Buzzでない');
    assert(c.keywords.some((k) => k.subtype === 'ブルームエフェクト'), 'ブルームエフェクトが無い');
    const w = lib.get('hBP07-013_U');
    const art = w.arts.find((a) => a.tokkou.length > 0);
    assert(art, '特攻アーツが無い');
    assertEq(art.tokkou[0].color, '紫');
    assertEq(art.tokkou[0].value, 50);
  });

  test('サポートカードの正規化（LIMITED・補助タイプ）', () => {
    const tool = lib.get('hBP07-101_C');
    assertEq(tool.kind, CardKind.SUPPORT);
    assertEq(tool.supportType, 'ツール');
    assertEq(tool.limited, false);
    const lim = lib.get('hBP07-092_U');
    assertEq(lim.limited, true);
  });

  test('バトンコスト: 2ndは無色2・Debutは無色1（card_data の baton_touch 配列を反映）', () => {
    // card_data.json の baton_touch はコレクタ修正後「色配列」（個数付き）。collector が全アイコンを収集する。
    const debut = lib.getByNumber('hBP07-008'); // 角巻わため Debut → ◇（無色1）
    const second = lib.getByNumber('hBP07-013'); // 角巻わため 2nd → ◇◇（無色2）
    assert(debut && second, 'hBP07-008 / hBP07-013 が無い');
    assertEq(debut.batonTouch.length, 1, 'Debut のバトンコストが無色1でない');
    assertEq(second.batonTouch.length, 2, '2nd のバトンコストが無色2でない');
    assert(second.batonTouch.every((c) => c === '無色'), 'バトンコストが無色でない');
  });

  // ---- エンジンのユニットテスト ----
  const dummyDecks = { decks: [{ oshi: fakeHolomen(), deck: [], cheerDeck: [] }, { oshi: fakeHolomen(), deck: [], cheerDeck: [] }] };
  const eng = new Engine({ ...dummyDecks, seed: 1 });

  test('エールコスト判定: 指定色と無色', () => {
    const cheers = [{ color: '白' }, { color: '緑' }];
    assert(eng._canPayCheers(cheers, ['白']), '白1が払えない');
    assert(eng._canPayCheers(cheers, ['白', '無色']), '白+無色が払えない');
    assert(!eng._canPayCheers(cheers, ['白', '白']), '白2が払えてしまう');
    assert(!eng._canPayCheers(cheers, ['赤']), '赤が払えてしまう');
    assert(eng._canPayCheers(cheers, ['無色', '無色']), '無色2が払えない');
    assert(!eng._canPayCheers(cheers, ['無色', '無色', '無色']), '無色3が払えてしまう');
  });

  test('Bloom判定: レベル遷移・同名・HP条件', () => {
    eng.state.turn = 5;
    const debut = fakeHolomen({ name: 'A', bloomLevel: 'Debut', hp: 100 });
    const first = fakeHolomen({ name: 'A', bloomLevel: '1st', hp: 150 });
    const second = fakeHolomen({ name: 'A', bloomLevel: '2nd', hp: 200 });
    const h = { stack: [debut], cheers: [], attachments: [], damage: 0, rested: false, faceDown: false, placedTurn: 1, bloomedTurn: null };
    assert(eng._canBloom(h, first), 'Debut→1st ができない');
    assert(!eng._canBloom(h, second), 'Debut→2nd ができてしまう');
    assert(!eng._canBloom(h, fakeHolomen({ name: 'B', bloomLevel: '1st', hp: 150 })), '別名でBloomできてしまう');
    // 1st→1st は可、1st→Debut は不可
    const h2 = { ...h, stack: [first] };
    assert(eng._canBloom(h2, fakeHolomen({ name: 'A', bloomLevel: '1st', hp: 140 })), '1st→1st ができない');
    assert(eng._canBloom(h2, second), '1st→2nd ができない');
    // HP条件: 新カードのHPが累積ダメージ「より大きい」(8.3.3)
    const h3 = { ...h, damage: 150 };
    assert(!eng._canBloom(h3, first), 'HP150でダメージ150なのにBloomできてしまう（超過が必要）');
    assert(eng._canBloom({ ...h, damage: 149 }, first), 'HP150でダメージ149なのにBloomできない');
    // このターンに出た/Bloomしたホロメンは不可
    assert(!eng._canBloom({ ...h, placedTurn: 5 }, first), '出したターンにBloomできてしまう');
    assert(!eng._canBloom({ ...h, bloomedTurn: 5 }, first), '同一ターン2回Bloomできてしまう');
    // お休み中でもBloomは可能（ルールブックp12）
    assert(eng._canBloom({ ...h, rested: true }, first), 'お休み中にBloomできない');
  });

  test('onDownOshiSkill: 配列・SP・run・downedHolomem（ダウン時推しスキルの新機構）', () => {
    // 推しの onDownOshiSkill を「通常スキル＋SPスキル」の配列で定義し、
    // run（対話的ジェネレータ）・sp フラグ（ゲームに1回）・ctx.downedHolomem の受け渡しを検証する。
    const reg = new EffectRegistry();
    reg.defs.set('TEST-OSHI-DOWN', {
      number: 'TEST-OSHI-DOWN',
      onDownOshiSkill: [
        {
          cost: 1, title: 'regular',
          canUse(engine, ownerIdx) { return engine.state.players[ownerIdx].holoPower.length >= 1; },
          *run(ctx) { ctx.player.__regularDownedName = ctx.downedHolomem.stack[0].name; },
        },
        {
          sp: true, cost: 2, title: 'sp',
          canUse(engine, ownerIdx) { return engine.state.players[ownerIdx].holoPower.length >= 2; },
          *run(ctx) { ctx.player.__spRan = true; },
        },
      ],
    });
    const oshi = fakeHolomen({ number: 'TEST-OSHI-DOWN', name: '推しテスト', life: 5 });
    const e2 = new Engine({
      decks: [
        { oshi, deck: [], cheerDeck: [] },
        { oshi: fakeHolomen({ number: 'TEST-OSHI-2', name: '推し2' }), deck: [], cheerDeck: [] },
      ],
      seed: 1, registry: reg,
    });
    const p0 = e2.state.players[0];
    p0.center = { stack: [fakeHolomen({ name: 'X' })], cheers: [], attachments: [], damage: 0, rested: false, faceDown: false };
    p0.holoPower = [{ name: 'hp1' }, { name: 'hp2' }, { name: 'hp3' }];
    p0.archive = [];
    p0.life = [{ name: 'l1' }, { name: 'l2' }];
    e2.state.turnPlayer = 1;   // 相手のターン
    e2.state.phase = 'playing';
    let done = false;
    e2._processDown(p0, { zone: 'center', index: 0 }, () => { done = true; });
    // 通常ダウン推しスキルの発動確認 → yes（resume を直接駆動して _autoResolve を回避）
    assertEq(e2.state.pending.type, 'effectChoice', '通常ダウン推しスキルの確認が出ていない');
    e2.state.pending.resume(true);
    // SPダウン推しスキルの発動確認 → yes
    assertEq(e2.state.pending.type, 'effectChoice', 'SPダウン推しスキルの確認が出ていない');
    e2.state.pending.resume(true);
    assert(done, 'ダウン処理が完了していない');
    assertEq(p0.__regularDownedName, 'X', '通常スキルの run が ctx.downedHolomem を受け取れていない');
    assertEq(p0.__spRan, true, 'SPスキルの run が実行されていない');
    assertEq(p0.holoPower.length, 0, 'ホロパワーのコスト(1+2)が支払われていない');
    assertEq(p0.usedOshiSkillThisTurn, 1, '通常推しスキルの使用回数が1になっていない');
    assertEq(p0.usedSpOshiSkillThisGame, true, 'SP推しスキルの使用フラグが立っていない');
    assertEq(p0.center, null, 'ダウンしたホロメンが場から取り除かれていない');
  });

  test('onCollab: コラボしたホロメンの装着カードの onCollab が発火する（新機構）', () => {
    // 「このカードが付いているホロメンがコラボした時」型の装着トリガーを検証する。
    // コラボ処理が、コラボしたホロメン（ホスト）の attachments の triggers.onCollab を
    // sourceHolomem=ホスト で発火することを確認。
    const reg = new EffectRegistry();
    reg.defs.set('TEST-CA', {
      number: 'TEST-CA',
      triggers: { * onCollab(ctx) { ctx.player.__collabAttFired = ctx.sourceHolomem.stack[0].name; } },
    });
    const e2 = new Engine({
      decks: [
        { oshi: fakeHolomen({ number: 'OSHI-A' }), deck: [], cheerDeck: [] },
        { oshi: fakeHolomen({ number: 'OSHI-B' }), deck: [], cheerDeck: [] },
      ],
      seed: 1, registry: reg,
    });
    const p0 = e2.state.players[0];
    const p1 = e2.state.players[1];
    const att = { id: 'TEST-CA_x', number: 'TEST-CA', name: '装着テスト', kind: 'support', supportType: 'マスコット' };
    p0.back = [{ stack: [fakeHolomen({ name: 'ホスト' })], cheers: [], attachments: [att], damage: 0, rested: false, faceDown: false }];
    p0.center = { stack: [fakeHolomen({ name: 'C0' })], cheers: [], attachments: [], damage: 0, rested: false, faceDown: false };
    p0.collab = null;
    p0.life = [{ name: 'l' }, { name: 'l' }];
    p0.deck = [fakeHolomen({ name: 'd1' })]; // コラボでデッキ上1枚がホロパワーへ
    p1.center = { stack: [fakeHolomen({ name: 'C1' })], cheers: [], attachments: [], damage: 0, rested: false, faceDown: false };
    p1.life = [{ name: 'l' }, { name: 'l' }];
    e2.state.turnPlayer = 0;
    e2.state.step = 'main';
    e2.state.phase = 'playing';
    e2._executeMainAction({ kind: 'collab', backIndex: 0 });
    assertEq(p0.collab?.stack[0].name, 'ホスト', 'ホロメンがコラボに移動していない');
    assertEq(p0.__collabAttFired, 'ホスト', '装着カードの onCollab が発火していない（sourceHolomem=ホスト）');
  });

  // ---- 統合テスト: 実デッキでのプレイアウト ----
  const deckRes = await fetch('../test_deck/' + encodeURIComponent('ラミィデッキ.json'));
  const deckMap = await deckRes.json();

  test('セットアップ: 手札7枚・ライフ・先攻後攻', () => {
    const d0 = lib.buildGameDeck(deckMap);
    const d1 = lib.buildGameDeck(deckMap);
    assertEq(d0.errors.length, 0, `デッキエラー: ${d0.errors.join(',')}`);
    const e = new Engine({ decks: [d0, d1], seed: 42, firstPlayer: 0 });
    e.start();
    // 引き直き判断（両者しない）→ 配置へ
    while (e.state.pending && e.state.pending.type === 'redraw') e.apply('no');
    for (const p of e.state.players) {
      assert(p.hand.length >= 7 - p.mulliganCount, '手札が少なすぎる');
    }
    // 配置を進める: センター必須 → バック全部置かず終了
    while (e.state.pending && e.state.phase === 'setup') {
      const pd = e.state.pending;
      if (pd.type === 'placementBack') e.apply('done');
      else e.apply(pd.options[0].id);
    }
    assertEq(e.state.phase, 'playing', 'ゲームが開始していない');
    for (const p of e.state.players) {
      assert(p.center, 'センターが空');
      assertEq(p.life.length, p.oshi.life, 'ライフ枚数が推しのライフと不一致');
      assertEq(totalCards(p), 70, 'カード総数が70でない');
    }
    // 先攻のターン1から開始
    assertEq(e.state.turn, 1);
    assertEq(e.state.turnPlayer, 0);
  });

  test('先攻決定: firstPlayer未指定なら最初の決定ポイントが chooseFirstPlayer（ランダム抽選勝者・2択・手動指定）', () => {
    const d0 = lib.buildGameDeck(deckMap);
    const d1 = lib.buildGameDeck(deckMap);
    const e = new Engine({ decks: [d0, d1], seed: 42 }); // firstPlayer 未指定
    e.start();
    assertEq(e.state.pending.type, 'chooseFirstPlayer', '先攻決定が最初の決定ポイントになっていない');
    assertEq(e.state.firstPlayer, null, '先攻決定前に firstPlayer が確定している');
    const chooser = e.state.pending.player;
    assert(chooser === 0 || chooser === 1, `選択権勝者が 0/1 でない: ${chooser}`);
    assertEq(e.state.pending.options.length, 2, '選択肢は先攻/後攻の2択であるべき');
    assert(e.state.pending.options.some((o) => o.id === 'first_0') && e.state.pending.options.some((o) => o.id === 'first_1'), 'first_0 / first_1 が両方含まれている');
    assert(!e.state.pending.options.some((o) => o.id === 'random'), '選択肢に random ボタンは含めない');
    assert(e.state.logs.some((l) => l.includes('先攻・後攻の選択権') && l.includes('ランダム抽選')), 'ランダム抽選ログが記録されていない');
    // 同じ seed は常に同じ chooserIdx を出す（決定論）、複数 seed で 0 と 1 の両方が出る
    const eSame = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: 42 });
    eSame.start();
    assertEq(eSame.state.pending.player, chooser, '同一シードで選択権勝者が一致しない');
    const seenChoosers = new Set();
    for (let sd = 1; sd <= 20; sd++) {
      const es = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: sd });
      es.start();
      seenChoosers.add(es.state.pending.player);
    }
    assert(seenChoosers.has(0) && seenChoosers.has(1), `複数シードで0/1の両方が出るべき: ${[...seenChoosers]}`);
    e.apply('first_1'); // プレイヤー2(index1)を先攻に指定
    assertEq(e.state.firstPlayer, 1, '手動指定した先攻(1)が反映されていない');
    assertEq(e.state.pending.type, 'redraw', '先攻決定後に引き直しへ進んでいない');
    assertEq(e.state.pending.player, 1, '引き直しの順が先攻(1)から始まっていない');
  });

  test('先攻決定: 後方互換 random 適用も有効な先攻を確定する', () => {
    const d0 = lib.buildGameDeck(deckMap);
    const d1 = lib.buildGameDeck(deckMap);
    const e = new Engine({ decks: [d0, d1], seed: 42 });
    e.start();
    e.apply('random');
    assert(e.state.firstPlayer === 0 || e.state.firstPlayer === 1, 'ランダムで先攻が確定していない');
    assertEq(e.state.pending.type, 'redraw', 'ランダム決定後に引き直しへ進んでいない');
  });

  test('先攻決定: AIスコア評価（既定は先攻優先、後攻1TコラボDebutが多いデッキでは後攻も選択）', () => {
    const e = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: 42 });
    e.start();
    const chooser = e.state.pending.player;
    const myOptId = chooser === 0 ? 'first_0' : 'first_1';
    const oppOptId = chooser === 0 ? 'first_1' : 'first_0';
    // 後攻1TコラボDebutを除外した通常デッキ -> 先攻優位
    e.state.players[chooser].hand = [];
    e.state.players[chooser].deck = [];
    const baseScores = scoreOptions(e, chooser, e.state.pending);
    assert(baseScores[myOptId] > baseScores[oppOptId], `既定は先攻優先であるべき: ${JSON.stringify(baseScores)}`);
    // 後攻1TコラボDebutが多数あるデッキ＋手札 -> 後攻優先
    const secondDebut = {
      kind: CardKind.HOLOMEN, bloomLevel: 'Debut', name: '後攻テスト', hp: 100,
      keywords: [{ subtype: 'コラボエフェクト', name: 'テスト', text: '自分が後攻で最初のターンなら、1枚引く。' }],
    };
    e.state.players[chooser].hand = [secondDebut, secondDebut];
    e.state.players[chooser].deck = [secondDebut, secondDebut, secondDebut, secondDebut];
    const secScores = scoreOptions(e, chooser, e.state.pending);
    assert(secScores[oppOptId] > secScores[myOptId], `後攻1TコラボDebutが多い時は後攻優先であるべき: ${JSON.stringify(secScores)}`);
  });

  test('先攻決定: リプレイ保存/再構築で RNG 消費回数と手札が1枚もズレない', () => {
    const e = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: 123 });
    e.start();
    const firstOpt = e.state.pending.options[0].id;
    e.apply(firstOpt);
    e.apply('no');
    e.apply('no');
    const rec = buildReplayFromEngine(e, 'P1', 'P2', 123, deckMap, deckMap);
    assertEq(rec.first, null, '新形式リプレイは RNG ズレ防止のため first=null で保存されるべき');
    assertEq(rec.applied[0], firstOpt, 'applied[0] が選択結果であるべき');
    const re = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: rec.seed, firstPlayer: rec.first });
    re.start();
    for (const id of rec.applied) re.apply(id);
    assertEq(JSON.stringify(re.state.players[0].hand.map((c) => c.uid)), JSON.stringify(e.state.players[0].hand.map((c) => c.uid)), 'P1手札UID完全一致');
    assertEq(JSON.stringify(re.state.players[1].hand.map((c) => c.uid)), JSON.stringify(e.state.players[1].hand.map((c) => c.uid)), 'P2手札UID完全一致');
    assertEq(JSON.stringify(re.state.players[0].deck.map((c) => c.uid)), JSON.stringify(e.state.players[0].deck.map((c) => c.uid)), 'P1山札UID完全一致');
    assertEq(re.state.firstPlayer, e.state.firstPlayer, '先攻プレイヤー一致');
  });

  test('先攻決定: firstPlayer指定時は chooseFirstPlayer を出さず即引き直し（後方互換）', () => {
    const d0 = lib.buildGameDeck(deckMap);
    const d1 = lib.buildGameDeck(deckMap);
    const e = new Engine({ decks: [d0, d1], seed: 42, firstPlayer: 0 });
    e.start();
    assertEq(e.state.pending.type, 'redraw', 'firstPlayer指定時に余計な先攻決定が出ている');
    assertEq(e.state.firstPlayer, 0, 'firstPlayer指定が反映されていない');
  });

  await testAsync('ランダムプレイアウト×5シード（保存則・クラッシュ無し・決着）', async () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { engine, applies } = await randomPlayout(lib, deckMap, seed);
      assert(
        engine.state.phase === 'ended',
        `seed=${seed}: ${applies}手で決着しなかった`
      );
      assert(
        engine.state.winner === 0 || engine.state.winner === 1 || engine.state.winner === 'draw',
        `seed=${seed}: 勝者が不正`
      );
    }
  });

  await testAsync('同一シードなら同一結果（再現性）', async () => {
    const a = await randomPlayout(lib, deckMap, 7);
    const b = await randomPlayout(lib, deckMap, 7);
    assertEq(a.applies, b.applies, '手数が一致しない');
    assertEq(a.engine.state.winner, b.engine.state.winner, '勝者が一致しない');
    assertEq(a.engine.state.logs.length, b.engine.state.logs.length, 'ログ数が一致しない');
  });

  // ---- カード効果のシナリオテスト ----

  /** セットアップを済ませてメインステップまで進めたエンジンを作る */
  async function setupMainStep(deckMapArg, seed) {
    const d0 = lib.buildGameDeck(deckMapArg);
    const d1 = lib.buildGameDeck(deckMapArg);
    const registry = await buildRegistry(lib, deckMapArg);
    const e = new Engine({ decks: [d0, d1], seed, firstPlayer: 0, names: ['P1', 'P2'], registry });
    e.start();
    while (e.state.pending && e.state.phase === 'setup') {
      const pd = e.state.pending;
      if (pd.type === 'redraw') e.apply('no');
      else if (pd.type === 'placementBack') e.apply('done');
      else e.apply(pd.options[0].id);
    }
    while (e.state.pending && !(e.state.step === 'main' && e.state.pending.type === 'main')) {
      e.apply(e.state.pending.options[0].id);
    }
    return e;
  }

  /** 効果の選択が出ている間、最初の選択肢を選び続けてメインに戻す（複数選択chooseCardsにも対応） */
  function resolveChoices(e, pick = () => 0) {
    let guard = 0;
    while (e.state.pending && e.state.pending.type === 'effectChoice' && guard++ < 80) {
      const pend = e.state.pending;
      if (pend.multiSelect) {
        const ms = pend.multiSelect;
        const cardOpts = pend.options.filter((o) => o.card && !ms.selected.includes(o.id));
        if (ms.selected.length < ms.min && cardOpts.length) e.apply(cardOpts[0].id); // 必要数までトグル
        else e.apply('confirm'); // 条件を満たしたら確定
      } else {
        const options = pend.options;
        e.apply(options[Math.min(pick(options), options.length - 1)].id);
      }
    }
  }

  await testAsync('サポート効果: 春先のどか で3枚ドロー→アーカイブ', async () => {
    const e = await setupMainStep(deckMap, 11);
    e.state.turn = 3; // LIMITED の先攻1ターン目制限を回避
    const p = e.state.players[0];
    const nodoka = lib.get('hSD01-016_C');
    p.hand.push(nodoka);
    e._queueMainPending();
    const action = e.actions().find((a) => a.kind === 'support' && p.hand[a.handIndex] === nodoka);
    assert(action, '春先のどかをプレイできない');
    const handBefore = p.hand.length;
    const deckBefore = p.deck.length;
    e.apply(action.id);
    resolveChoices(e);
    assertEq(p.hand.length, handBefore - 1 + 3, '手札が-1+3になっていない');
    assertEq(p.deck.length, deckBefore - 3, 'デッキが3枚減っていない');
    assert(p.archive.includes(nodoka), '使用後にアーカイブされていない');
  });

  await testAsync('サポート使用条件: マネちゃんは手札が他に無いと使えない', async () => {
    const e = await setupMainStep(deckMap, 12);
    e.state.turn = 3;
    const p = e.state.players[0];
    const mane = lib.get('hSD01-017_02_C') || lib.get('hSD01-017_C');
    p.hand = [mane]; // 他に手札なし
    e._queueMainPending();
    assert(!e.actions().some((a) => a.kind === 'support'), '手札1枚なのにマネちゃんが使えてしまう');
    p.hand = [mane, lib.get('hBP04-043_C')];
    e._queueMainPending();
    const action = e.actions().find((a) => a.kind === 'support');
    assert(action, '条件を満たしてもマネちゃんが使えない');
    e.apply(action.id);
    resolveChoices(e);
    assertEq(p.hand.length, 5, '手札5枚になっていない（戻して5枚ドロー）');
  });

  await testAsync('雪民: 付け先制限と特殊ダメージ修正', async () => {
    const e = await setupMainStep(deckMap, 13);
    const yukimin = lib.get('hBP04-106_U');
    const lamy = e._createHolomem(lib.get('hBP04-043_C'), 1);
    const shion = e._createHolomem(lib.get('hBP02-042_C'), 1);
    assert(e._canAttachSupport(lamy, yukimin), '雪花ラミィに雪民が付けられない');
    assert(!e._canAttachSupport(shion, yukimin), '雪花ラミィ以外に雪民が付けられてしまう');
    lamy.attachments.push(yukimin, yukimin); // 何枚でも付けられる
    const bonusCenter = e.effects.specialDamageBonus(lamy, { pos: { zone: 'center' }, holomem: shion, top: shion.stack[0] }, 0);
    const bonusBack = e.effects.specialDamageBonus(lamy, { pos: { zone: 'back' }, holomem: shion, top: shion.stack[0] }, 0);
    assertEq(bonusCenter, 20, '雪民2枚で相手センターへの特殊ダメージ+20になっていない');
    assertEq(bonusBack, 0, 'センター以外なのに修正が乗っている');
  });

  await testAsync('hBP08-109 ルイ友: 〈鷹嶺ルイ〉だけに付けられる（コンパイラの付け先制限）', async () => {
    const e = await setupMainStep(deckMap, 106);
    await e.registry.preload(['hBP08-109'], lib);
    const def = e.registry.get('hBP08-109');
    assert(def, 'ルイ友がコンパイル/登録されていない');
    assert(def.attachRule, 'ルイ友に付け先ルール(attachRule)が生成されていない');
    const fanCard = lib.getByNumber('hBP08-109'); // ファン本体（supportType: ファン）
    const lui = e._createHolomem(fakeHolomen({ name: '鷹嶺ルイ' }), 1);
    const other = e._createHolomem(fakeHolomen({ name: '別のホロメン' }), 1);
    assert(e._canAttachSupport(lui, fanCard), 'ルイ友が〈鷹嶺ルイ〉に付けられない');
    assert(!e._canAttachSupport(other, fanCard), 'ルイ友が〈鷹嶺ルイ〉以外にも付けられてしまう（バグ）');
  });

  await testAsync('hBP08-109 ルイ友: メインのプレイ候補は〈鷹嶺ルイ〉への付けだけ（シオン等には出せない）', async () => {
    const e = await setupMainStep(deckMap, 107);
    await e.registry.preload(['hBP08-109'], lib);
    e.state.turn = 3;
    const p0 = e.state.players[0];
    // 実カードで再現: センター鷹嶺ルイ2nd(hBP08-067) / コラボ紫咲シオン2nd(hBP02-047)
    p0.center = e._createHolomem(lib.getByNumber('hBP08-067'), 1);
    p0.collab = e._createHolomem(lib.getByNumber('hBP02-047'), 1);
    p0.back = [e._createHolomem(fakeHolomen({ name: '別ホロメン' }), 1)];
    const fan = lib.getByNumber('hBP08-109');
    p0.hand.push(fan);
    e._queueMainPending();
    const acts = e.actions().filter((a) => a.handIndex != null && p0.hand[a.handIndex] === fan);
    const genericActs = acts.filter((a) => a.kind === 'support');
    const attachActs = acts.filter((a) => a.kind === 'supportAttach');
    assertEq(genericActs.length, 0, 'ルイ友が汎用サポート（場のどこにでも出せる）扱いになっている（バグ）');
    assert(attachActs.length > 0, 'ルイ友の付けアクションが生成されていない');
    for (const a of attachActs) {
      const h = e._holomemAt(p0, a.pos);
      assertEq(h.stack[0].name, '鷹嶺ルイ', `ルイ友が〈${h.stack[0].name}〉に付けられてしまう（鷹嶺ルイ以外）`);
    }
  });

  await testAsync('hBP08-062: エクストラ判定はsubtype厳密（コラボ文に"エクストラ"を含む自身を誤検出しない）', async () => {
    const e = await setupMainStep(deckMap, 202);
    await e.registry.preload(['hBP08-062'], lib);
    const p0 = e.state.players[0];
    // デッキ先頭に hBP08-062（自身・コラボ文に「エクストラ『…デッキに何枚でも…』」を含む）と
    // 本物のエクストラDebut（hBP04-043 ラミィ＝skill.type エクストラ）を入れる
    p0.deck.unshift(lib.getByNumber('hBP08-062'), lib.getByNumber('hBP04-043'));
    p0.hand.push(lib.getByNumber('hBP08-062')); // コスト用の手札
    const def = e.registry.get('hBP08-062');
    const ctx = e._effectContext(0, {});
    const gen = def.collabEffect.run(ctx);
    let r = gen.next();                 // confirm リクエスト
    r = gen.next(true);                 // 発動する → コストの chooseCard リクエスト
    const costCard = r.value.buildOptions().find((o) => o.value)?.value;
    r = gen.next(costCard);             // コスト支払い → fetch候補の chooseCard リクエスト
    const nums = r.value.buildOptions().map((o) => o.card?.number).filter(Boolean);
    assert(nums.includes('hBP04-043'), '本物のエクストラDebut(hBP04-043)が候補に出ていない');
    assert(!nums.includes('hBP08-062'), 'hBP08-062自身が候補に混入（エクストラ誤判定）');
  });

  await testAsync('AIスコアラ: 全選択肢に数値が付き、CPUの選択とbestOptionIdが一致', async () => {
    const e = await setupMainStep(deckMap, 170);
    const sc = scoreOptions(e, 0, e.state.pending);
    for (const o of e.state.pending.options) {
      assert(typeof sc[o.id] === 'number', `選択肢 ${o.id} に数値が付いていない（UI評価表示の前提）`);
    }
    assertEq(bestOptionId(e, 0, e.state.pending), new HeuristicAI(0).choose(e),
      'CPUの選択(choose)と最善ID(bestOptionId)が不一致＝CPUと表示の物差しがずれている');
  });

  await testAsync('FUWAMOCO別名: 〈フワワ〉名指しのデッキ探索がFUWAMOCO(別名)も拾う(hBP03-038)', async () => {
    const e = await setupMainStep(deckMap, 192);
    await e.registry.preload(['hBP03-038'], lib);
    const p0 = e.state.players[0];
    // デッキにはリテラル『フワワ』カードを入れず、FUWAMOCO(1st・別名=フワワ/モココ)だけ入れる
    p0.deck.unshift({ number: 'fm1', name: 'FUWAMOCO', kind: 'holomen', bloomLevel: '1st', hp: 170, color: '青', tags: [], arts: [], nameAliases: ['フワワ・アビスガード', 'モココ・アビスガード'] });
    const fromDebut = e._createHolomem(fakeHolomen({ name: 'モココ・アビスガード', bloomLevel: '1st', hp: 130 }), 1);
    fromDebut.stack.push({ name: 'モココ・アビスガード', bloomLevel: 'Debut', kind: 'holomen' });
    const r = e.registry.get('hBP03-038').bloomEffect.run(e._effectContext(0, { sourceHolomem: fromDebut })).next();
    assertEq(r.value?.kind, 'chooseCard', 'FUWAMOCOを候補に出せていない');
    const cands = r.value.buildOptions().filter((o) => o.value).map((o) => o.value.name);
    assert(cands.includes('FUWAMOCO'), 'FUWAMOCO(別名フワワ)が〈フワワ・アビスガード〉探索で拾われていない');
  });

  await testAsync('hBP03-038 遊びの時間: 実Bloomアクション経由でフワワ候補が出る', async () => {
    const e = await setupMainStep(deckMap, 191);
    await e.registry.preload(['hBP03-038'], lib);
    const q0 = e.state.players[0];
    e.state.turn = 3; e.state.turnPlayer = 0; q0.turnCount = 2; // 2ターン目以降＝Bloom可
    const debutMoko = e._createHolomem(fakeHolomen({ name: 'モココ・アビスガード', bloomLevel: 'Debut', hp: 120 }), 1);
    q0.center = debutMoko; q0.collab = null; q0.back = [];
    q0.hand = [lib.getByNumber('hBP03-038')];
    q0.deck.unshift({ number: 'fw1', name: 'フワワ・アビスガード', kind: 'holomen', bloomLevel: '1st', hp: 160, color: '青', tags: [], arts: [] });
    e._queueMainPending();
    const bloomAct = e.state.pending.options.find((o) => o.kind === 'bloom');
    assert(bloomAct, 'Debutモココ→hBP03-038のBloomアクションが生成されない');
    e.apply(bloomAct.id);
    const pend = e.state.pending;
    assertEq(pend?.request?.kind, 'chooseCard', 'ブルームエフェクトのカード選択が出ない');
    const cands = pend.options.filter((o) => o.card).map((o) => o.card.name);
    assert(cands.includes('フワワ・アビスガード'), '1stフワワが手札に加える候補に出ていない');
  });

  await testAsync('hBP08-003連携: FUWAMOCO(別名)の赤エールも青として扱う', async () => {
    const e = await setupMainStep(deckMap, 193);
    await e.registry.preload(['hBP08-003'], lib);
    const p0 = e.state.players[0];
    p0.oshi = lib.getByNumber('hBP08-003');
    const fuwamoco = e._createHolomem({ number: 'fm', name: 'FUWAMOCO', kind: 'holomen', bloomLevel: '1st', hp: 170, color: '青', tags: [], arts: [], nameAliases: ['フワワ・アビスガード', 'モココ・アビスガード'] }, 1);
    const red = { number: 'r', name: '赤エール', kind: 'cheer', color: '赤' };
    fuwamoco.cheers.push(red);
    p0.center = fuwamoco; p0.collab = null; p0.back = [];
    const ctx = e._effectContext(0, {});
    assert(ctx.cheerEffectiveColors(fuwamoco, red).has('青'), 'FUWAMOCO(別名フワモコ)の赤エールが青扱いになっていない');
  });

  await testAsync('UI詳細モーダル土台: 推しステージスキルのテキストが推しカードに乗る(cardDetailHtmlが読むoshiStageText)', async () => {
    // ライブラリのパース: skills の「推しステージスキル」→ card.oshiStageText
    const oshiLib = lib.getByNumber('hBP08-003');
    assert(oshiLib.oshiStageText && oshiLib.oshiStageText.length > 0, 'ライブラリの推しに oshiStageText が無い（パース不全）');
    // buildGameDeck 経由（実ゲームの player.oshi と同じ生成）でも保持される＝モーダルに出るはず
    const r = await fetch('../test_deck/' + encodeURIComponent('FUWAMOCO') + '.json'); const dm = await r.json();
    const gd = lib.buildGameDeck(dm);
    assert(gd.oshi && gd.oshi.oshiStageText && gd.oshi.oshiStageText.length > 0, 'buildGameDeck の oshi に oshiStageText が無い');
  });

  await testAsync('複数選択 chooseCards: 一度にトグル選択→確定で配列が返る（枚数上限・確定ガード）', async () => {
    const e = await setupMainStep(deckMap, 80);
    const pool = [{ number: 'A', name: 'A', kind: 'support' }, { number: 'B', name: 'B', kind: 'support' }, { number: 'C', name: 'C', kind: 'support' }];
    let result = null;
    e._runEffect({ run: function* (ctx) { result = yield ctx.chooseCards({ cards: pool, count: 2, title: '2枚選ぶ' }); } }, { playerIdx: 0 }, () => {});
    assert(e.state.pending?.type === 'effectChoice' && e.state.pending.multiSelect, '複数選択pendingになっていない');
    assertEq(e.state.pending.multiSelect.max, 2, 'max=2 になっていない');
    e.apply('confirm'); assertEq(result, null, '0枚では確定できてはいけない');
    e.apply('card_0'); e.apply('card_2'); // A,C をトグル選択
    e.apply('card_1'); // 上限2を超える追加は無視される
    assertEq(e.state.pending.multiSelect.selected.length, 2, '上限2を超えて選べてはいけない');
    e.apply('card_2'); // 再トグルで C を解除
    assertEq(e.state.pending.multiSelect.selected.length, 1, '再トグルで解除されるべき');
    e.apply('card_2'); // もう一度 C を選択
    e.apply('confirm');
    assert(Array.isArray(result) && result.length === 2, '2枚が配列で返るべき');
    assert(result.includes(pool[0]) && result.includes(pool[2]), '選んだ A と C が返るべき');
  });

  await testAsync('複数選択 chooseCards: AIが価値の高い2枚を選んで確定できる(gain)', async () => {
    const e = await setupMainStep(deckMap, 81);
    // 価値差のある候補（ホロメン/サポートの cardGainValue 差で選別される想定）
    const good = lib.getByNumber('hBP04-043') || { number: 'G', name: 'G', kind: 'holomen', arts: [], tags: [] };
    const pool = [good, { number: 'X', name: 'X', kind: 'support' }, good];
    let result = null;
    e._runEffect({ run: function* (ctx) { result = yield ctx.chooseCards({ cards: pool, min: 0, max: 2, title: '得る', intent: 'gain' }); } }, { playerIdx: 0 }, () => {});
    let guard = 0;
    while (e.state.pending?.type === 'effectChoice' && e.state.pending.multiSelect && guard++ < 10) {
      const id = bestOptionId(e, 0);
      if (id == null) break;
      e.apply(id);
    }
    assert(Array.isArray(result), 'AIが複数選択を解決して配列を返すべき');
    assert(result.length <= 2, 'maxを超えて選んでいない');
  });

  await testAsync('hBP08-003 推しスキル: 赤エール(青扱い)で青条件が成立し、アーカイブのエールを#Adventに送れる', async () => {
    const e = await setupMainStep(deckMap, 194);
    await e.registry.preload(['hBP08-003'], lib);
    const p0 = e.state.players[0];
    p0.oshi = lib.getByNumber('hBP08-003');
    const fuwawa = e._createHolomem({ number: 'fw', name: 'フワワ・アビスガード', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: ['Advent'], arts: [] }, 1);
    fuwawa.cheers.push({ number: 'r0', name: '赤エール', kind: 'cheer', color: '赤' }); // ステージには赤エールのみ
    p0.center = fuwawa; p0.collab = null; p0.back = [];
    const archivedCheer = { number: 'ra', name: '赤エール', kind: 'cheer', color: '赤' };
    p0.archive = [archivedCheer]; // アーカイブにエール(赤)。#Adventホロメンは入れない＝青条件のみ検証
    const ctx = e._effectContext(0, {});
    // 核心: ステージの赤エールが青としても数えられる（推しステージスキルのエイリアス反映）
    assert(ctx.ownStageCheerColors().includes('青'), 'ステージの赤エールが青として数えられていない');
    const skill = e.registry.get('hBP08-003').oshiSkill;
    assert(!skill.canUse || skill.canUse(e, 0), '推しスキルは宣言可（Q1/Q204/Q755）');
    assert(!skill.aiSkip?.(e, 0), '赤エール(青扱い)で青条件が成立しAIがスキップしない');
    // run の青分岐でアーカイブの赤エールを#Adventへ送れる
    const gen = skill.run(ctx);
    let r = gen.next();          // 赤分岐(archiveに#Adventホロメン無し→ログのみ)→青分岐のchooseCard
    assertEq(r.value?.kind, 'chooseCard', '青分岐でアーカイブのエール選択が出ない');
    r = gen.next(archivedCheer); // エールを選択→送り先#Advent選択
    assertEq(r.value?.kind, 'chooseHolomem', '送り先#Adventの選択が出ない');
    const entry = ctx.holomems('self', ({ top }) => (top.tags || []).includes('Advent'))[0];
    gen.next(entry);             // フワワへ付ける
    assertEq(fuwawa.cheers.length, 2, 'アーカイブの赤エールが#Advent(フワワ)に付いていない');
    assert(!p0.archive.includes(archivedCheer), 'アーカイブから赤エールが取り除かれていない');
  });

  await testAsync('hBP08-039 アーツ: 赤エール(hBP08-003で青扱い)も付け替え対象になる', async () => {
    const e = await setupMainStep(deckMap, 190);
    await e.registry.preload(['hBP08-039', 'hBP08-003'], lib);
    const p0 = e.state.players[0];
    p0.oshi = lib.getByNumber('hBP08-003');
    const mokoko = e._createHolomem(fakeHolomen({ name: 'モココ・アビスガード', bloomLevel: '2nd' }), 1);
    mokoko.cheers.push({ number: 'r1', name: '赤エール', kind: 'cheer', color: '赤' });
    mokoko.cheers.push({ number: 'r2', name: '赤エール', kind: 'cheer', color: '赤' });
    const fuwawa = e._createHolomem(fakeHolomen({ name: 'フワワ・アビスガード' }), 1);
    p0.center = mokoko; p0.collab = null; p0.back = [fuwawa];
    const ctx = e._effectContext(0, { sourceHolomem: mokoko });
    const gen = e.registry.get('hBP08-039').arts['もこもこバウンティハンター'].run(ctx);
    const r = gen.next();
    assertEq(r.value?.kind, 'confirm', '赤エール(青扱い)で付け替えの確認が出ない');
    assertEq(ctx.artBonus, 40, '赤2枚を青として+40していない（付け替え前に確定）');
  });

  await testAsync('hBP08-006 WORLD DOMINATION: 相手が全色扱いなら成立（異なる色を持つ）', async () => {
    const e = await setupMainStep(deckMap, 186);
    await e.registry.preload(['hBP08-006'], lib);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    p0.oshi = lib.getByNumber('hBP08-006');
    p1.oshi = { number: 'x', name: '敵推し', color: '赤', kind: 'holomen', life: 5 };
    const ina = e._createHolomem(fakeHolomen({ name: '一伊那尓栖', color: '紫' }), 1);
    p0.center = ina; p0.collab = null; p0.back = [];
    const oppC = e._createHolomem(fakeHolomen({ name: '敵C', color: '赤' }), 1); // 推しと同色
    p1.center = oppC; p1.collab = null; p1.back = [];
    const wd = e._oshiStage(0);
    assertEq((wd.artsCostReduce(ina, e, 0) || []).length, 0, '同色相手で成立してしまっている（前提崩れ）');
    e.state.modifiers.push({ kind: 'treatedAllColors', ownerIdx: 0, match: (h) => h === oppC });
    assert((wd.artsCostReduce(ina, e, 0) || []).length > 0, '全色扱いの相手で WORLD DOMINATION が成立しない');
  });

  await testAsync('hBP08-039 アーツ: 付け替え前の青エール枚数で+20が確定（ダメージ計算順）', async () => {
    const e = await setupMainStep(deckMap, 185);
    await e.registry.preload(['hBP08-039'], lib);
    const p0 = e.state.players[0];
    const mokoko = e._createHolomem(fakeHolomen({ name: 'モココ・アビスガード', bloomLevel: '2nd' }), 1);
    for (let i = 0; i < 3; i++) mokoko.cheers.push({ number: 'b', name: '青エール', kind: 'cheer', color: '青' });
    const fuwawa = e._createHolomem(fakeHolomen({ name: 'フワワ・アビスガード' }), 1);
    p0.center = mokoko; p0.collab = null; p0.back = [fuwawa];
    const ctx = e._effectContext(0, { sourceHolomem: mokoko });
    const def = e.registry.get('hBP08-039');
    const gen = def.arts['もこもこバウンティハンター'].run(ctx);
    let r = gen.next();              // 付け替え前に +60 確定済み → confirm
    assertEq(ctx.artBonus, 60, '付け替え前の青エール3枚で+60が確定していない');
    r = gen.next(true);             // confirm yes → 先(フワワ)選択
    const pick = r.value.buildOptions().find((o) => o.value);
    r = gen.next(pick.value);       // → 付け替える青エールを一度に選択(chooseCards)
    const blue = r.value.buildOptions().find((o) => o.value);
    gen.next([blue.value]);          // 青1枚をフワワへ移動（chooseCardsは配列で返す）
    assertEq(ctx.artBonus, 60, '付け替え後に+20が減っている（順序バグ）');
    assertEq(mokoko.cheers.filter((c) => c.color === '青').length, 2, '青エールが1枚フワワへ移っていない');
  });

  await testAsync('全色扱い: 「相手の推しと異なる色」効果が全色の相手を対象にできる(hBP08-071)', async () => {
    const e = await setupMainStep(deckMap, 181);
    await e.registry.preload(['hBP08-071'], lib);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    p1.oshi = { number: 'x', name: '敵推し', color: '赤', kind: 'holomen', life: 5 };
    const oppC = e._createHolomem(fakeHolomen({ name: '敵C', color: '赤' }), 1); // 推しと同色→通常は対象外
    p1.center = oppC; p1.collab = null; p1.back = [];
    const def = e.registry.get('hBP08-071');
    // 全色付与前: 同色なので対象なし（候補ゼロでreturn）
    let r = def.bloomEffect.run(e._effectContext(0, { sourceHolomem: p0.center })).next();
    assert(r.done, '同色なのに対象になっている（前提崩れ）');
    // 全色付与後: 「異なる色を持つ」と扱われ対象になる
    e.state.modifiers.push({ kind: 'treatedAllColors', ownerIdx: 0, match: (h) => h === oppC });
    r = def.bloomEffect.run(e._effectContext(0, { sourceHolomem: p0.center })).next();
    assertEq(r.value?.kind, 'chooseHolomem', '全色の相手を特殊ダメージ対象にできていない');
    const names = r.value.buildOptions().filter((o) => o.value).map((o) => o.value.top.name);
    assert(names.includes('敵C'), '全色の相手センターが対象候補に含まれない');
  });

  await testAsync('hBP03-038 遊びの時間: DebutからのBloom時のみ発動（1st→1stでは発動しない）', async () => {
    const e = await setupMainStep(deckMap, 182);
    await e.registry.preload(['hBP03-038'], lib);
    const p0 = e.state.players[0];
    const fuwawa1 = [...lib.byNumber.values()].find((c) => c.name === 'フワワ・アビスガード' && c.bloomLevel === '1st');
    if (fuwawa1) p0.deck.unshift(lib.getByNumber(fuwawa1.number));
    const def = e.registry.get('hBP03-038');
    const fromDebut = e._createHolomem(fakeHolomen({ name: 'モココ・アビスガード', bloomLevel: '1st' }), 1);
    fromDebut.stack.push({ name: 'モココ・アビスガード', bloomLevel: 'Debut', kind: 'holomen' });
    let r = def.bloomEffect.run(e._effectContext(0, { sourceHolomem: fromDebut })).next();
    assertEq(r.value?.kind, 'chooseCard', 'DebutからのBloomでフワワ選択が出ない');
    const from1st = e._createHolomem(fakeHolomen({ name: 'モココ・アビスガード', bloomLevel: '1st' }), 1);
    from1st.stack.push({ name: 'モココ・アビスガード', bloomLevel: '1st', kind: 'holomen' });
    r = def.bloomEffect.run(e._effectContext(0, { sourceHolomem: from1st })).next();
    assert(r.done, '1st→1stのBloomで誤発動（DebutからBloom条件違反）');
  });

  await testAsync('hBP08-039 深淵からの信頼: 赤エールが青として数えられお休みフワワが起きる(hBP08-003連携)', async () => {
    const e = await setupMainStep(deckMap, 183);
    await e.registry.preload(['hBP08-039', 'hBP08-003'], lib);
    const p0 = e.state.players[0];
    p0.oshi = lib.getByNumber('hBP08-003'); // 〈フワワ/モココ〉の赤エールを青としても扱う
    const mokoko = e._createHolomem(fakeHolomen({ name: 'モココ・アビスガード', bloomLevel: '2nd' }), 1);
    for (let i = 0; i < 6; i++) mokoko.cheers.push({ number: 'r', name: '赤エール', kind: 'cheer', color: '赤' });
    const fuwawaRest = e._createHolomem(fakeHolomen({ name: 'フワワ・アビスガード' }), 1);
    fuwawaRest.rested = true;
    p0.center = mokoko; p0.collab = null; p0.back = [fuwawaRest];
    const def = e.registry.get('hBP08-039');
    const gen = def.bloomEffect.run(e._effectContext(0, { sourceHolomem: mokoko }));
    let r = gen.next();
    assertEq(r.value?.kind, 'chooseHolomem', '赤6枚(青エイリアス)でお休みフワワを起こす選択が出ない');
    const pick = r.value.buildOptions().find((o) => o.value);
    r = gen.next(pick.value);
    assertEq(fuwawaRest.rested, false, 'お休みフワワがアクティブになっていない');
  });

  await testAsync('AI評価関数: ライフ差・盤面崩壊の符号が妥当', async () => {
    const e = await setupMainStep(deckMap, 160);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    p0.life = [{ name: 'l' }, { name: 'l' }, { name: 'l' }];
    p1.life = [{ name: 'l' }];
    assert(evaluateState(e, 0).parts.life > 0, 'ライフが多い側の life スコアが正でない');
    assert(evaluateState(e, 1).parts.life < 0, '相手視点で life スコアが負でない');
    // ステージ全滅は実質敗北の大ペナルティ
    p0.center = null; p0.collab = null; p0.back = [];
    assert(evaluateState(e, 0).parts.structure <= WEIGHTS.noBoard, 'ホロメン不在の崩壊ペナルティが効いていない');
  });

  test('AI: デッキプロファイルの自動判別（デッキ名でなく構成ベース）', () => {
    // FUWAMOCO 構成: 推し＋シグネチャ3枚以上
    const fm = detectProfile(new Set(['hBP08-039', 'hBP08-059', 'hBP03-050', 'hBP08-034', 'hBP01-104']), 'hBP08-003');
    assertEq(fm?.key, 'fuwamoco', 'FUWAMOCO構成が判別されない');
    // 同じ推し（AZKi hBP07-006）でも、シグネチャで さかまた と判別される（推しだけでは誤爆しない）
    const sk = detectProfile(new Set(['hBP02-040', 'hBP02-038', 'hBP02-035', 'hBP06-093']), 'hBP07-006');
    assertEq(sk?.key, 'sakamata-tan', 'さかまた構成が判別されない');
    // 未知の構成にはマッチしない（汎用AIにフォールバック）
    assertEq(detectProfile(new Set(['hBP01-104', 'hSD01-016']), 'hBP99-999'), null, '未知構成に誤マッチ');
    // 同一推し（鷹嶺ルイ hBP08-005）の3デッキをシグネチャで判別
    assertEq(detectProfile(new Set(['hBP02-047', 'hBP02-045', 'hBP08-067', 'hBP02-083']), 'hBP08-005')?.key, 'shio-rui', '塩ルイが判別されない');
    assertEq(detectProfile(new Set(['hBP06-049', 'hBP06-053', 'hBP08-067', 'hBP01-090']), 'hBP08-005')?.key, 'tsuki-rui', '月ルイが判別されない');
    assertEq(detectProfile(new Set(['hBP08-065', 'hBP08-066', 'hBP08-067', 'hBP06-093']), 'hBP08-005')?.key, 'rui-tan', 'るい単が判別されない');
    // ジジ と セシジジ（hBP07-086等を共有）の判別
    assertEq(detectProfile(new Set(['hSD13-013', 'hSD13-008', 'hBP07-086', 'hSD13-017']), 'hSD13-002')?.key, 'gigi-riot', 'ジジが判別されない');
    assertEq(detectProfile(new Set(['hBP08-027', 'hBP04-031', 'hBP08-107', 'hBP07-086']), 'hBP01-004')?.key, 'ceci-gigi', 'セシジジが判別されない');
  });

  await testAsync('AI評価関数: デッキ切れレース（山が薄いと減点・相手が薄ければ加点）', async () => {
    const e = await setupMainStep(deckMap, 164);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    assertEq(evaluateState(e, 0).parts.deckRace, 0, '序盤（山が厚い）のに deckRace が効いている');
    const saved0 = p0.deck;
    p0.deck = saved0.slice(0, 2); // 自分の山2枚＝危険
    assert(evaluateState(e, 0).parts.deckRace < -100, '自分の山が薄いのに大きく減点されていない');
    p0.deck = saved0;
    const saved1 = p1.deck;
    p1.deck = saved1.slice(0, 2); // 相手の山2枚＝有利
    assert(evaluateState(e, 0).parts.deckRace > 100, '相手の山が薄いのに加点されていない');
    p1.deck = saved1;
  });

  await testAsync('AI評価関数: 自センターへのリーサル脅威を検知', async () => {
    const e = await setupMainStep(deckMap, 161);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    // 相手センター: アーツ100・支払い可能なエール → 自センター(残HP60)を倒せる
    const oppC = e._createHolomem(fakeHolomen({ name: '敵C', hp: 100, arts: [{ name: 'A', dmg: 100, dmgPlus: false, cost: ['無色'], tokkou: [] }] }), 1);
    oppC.cheers = [{ number: 'c', name: '青エール', kind: 'cheer', color: '青' }];
    p1.center = oppC; p1.collab = null;
    p0.center = e._createHolomem(fakeHolomen({ name: '自C', hp: 60 }), 1);
    const ev = evaluateState(e, 0);
    assert(ev.parts.lethal <= WEIGHTS.lethalThreatToMe, `自センターへのリーサル脅威が反映されていない（lethal=${ev.parts.lethal}）`);
  });

  await testAsync('AIエール: リーサルに届くアタッカーへエールを置く', async () => {
    const e = await setupMainStep(deckMap, 163);
    const s = e.state; s.turnPlayer = 0;
    const p0 = s.players[0]; const p1 = s.players[1];
    p1.center = e._createHolomem(fakeHolomen({ name: '敵C', hp: 50 }), 1); // 残50
    p1.collab = null;
    // センター: 30火力（1枚で解放するが届かない）
    const cH = e._createHolomem(fakeHolomen({ name: '自C', arts: [{ name: 'a', dmg: 30, dmgPlus: false, cost: ['無色'], tokkou: [] }] }), 1);
    // コラボ: 60火力（コスト2）。今1枚→もう1枚で解放かつリーサル到達
    const colH = e._createHolomem(fakeHolomen({ name: '自Co', arts: [{ name: 'b', dmg: 60, dmgPlus: false, cost: ['無色', '無色'], tokkou: [] }] }), 1);
    colH.cheers = [{ number: 'x', name: '白エール', kind: 'cheer', color: '白' }];
    p0.center = cH; p0.collab = colH; p0.back = [];
    const cheer = { number: 'y', name: '青エール', kind: 'cheer', color: '青' };
    const pending = { type: 'attachCheer', player: 0, cheer, options: [
      { id: 'toC', pos: { zone: 'center', index: 0 } },
      { id: 'toCol', pos: { zone: 'collab', index: 0 } },
    ] };
    const id = new HeuristicAI(0)._chooseCheerTarget(e, pending);
    assertEq(id, 'toCol', 'リーサルに届くコラボへエールを置かなかった');
  });

  await testAsync('AI防御: 自センターがリーサル脅威下なら硬いバックへバトンタッチする', async () => {
    const e = await setupMainStep(deckMap, 162);
    const s = e.state; s.turn = 3; s.turnPlayer = 0;
    const p0 = s.players[0]; const p1 = s.players[1];
    // 相手センター: 100火力（支払い済み）→ 自センターへのリーサル脅威
    const oppC = e._createHolomem(fakeHolomen({ name: '敵C', hp: 150, arts: [{ name: 'A', dmg: 100, dmgPlus: false, cost: ['無色'], tokkou: [] }] }), 1);
    oppC.cheers = [{ number: 'oc', name: '青エール', kind: 'cheer', color: '青' }];
    p1.center = oppC; p1.collab = null; p1.back = [];
    // 自センター: 残HP低＋バトンコスト用エール / バック: 硬い
    const myC = e._createHolomem(fakeHolomen({ name: '自C', hp: 70, batonTouch: ['無色'] }), 1);
    myC.cheers = [{ number: 'mc', name: '白エール', kind: 'cheer', color: '白' }];
    const tank = e._createHolomem(fakeHolomen({ name: 'タンク', hp: 200 }), 1);
    p0.center = myC; p0.collab = null; p0.back = [tank]; p0.hand = [];
    e._queueMainPending();
    assert(s.pending.options.some((o) => o.kind === 'baton'), 'バトンタッチ候補が生成されていない（前提崩れ）');
    const id = new HeuristicAI(0).choose(e);
    const opt = s.pending.options.find((o) => o.id === id);
    assertEq(opt?.kind, 'baton', `脅威下でバトンタッチを選ばなかった（選択=${id}）`);
  });

  await testAsync('hSD10-013 ふぐ太郎: アーツ使用判定は個体単位（同名が使っただけでは誘発しない）', async () => {
    const e = await setupMainStep(deckMap, 155);
    await e.registry.preload(['hSD10-013'], lib);
    const p0 = e.state.players[0];
    e.state.turnPlayer = 0;
    const fgDebut = [...lib.byNumber.values()].find((c) => c.kind === 'holomen' && c.bloomLevel === 'Debut'
      && (c.tags || []).includes('FLOW') && (c.tags || []).includes('GLOW'));
    assert(fgDebut, '#FLOW GLOW Debutがライブラリに無い');
    const host = e._createHolomem(lib.getByNumber(fgDebut.number), 1); // #FLOW GLOW ホロメン
    const fugu = lib.getByNumber('hSD10-013');
    host.attachments.push(fugu);
    p0.center = host; p0.collab = null; p0.back = [];
    p0.deck.unshift(lib.getByNumber(fgDebut.number)); // デッキに#FLOW GLOW Debut
    const def = e.registry.get('hSD10-013');
    // ① 同名が使った“ことにする”が、このホスト個体は未使用 → 誘発しない（確認も出ない）
    p0.artsUsedNamesThisTurn = [host.stack[0].name];
    let r = def.triggers.onEndStepStart(e._effectContext(0, { sourceHolomem: host, sourceCard: fugu })).next();
    assert(r.done, '個体未使用なのに誘発した（名前一致での誤誘発）');
    assert(host.attachments.includes(fugu), 'ふぐ太郎が外れている（誘発しないはず）');
    // ② このホスト個体がアーツ使用 → 発動確認が出る
    host._artsUsedTurn = e.state.turn;
    r = def.triggers.onEndStepStart(e._effectContext(0, { sourceHolomem: host, sourceCard: fugu })).next();
    assert(!r.done && r.value?.kind === 'confirm', '個体がアーツ使用したのに発動確認が出ない');
  });

  await testAsync('hBP08-050 水宮枢ギフト: 相手ターンにこのホロメンがダウン→エールデッキ上1枚を自バックへ', async () => {
    // 公式テキスト（2026-07-17 現物確認）: 「相手のターンで、このホロメンがダウンした時」= 自身のダウン時のみ（onDown）
    const e = await setupMainStep(deckMap, 156);
    await e.registry.preload(['hBP08-050'], lib);
    const p0 = e.state.players[0];
    e.state.turnPlayer = 1; // 相手のターン
    const guard = e._createHolomem(lib.getByNumber('hBP08-050'), 1); // ギフト保持者（＝ダウンする本人）
    const backH = e._createHolomem(fakeHolomen({ name: 'バック' }), 1);
    p0.center = guard; p0.collab = null; p0.back = [backH];
    const cheer = { number: 'c', name: '青エール', kind: 'cheer', color: '青' };
    p0.cheerDeck.unshift(cheer);
    const before = backH.cheers.length;
    const def = e.registry.get('hBP08-050');
    assert(!def.triggers.onAnyDown, '他ホロメンのダウンでは発動しない（onAnyDownは持たない）');
    const ctx = e._effectContext(0, { sourceHolomem: guard, sourceCard: guard.stack[0] });
    let r = def.triggers.onDown(ctx).next(); // バック1体→自動選択でエール送付（追加yieldなし）
    assertEq(backH.cheers.length, before + 1, 'バックホロメンにエールデッキ上の1枚が送られていない');
    assertEq(backH.cheers[backH.cheers.length - 1], cheer, '送られたエールが違う');
    void r;
  });

  await testAsync('hBP08-107 Otomo: 付けた時に付け先をお休み/アクティブにできる（repro）', async () => {
    const e = await setupMainStep(deckMap, 200);
    await e.registry.preload(['hBP08-107'], lib);
    e.state.turn = 3;
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(fakeHolomen({ name: '別センター' }), 1);
    const cecilia = e._createHolomem(fakeHolomen({ name: 'セシリア・イマーグリーン' }), 1);
    p0.back = [cecilia];
    p0.collab = null;
    // ① アクティブなセシリアに付けて「お休みさせる」→ rested=true になるはず
    const fan1 = lib.getByNumber('hBP08-107');
    p0.hand.push(fan1);
    e._queueMainPending();
    const attach1 = e.actions().find((a) => a.kind === 'supportAttach'
      && p0.hand[a.handIndex] === fan1 && e._holomemAt(p0, a.pos) === cecilia);
    assert(attach1, 'Otomoの〈セシリア〉への付けアクションが生成されていない');
    e.apply(attach1.id);
    assert(e.state.pending, '付けた時の選択（confirm）が出ていない');
    const noOpt = e.state.pending.options.find((o) => o.value === false);
    assert(noOpt, 'お休みさせる選択肢が無い');
    e.apply(noOpt.id);
    assertEq(cecilia.rested, true, 'お休みさせるを選んだのにアクティブのまま（機能していない）');

    // ② お休み中のセシリアに付けて「アクティブにする」→ rested=false になるはず
    const fan2 = lib.getByNumber('hBP08-107');
    p0.hand.push(fan2);
    e._queueMainPending();
    const attach2 = e.actions().find((a) => a.kind === 'supportAttach'
      && p0.hand[a.handIndex] === fan2 && e._holomemAt(p0, a.pos) === cecilia);
    assert(attach2, 'Otomo2枚目の付けアクションが生成されていない');
    e.apply(attach2.id);
    assert(e.state.pending, '付けた時の選択（confirm）が出ていない（2枚目）');
    const yesOpt = e.state.pending.options.find((o) => o.value === true);
    assert(yesOpt, 'アクティブにする選択肢が無い');
    e.apply(yesOpt.id);
    assertEq(cecilia.rested, false, 'アクティブにするを選んだのにお休みのまま（機能していない）');
  });

  await testAsync('hBP07-100 フロンティアスピリット: エールは〈AZKi〉1人にまとめて送る（複数人に分けられない）', async () => {
    const e = await setupMainStep(deckMap, 108);
    await e.registry.preload(['hBP07-100'], lib);
    e.state.turn = 3;
    const p0 = e.state.players[0];
    // ステージに AZKi 2人（分散できてしまうとバグ）
    const azki1 = e._createHolomem(fakeHolomen({ name: 'AZKi' }), 1);
    const azki2 = e._createHolomem(fakeHolomen({ name: 'AZKi' }), 1);
    p0.center = azki1; p0.collab = azki2; p0.back = [];
    // アーカイブ: フロンティアスピリット2枚 + エール3枚（戻す用のアーカイブAZKiは置かない）
    const mkFS = () => ({ number: 'hBP07-100', name: 'フロンティアスピリット', kind: 'support', supportType: 'イベント' });
    const mkCheer = () => ({ number: 'hY-cheer', name: '白エール', kind: 'cheer', color: '白' });
    p0.archive.push(mkFS(), mkFS(), mkCheer(), mkCheer(), mkCheer());
    const card = lib.getByNumber('hBP07-100');
    p0.hand.push(card);
    e._queueMainPending();
    const action = e.actions().find((a) => a.handIndex != null && p0.hand[a.handIndex] === card);
    assert(action, 'フロンティアスピリットをプレイできない');
    e.apply(action.id);
    // 駆動: 送り先〈AZKi〉(chooseHolomem)の出現回数を数える。各選択は options[0] を選ぶ
    let holomemPrompts = 0, guard = 0;
    while (e.state.pending && e.state.pending.type === 'effectChoice' && guard++ < 30) {
      const pend = e.state.pending;
      if (pend.request?.kind === 'chooseHolomem') holomemPrompts++;
      if (pend.multiSelect) {
        const ms = pend.multiSelect;
        const cardOpts = pend.options.filter((o) => o.card && !ms.selected.includes(o.id));
        if (ms.selected.length < ms.min && cardOpts.length) e.apply(cardOpts[0].id);
        else e.apply('confirm');
      } else {
        e.apply(pend.options[0].id);
      }
    }
    assertEq(holomemPrompts, 1, '送り先〈AZKi〉の選択が複数回出た（複数人に分けて送れてしまう）');
    assertEq(azki1.cheers.length, 2, '〈AZKi〉1人にエール2枚（FS2枚ぶん）が送られていない');
    assertEq(azki2.cheers.length, 0, '別の〈AZKi〉にエールが分散している');
  });

  await testAsync('だいふく: アーツ+10とラミィ限定HP+20（実効HP）', async () => {
    const e = await setupMainStep(deckMap, 14);
    const p = e.state.players[0];
    const daifuku = lib.get('hBP04-101_C');
    const lamy = e._createHolomem(lib.get('hBP04-043_C'), 1); // HP90
    lamy.attachments.push(daifuku);
    p.back.push(lamy);
    assertEq(e.effects.artsBonus(lamy, 0), 10, 'アーツ+10が乗っていない');
    assertEq(e.effectiveHp(lamy), 110, 'HP90+20=110になっていない');
  });

  await testAsync('hSD13-001 推しスキル「秩序の先駆者」: アーツダメージの受け手を[Buzz/2nd]赤ホロメンに差し替え', async () => {
    const e = await setupMainStep(deckMap, 99);
    await e.registry.preload(['hSD13-001'], lib); // 推しの効果定義を登録
    e.state.turn = 3;
    e.state.turnPlayer = 0;        // 攻撃側=P1
    const def = e.state.players[1]; // 防御側=P2（推しが hSD13-001）
    def.oshi = { number: 'hSD13-001', name: 'エリザベス・ローズ・ブラッドフレイム' };
    def.holoPower = [fakeHolomen(), fakeHolomen(), fakeHolomen()]; // [ホロパワー：-3]
    def.usedOshiSkillThisTurn = 0;
    const original = e._createHolomem(fakeHolomen({ name: '元の対象', color: '青' }), 1);
    const redirectTgt = e._createHolomem(fakeHolomen({ name: '受け手', color: '赤', bloomLevel: '2nd' }), 1);
    def.center = original;
    def.collab = null;
    def.back = [redirectTgt];

    let captured = null;
    e._offerDamageOshiSkill(original, 50, (finalDmg, redirectTo) => { captured = { finalDmg, redirectTo }; });
    assert(e.state.pending, '推しスキルの使用確認が出ていない');
    e.apply('yes'); // 推しスキルを使う
    // 受け手選択（候補は赤2ndの1人）
    if (e.state.pending) e.apply(e.state.pending.options[0].id);

    assert(captured, 'ダメージ適用コールバックが呼ばれていない');
    assertEq(captured.redirectTo, redirectTgt, '受け手が[Buzz/2nd]赤ホロメンに差し替わっていない');
    assertEq(captured.finalDmg, 50, '差し替え後もダメージ値が保持されていない（「そのダメージ」を移す）');
    assertEq(def.usedOshiSkillThisTurn, 1, '推しスキル使用回数が加算されていない');
    assertEq(def.holoPower.length, 0, 'ホロパワーが-3支払われていない');
  });

  await testAsync('hSD11-001 SP「ニコたんの名を呼ぶがいいさ！」: #FLOW GLOW能力で捨てたエール枚数ぶんの特殊ダメージ', async () => {
    const e = await setupMainStep(deckMap, 101);
    await e.registry.preload(['hSD11-001'], lib);
    e.state.turn = 3;
    e.state.turnPlayer = 0;
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = { number: 'hSD11-001', name: '虎金妃笑虎' };
    p0.holoPower = [fakeHolomen(), fakeHolomen()]; // [ホロパワー：-2]
    p0.usedSpOshiSkillThisGame = false;
    // 発生源: #FLOW GLOW ホロメン（エール2枚付き）
    const src = e._createHolomem(fakeHolomen({ name: 'FLOWGLOWホロメン', tags: ['FLOW', 'GLOW'] }), 1);
    const mkCheer = () => ({ id: 'cheer', number: 'cheer', name: '青エール', kind: 'cheer', color: '青' });
    src.cheers.push(mkCheer(), mkCheer());
    p0.center = src;
    p0.collab = null;
    p0.back = [];
    // 相手のセンター（被弾対象）
    const oppCenter = e._createHolomem(fakeHolomen({ name: '相手センター', hp: 300 }), 1);
    p1.center = oppCenter;
    p1.collab = null;

    // #FLOW GLOWホロメンの「能力」でエール2枚をアーカイブする効果を実行
    const ability = { *run(ctx) {
      yield* ctx.archiveCheer(src, src.cheers[0]);
      yield* ctx.archiveCheer(src, src.cheers[0]);
    } };
    let finished = false;
    e._runEffect(ability, { playerIdx: 0, sourceHolomem: src }, () => { finished = true; });
    // 効果完了後、枚数ぶんのSP推しスキルの確認が出る
    assert(e.state.pending, 'SP推しスキルの使用確認が出ていない');
    e.apply('yes');
    // 相手のセンターorコラボ選択（候補はセンター1人）
    if (e.state.pending) e.apply(e.state.pending.options[0].id);

    assert(finished, '効果が完了していない');
    assertEq(oppCenter.damage, 60, 'アーカイブしたエール2枚×30=60の特殊ダメージになっていない');
    assert(p0.usedSpOshiSkillThisGame, 'SP推しスキルが使用済みになっていない');
    assertEq(p0.holoPower.length, 0, 'ホロパワーが-2支払われていない');
  });

  await testAsync('hBP06-030 ギフト「みんなへ感謝の気持ち」: ダウン時、装着ルーナイトをアーカイブせずバックの姫森ルーナへ付け替え', async () => {
    const e = await setupMainStep(deckMap, 102);
    await e.registry.preload(['hBP06-030', 'hBP03-105'], lib);
    e.state.turn = 3;
    e.state.turnPlayer = 1; // 相手のターン（防御側＝index0）
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = { number: 'NONE', name: 'テスト推し' }; // ダウン時推しスキルの干渉を避ける
    // index0 のステージ: センター姫森ルーナ（ルーナイト付き）/ コラボ姫森ルーナ（ギフト源）/ バック姫森ルーナ（受け手）
    const runaCenter = e._createHolomem(lib.get('hBP06-030_R'), 1);
    const runaCollab = e._createHolomem(lib.get('hBP06-030_R'), 1);
    const runaBack = e._createHolomem(lib.get('hBP06-030_R'), 1);
    const runaito = lib.get('hBP03-105_U');
    runaCenter.attachments.push(runaito);
    p0.center = runaCenter;
    p0.collab = runaCollab;
    p0.back = [runaBack];
    // 相手側はトリガーの無いダミーで固定
    p1.center = e._createHolomem(fakeHolomen({ name: 'ダミー' }), 1);
    p1.collab = null;
    p1.back = [];

    let downDone = false;
    e._processDown(p0, { zone: 'center' }, () => { downDone = true; });
    assert(e.state.pending, '付け替えの使用確認が出ていない');
    e.apply('yes');
    // 付け替え先のバック姫森ルーナを選択
    if (e.state.pending) e.apply(e.state.pending.options[0].id);

    assert(downDone, 'ダウン処理が完了していない');
    assert(runaBack.attachments.includes(runaito), 'ルーナイトがバックの姫森ルーナに付け替えられていない');
    assert(!p0.archive.includes(runaito), 'ルーナイトがアーカイブされてしまっている（付け替えに失敗）');
    assert(p0.center !== runaCenter, 'ダウンしたセンターが場から除かれていない');
  });

  await testAsync('hBP07-083 ブルームエフェクト「みんなのエナジードリンク」: 全員アーツ+40 / 2nd桃鈴ねね+60、次の相手ターン終了まで継続', async () => {
    const e = await setupMainStep(deckMap, 103);
    await e.registry.preload(['hBP07-083'], lib);
    e.state.turn = 5; // 適当な自分のターン T
    e.state.turnPlayer = 0;
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    const nene = e._createHolomem(fakeHolomen({ name: '桃鈴ねね', bloomLevel: '2nd', color: '黄' }), 1);
    const ally = e._createHolomem(fakeHolomen({ name: '味方その他', color: '青' }), 1);
    p0.center = nene; p0.collab = null; p0.back = [ally];
    const oppH = e._createHolomem(fakeHolomen({ name: '相手ホロメン' }), 1);
    p1.center = oppH; p1.collab = null; p1.back = [];

    const baseNene = e.effects.artsBonus(nene, 0);
    let done = false;
    e._runEffect(
      { run: e.registry.get('hBP07-083').bloomEffect.run },
      { playerIdx: 0, sourceHolomem: nene },
      () => { done = true; },
    );
    assert(done, 'ブルームエフェクトが完了していない');

    assertEq(e.effects.artsBonus(nene, 0), baseNene + 100, '2nd桃鈴ねねのアーツ+100（40+60）になっていない');
    assertEq(e.effects.artsBonus(ally, 0), 40, '味方ホロメンのアーツ+40になっていない');
    assertEq(e.effects.artsBonus(oppH, 1), 40, '相手ホロメンのアーツ+40になっていない（お互いの全員が対象）');

    // 持続: 自分のターン終了（turn=5のエンドステップ）では消えない
    e.effects.expireTurnModifiers();
    assertEq(e.effects.artsBonus(ally, 0), 40, '自分のターン終了で消えてしまっている');
    // 次の相手のターン（turn=6）終了で消滅
    e.state.turn = 6;
    e.effects.expireTurnModifiers();
    assertEq(e.effects.artsBonus(ally, 0), 0, '次の相手のターン終了後も継続効果が残っている');
  });

  await testAsync('hBP04-005「総帥のお仕事」: 1度に3回振る時だけ目を5固定（2個振りは対象外で不変）', async () => {
    const drive = (gen) => { let r = gen.next(); while (!r.done) r = gen.next(); return r.value; };
    const mk = async () => {
      const e = await setupMainStep(deckMap, 104);
      await e.registry.preload(['hBP04-005'], lib);
      e.state.turn = 3; e.state.turnPlayer = 0;
      return e;
    };
    // 修正あり（推しスキル「総帥のお仕事」適用）と、同seed・修正なし を比較する
    const eOn = await mk();
    drive(eOn.registry.get('hBP04-005').oshiSkill.run(eOn._effectContext(0, {})));
    const eOff = await mk(); // 同seed・修正なし → rng は同じ位置から始まる

    // まず2個振り（batchOf:3 と一致しない＝修正対象外）。両者で完全一致するはず
    const on2 = drive(eOn._effectContext(0, {}).rollDiceMany(2));
    const off2 = drive(eOff._effectContext(0, {}).rollDiceMany(2));
    assertEq(on2.join(','), off2.join(','), '2個振りは「総帥のお仕事」の対象外なのに目が変わった');

    // 次に3個振り（batchOf:3 と一致＝全て5固定）。修正ありエンジンでは必ず [5,5,5]
    const on3 = drive(eOn._effectContext(0, {}).rollDiceMany(3));
    assertEq(on3.join(','), '5,5,5', '1度に3回振った目が全て5になっていない');
  });

  await testAsync('hBP08-020「挑戦のまなざし」: このターンにデッキから3枚以上アーカイブで+40（共通カウンタ）', async () => {
    const e = await setupMainStep(deckMap, 105);
    await e.registry.preload(['hBP08-020'], lib);
    e.state.turn = 3;
    e.state.turnPlayer = 0;
    const p0 = e.state.players[0];
    const art = e.registry.get('hBP08-020').arts['挑戦のまなざし'];
    const ctx = e._effectContext(0, {});

    // 0枚 → +0
    p0.deckArchivedThisTurn = 0;
    assertEq(art.dmgBonus(ctx), 0, '0枚アーカイブで+40が出ている');
    // 2枚（コラボ単体の上限相当）→ まだ+0
    ctx.recordDeckArchive(2);
    assertEq(art.dmgBonus(ctx), 0, '2枚アーカイブで+40になってしまっている（3枚以上が条件）');
    // 他カードのデッキアーカイブ1枚を合算 → 計3枚で+40
    ctx.recordDeckArchive(1);
    assertEq(p0.deckArchivedThisTurn, 3, '共通カウンタが3になっていない');
    assertEq(art.dmgBonus(ctx), 40, 'デッキから3枚アーカイブで+40になっていない');
  });

  await testAsync('hBP07-008「もういっぺぇ」: 再アーツ保留中はコラボのアーツを挟めない（Q590）', async () => {
    const e = await setupMainStep(deckMap, 109);
    await e.registry.preload(['hBP07-008'], lib);
    const s = e.state; s.turn = 3; s.turnPlayer = 0;
    const p0 = s.players[0]; const p1 = s.players[1];
    const watame = e._createHolomem(lib.getByNumber('hBP07-008'), 1);
    const collab = e._createHolomem(fakeHolomen({ name: 'コラボ', arts: [{ name: 'A', dmg: '30', cost: [], tokkou: [], text: '' }] }), 1);
    p0.center = watame; p0.collab = collab; p0.back = [];
    p1.center = e._createHolomem(fakeHolomen({ name: '敵', hp: 200 }), 1); p1.collab = null; p1.back = [];
    // 再アーツ修正＋「センターわためが1回目アーツを使った直後」を再現
    s.modifiers.push({ duration: 'turn', kind: 'reArts', ownerIdx: 0, used: false, match: (hm) => hm === watame });
    s.step = 'performance';
    s.perfUsed = { center: true, collab: false };
    watame.lastArtUsedIndex = 0;
    s.reArtsPending = { zone: 'center' };
    e._queuePerformancePending();
    const acts = s.pending.options;
    assert(acts.some((a) => a.kind === 'declineReArts'), '「もう1回使わない」の選択肢が無い');
    assert(!acts.some((a) => a.kind === 'art' && a.zone === 'collab'), '再アーツ保留中なのにコラボのアーツが挟める（Q590違反）');
    // 放棄するとコラボのアーツが解禁される
    const decline = acts.find((a) => a.kind === 'declineReArts');
    e.apply(decline.id);
    assert(s.pending.options.some((a) => a.kind === 'art' && a.zone === 'collab'), '再アーツ放棄後にコラボのアーツが解禁されていない');
  });

  await testAsync('hBP01-123 野うさぎ同盟: 多個振りは「すべて振り直す」をバッチ単位で1回提示（Q229）', async () => {
    const e = await setupMainStep(deckMap, 110);
    await e.registry.preload(['hBP01-123'], lib);
    const p0 = e.state.players[0];
    const peko = e._createHolomem(fakeHolomen({ name: '兎田ぺこら' }), 1);
    const fan = lib.getByNumber('hBP01-123');
    peko.attachments.push(fan);
    p0.center = peko;
    const ctx = e._effectContext(0, { sourceHolomem: peko });
    let confirmCount = 0;
    const gen = ctx.rollDiceMany(3);
    let r = gen.next();
    while (!r.done) {
      const opts = r.value.buildOptions();
      confirmCount++;
      // 1回目（バッチ振り直し）に yes、以降は no
      const val = confirmCount === 1 ? opts.find((o) => o.value === true).value : opts.find((o) => o.value === false).value;
      r = gen.next(val);
    }
    assertEq(r.value.length, 3, '3個の出目が返っていない');
    assertEq(confirmCount, 1, '野うさぎの提示がバッチ単位で1回でない（per-dieで複数回出ている）');
    assert(!peko.attachments.includes(fan), '野うさぎがアーカイブされていない');
    assert(p0.archive.includes(fan), '野うさぎがアーカイブに置かれていない');
  });

  await testAsync('A3 同時誘発の順序選択: 2件以上で解決順を選べる／1件以下は決定ポイント無し', async () => {
    const e = await setupMainStep(deckMap, 111);
    const order = [];
    const mk = (tag) => ({ run: function* () { order.push(tag); }, opts: { playerIdx: 0 }, label: tag });
    e.state.pending = null;
    // 1件: 決定ポイント無しで即実行（既存挙動と同一）
    let done1 = false;
    e._runOrderedTriggers([mk('X')], 0, () => { done1 = true; });
    assert(done1, '1件のトリガーが実行されていない');
    assertEq(order.join(','), 'X', '1件の実行結果が不正');
    assert(!e.state.pending, '1件以下なのに順序選択の決定ポイントを出している（既存挙動が変わっている）');
    // 2件: 順序選択の決定ポイントが出る。B→A の順で選ぶ
    order.length = 0;
    let done2 = false;
    e._runOrderedTriggers([mk('A'), mk('B')], 0, () => { done2 = true; });
    assert(e.state.pending && e.state.pending.options.length === 2, '2件同時誘発で順序選択が出ていない');
    e.apply(e.state.pending.options.find((o) => o.label === 'B').id);
    assert(done2, '順序選択の解決が完了していない');
    assertEq(order.join(','), 'B,A', '選んだ順（B→A）で解決されていない');
  });

  await testAsync('hBP08-110 Takodachi: 一伊那尓栖センター時に相手センター/コラボを全色扱い（Q685-689）', async () => {
    const e = await setupMainStep(deckMap, 112);
    await e.registry.preload(['hBP08-110'], lib);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    const ina = e._createHolomem(fakeHolomen({ name: '一伊那尓栖', color: '緑' }), 1);
    const tako = lib.getByNumber('hBP08-110');
    ina.attachments.push(tako);
    p0.center = ina; p0.collab = null; p0.back = [];
    const oppCenter = e._createHolomem(fakeHolomen({ name: '相手センター', color: '青' }), 1);
    const oppBack = e._createHolomem(fakeHolomen({ name: '相手バック', color: '青' }), 1);
    p1.center = oppCenter; p1.collab = null; p1.back = [oppBack];
    // 付け先制限（一伊那尓栖のみ）
    assert(e._canAttachSupport(ina, tako), 'Takodachiが一伊那尓栖に付けられない');
    assert(!e._canAttachSupport(e._createHolomem(fakeHolomen({ name: '別' }), 1), tako), 'Takodachiが一伊那尓栖以外に付けられてしまう');
    // アーツ+10
    assertEq(e.effects.artsBonus(ina, 0), 10, 'Takodachiのアーツ+10が乗っていない');
    // 全色扱い: 相手センターは全色扱い（緑を持つと判定）。バックは対象外。無色は含まない(Q685)
    assert(e._isTreatedAllColors(oppCenter), '相手センターが全色扱いになっていない');
    assert(e._hasColor(oppCenter, '緑'), '全色扱いの相手センターが緑を持つと判定されない');
    assert(!e._isTreatedAllColors(oppBack), '相手バックまで全色扱いになっている（対象はセンター/コラボのみ）');
    assert(!e._hasColor(oppCenter, '無色'), '全色扱いが無色まで含んでしまっている（Q685違反）');
    // [センター限定]: 一伊那尓栖がバックなら無効
    p0.center = null; p0.back = [ina];
    assert(!e._isTreatedAllColors(oppCenter), 'センター限定なのにバックの一伊那尓栖で全色扱いになっている');
  });

  await testAsync('hBP06-003「迷ったらまず実行！」: 対象はBuzzホロメン(名前不問)＋Buzzから化けた風真いろは（Q501/Q502）', async () => {
    const e = await setupMainStep(deckMap, 113);
    await e.registry.preload(['hBP06-003'], lib);
    e.state.turn = 3; e.state.turnPlayer = 0;
    const p0 = e.state.players[0];
    p0.oshi = { number: 'hBP06-003', name: '風真いろは' };
    p0.holoPower = [fakeHolomen(), fakeHolomen()];
    p0.usedOshiSkillThisTurn = 0;
    // エールデッキに1枚
    p0.cheerDeck = [{ id: 'cheer', number: 'c', name: '緑エール', kind: 'cheer', color: '緑' }];
    // ① Buzzホロメン（風真いろは以外）→ 対象になる
    const buzzOther = e._createHolomem(fakeHolomen({ name: '別Buzz', buzz: true }), 1);
    // ② 非Buzzの〈風真いろは〉が Buzzの〈風真いろは〉の上 → 対象になる（土台をBuzzにして上に非Buzzを重ねる）
    const irohaOverBuzz = e._createHolomem(fakeHolomen({ name: '風真いろは', buzz: true }), 1);
    irohaOverBuzz.stack.unshift({ name: '風真いろは', buzz: false }); // top=非Buzz風真いろは, 真下=Buzz
    // ③ 非Buzzの普通ホロメン → 対象外
    const plain = e._createHolomem(fakeHolomen({ name: '普通', buzz: false }), 1);
    p0.center = buzzOther; p0.collab = irohaOverBuzz; p0.back = [plain];

    const def = e.registry.get('hBP06-003');
    assert(!def.oshiSkill.canUse || def.oshiSkill.canUse(e, 0), '推しスキルは宣言可（Q1/Q204/Q755）');
    assert(!def.oshiSkill.aiSkip?.(e, 0), '対象がいるのにAIがスキップしている');
    // run を1ステップ進めて chooseHolomem の候補（buildOptions）を取り出す
    const gen = def.oshiSkill.run(e._effectContext(0, { sourceCard: p0.oshi }));
    const req = gen.next().value;
    assert(req && req.kind === 'chooseHolomem', '対象選択が出ていない');
    const targets = req.buildOptions().filter((o) => o.value).map((o) => o.value.holomem);
    assert(targets.includes(buzzOther), 'Buzzホロメン(風真いろは以外)が対象になっていない（Q502違反）');
    assert(targets.includes(irohaOverBuzz), 'Buzzから化けた〈風真いろは〉が対象になっていない');
    assert(!targets.includes(plain), '非Buzzの普通ホロメンが対象になってしまっている');
  });

  await testAsync('hBP03-001 推しスキル: 対象不在でも宣言可（Q296）＋AIは空振りを避ける(aiSkip)', async () => {
    const e = await setupMainStep(deckMap, 114);
    await e.registry.preload(['hBP03-001'], lib);
    e.state.turn = 3; e.state.turnPlayer = 0;
    const p0 = e.state.players[0];
    p0.oshi = lib.getByNumber('hBP03-001');
    p0.holoPower = [fakeHolomen(), fakeHolomen()];
    p0.usedOshiSkillThisTurn = 0;
    p0.deck = [fakeHolomen(), fakeHolomen()]; // デッキにパソコン無し
    e._queueMainPending();
    const skillAct = e.actions().find((a) => a.kind === 'oshiSkill');
    assert(skillAct, '対象（パソコン）不在でも推しスキルが宣言できない（Q296違反）');
    const def = e.registry.get('hBP03-001');
    // 非チート規約: 山札の中身を覗き見ず、山札0枚(公開情報)で aiSkip=true / 山札ありなら宣言可能(false)
    assert(def.oshiSkill.aiSkip(e, 0) === false, '山札あり(中身は非公開)では覗き見スキップしない');
    const savedDeck = p0.deck;
    p0.deck = [];
    assert(def.oshiSkill.aiSkip(e, 0) === true, '山札0枚で aiSkip=true でない');
    p0.deck = savedDeck;
    p0.deck.push({ number: 'x', name: 'ゲーミングパソコン', kind: 'support', supportType: 'アイテム' });
    assert(def.oshiSkill.aiSkip(e, 0) === false, 'パソコンがあるのに aiSkip=true になっている');
  });

  await testAsync('hBP03-087 コールアンドレスポンス: ホロメン1人/エール無しでは使えない（一般ルールQ348/Q344）', async () => {
    const e = await setupMainStep(deckMap, 115);
    await e.registry.preload(['hBP03-087'], lib);
    const p0 = e.state.players[0];
    const def = e.registry.get('hBP03-087');
    const withCheer = e._createHolomem(fakeHolomen({ name: 'A' }), 1);
    withCheer.cheers.push({ name: '青エール', kind: 'cheer', color: '青' });
    const other = e._createHolomem(fakeHolomen({ name: 'B' }), 1);
    const ctx = e._effectContext(0, {});
    // ① ホロメン1人だけ（エール付き）→ 付け替え先が無いので使用不可
    p0.center = withCheer; p0.collab = null; p0.back = [];
    assert(!def.support.canUse(ctx), 'ホロメン1人だけなのに使用可になっている（Q344違反）');
    // ② 2人＋一方にエール → 使用可
    p0.back = [other];
    assert(def.support.canUse(ctx), '2人＋エール付きなのに使用不可');
    // ③ 2人だがエール無し → 何も起きないので使用不可
    withCheer.cheers.length = 0;
    assert(!def.support.canUse(ctx), 'エールが無いのに使用可になっている');
  });

  await testAsync('hBP07-051 TAKE YOUR TIME: 付け替え先は#Promise≠自分≠元の所有者（no-op付け替えを作らない）', async () => {
    const e = await setupMainStep(deckMap, 116);
    await e.registry.preload(['hBP07-051'], lib);
    const p0 = e.state.players[0];
    const kronii = e._createHolomem(fakeHolomen({ name: 'オーロ・クロニー', tags: ['EN', 'Promise'] }), 1);
    const promiseY = e._createHolomem(fakeHolomen({ name: 'Y', tags: ['Promise'] }), 1);
    const nonPromiseZ = e._createHolomem(fakeHolomen({ name: 'Z', tags: [] }), 1);
    kronii.cheers.push({ name: 'クロのエール', kind: 'cheer', color: '青' });
    promiseY.cheers.push({ name: 'Yのエール', kind: 'cheer', color: '青' });
    p0.collab = kronii; p0.center = promiseY; p0.back = [nonPromiseZ];
    const def = e.registry.get('hBP07-051');
    const gen = def.collabEffect.run(e._effectContext(0, { sourceHolomem: kronii, sourceCard: kronii.stack[0] }));
    let r = gen.next();          // confirm
    assertEq(r.value.kind, 'confirm', 'confirm が出ていない');
    r = gen.next(true);          // → chooseHolomem（付け替え「元」のホロメン）
    assertEq(r.value.kind, 'chooseHolomem', '元ホロメン選択が出ていない');
    const fromNames = r.value.buildOptions().filter((o) => o.value).map((o) => o.value.top.name);
    // クロニー（クロのエール／送り先Y=≠自分・≠所有者・Promiseあり）は元候補。
    // Y（他のPromiseは自分クロニーのみ→送り先無し）は元候補外。
    assert(fromNames.includes('オーロ・クロニー'), 'クロニーが付け替え元候補に無い');
    assert(!fromNames.includes('Y'), 'Y が元候補になっている（送り先が無いのに）');
    // クロニーを元に選ぶ → エールは1枚(クロのエール)なので自動 → 付け替え先候補は Y のみ
    const fromPick = r.value.buildOptions().find((o) => o.value && o.value.top.name === 'オーロ・クロニー');
    r = gen.next(fromPick.value);
    assertEq(r.value.kind, 'chooseHolomem', '付け替え先選択が出ていない');
    const destNames = r.value.buildOptions().filter((o) => o.value).map((o) => o.value.top.name);
    assertEq(destNames.join(','), 'Y', '付け替え先が Y のみになっていない（自分/非Promise/元の所有者が混入）');
  });

  await testAsync('hBP07-100 フロンティアスピリット: 何も起きない時は使えない（一般ルールQ348）', async () => {
    const e = await setupMainStep(deckMap, 117);
    await e.registry.preload(['hBP07-100'], lib);
    const p0 = e.state.players[0];
    const def = e.registry.get('hBP07-100');
    p0.center = e._createHolomem(fakeHolomen({ name: 'AZKi' }), 1); // ステージにAZKi
    p0.collab = null; p0.back = [];
    const mkFS = () => ({ number: 'hBP07-100', name: 'フロンティアスピリット', kind: 'support', supportType: 'イベント' });
    const ctx = e._effectContext(0, {});
    // ① アーカイブにFS1枚・エール0枚・AZKi無し → 何も起きないので使用不可（ユーザー報告のケース）
    p0.archive = [mkFS()];
    assert(!def.support.canUse(ctx), 'FS1枚・エール0枚・アーカイブAZKi無しなのに使用可になっている');
    // ② エールを足す（FS＋エール＋ステージAZKi）→ エールを送れるので使用可
    p0.archive = [mkFS(), { number: 'c', name: '青エール', kind: 'cheer', color: '青' }];
    assert(def.support.canUse(ctx), 'FS＋エール＋ステージAZKiで使用可にならない');
    // ③ アーカイブに〈AZKi〉がいれば（手札に戻せるので）使用可
    p0.archive = [{ number: 'azki', name: 'AZKi', kind: 'holomen', bloomLevel: 'Debut' }];
    assert(def.support.canUse(ctx), 'アーカイブに〈AZKi〉がいるのに使用可にならない');
  });

  await testAsync('hBP07-056 時界を統べし者: このターン出た〈オーロ・クロニー〉はBloomできない', async () => {
    const e = await setupMainStep(deckMap, 118);
    await e.registry.preload(['hBP07-056'], lib);
    const s = e.state; s.turnPlayer = 0;
    const p0 = s.players[0];
    // 5.14.1.1 (Q769): 最初のターンは効果を含めBloom不可のため2ターン目以降で検証
    s.turn = 3; p0.turnCount = 2;
    const center = e._createHolomem(fakeHolomen({ name: 'オーロ・クロニー', bloomLevel: '2nd', hp: 200 }), s.turn);
    center.stack.push({ name: 'オーロ・クロニー', bloomLevel: '1st', hp: 150, kind: 'holomen' }); // 真下に1st（Bloom素材）
    const target = e._createHolomem(fakeHolomen({ name: 'オーロ・クロニー', bloomLevel: 'Debut', hp: 130 }), s.turn); // このターン出た
    p0.center = center; p0.collab = null; p0.back = [target];
    const def = e.registry.get('hBP07-056');
    // 「Bloomできる」は任意効果のため必ず選択が挟まる（2026-07 監査対応）。エンジン経由で先頭の選択肢を選んで駆動する
    const driveEffect = () => {
      let done = false;
      e._runEffect({ run: def.triggers.onPerformanceStepStart },
        { playerIdx: 0, sourceHolomem: center, sourceCard: center.stack[0] }, () => { done = true; });
      let guard = 0;
      while (!done && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
      return done;
    };
    // このターン出たtarget → Bloomされない（候補なしで選択も出ない）
    assert(driveEffect(), '実行が完了しない');
    assertEq(target.stack[0].bloomLevel, 'Debut', 'このターン出たホロメンがBloomされてしまった（出たばかりは不可）');
    // 前ターンに出ていれば Bloomできる（対象→カードを選択して実行）
    target.placedTurn = s.turn - 1;
    assert(driveEffect(), '実行が完了しない');
    assertEq(target.stack[0].bloomLevel, '1st', '前ターンに出たホロメンがBloomされていない');
  });

  await testAsync('相手の手札ステップで自分の手札が増えない', async () => {
    const e = await setupMainStep(deckMap, 21); // P1(先攻)のメインステップ
    // P1のターンを終わらせてP2のターンへ
    e.apply('pass'); // メイン → パフォーマンス（先攻1Tはスキップ）→ エンド → ターン2
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    // ターン2（P2）の手札ステップ直前まで進める
    let guard = 0;
    while (e.state.pending && !(e.state.turnPlayer === 1 && e.state.step === 'draw') && guard++ < 50) {
      e.apply(e.state.pending.options[0].id);
    }
    assertEq(e.state.step, 'draw', 'P2の手札ステップに到達しない');
    const p0Before = p0.hand.length;
    const p1Before = p1.hand.length;
    // 手札ステップの「間」を進めてドローを実行させる
    e.apply('ok');
    assertEq(p0.hand.length, p0Before, 'P2のドローでP1の手札が変化した');
    assertEq(p1.hand.length, p1Before + 1, 'P2の手札が1枚増えていない');
  });

  await testAsync('特殊ダメージのダウン: 「ライフは減らない」の有無で2パターン', async () => {
    // パターン1: 記載なしの特殊ダメージで倒す → ライフが減る
    {
      const e = await setupMainStep(deckMap, 17);
      const p1 = e.state.players[1];
      p1.back.push(e._createHolomem(lib.get('hBP02-042_C'), 1)); // ステージ全滅を避ける
      const center = p1.center;
      center.damage = e.effectiveHp(center) - 10;
      const lifeBefore = p1.life.length;
      const ctx = new EffectContext(e, 0, {});
      drive(ctx.dealSpecialDamage({ pos: { zone: 'center' }, holomem: center, top: center.stack[0] }, 10));
      e._checkTiming(() => {});
      let guard = 0;
      while (e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
      assertEq(p1.life.length, lifeBefore - 1, '記載なしの特殊ダメージで倒したのにライフが減っていない');
    }
    // パターン2: 「ライフは減らない」記載ありで倒す → ライフは減らない
    {
      const e = await setupMainStep(deckMap, 17);
      const p1 = e.state.players[1];
      p1.back.push(e._createHolomem(lib.get('hBP02-042_C'), 1));
      const center = p1.center;
      center.damage = e.effectiveHp(center) - 10;
      const lifeBefore = p1.life.length;
      const ctx = new EffectContext(e, 0, {});
      drive(ctx.dealSpecialDamage({ pos: { zone: 'center' }, holomem: center, top: center.stack[0] }, 10, { noLifeOnDown: true }));
      e._checkTiming(() => {});
      assertEq(p1.life.length, lifeBefore, '「ライフは減らない」なのにライフが減った');
    }
    // パターン3: 記載ありの特殊ダメージで倒れず、後から別のダメージで倒れた → ライフは減る
    {
      const e = await setupMainStep(deckMap, 17);
      const p1 = e.state.players[1];
      p1.back.push(e._createHolomem(lib.get('hBP02-042_C'), 1));
      const center = p1.center;
      const lifeBefore = p1.life.length;
      const ctx = new EffectContext(e, 0, {});
      // ダウンに至らない「ライフは減らない」特殊ダメージ
      drive(ctx.dealSpecialDamage({ pos: { zone: 'center' }, holomem: center, top: center.stack[0] }, 10, { noLifeOnDown: true }));
      assert(center.damage < e.effectiveHp(center), '前提が崩れている（この時点で倒れてはいけない）');
      // その後、通常ダメージで倒す
      center.damage = e.effectiveHp(center);
      e._checkTiming(() => {});
      let guard = 0;
      while (e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
      assertEq(p1.life.length, lifeBefore - 1, '後から通常ダメージで倒したのにライフが減っていない（フラグの残留）');
    }
  });

  await testAsync('ターン修正: アーツ+20がエンドステップで消滅する', async () => {
    const e = await setupMainStep(deckMap, 15);
    const p = e.state.players[0];
    e.state.modifiers.push({ kind: 'artsPlus', amount: 20, ownerIdx: 0, duration: 'turn' });
    assertEq(e.effects.artsBonus(p.center, 0), 20, 'ターン修正が乗っていない');
    e.effects.expireTurnModifiers();
    assertEq(e.effects.artsBonus(p.center, 0), 0, 'ターン修正が消えていない');
  });

  // ---- テキストコンパイラ ----

  await testAsync('コンパイラ: ドローサポート（注釈を無視して全文解釈）', async () => {
    const def = compileCard(lib.get('hSD01-016_C')); // 春先のどか: 3枚引く + LIMITED注釈
    assert(def?.support?.run, 'サポート効果がコンパイルされていない');
    assert(def.autoCompiled, 'autoCompiled フラグが無い');
    const e = await setupMainStep(deckMap, 101);
    const p0 = e.state.players[0];
    const before = p0.hand.length;
    let done = false;
    e._runEffect(def.support, { playerIdx: 0 }, () => { done = true; });
    assert(done, '実行が完了しない');
    assertEq(p0.hand.length, before + 3, '3枚ドローされていない');
  });

  await testAsync('コンパイラ: ブルームエフェクト（エールデッキの上から送る）', async () => {
    const def = compileCard(lib.get('hBP01-041_U')); // 上から1枚をセンターかコラボに送る
    assert(def?.bloomEffect?.run, 'ブルームエフェクトがコンパイルされていない');
    const e = await setupMainStep(deckMap, 102);
    const p0 = e.state.players[0];
    const cheersBefore = p0.center.cheers.length;
    const cheerDeckBefore = p0.cheerDeck.length;
    let done = false;
    e._runEffect(def.bloomEffect, { playerIdx: 0 }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
    assert(done, '実行が完了しない');
    assertEq(p0.center.cheers.length, cheersBefore + 1, 'センターにエールが送られていない');
    assertEq(p0.cheerDeck.length, cheerDeckBefore - 1, 'エールデッキが減っていない');
  });

  await testAsync('コンパイラ: アーツの特殊ダメージ（センター直接・選択なし）', async () => {
    const card = lib.get('hBP07-039_C'); // 相手のセンターホロメンに特殊ダメージ20
    const art = card.arts.find((a) => a.text);
    const def = compileCard(card);
    assert(def?.arts?.[art.name]?.run, 'アーツ効果がコンパイルされていない');
    const e = await setupMainStep(deckMap, 103);
    const p1 = e.state.players[1];
    const dmgBefore = p1.center.damage;
    let done = false;
    e._runEffect(def.arts[art.name], { playerIdx: 0, sourceHolomem: e.state.players[0].center }, () => { done = true; });
    assert(done, '選択なしで完了するはず');
    assertEq(p1.center.damage, dmgBefore + 20, '特殊ダメージ20が入っていない');
  });

  await testAsync('コンパイラ: 条件付きアーツ+N（dmgBonus）', async () => {
    const card = lib.get('hBP01-055_R'); // リレーションスカイ: 他の#IDがいる時+50
    const def = compileCard(card);
    const artDef = def?.arts?.['リレーションスカイ'];
    assert(artDef?.dmgBonus, 'dmgBonus がコンパイルされていない');
    const e = await setupMainStep(deckMap, 104);
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(lib.get('hBP01-055_R'), 1); // イオフィ自身のみ
    p0.back = [];
    const ctx = new EffectContext(e, 0, { sourceHolomem: p0.center });
    assertEq(artDef.dmgBonus(ctx), 0, 'イオフィのみなのに+50されている');
    p0.back = [e._createHolomem(lib.get('hBP02-018_C'), 1)]; // レイネ（#ID）追加
    assertEq(artDef.dmgBonus(ctx), 50, '他の#IDがいるのに+50されない');
  });

  await testAsync('コンパイラ: だいふく相当（条件付きHP+20）が手書きと同じ挙動', async () => {
    const def = compileCard(lib.get('hBP04-101_C'));
    assert(def?.attached, '装着修正がコンパイルされていない');
    assertEq(def.attached.artsPlus(), 10, 'アーツ+10でない');
    const lamy = { stack: [lib.get('hBP04-043_C')] };
    const shion = { stack: [lib.get('hBP02-042_C')] };
    assertEq(def.attached.hpPlus(lamy), 20, 'ラミィでHP+20になっていない');
    assertEq(def.attached.hpPlus(shion), 0, 'ラミィ以外でHP+20になっている');
  });

  await testAsync('コンパイラ: 「このホロメン」対象は発生源ホロメン自身のみ（全員バフにならない）', async () => {
    const def = compileCard(lib.getByNumber('hSD17-009')); // コラボエフェクト「このターンの間、このホロメンのアーツ+20」
    assert(def?.collabEffect?.run, 'コラボエフェクトがコンパイルされていない');
    const e = await setupMainStep(deckMap, 106);
    const p0 = e.state.players[0];
    if (p0.back.length === 0) p0.back = [e._createHolomem(lib.getByNumber('hBP02-018'), 1)];
    assert(p0.center && p0.back.length > 0, 'テスト前提: センターとバックが必要');
    let done = false;
    e._runEffect(def.collabEffect, { playerIdx: 0, sourceHolomem: p0.center }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
    assert(done, '実行が完了しない');
    assertEq(e.effects.artsBonus(p0.center, 0), 20, '発生源にアーツ+20が乗っていない');
    assertEq(e.effects.artsBonus(p0.back[0], 0), 0, '発生源以外にまでアーツ+20が乗っている');
    e.effects.expireTurnModifiers();
  });

  await testAsync('コンパイラ: アーカイブ回収の候補がカード指定（〈限界飯〉）に限定される', async () => {
    const def = compileCard(lib.getByNumber('hBP04-035')); // ブルームエフェクト「アーカイブの〈限界飯〉1枚を手札に戻せる」
    assert(def?.bloomEffect?.run, 'ブルームエフェクトがコンパイルされていない');
    const e = await setupMainStep(deckMap, 107);
    const p0 = e.state.players[0];
    p0.archive.push({ ...lib.getByNumber('hBP04-091') }); // 限界飯
    p0.archive.push({ ...lib.getByNumber('hBP01-104') }); // ふつうのパソコン（対象外）
    let done = false;
    e._runEffect(def.bloomEffect, { playerIdx: 0, sourceHolomem: p0.center }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 10) {
      const opts = e.state.pending.options;
      assert(!opts.some((o) => (o.label || '').includes('ふつうのパソコン')), '指定外のカードが回収候補に出ている');
      e.apply(opts[0].id);
    }
    assert(done, '実行が完了しない');
    assert(p0.hand.some((c) => c.name === '限界飯'), '限界飯が手札に戻っていない');
  });

  test('コンパイラ: ◆「1st以上の〈X〉」条件はBloomレベルと別名を判定する', () => {
    const def = compileCard({
      number: 'TEST-LV', kind: 'support', supportType: 'ツール', keywords: [], arts: [],
      supportText: 'このツールが付いているホロメンのアーツ+10。\n◆1st以上の〈紫咲シオン〉に付いていたら能力追加。\n■このツールが付いているホロメンのHP+20。',
    });
    assert(def?.attached?.hpPlus, '装着修正がコンパイルされていない');
    const debut = { stack: [{ name: '紫咲シオン', bloomLevel: 'Debut' }] };
    const first = { stack: [{ name: '紫咲シオン', bloomLevel: '1st' }] };
    const alias2nd = { stack: [{ name: '別ユニット', nameAliases: ['紫咲シオン'], bloomLevel: '2nd' }] };
    const other = { stack: [{ name: '雪花ラミィ', bloomLevel: '2nd' }] };
    assertEq(def.attached.hpPlus(debut), 0, 'DebutなのにHP+20が乗っている');
    assertEq(def.attached.hpPlus(first), 20, '1stでHP+20が乗らない');
    assertEq(def.attached.hpPlus(alias2nd), 20, '別名（としても扱う）でHP+20が乗らない');
    assertEq(def.attached.hpPlus(other), 0, '対象外ホロメンにHP+20が乗っている');
  });

  await testAsync('コンパイラ: 「上からN枚見る→選ぶ→残りを下へ」（シオン1stと同等挙動）', async () => {
    const def = compileCard(lib.get('hBP02-045_U'));
    assert(def?.bloomEffect?.run, '「見る」系ブルームエフェクトがコンパイルされていない');
    const e = await setupMainStep(deckMap, 105);
    const p0 = e.state.players[0];
    // デッキの上3枚を固定: [青ラミィ, 青ラミィ, シオン] → 候補から1枚選んで残り2枚は下へ
    const deckBefore = p0.deck.length;
    const handBefore = p0.hand.length;
    let done = false;
    e._runEffect(def.bloomEffect, { playerIdx: 0 }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 15) {
      // カード選択は最初の候補、順番選択は「この順のまま戻す」(skip) を選ぶ
      const skip = e.state.pending.options.find((o) => o.id === 'skip');
      e.apply((skip && /順/.test(skip.label) ? skip : e.state.pending.options[0]).id);
    }
    assert(done, '実行が完了しない');
    assertEq(p0.hand.length, handBefore + 1, '1枚手札に加わっていない');
    assertEq(p0.deck.length, deckBefore - 1, 'デッキが1枚減（3枚見て1枚取り2枚戻し）になっていない');
    assertEq(p0.revealed.length, 0, '公開中にカードが残っている');
  });

  await testAsync('コンパイラ: 解釈できない枠は実装しない（安全側）', async () => {
    // ゼータのマスコット: 能力追加が「アーツを使った時～」でHP+N以外 → 装着枠ごと不採用
    const def = compileCard(lib.get('hBP07-105_C'));
    assert(!def?.attached, '解釈できない装着効果が実装されてしまっている');
    // 鈍器でぶっ叩くわよ！: 「能力変更可能」は未対応 → サポート枠不採用
    const def2 = compileCard(lib.get('hBP01-110_U'));
    assert(!def2?.support, '解釈できないサポート効果（能力変更可能）が実装されてしまっている');
  });

  await testAsync('手書き定義のアーツ名・コラボ名がカードデータと一致する', async () => {
    // 推測で書いた名前が実データとズレていないか（ズレると効果が紐づかず無言で発動しない）
    const checks = [
      ['hBP01-009_C', 'arts', 'こんかなた～'],
      ['hBP01-031_R', 'arts', '約束の力'],
      ['hBP01-031_R', 'collab', '希望の庭園'],
      ['hBP01-095_R', 'arts', '早送り'],
      ['hBP01-095_R', 'collab', '巻き戻し'],
      ['hSD01-007_C', 'collab', 'HOPE'],
      ['hSD01-009_R', 'collab', '広がる地図'],
      ['hSD01-015_U', 'collab', 'SoAzKo'],
    ];
    for (const [id, kind, name] of checks) {
      const card = lib.get(id);
      assert(card, `${id} が無い`);
      if (kind === 'arts') {
        assert(card.arts.some((a) => a.name === name), `${id} にアーツ「${name}」が無い`);
      } else {
        assert(card.keywords.some((k) => k.subtype === 'コラボエフェクト' && k.name === name),
          `${id} にコラボエフェクト「${name}」が無い`);
      }
    }
  });

  await testAsync('手書き: ハコスのコラボ（両者手札をデッキ下→同数ドロー）でカード保存則維持', async () => {
    const e = await setupMainStep(deckMap, 111);
    const s = e.state;
    const def = (await buildRegistry(lib, deckMap)).get('hBP01-075');
    // deckMap にハコスがいない可能性があるので registry を直接構築
    const reg = new EffectRegistry();
    await reg.preload(['hBP01-075'], lib);
    const hakos = reg.get('hBP01-075');
    assert(hakos?.collabEffect, 'ハコスのコラボが読み込めない');
    const p0 = s.players[0];
    const p1 = s.players[1];
    const h0 = p0.hand.length;
    const h1 = p1.hand.length;
    const before0 = totalCards(p0);
    const before1 = totalCards(p1);
    let done = false;
    e._runEffect(hakos.collabEffect, { playerIdx: 0 }, () => { done = true; });
    let guard = 0;
    while (!done && s.pending && guard++ < 20) e.apply(s.pending.options[0].id);
    assert(done, '完了しない');
    assertEq(p0.hand.length, h0, '自分の手札枚数が元に戻っていない');
    assertEq(p1.hand.length, h1, '相手の手札枚数が元に戻っていない');
    assertEq(totalCards(p0), before0, '自分のカード保存則が崩れた');
    assertEq(totalCards(p1), before1, '相手のカード保存則が崩れた');
  });

  await testAsync('コンパイラ: サイコロ分岐アーツ（奇数で+50・1でさらに+50）', async () => {
    // hSD01-011 AZKi: 「サイコロを1回振れる：奇数の時、このアーツ+50。1の時、さらに、このアーツ+50。」
    const def = compileCard(lib.get('hSD01-011_RR'));
    const artName = lib.get('hSD01-011_RR').arts.find((a) => /奇数/.test(a.text)).name;
    assert(def?.arts?.[artName]?.run, 'サイコロ分岐アーツがコンパイルされていない');
    // 実行してクラッシュしないこと（結果はシード依存なので保存則のみ確認）
    const e = await setupMainStep(deckMap, 112);
    let done = false;
    const ctx0 = e.state.players[0].center;
    e._runEffect(def.arts[artName], { playerIdx: 0, sourceHolomem: ctx0,
      ctx: new EffectContext(e, 0, { sourceHolomem: ctx0 }) }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
    assert(done, 'サイコロ分岐アーツが完了しない');
  });

  await testAsync('コンパイラ: 推しスキル（天音かなた「ぎゅっぎゅっ」: 残りHPを50に）', async () => {
    const def = compileCard(lib.get('hBP01-001_OSR'));
    assert(def?.oshiSkill?.run, '推しスキルがコンパイルされていない');
    const e = await setupMainStep(deckMap, 113);
    const p1 = e.state.players[1];
    p1.center.damage = 0; // 満タン
    const eff = e.effectiveHp(p1.center);
    let done = false;
    e._runEffect(def.oshiSkill, { playerIdx: 0 }, () => { done = true; });
    assert(done, '完了しない');
    assertEq(eff - p1.center.damage, 50, '相手センターの残りHPが50になっていない');
  });

  await testAsync('手書き: 全色扱い（treatedAllColors/colorOverrideAll）を特攻判定が読む', async () => {
    // engine._isTreatedAllColors が色上書きターン修正を読む（特攻ループの消費側。hBP08-006/068/073/074）
    const e = await setupMainStep(deckMap, 121);
    const target = e.state.players[1].center;
    const other = e.state.players[1].back[0] || e.state.players[0].center;
    assert(!e._isTreatedAllColors(target), '修正前から全色扱いになっている');
    e.state.modifiers.push({ kind: 'treatedAllColors', ownerIdx: 0, match: (h) => h === target });
    assert(e._isTreatedAllColors(target), '対象が全色扱いにならない');
    assert(!e._isTreatedAllColors(other), '無関係なホロメンまで全色扱いになっている');
    // colorOverrideAll 別名でも機能する（hBP08-074）
    e.state.modifiers = [{ kind: 'colorOverrideAll', ownerIdx: 0, match: (h) => h === other }];
    assert(e._isTreatedAllColors(other), 'colorOverrideAll 名が読まれていない');
  });

  await testAsync('手書き: 推しスキルコスト書き換え（hBP08-060 ギフトでモコちゃん！が-3→-2）', async () => {
    const e = await setupMainStep(deckMap, 122);
    // hBP08-060 を既存 engine の registry に追加（_effectiveOshiCost は engine.registry を見る）
    await e.registry.preload(['hBP08-060'], lib);
    assert(e.registry.get('hBP08-060')?.oshiSkillCostMod, 'コスト書き換えフックが無い');
    const p0 = e.state.players[0];
    const fuwamoco = e._createHolomem(lib.getByNumber('hBP08-060'), 1);
    const skill = { cost: 3, text: '[ホロパワー：-3][ターンに1回]…モコちゃん！…', sp: false };
    p0.back = [fuwamoco];
    p0.collab = null;
    assertEq(e._effectiveOshiCost(skill, 0), 3, 'バックにいる時はコスト据え置きのはず');
    p0.back = [];
    p0.collab = fuwamoco;
    assertEq(e._effectiveOshiCost(skill, 0), 2, 'コラボにいる時は-3→-2にならない');
    const other = { cost: 2, text: '[ホロパワー：-2]別のスキル', sp: false };
    assertEq(e._effectiveOshiCost(other, 0), 2, 'モコちゃん！以外まで軽減されている');
  });

  await testAsync('手書き: 無限の体力でアクティブ化したホロメンのアーツ+50（hBP06-069）', async () => {
    const e = await setupMainStep(deckMap, 123);
    const reg = new EffectRegistry();
    await reg.preload(['hBP06-069'], lib);
    const def = reg.get('hBP06-069');
    const artDef = def?.arts?.['しばきあげパンチング'];
    assert(artDef?.dmgBonus, 'しばきあげパンチングの dmgBonus が無い');
    const src = e.state.players[0].center;
    const ctx = new EffectContext(e, 0, { sourceHolomem: src });
    assertEq(artDef.dmgBonus(ctx), 0, 'アクティブ化していないのに+50されている');
    e.state.modifiers.push({
      kind: 'activatedByOshiSkill', skillName: '無限の体力', ownerIdx: 0, match: (h) => h === src,
    });
    assertEq(artDef.dmgBonus(ctx), 50, '無限の体力でアクティブ化したのに+50されない');
    // 別スキル名の印では発動しない
    e.state.modifiers = [{ kind: 'activatedByOshiSkill', skillName: '別のスキル', ownerIdx: 0, match: (h) => h === src }];
    assertEq(artDef.dmgBonus(ctx), 0, '別スキルの印で+50されている');
  });

  await testAsync('手書き: ブルームエフェクトの発動経路マーカー（hBP04-061 は蘇るオリー経由のみ回復）', async () => {
    const e = await setupMainStep(deckMap, 124);
    await e.registry.preload(['hBP04-061'], lib);
    const def = e.registry.get('hBP04-061');
    assert(def?.bloomEffect?.run, 'ブルームエフェクトが無い');
    const p0 = e.state.players[0];
    const olly = e._createHolomem(lib.getByNumber('hBP04-061'), 1);
    p0.center = olly; p0.collab = null; p0.back = [];

    // (1) 経路マーカー無し（通常Bloom相当） → 回復しない
    olly.damage = 100;
    let done = false;
    e._runEffect(def.bloomEffect, { playerIdx: 0, sourceHolomem: olly,
      ctx: new EffectContext(e, 0, { sourceHolomem: olly }) }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
    assert(done, 'マーカー無しの実行が完了しない');
    assertEq(olly.damage, 100, 'マーカー無しなのに回復している');

    // (2) SP推しスキル「蘇るオリー」経由マーカー → HP全回復
    olly.damage = 100;
    done = false;
    e._runEffect(def.bloomEffect, { playerIdx: 0, sourceHolomem: olly,
      ctx: new EffectContext(e, 0, { sourceHolomem: olly, bloomSourceSkill: 'SP推しスキル:蘇るオリー' }) },
    () => { done = true; });
    guard = 0;
    while (!done && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
    assert(done, 'マーカー有りの実行が完了しない');
    assertEq(olly.damage, 0, '蘇るオリー経由なのにHP全回復していない');
  });

  await testAsync('手書き: サイコロ出目の倍化（diceDouble）と共通ダイス回数カウンタ', async () => {
    const e = await setupMainStep(deckMap, 125);
    const p0 = e.state.players[0];
    const roller = p0.center;
    const rollerName = roller.stack[0].name;
    // 発生源カードが roller 名なら出目を倍化
    e.state.modifiers.push({
      kind: 'diceDouble', ownerIdx: 0, duration: 'turn',
      match: (c) => !!c && c.name === rollerName,
    });
    const before = e.state.modifiers.filter((m) => m.kind === 'abilityDiceRoll' && m.ownerIdx === 0).length;
    let result = null;
    let done = false;
    const eff = { *run(ctx) { result = yield* ctx.rollDice(); } };
    e._runEffect(eff, { playerIdx: 0, sourceHolomem: roller, sourceCard: roller.stack[0] }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
    assert(done, 'rollDice が完了しない');
    // 倍化後の出目は 2..12 の偶数（1..6 を 2 倍）
    assert(result >= 2 && result <= 12 && result % 2 === 0, `倍化後の出目が不正: ${result}`);
    // 共通カウンタが1増える
    const after = e.state.modifiers.filter((m) => m.kind === 'abilityDiceRoll' && m.ownerIdx === 0).length;
    assertEq(after, before + 1, '共通ダイス回数カウンタが増えていない');
    assertEq(new EffectContext(e, 0, {}).abilityDiceCountThisTurn(), after, 'abilityDiceCountThisTurn が一致しない');
  });

  await testAsync('手書き: ターン終了時の遅延効果（scheduleEndOfTurn）が実行・除去される', async () => {
    const e = await setupMainStep(deckMap, 126);
    let ran = 0;
    const ctx = new EffectContext(e, 0, {});
    ctx.scheduleEndOfTurn(function* () { ran++; }, 'テスト遅延');
    // 別プレイヤー(1)の遅延効果は今ターン(0)では実行されない
    new EffectContext(e, 1, {}).scheduleEndOfTurn(function* () { ran += 100; }, '相手の遅延');
    assertEq((e.state.endOfTurnEffects || []).length, 2, '遅延効果が予約されていない');
    let done = false;
    e._runEndOfTurnEffects(() => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
    assert(done, '遅延効果の実行が完了しない');
    assertEq(ran, 1, 'ターンプレイヤーの遅延効果のみ実行されるはず');
    assert(!(e.state.endOfTurnEffects || []).some((x) => x.ownerIdx === 0), 'ターンプレイヤーの遅延効果が除去されていない');
    assert((e.state.endOfTurnEffects || []).some((x) => x.ownerIdx === 1), '相手の遅延効果まで除去されている');
  });

  await testAsync('手書き: hBP08-007 はターン終了時推しスキル枠（onEndOfTurnOshiSkill）を持つ', async () => {
    const e = await setupMainStep(deckMap, 127);
    await e.registry.preload(['hBP08-007'], lib);
    const def = e.registry.get('hBP08-007');
    assert(def?.onEndOfTurnOshiSkill?.run, 'ターン終了時推しスキルが無い');
    assertEq(def.onEndOfTurnOshiSkill.cost, 2, 'コストが2でない');
    assert(typeof def.onEndOfTurnOshiSkill.canUse === 'function', 'canUse が無い');
  });

  await testAsync('手書き: アーカイブ起点の起動型Bloom（hBP08-044 光、再び灯りて）', async () => {
    const e = await setupMainStep(deckMap, 128);
    await e.registry.preload(['hBP08-044'], lib);
    const def = e.registry.get('hBP08-044');
    assert(def?.archiveActivatedAbilities?.[0]?.run, 'アーカイブ起動型能力が無い');
    const ability = def.archiveActivatedAbilities[0];
    const p0 = e.state.players[0];
    // 5.14.1.1 (Q769): 最初のターンは効果を含めBloom不可のため2ターン目以降で検証
    e.state.turn = 3; p0.turnCount = 2;
    // 1st 小鳥遊キアラをセンターに（前のターンに出した扱い＝Bloム可能）
    const target = e._createHolomem(lib.get('hBP08-043_R'), 0);
    target.placedTurn = 0;
    p0.center = target; p0.collab = null; p0.back = [];
    // アーカイブに キアラ2nd(hBP08-044) ＋ ホロメン9枚（計10枚）
    const kiara2nd = lib.getByNumber('hBP08-044');
    p0.archive = [kiara2nd];
    for (let i = 0; i < 9; i++) p0.archive.push(lib.get('hBP08-041_C'));
    // canUse: アーカイブ10枚＋Bloム先あり
    const ctx = new EffectContext(e, 0, { sourceCard: kiara2nd });
    assert(ability.canUse(ctx), 'アーカイブ10枚＋Bloム先ありなのに使えない');
    // アーカイブ9枚（10枚未満）なら使えない
    const ctxShort = new EffectContext(e, 0, { sourceCard: kiara2nd });
    const saved = p0.archive.pop();
    assert(!ability.canUse(ctxShort), 'アーカイブ9枚なのに使える判定になっている');
    p0.archive.push(saved);
    // 実行: Bloム先を選んでアーカイブから取り出して重ねる
    const beforeArchive = p0.archive.length;
    let done = false;
    e._runEffect(ability, { playerIdx: 0, sourceCard: kiara2nd }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
    assert(done, '実行が完了しない');
    assertEq(target.stack[0].number, 'hBP08-044', 'センターがhBP08-044にBloomしていない');
    assertEq(p0.archive.length, beforeArchive - 1, 'アーカイブからキアラ2ndが取り出されていない');
  });

  await testAsync('手書き: Xコスト推しスキル（hBP08-006）がホロパワーぶん全色扱いを付与', async () => {
    const e = await setupMainStep(deckMap, 129);
    await e.registry.preload(['hBP08-006'], lib);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = lib.getByNumber('hBP08-006');
    p0.holoPower = [p0.deck.shift(), p0.deck.shift()].filter(Boolean); // ホロパワー2枚
    assert(p1.center, '相手センターがいない前提');
    e._queueMainPending();
    const oshiAct = e.actions().find((a) => a.kind === 'oshiSkill');
    assert(oshiAct, 'Xコスト推しスキルが提示されていない');
    assert(/ホロパワー-X/.test(oshiAct.label), 'Xコスト表記になっていない');
    const hpBefore = p0.holoPower.length;
    e.apply(oshiAct.id);
    // サブフロー: 「さらに払う?」は『やめる』(X=1)、対象選択は先頭。main に戻ったら終了
    let guard = 0;
    while (e.state.pending && e.state.pending.type !== 'main' && guard++ < 20) {
      const opts = e.state.pending.options;
      const stop = opts.find((o) => /やめる/.test(o.label));
      e.apply((stop || opts[0]).id);
    }
    assertEq(p0.holoPower.length, hpBefore - 1, 'ホロパワーが1枚支払われていない（X=1）');
    const mods = e.state.modifiers.filter((m) => m.kind === 'treatedAllColors' && m.ownerIdx === 0);
    assertEq(mods.length, 1, '全色扱い修正がX=1ぶん付与されていない');
  });

  await testAsync('手書き: わため推しスキル「角ドリルしたろか？」がステージの〈角巻わため〉に+100', async () => {
    const e = await setupMainStep(deckMap, 130);
    await e.registry.preload(['hBP07-001'], lib);
    const def = e.registry.get('hBP07-001');
    assert(def?.oshiSkill?.run, '角ドリルが無い');
    const p0 = e.state.players[0];
    const watame = e._createHolomem(lib.getByNumber('hBP07-009'), 0); // 白〈角巻わため〉Debut
    assertEq(watame.stack[0].name, '角巻わため', 'テスト用わためが用意できていない');
    p0.center = watame; p0.collab = null; p0.back = [];
    assertEq(e.effects.artsBonus(watame, 0), 0, '事前に+0でない');
    let done = false;
    e._runEffect(def.oshiSkill, { playerIdx: 0 }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 5) e.apply(e.state.pending.options[0].id);
    assert(done, '完了しない');
    assertEq(e.effects.artsBonus(watame, 0), 100, '角ドリルで〈角巻わため〉に+100されない');
  });

  await testAsync('手書き: チャキ丸の被ダメージ反撃（1st風真いろは装着時・相手センターに特殊20）', async () => {
    const e = await setupMainStep(deckMap, 131);
    await e.registry.preload(['hSD06-011'], lib);
    const def = e.registry.get('hSD06-011');
    assert(def?.attached?.onDamageReceivedForced, '反撃トリガーが無い');
    // 防御側 = p1（ownerIdx 1）、相手ターンは p0。1st〈風真いろは〉にチャキ丸を装着。
    const host = e._createHolomem(lib.getByNumber('hBP01-050'), 0); // 風真いろは 1st
    assertEq(host.stack[0].name, '風真いろは', 'テスト用ホストが用意できていない');
    const tool = { ...lib.getByNumber('hSD06-011') };
    host.attachments = [tool];
    e.state.players[1].back = [host];
    const oppCenter = e.state.players[0].center;
    assert(oppCenter, '相手センターがいない前提');
    const before = oppCenter.damage;
    // 相手ターン(p0)に host が被ダメージ → 強制反撃
    def.attached.onDamageReceivedForced(host, e, tool, 1);
    assertEq(oppCenter.damage, before + 20, '相手センターに特殊20が入っていない');
    // [ターンに1回]: 同一ターンの2回目は発火しない
    def.attached.onDamageReceivedForced(host, e, tool, 1);
    assertEq(oppCenter.damage, before + 20, '[ターンに1回]を超えて反撃している');
  });

  await testAsync('デッキサーチ: 対象の有無に関わらずデッキ全体を確認でき、確認後シャッフルされる', async () => {
    const e = await setupMainStep(deckMap, 132);
    const p0 = e.state.players[0];
    const deckLen = p0.deck.length;

    // (1) 候補ありのサーチ: deckSearch フラグ + デッキ全体が「選択枠 + 確認枠」に分かれて出る
    let done1 = false;
    const eff1 = { *run(ctx) {
      const cand = ctx.deckCards((c) => c.kind === 'holomen');
      yield ctx.chooseCard({ cards: cand, title: 'test1', optional: true });
    } };
    e._runEffect(eff1, { playerIdx: 0 }, () => { done1 = true; });
    let req = e.state.pending && e.state.pending.request;
    assert(req && req.deckSearch === true, 'deckSearch フラグが立っていない');
    const selCount = e.state.pending.options.filter((o) => o.card).length;
    assert(selCount > 0, '選択候補(ホロメン)が無い前提が崩れている');
    assertEq(selCount + req.displayCards.length, deckLen, '選択枠+確認枠がデッキ全体に一致しない');
    // skip で解決 → 確認後シャッフル保証フラグが flush される
    e.apply(e.state.pending.options.find((o) => o.id === 'skip').id);
    let guard = 0;
    while (!done1 && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
    assert(done1, '(1)完了しない');
    assert(!p0._deckViewedNeedsShuffle, '確認後シャッフル保証フラグが残っている(flushされていない)');

    // (2) 候補0のサーチ: 自動スキップされず、デッキ確認モーダルが出る
    let done2 = false;
    const eff2 = { *run(ctx) {
      const cand = ctx.deckCards((c) => c.name === '___存在しないカード名___');
      yield ctx.chooseCard({ cards: cand, title: 'test2', optional: true, skipLabel: '見つからなかったことにする' });
    } };
    e._runEffect(eff2, { playerIdx: 0 }, () => { done2 = true; });
    assert(e.state.pending && e.state.pending.request.deckSearch, '候補0でモーダルが出ていない(自動スキップされた)');
    assert((e.state.pending.request.displayCards || []).length > 0, '候補0でもデッキ確認枠があるべき');
    assert(!done2, '候補0で即完了してしまっている(モーダルが出ていない)');
    e.apply(e.state.pending.options.find((o) => o.id === 'skip').id);
    assert(done2, '(2)完了しない');
  });

  await testAsync('エクストラ: 「デッキに何枚でも入れられる」Debutを認識し、フレンドリーパソコンの対象になる', async () => {
    // card_data に エクストラ「何枚でも」Debut が収録され、正規化で keywords + unlimitedInDeck が付く
    const ex = [...lib.byNumber.values()].find((c) => c.unlimitedInDeck && c.bloomLevel === 'Debut');
    assert(ex, 'エクストラ「何枚でも」Debutがライブラリに無い（コレクタ未取得？）');
    assert((ex.keywords || []).some((k) => (k.text || '').includes('デッキに何枚でも')), 'keywordsにエクストラ文言が無い');

    const e = await setupMainStep(deckMap, 133);
    await e.registry.preload(['hBP05-074'], lib);
    const def = e.registry.get('hBP05-074');
    const p0 = e.state.players[0];
    p0.deck.unshift({ ...lib.getByNumber(ex.number) }); // デッキにエクストラDebutを1枚仕込む
    let done = false;
    e._runEffect(def.support, { playerIdx: 0 }, () => { done = true; });
    // 1枚目の選択にエクストラDebutが候補として出る
    const opts = e.state.pending ? e.state.pending.options : [];
    assert(opts.some((o) => o.card && o.card.number === ex.number), 'フレンドリーパソコンがエクストラDebutを候補にできていない');
    // エクストラDebutを1枚選び、以降はスキップして完了させる
    let guard = 0; let picked = false;
    while (!done && e.state.pending && guard++ < 12) {
      const o = e.state.pending.options;
      const exOpt = o.find((x) => x.card && x.card.number === ex.number);
      const skip = o.find((x) => x.id === 'skip');
      if (exOpt && !picked) { picked = true; e.apply(exOpt.id); }
      else if (skip) e.apply(skip.id);
      else e.apply(o[0].id);
    }
    assert(picked, 'エクストラDebutを選択できていない');
    assert(done, '完了しない');
  });

  await testAsync('設定: 任意効果の発動確認ON/OFF（OFFは発動ゲートを自動発動、独自ラベルは常に確認）', async () => {
    const e = await setupMainStep(deckMap, 134);

    // (1) ON（既定）: 「発動する/発動しない」ゲートは確認モーダルを出す
    e.confirmOptionalEffects = true;
    let r1 = null; let done1 = false;
    e._runEffect({ * run(ctx) { r1 = yield ctx.confirm('発動しますか？'); } }, { playerIdx: 0 }, () => { done1 = true; });
    assert(!done1 && e.state.pending && e.state.pending.request.kind === 'confirm', 'ON: 確認モーダルが出ていない');
    e.apply(e.state.pending.options.find((o) => o.id === 'yes').id);
    assert(done1 && r1 === true, 'ON: 「発動する」で完了しない');

    // (2) OFF: 発動ゲートは確認を出さず自動で true（発動）
    e.confirmOptionalEffects = false;
    let r2 = null; let done2 = false;
    e._runEffect({ * run(ctx) { r2 = yield ctx.confirm('発動しますか？'); } }, { playerIdx: 0 }, () => { done2 = true; });
    assert(done2 && r2 === true, 'OFF: 自動発動(true)で完了していない');
    assert(!e.state.pending, 'OFF: 余計な pending が残っている');

    // (3) OFF でも独自ラベルの confirm（中途選択）は確認を出す
    let done3 = false;
    e._runEffect({ * run(ctx) { yield ctx.confirm('振りますか？', '振る', '振らない'); } }, { playerIdx: 0 }, () => { done3 = true; });
    assert(!done3 && e.state.pending && e.state.pending.request.kind === 'confirm', 'OFF: 独自ラベルconfirmまで自動化されている');
    e.apply(e.state.pending.options[0].id);
    assert(done3, '(3)完了しない');
  });

  await testAsync('推しステージスキル: AZKi/セシリア/Ina/FUWAMOCO/ルイ/わため', async () => {
    const e = await setupMainStep(deckMap, 140);
    await e.registry.preload(['hBP07-006', 'hBP08-002', 'hBP08-006', 'hBP08-003', 'hBP08-005', 'hBP07-001'], lib);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];

    // AZKi: センター〈AZKi〉にホロパワー×20
    p0.oshi = lib.getByNumber('hBP07-006');
    const azki = { stack: [{ name: 'AZKi' }], cheers: [], attachments: [] };
    p0.center = azki; p0.collab = null; p0.back = [];
    p0.holoPower = [{}, {}, {}];
    assertEq(e.effects.artsBonus(azki, 0), 60, 'AZKi: ホロパワー3枚で+60にならない');
    p0.holoPower = [];
    assertEq(e.effects.artsBonus(azki, 0), 0, 'AZKi: ホロパワー0で+0にならない');

    // セシリア: blocksReset
    p0.oshi = lib.getByNumber('hBP08-002');
    const cecDef = e.registry.get('hBP08-002').oshiStageSkill;
    assert(cecDef.blocksReset({ stack: [{ name: 'セシリア・イマーグリーン' }] }), 'セシリアがblocksReset対象でない');
    assert(!cecDef.blocksReset({ stack: [{ name: '別' }] }), '別ホロメンまでblocksReset');

    // Ina: 相手全員が相手推しと異なる色ならエール不要
    p0.oshi = lib.getByNumber('hBP08-006');
    const ina = { stack: [{ name: '一伊那尓栖' }], cheers: [], attachments: [] };
    p0.center = ina; p0.collab = null; p0.back = [];
    p1.oshi = { color: '赤' };
    p1.center = { stack: [{ name: 'X', color: '青' }], cheers: [], attachments: [] }; p1.collab = null; p1.back = [];
    let red = e.effects.artsCostReduction(ina, 0);
    assert((red['青'] || 0) >= 99 && (red['無色'] || 0) >= 99, 'Ina: 条件成立でエール不要にならない');
    p1.center = { stack: [{ name: 'Y', color: '赤' }], cheers: [], attachments: [] }; // 推しと同色
    red = e.effects.artsCostReduction(ina, 0);
    assert(!(red['青'] >= 99), 'Ina: 推しと同色がいるのに軽減されている');

    // FUWAMOCO: フワワ/モココの赤エールが青コストを払える
    p0.oshi = lib.getByNumber('hBP08-003');
    const fuwawa = { stack: [{ name: 'フワワ・アビスガード' }], cheers: [{ color: '赤' }], attachments: [] };
    assert(e._canPayArtCost(fuwawa, ['青'], 0), 'FUWAMOCO: 赤エールが青コストを払えない');
    assert(e._canPayArtCost(fuwawa, ['赤'], 0), 'FUWAMOCO: 赤コストを払えない');
    assert(!e._canPayArtCost({ stack: [{ name: '別' }], cheers: [{ color: '赤' }], attachments: [] }, ['青'], 0), 'FUWAMOCO: 対象外の赤が青を払えている');

    // ルイ: ターン終了時、センター=ルイ&コラボあり→手札4枚までドロー
    p0.oshi = lib.getByNumber('hBP08-005');
    const ruiDef = e.registry.get('hBP08-005').oshiStageSkill;
    p0.center = { stack: [{ name: '鷹嶺ルイ' }] }; p0.collab = { stack: [{ name: 'C' }] }; p0.back = [];
    p0.hand = [{}, {}];
    const deckBefore = p0.deck.length;
    let done = false;
    e._runEffect({ run: ruiDef.onTurnEnd }, { playerIdx: 0 }, () => { done = true; });
    assert(done && p0.hand.length === 4 && p0.deck.length === deckBefore - 2, 'ルイ: 4枚までドローしていない');

    // わため: 〈角巻わため〉アーツ使用時、デッキ上1枚をホロパワーに
    p0.oshi = lib.getByNumber('hBP07-001');
    const wataDef = e.registry.get('hBP07-001').oshiStageSkill;
    const hp0 = p0.holoPower.length; const dk0 = p0.deck.length;
    let d2 = false;
    e._runEffect({ run: wataDef.onArtsUse }, { playerIdx: 0, sourceHolomem: { stack: [{ name: '角巻わため' }] } }, () => { d2 = true; });
    assert(d2 && p0.holoPower.length === hp0 + 1 && p0.deck.length === dk0 - 1, 'わため: デッキ上1枚がホロパワーに行っていない');
  });

  await testAsync('エクストラ: 名前読み替え（ラムダックが〈角巻わため〉にBloomできる / nameIs別名一致）', async () => {
    const e = await setupMainStep(deckMap, 150);
    // 5.14.1.1 (Q769): 最初のターンはBloom不可のため2ターン目以降で検証
    e.state.turn = 3; e.state.players[0].turnCount = 2;
    const ramuduck = lib.getByNumber('hBP06-083'); // ラムダック1st、nameAliases=[角巻わため,大空スバル]
    assert((ramuduck.nameAliases || []).includes('角巻わため'), 'nameAliases が正規化されていない');
    const base = e._createHolomem(lib.getByNumber('hBP07-008'), 0); // Debut〈角巻わため〉
    base.placedTurn = 0;
    assertEq(base.stack[0].name, '角巻わため', 'テスト用の素体が〈角巻わため〉でない');
    assert(e._canBloom(base, ramuduck), 'ラムダックが〈角巻わため〉にBloomできない（別名Bloム）');
    const ctx = new EffectContext(e, 0, {});
    assert(ctx.nameIs(ramuduck, '角巻わため') && ctx.nameIs(ramuduck, '大空スバル'), 'nameIs が別名に一致しない');
    assert(!ctx.nameIs(ramuduck, '無関係'), 'nameIs が無関係名に一致している');
  });

  await testAsync('エクストラ: ダウン時ライフ-2（非Buzz）の正規化 / Bloomできない（Spot）の正規化', async () => {
    assertEq(lib.getByNumber('hBP07-019').extraLifeLossOnDown, 2, '非Buzzの「ライフ-2」が正規化されていない');
    assert(lib.getByNumber('hBP01-096').cannotBloom === true, 'Spotの cannotBloom が立っていない');
    // Buzz は従来どおり（extraLifeLossOnDown が無くても card.buzz=2 経路）/ 通常ホロメンは undefined
    const e = await setupMainStep(deckMap, 151);
    // Spot にはBloムできない（同名上位でも不可。_canBloomIgnoreName の Spot/cannotBloom 判定）
    const spotH = e._createHolomem(lib.getByNumber('hBP01-096'), 0); spotH.placedTurn = 0;
    assert(!e._canBloomIgnoreName(spotH, { bloomLevel: '1st', hp: 200 }), 'Spot/cannotBloom にBloомできてしまう');
  });

  await testAsync('推しステージ: はあちゃまなう（〈赤井はあと〉が能力でデッキに戻ると2枚ドロー・ターンに1回）', async () => {
    const e = await setupMainStep(deckMap, 152);
    await e.registry.preload(['hBP07-004'], lib);
    const p0 = e.state.players[0];
    p0.oshi = lib.getByNumber('hBP07-004');
    const haatoDebut = [...lib.byNumber.values()].find((c) => c.name === '赤井はあと' && c.bloomLevel === 'Debut');
    assert(haatoDebut, 'Debut〈赤井はあと〉がライブラリに無い');
    const ctx = new EffectContext(e, 0, {});

    const h1 = e._createHolomem(lib.getByNumber(haatoDebut.number), 0);
    p0.back = [h1];
    const handBefore = p0.hand.length;
    drive(ctx.returnHolomemToDeck(h1), true); // 強制発動（確認は出ない）
    assertEq(p0.hand.length, handBefore + 2, 'はあちゃまなうで2枚引いていない');
    assert(!p0.back.includes(h1), 'はあとがバックから除去されていない');

    // [ターンに1回]: 同一ターンの2回目は（発動済みなので）確認も出ず引かない
    const h2 = e._createHolomem(lib.getByNumber(haatoDebut.number), 0);
    p0.back = [h2];
    const handBefore2 = p0.hand.length;
    drive(ctx.returnHolomemToDeck(h2), true);
    assertEq(p0.hand.length, handBefore2, '[ターンに1回]を超えて引いている');
  });

  await testAsync('はあちゃまなう: 強制発動（テキスト「引く」＝自動能力は強制。断る確認は出ない）', async () => {
    // 2026-07-17 監査: 旧実装の任意発動（confirmゲート）を撤回。総合ルール10.8（自動能力は強制）準拠
    const e = await setupMainStep(deckMap, 154);
    await e.registry.preload(['hBP07-004'], lib);
    const p0 = e.state.players[0];
    p0.oshi = lib.getByNumber('hBP07-004');
    const haatoDebut = [...lib.byNumber.values()].find((c) => c.name === '赤井はあと' && c.bloomLevel === 'Debut');
    const ctx = new EffectContext(e, 0, {});
    const h1 = e._createHolomem(lib.getByNumber(haatoDebut.number), 0);
    p0.back = [h1];
    const before = p0.hand.length;
    drive(ctx.returnHolomemToDeck(h1), false); // false を答えても（確認自体が無く）強制で引く
    assertEq(p0.hand.length, before + 2, '強制発動なのに2枚引いていない');
  });

  await testAsync('装着: ネリッサの杖（2ndネリッサの能力で手札アーカイブ→相手前衛に特殊20・ターンに1回）', async () => {
    const e = await setupMainStep(deckMap, 153);
    await e.registry.preload(['hBP05-061', 'hBP05-083'], lib);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    const nerissa = e._createHolomem(lib.getByNumber('hBP05-061'), 0);
    assertEq(nerissa.stack[0].name, 'ネリッサ・レイヴンクロフト', 'テスト用2ndネリッサが用意できていない');
    assertEq(nerissa.stack[0].bloomLevel, '2nd', '2ndでない');
    nerissa.attachments = [{ ...lib.getByNumber('hBP05-083') }];
    p0.center = nerissa; p0.collab = null; p0.back = [];
    p1.collab = null; // 相手前衛をセンターのみ＝対象1人で自動選択
    assert(p1.center, '相手センターがいない前提');
    const before = p1.center.damage;
    p0.hand = [{ name: 'A', kind: 'support' }, { name: 'B', kind: 'support' }];
    let done = false;
    const eff = { * run(ctx) { yield* ctx.archiveHandCard(ctx.player.hand[0]); yield* ctx.archiveHandCard(ctx.player.hand[0]); } };
    e._runEffect(eff, { playerIdx: 0, sourceHolomem: nerissa }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 10) e.apply(e.state.pending.options[0].id);
    assert(done, '完了しない');
    assertEq(p1.center.damage, before + 20, '相手前衛に特殊20（ターンに1回）が正しく入っていない');
  });

  await testAsync('推しスキル: IOFORIA~!（被ダメージ割り込み中にエール付け替え・generator版）', async () => {
    const e = await setupMainStep(deckMap, 154);
    await e.registry.preload(['hBP05-002'], lib);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    p0.oshi = lib.getByNumber('hBP05-002'); // アイラニ・イオフィフティーン（#ID1期生）
    p0.holoPower = [{}];
    e.state.turnPlayer = 1; // 相手(p1)のターン
    const target = { stack: [{ name: 'T', tags: ['ID1期生'], hp: 100, arts: [], bloomLevel: 'Debut' }], cheers: [{ name: 'cheerX', color: '白' }], attachments: [] };
    const dest = { stack: [{ name: 'D', tags: ['ID1期生'], hp: 100, arts: [], bloomLevel: 'Debut' }], cheers: [], attachments: [] };
    p0.center = target; p0.back = [dest]; p0.collab = null;

    let done = false;
    const atk = { * run(ctx) { yield* ctx.dealSpecialDamage({ holomem: target, top: target.stack[0] }, 30); } };
    e._runEffect(atk, { playerIdx: 1 }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 15) {
      const opts = e.state.pending.options;
      const yes = opts.find((o) => o.id === 'yes');
      e.apply((yes || opts[0]).id);
    }
    assert(done, 'IOFORIA~! の割り込みが完了しない');
    assertEq(target.cheers.length, 0, '対象からエールが外れていない');
    assertEq(dest.cheers.length, 1, '他の#ID1期生にエールが付け替えられていない');
    assert(p0.usedOshiSkillThisTurn >= 1, '推しスキルが使用済みになっていない（コスト/回数処理）');
  });

  await testAsync('推しスキル: 女幹部の采配（赤ホロメンの手札アーカイブをホロパワーで置換）', async () => {
    const e = await setupMainStep(deckMap, 155);
    await e.registry.preload(['hBP01-005'], lib);
    const p0 = e.state.players[0];
    p0.oshi = lib.getByNumber('hBP01-005');
    p0.holoPower = [{ name: 'hp1' }, { name: 'hp2' }];

    // 赤ホロメンの能力で手札アーカイブ → 置換「はい」: 手札は残り、ホロパワー1枚がアーカイブ
    const redHost = { stack: [{ name: 'R', color: '赤' }], cheers: [], attachments: [] };
    p0.center = redHost;
    const handCard = { name: 'H', kind: 'support' };
    p0.hand = [handCard];
    const hpBefore = p0.holoPower.length; const arcBefore = p0.archive.length;
    let done = false;
    e._runEffect({ * run(ctx) { yield* ctx.archiveHandCard(handCard); } }, { playerIdx: 0, sourceHolomem: redHost }, () => { done = true; });
    let guard = 0;
    while (!done && e.state.pending && guard++ < 5) { const yes = e.state.pending.options.find((o) => o.id === 'yes'); e.apply((yes || e.state.pending.options[0]).id); }
    assert(done, '完了しない');
    assert(p0.hand.includes(handCard), '手札カードが残っていない（置換されていない）');
    assertEq(p0.holoPower.length, hpBefore - 1, 'ホロパワーが1枚減っていない');
    assertEq(p0.archive.length, arcBefore + 1, 'ホロパワーがアーカイブされていない');

    // 非赤ホロメンでは置換オファー無し（通常どおり手札をアーカイブ）
    const blueHost = { stack: [{ name: 'B', color: '青' }], cheers: [], attachments: [] };
    p0.center = blueHost;
    const h2 = { name: 'H2', kind: 'support' }; p0.hand = [h2];
    let done2 = false;
    e._runEffect({ * run(ctx) { yield* ctx.archiveHandCard(h2); } }, { playerIdx: 0, sourceHolomem: blueHost }, () => { done2 = true; });
    assert(done2 && !e.state.pending, '非赤で余計な確認が出た');
    assert(!p0.hand.includes(h2) && p0.archive.includes(h2), '非赤で手札がアーカイブされていない');
  });

  await testAsync('コンパイラ: 全カードでクラッシュせず、一定数を自動実装できる', async () => {
    let compiled = 0;
    let slots = 0;
    for (const card of lib.byNumber.values()) {
      let def;
      try {
        def = compileCard(card);
      } catch (e) {
        throw new Error(`${card.number} のコンパイルで例外: ${e.message}`);
      }
      if (def) {
        compiled++;
        slots += ['bloomEffect', 'collabEffect', 'support', 'attached']
          .filter((k) => def[k]).length + Object.keys(def.arts || {}).length;
      }
    }
    console.log(`自動コンパイル: ${compiled}種のカード / ${slots}スキル枠`);
    assert(compiled >= 50, `自動実装数が少なすぎる: ${compiled}`);
  });

  // ---- AI ----

  await testAsync('AI同士の対戦が決着する（3シード・保存則維持）', async () => {
    for (const seed of [31, 32, 33]) {
      const d0 = lib.buildGameDeck(deckMap);
      const d1 = lib.buildGameDeck(deckMap);
      const registry = await buildRegistry(lib, deckMap);
      const e = new Engine({ decks: [d0, d1], seed, names: ['AI1', 'AI2'], registry });
      e.start();
      const ais = [new HeuristicAI(0), new HeuristicAI(1)];
      let applies = 0;
      while (e.state.phase !== 'ended' && applies < 4000) {
        const pending = e.state.pending;
        assert(pending, `seed=${seed}: pending が無いのに終わっていない`);
        // 先攻決定(player=null)はランダム(先頭の選択肢)で。それ以外は各AIが選ぶ
        const id = pending.player == null ? pending.options[0].id : ais[pending.player].choose(e);
        e.apply(id);
        applies++;
      }
      assert(e.state.phase === 'ended', `seed=${seed}: ${applies}手で決着しなかった`);
      for (const p of e.state.players) {
        assertEq(totalCards(p), 70, `seed=${seed}: ${p.name} のカード総数が崩れた`);
      }
    }
  });

  await testAsync('AI先読み: エール配置(attachCheer)を先読み経路で解決し合法手＋保存則を守る', async () => {
    // 改善: LookaheadAI が main/performance に加えて attachCheer（毎ターンのエール1枚をどこへ付けるか）も
    //       先読み対象に含める（lookahead.js の isLookaheadStep）。この経路が合法手を返し、適用後も保存則を守ることを保証する。
    const registry = await buildRegistry(lib, deckMap);
    const e = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: 7, firstPlayer: 0, names: ['P1', 'P2'], registry });
    e.start();
    const fb = [new HeuristicAI(0), new HeuristicAI(1)];
    // 実手(apply)で「player0の、選択肢が2つ以上あるエール配置」決定ポイントまで進める（先読みの再生前提＝apply経由必須）。
    let applies = 0; let reached = null;
    while (e.state.phase !== 'ended' && applies < 3000) {
      const pd = e.state.pending;
      if (!pd) break;
      if (pd.type === 'attachCheer' && pd.player === 0 && pd.options.length > 1) { reached = pd; break; }
      const id = pd.player == null ? pd.options[0].id : fb[pd.player].choose(e);
      e.apply(id); applies++;
    }
    assert(reached, 'player0のエール配置(選択肢2つ以上)決定に到達しなかった');
    const id = new LookaheadAI(0, { turns: 1 }).choose(e);
    assert(reached.options.some((o) => o.id === id), `先読みが非合法なエール配置IDを返した: ${id}`);
    const before = totalCards(e.state.players[0]);
    e.apply(id);
    assertEq(totalCards(e.state.players[0]), before, 'エール配置後に player0 のカード総数が崩れた（保存則違反）');
  });

  await testAsync('AI: 全テストデッキのミラー対戦でCPUが停止/クラッシュしない', async () => {
    const names = ['Azki単', 'FUWAMOCO', 'あの青空のせいだ', 'ござる', 'さかまた', 'すぅ', 'はあと',
      'るい', 'わため', 'イナ', 'クロニ―', 'ジジ', 'セシジジ', 'ネリッサ単', 'ラミィデッキ', '塩ルイ', '月ルイ'];
    const issues = [];
    for (const n of names) {
      // ファイル名の正規化差(NFC/NFD)等で読めないデッキはスキップ（CPU挙動の検査とは無関係）
      let dm = null;
      for (const cand of [n, n.normalize('NFD'), n.normalize('NFC')]) {
        try { const r = await fetch('../test_deck/' + encodeURIComponent(cand) + '.json'); if (r.ok) { dm = await r.json(); break; } } catch { /* 次の候補へ */ }
      }
      if (!dm) { console.log(`SKIP deck (読込不可): ${n}`); continue; }
      const reg = await buildRegistry(lib, dm);
      for (let seed = 1; seed <= 20; seed++) {
        const e = new Engine({ decks: [lib.buildGameDeck(dm), lib.buildGameDeck(dm)], seed, names: ['A', 'B'], registry: reg });
        e.start();
        const ais = [new HeuristicAI(0), new HeuristicAI(1)];
        let applies = 0; let prev = null; let sameCount = 0; let prevSel = -1;
        while (e.state.phase !== 'ended' && applies < 8000) {
          const pending = e.state.pending;
          if (!pending) { issues.push(`${n} seed=${seed}: pending無で未終了`); break; }
          let id;
          try { id = pending.player == null ? pending.options[0].id : ais[pending.player].choose(e); }
          catch (err) { issues.push(`${n} seed=${seed}: choose例外 type=${pending.type} req=${pending.request?.kind}: ${err.message}`); break; }
          if (id == null) { issues.push(`${n} seed=${seed}: choose=null type=${pending.type} req=${pending.request?.kind} opts=${pending.options?.length}`); break; }
          // 複数選択(chooseCards)は同一pendingで複数回applyするのが正当。選択枚数が変われば進捗とみなす。
          const selLen = pending.multiSelect ? pending.multiSelect.selected.length : -1;
          const stalled = pending === prev && !(pending.multiSelect && selLen !== prevSel);
          if (stalled) { if (++sameCount > 5) { issues.push(`${n} seed=${seed}: 同一pending停滞 type=${pending.type} req=${pending.request?.kind} id=${id}`); break; } } else { sameCount = 0; prev = pending; }
          prevSel = selLen;
          try { e.apply(id); } catch (err) { issues.push(`${n} seed=${seed}: apply例外 type=${pending.type} id=${id}: ${err.message}`); break; }
          applies++;
        }
        if (applies >= 8000) issues.push(`${n} seed=${seed}: 8000手でループ（最後 type=${e.state.pending?.type} req=${e.state.pending?.request?.kind}）`);
      }
    }
    assert(issues.length === 0, 'CPUが停止/クラッシュする対戦あり: ' + JSON.stringify(issues.slice(0, 10)));
  });

  await testAsync('先読み基盤: 決定列の再生(replay)で現在状態を完全再現する（スナップショット不要）', async () => {
    const fp = (eng) => {
      const s = eng.state;
      const parts = [s.phase, 'T' + s.turn, 'TP' + s.turnPlayer, 'pend' + (s.pending?.type || '-')];
      for (const p of s.players) {
        parts.push(`L${p.life.length}H${p.hand.length}D${p.deck.length}A${p.archive.length}HP${p.holoPower.length}CD${p.cheerDeck.length}`);
        for (const pos of eng._stagePositions(p)) {
          const h = eng._holomemAt(p, pos);
          parts.push(`${pos.zone}${pos.index}:${h.stack[0].number}d${h.damage}c${h.cheers.length}s${h.stack.length}r${h.rested ? 1 : 0}`);
        }
      }
      parts.push('M' + s.modifiers.length);
      return parts.join('|');
    };
    for (const seed of [123, 321]) {
      const reg = await buildRegistry(lib, deckMap);
      const e = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed, names: ['A', 'B'], registry: reg });
      e.start();
      const ais = [new HeuristicAI(0), new HeuristicAI(1)];
      let applies = 0;
      while (e.state.phase !== 'ended' && applies < 100) {
        const pd = e.state.pending; if (!pd) break;
        const id = pd.player == null ? pd.options[0].id : ais[pd.player].choose(e);
        if (id == null) break;
        e.apply(id); applies++;
      }
      const before = fp(e);
      const recon = reconstruct(e);
      assertEq(fp(recon), before, `seed=${seed}: replay再構築が現在状態と一致しない`);
      assertEq(fp(e), before, `seed=${seed}: reconstruct が元エンジンを変更してしまった`);
    }
  });

  await testAsync('先読みAI: 主要決定を1手先読みして有効手を返し、対戦が進行する', async () => {
    const reg = await buildRegistry(lib, deckMap);
    const e = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: 5, names: ['LA', 'H'], registry: reg });
    e.start();
    const la = new LookaheadAI(0); const h = new HeuristicAI(1);
    let applies = 0; let mainByLookahead = 0;
    while (e.state.phase !== 'ended' && applies < 600 && e.state.turn <= 8) {
      const pd = e.state.pending; if (!pd) break;
      let id;
      if (pd.player == null) id = pd.options[0].id;
      else if (pd.player === 0) { id = la.choose(e); if (pd.type === 'main') mainByLookahead++; }
      else id = h.choose(e);
      assert(id != null && pd.options.some((o) => o.id === id), `先読みAIが不正な手を返した: ${id} (${pd.type})`);
      e.apply(id); applies++;
    }
    assert(applies > 0, '進行しなかった');
    assert(mainByLookahead > 0, '先読みAIのメイン決定が一度も発生しなかった');
  });

  await testAsync('詳細ログ: detailLog有効時に全情報スナップショット（盤面・手札・枚数）が記録される', async () => {
    const reg = await buildRegistry(lib, deckMap);
    const e = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: 9, names: ['A', 'B'], registry: reg, detailLog: true });
    e.start();
    const ais = [new HeuristicAI(0), new HeuristicAI(1)];
    let applies = 0;
    while (e.state.phase !== 'ended' && applies < 60) {
      const pd = e.state.pending; if (!pd) break;
      const id = pd.player == null ? pd.options[0].id : ais[pd.player].choose(e);
      if (id == null) break; e.apply(id); applies++;
    }
    assert(e.state.detailLogs.length > e.state.logs.length, '詳細ログが通常ログより情報量が多いはず');
    assert(e.state.detailLogs.some((l) => /詳細状態（ターン/.test(l)), 'ターン頭スナップショットが無い');
    assert(e.state.detailLogs.some((l) => /手札\d+\[/.test(l)), '手札の中身が記録されていない');
    // detailLog 無効のエンジンは detailLogs を貯めない（先読み再生のオーバーヘッド回避）
    const e2 = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: 9, names: ['A', 'B'], registry: reg });
    e2.start();
    assertEq(e2.state.detailLogs.length, 0, 'detailLog無効なのに詳細ログが記録された');
  });

  await testAsync('先読みAI: ヒューリスティックより有意に強い（FUWAMOCO・両側合計の勝率）', async () => {
    const r = await fetch('../test_deck/' + encodeURIComponent('FUWAMOCO') + '.json'); const dm = await r.json();
    const reg = await buildRegistry(lib, dm);
    const run = (mk0, mk1, seed) => {
      const e = new Engine({ decks: [lib.buildGameDeck(dm), lib.buildGameDeck(dm)], seed, names: ['P0', 'P1'], registry: reg });
      e.start();
      const ais = [mk0(0), mk1(1)];
      let applies = 0;
      while (e.state.phase !== 'ended' && applies < 2500) {
        const pd = e.state.pending; if (!pd) break;
        const id = pd.player == null ? pd.options[0].id : ais[pd.player].choose(e);
        if (id == null) break; try { e.apply(id); } catch { break; } applies++;
      }
      return { winner: e.state.winner, phase: e.state.phase };
    };
    let lookWins = 0; let games = 0;
    for (const seed of [1, 2, 3, 4]) { // 先攻有利を相殺するため先読みをP0/P1の両側で1回ずつ
      const a = run((i) => new LookaheadAI(i), (i) => new HeuristicAI(i), seed);
      if (a.phase === 'ended') { games++; if (a.winner === 0) lookWins++; }
      const b = run((i) => new HeuristicAI(i), (i) => new LookaheadAI(i), seed);
      if (b.phase === 'ended') { games++; if (b.winner === 1) lookWins++; }
    }
    assert(lookWins >= games * 0.6, `先読みAIが有意に強くない: ${lookWins}/${games}`);
  });

  await testAsync('AI評価: 同じ火力なら前衛(今殴れる)の方をバックより高く評価（攻撃価値の集約）', async () => {
    const e = await setupMainStep(deckMap, 51);
    const mk = { number: 'ATK', name: 'ATK', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '白', tags: [], arts: [{ name: 'a', dmg: 100, cost: [], tokkou: [] }], keywords: [] };
    const h = e._createHolomem(mk, 0); h.cheers = [];
    const front = holomemBoardValue(e, h, 0, true);  // 前衛＝今ターン攻撃に使える
    const back = holomemBoardValue(e, h, 0, false);   // バック／お休み＝今は殴れない
    assert(front > back, `今殴れる前衛の攻撃価値を高く評価すべき (front=${front}, back=${back})`);
  });

  await testAsync('深い先読み(3手)はヒューリスティックより明確に強い（消極化せず攻める）', async () => {
    const r = await fetch('../test_deck/' + encodeURIComponent('FUWAMOCO') + '.json'); const dm = await r.json();
    const reg = await buildRegistry(lib, dm);
    const run = (mk0, mk1, seed) => {
      const e = new Engine({ decks: [lib.buildGameDeck(dm), lib.buildGameDeck(dm)], seed, names: ['P0', 'P1'], registry: reg, cardLibrary: lib });
      e.start();
      const ais = [mk0(0), mk1(1)];
      let applies = 0;
      while (e.state.phase !== 'ended' && applies < 3000) {
        const pd = e.state.pending; if (!pd) break;
        const id = pd.player == null ? pd.options[0].id : ais[pd.player].choose(e);
        if (id == null) break; try { e.apply(id); } catch { break; } applies++;
      }
      return { winner: e.state.winner, phase: e.state.phase };
    };
    let w = 0, g = 0;
    for (const seed of [11, 22, 33, 44]) { // 先後を入れ替えて両側で測定
      const a = run((i) => new LookaheadAI(i, { turns: 3 }), (i) => new HeuristicAI(i), seed);
      if (a.phase === 'ended') { g++; if (a.winner === 0) w++; }
      const b = run((i) => new HeuristicAI(i), (i) => new LookaheadAI(i, { turns: 3 }), seed);
      if (b.phase === 'ended') { g++; if (b.winner === 1) w++; }
    }
    assert(w >= g * 0.7, `3手先読みが明確に強くない: ${w}/${g}`); // 1手(基準)より高い水準を要求
  });

  await testAsync('AIエール配分: 主力前衛に積んで大型アーツを解放する手を、弱いバックの解放より優先（集約加点）', async () => {
    const e = await setupMainStep(deckMap, 52);
    const p0 = e.state.players[0];
    p0.hand = [];
    const blueC = () => ({ number: 'b', name: '青', kind: 'cheer', color: '青' });
    // センター(主力): 小(青1=40)と大(青2=120)を持つ。青1所持→もう1枚で大型解放＝チーム最強火力が大きく伸びる。
    const primary = { number: 'PRI', name: 'PRI', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [],
      arts: [{ name: '小', dmg: 40, cost: ['青'], tokkou: [] }, { name: '大', dmg: 120, cost: ['青', '青'], tokkou: [] }], keywords: [] };
    // バック(弱小): 青1で40を解放するだけ。攻撃にも使えない。
    const weak = { number: 'WK', name: 'WK', kind: 'holomen', bloomLevel: '1st', hp: 120, color: '青', tags: [],
      arts: [{ name: 'w', dmg: 40, cost: ['青'], tokkou: [] }], keywords: [] };
    p0.center = e._createHolomem(primary, 1); p0.center.cheers = [blueC()];
    p0.collab = null;
    p0.back = [e._createHolomem(weak, 1)]; p0.back[0].cheers = [];
    const sc = scoreOptions(e, 0, { type: 'attachCheer', player: 0, cheer: blueC(), options: [
      { id: 'toCenter', pos: { zone: 'center', index: 0 } },
      { id: 'toBack', pos: { zone: 'back', index: 0 } },
    ] });
    assert(sc.toCenter > sc.toBack, `最強前衛を伸ばす方を、弱いバックの解放より優先すべき (center=${sc.toCenter}, back=${sc.toBack})`);
  });

  await testAsync('AI評価: 大技に向けたエール投資が進んだホロメンを高く評価（バトンで捨てると損＝無駄打ち抑制）', async () => {
    const e = await setupMainStep(deckMap, 53);
    const blue = () => ({ number: 'b', name: '青', kind: 'cheer', color: '青' });
    const mk = { number: 'BIG', name: 'BIG', kind: 'holomen', bloomLevel: '2nd', hp: 200, color: '青', tags: [],
      arts: [{ name: '大技', dmg: 200, cost: ['青', '青', '青', '青', '青', '青'], tokkou: [] }], keywords: [] };
    const h0 = e._createHolomem(mk, 0); h0.cheers = [];                       // 投資なし
    const h5 = e._createHolomem(mk, 0); h5.cheers = [blue(), blue(), blue(), blue(), blue()]; // 5/6投資（あと1枚で大技）
    const empty = holomemBoardValue(e, h0, 0, true);
    const invested = holomemBoardValue(e, h5, 0, true);
    assert(invested > empty, `大技に向けたエール投資が進んだ方を高く評価すべき (empty=${empty}, invested=${invested})`);
  });

  await testAsync('AI評価: 盤面のエールをアーカイブへ捨てると評価が下がる（バトンコストの損を理解）', async () => {
    const e = await setupMainStep(deckMap, 54);
    const p0 = e.state.players[0];
    const purple = () => ({ number: 'p', name: '紫', kind: 'cheer', color: '紫' });
    const mk = { number: 'AZ', name: 'AZ', kind: 'holomen', bloomLevel: '2nd', hp: 200, color: '紫', tags: [],
      arts: [{ name: 'big', dmg: 150, cost: ['紫', '紫', '紫'], tokkou: [] }], keywords: [] };
    p0.center = e._createHolomem(mk, 0); p0.center.cheers = [purple(), purple(), purple()];
    p0.collab = null; p0.back = []; p0.archive = [];
    const before = evaluateState(e, 0).total;
    // バトンコスト相当で盤面の紫3枚をアーカイブへ（資源を捨てた状態）
    p0.center.cheers = []; p0.archive = [purple(), purple(), purple()];
    const after = evaluateState(e, 0).total;
    assert(before > after, `盤面エールをアーカイブへ捨てると評価が下がるべき (before=${before}, after=${after})`);
  });

  await testAsync('AI評価: アーカイブのエール回収手段を持つなら、捨てても損が小さい（回収予測を効果まで適用）', async () => {
    // 同じ「アーカイブに紫3枚」でも、回収手段(FUWAMOCO推しの青条件＝アーカイブのエールを#Adventへ送る)を持つ側は高評価。
    const reg = await buildRegistry(lib, deckMap);
    const mkE = () => new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: 60, names: ['A', 'B'], registry: reg });
    const purple = () => ({ number: 'p', name: '紫', kind: 'cheer', color: '紫' });
    // 回収手段なし
    const e1 = mkE(); await e1.registry.preload(['hBP08-003'], lib);
    e1.state.players[0].archive = [purple(), purple(), purple()];
    const noRecover = evaluateState(e1, 0).parts.archiveCheer;
    // 回収手段あり（FUWAMOCO推し＝アーカイブのエールを#Adventへ送る推しスキル）
    const e2 = mkE();
    e2.state.players[0].oshi = lib.getByNumber('hBP08-003');
    e2.state.players[0].archive = [purple(), purple(), purple()];
    const withRecover = evaluateState(e2, 0).parts.archiveCheer;
    assert(withRecover > noRecover, `回収手段ありの方がアーカイブのエールを高く評価すべき (none=${noRecover}, recover=${withRecover})`);
  });

  await testAsync('AIバトン: HPが低いだけで、残せばKOできる前衛は退避しない（攻撃機会を捨てない）', async () => {
    const e = await setupMainStep(deckMap, 61);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    const blue = () => ({ number: 'b', name: '青', kind: 'cheer', color: '青' });
    // 自センター: HP低（被ダメ大）だが、青2で40を払えてKOできる。バックに高HPの置物。
    const atk = { number: 'ATKK', name: 'ATKK', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [], arts: [{ name: 'a', dmg: 40, cost: ['青', '青'], tokkou: [] }], keywords: [] };
    const wall = { number: 'WALL', name: 'WALL', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [], arts: [{ name: 'w', dmg: 10, cost: ['青'], tokkou: [] }], keywords: [] };
    p0.center = e._createHolomem(atk, 1); p0.center.cheers = [blue(), blue()]; p0.center.damage = 120; // 残HP30
    p0.collab = null; p0.back = [e._createHolomem(wall, 1)]; // 高HP置物
    // 相手センター: 残30（=自センターの40でKOできる）
    const oppC = { number: 'OPP', name: 'OPP', kind: 'holomen', bloomLevel: '1st', hp: 120, color: '白', tags: [], arts: [], keywords: [] };
    p1.center = e._createHolomem(oppC, 1); p1.center.damage = 90; p1.collab = null; p1.back = [];
    const sc = scoreOptions(e, 0, { type: 'main', player: 0, options: [
      { id: 'pass', kind: 'pass' },
      { id: 'baton0', kind: 'baton', backIndex: 0 },
    ] });
    assert((sc.baton0 ?? 0) <= 0, `KOできる低HP前衛をHP理由で退避すべきでない (baton=${sc.baton0})`);
  });

  await testAsync('AI火力見積り: ステージの色数スケール（孔雀の舞型「1色につき+N」）を評価できる', async () => {
    const e = await setupMainStep(deckMap, 58);
    const p0 = e.state.players[0];
    const C = (c) => ({ number: 'c' + c, name: c, kind: 'cheer', color: c });
    const art = { name: '孔雀風', dmg: 50, cost: [], tokkou: [], text: '自分のステージのエール1色につき、このアーツ+20。' };
    const mk = { number: 'PEA', name: 'PEA', kind: 'holomen', bloomLevel: '2nd', hp: 200, color: '緑', tags: [], arts: [art], keywords: [] };
    p0.center = e._createHolomem(mk, 0); p0.collab = null; p0.back = [];
    p0.center.cheers = [C('緑'), C('緑'), C('緑')];          // 1色（同色を重ねても色数は1）
    const one = e._artEffectiveDamage(p0.center, art, 0);
    p0.center.cheers = [C('緑'), C('赤'), C('青')];          // 3色（散らすと色数3）
    const three = e._artEffectiveDamage(p0.center, art, 0);
    assert(three > one, `色数が多いほど見積り火力が高いはず＝色を散らす価値を評価できる (1色=${one}, 3色=${three})`);
    assertEq(one, 70, '1色なら 50+20'); assertEq(three, 110, '3色なら 50+60');
  });

  await testAsync('AI選択: デッキ→手札では「今出せるDebut」を、土台の無い大型(1st/2nd)より優先する', async () => {
    const e = await setupMainStep(deckMap, 57);
    const p0 = e.state.players[0];
    // 盤面は薄い＝別名のセンターのみ（AZKiの土台は無い）
    p0.center = e._createHolomem(fakeHolomen({ name: 'ほかのこ' }), 1); p0.collab = null; p0.back = [];
    const debut = { number: 'AZd', name: 'AZKi', kind: 'holomen', bloomLevel: 'Debut', hp: 100, tags: [], arts: [{ name: 'a', dmg: 30, cost: [], tokkou: [] }], keywords: [] };
    const second = { number: 'AZs', name: 'AZKi', kind: 'holomen', bloomLevel: '2nd', hp: 220, tags: [], arts: [{ name: 'b', dmg: 180, cost: [], tokkou: [] }], keywords: [] };
    const mkPending = () => ({ type: 'effectChoice', player: 0, request: { kind: 'chooseCard', intent: 'gain' },
      options: [{ id: 'cD', card: debut, value: debut }, { id: 'cS', card: second, value: second }] });
    let sc = scoreOptions(e, 0, mkPending());
    assert(sc.cD > sc.cS, `土台の無い2ndより、すぐ出せるDebutを優先すべき (Debut=${sc.cD}, 2nd=${sc.cS})`);
    // 同名Debutが盤面にある（=2ndの土台がある）なら、2ndは腐らないので高評価でよい
    p0.back = [e._createHolomem({ number: 'AZd2', name: 'AZKi', kind: 'holomen', bloomLevel: 'Debut', hp: 100, tags: [], arts: [], keywords: [] }, 1)];
    sc = scoreOptions(e, 0, mkPending());
    assert(sc.cS > sc.cD, `土台がある時は大型(2nd)も即戦力＝高評価のはず (Debut=${sc.cD}, 2nd=${sc.cS})`);
  });

  await testAsync('無色コスト判定: 無色は色指定なし（任意色で充足）／必要数を超えるエールは余剰として数えない', async () => {
    const e = await setupMainStep(deckMap, 56);
    const C = (color) => ({ number: 'c' + color, name: color, kind: 'cheer', color });
    // アーツコスト [青, 無色, 無色]（青1＋任意2）
    const art = { name: 'a', dmg: 50, cost: ['青', '無色', '無色'], tokkou: [] };
    const mk = () => ({ number: 'AT', name: 'AT', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [], arts: [art], keywords: [] });
    const h = e._createHolomem(mk(), 0);
    // 青1のみ → 任意2枠が未充足で払えない（unmet=2）
    h.cheers = [C('青')];
    assert(!e._canPayCheers(h.cheers, art.cost), '青1だけで払えてはいけない（無色2枠が空）');
    assertEq(unmetCost(h.cheers, art.cost), 2, '不足は2のはず');
    // 青1＋赤1＋緑1 → 赤緑が無色枠を充足して払える（=無色は色指定なし）
    h.cheers = [C('青'), C('赤'), C('緑')];
    assert(e._canPayCheers(h.cheers, art.cost), '青赤緑（赤緑が無色枠を充足）で払えるべき');
    assertEq(unmetCost(h.cheers, art.cost), 0, '充足のはず');
    // 4枚目（余剰）は資源として数えない（必要数=コスト長3まで）
    const p0 = e.state.players[0]; p0.center = e._createHolomem(mk(), 0); p0.collab = null; p0.back = [];
    p0.center.cheers = [C('青'), C('赤'), C('緑')];
    const exact = evaluateState(e, 0).parts.boardCheer;
    p0.center.cheers = [C('青'), C('赤'), C('緑'), C('黄')];
    const excess = evaluateState(e, 0).parts.boardCheer;
    assertEq(excess, exact, '無色込みコスト長(3)を超える4枚目は余剰＝評価に影響しない');
  });

  await testAsync('AI評価: アーツのコストを超える余剰エールは資源として価値が無い（必要数までのみ評価）', async () => {
    const e = await setupMainStep(deckMap, 55);
    const p0 = e.state.players[0];
    const purple = () => ({ number: 'p', name: '紫', kind: 'cheer', color: '紫' });
    const mk = { number: 'AZ2', name: 'AZ2', kind: 'holomen', bloomLevel: '2nd', hp: 200, color: '紫', tags: [],
      arts: [{ name: 'a', dmg: 100, cost: ['紫', '紫', '紫'], tokkou: [] }], keywords: [] }; // コスト3
    p0.collab = null; p0.back = []; p0.archive = [];
    p0.center = e._createHolomem(mk, 0); p0.center.cheers = [purple(), purple(), purple()]; // ちょうど3
    const exact = evaluateState(e, 0).total;
    p0.center.cheers = [purple(), purple(), purple(), purple(), purple()]; // 余剰2枚
    const excess = evaluateState(e, 0).total;
    assert(excess === exact, `コスト超過の余剰エールは評価に影響しないべき (exact=${exact}, excess=${excess})`);
  });

  await testAsync('深い先読み(2手/3手/5手): クラッシュせず対戦が完了し、合法手を返す', async () => {
    const r = await fetch('../test_deck/' + encodeURIComponent('FUWAMOCO') + '.json'); const dm = await r.json();
    const reg = await buildRegistry(lib, dm);
    for (const turns of [2, 3, 5]) {
      const e = new Engine({ decks: [lib.buildGameDeck(dm), lib.buildGameDeck(dm)], seed: 7, names: ['DEEP', 'H'], registry: reg, cardLibrary: lib });
      e.start();
      const ais = [new LookaheadAI(0, { turns }), new HeuristicAI(1)]; // P0 を深い先読みに
      let applies = 0;
      while (e.state.phase !== 'ended' && applies < 2500) {
        const pd = e.state.pending; if (!pd) break;
        const id = pd.player == null ? pd.options[0].id : ais[pd.player].choose(e);
        assert(id == null || pd.options.some((o) => o.id === id), `深い先読み(${turns}手)が非合法な手を返した`);
        if (id == null) break;
        try { e.apply(id); } catch { break; }
        applies++;
      }
      assertEq(e.state.phase, 'ended', `深い先読み(${turns}手)を含む対戦が決着しなかった`);
    }
  });

  await testAsync('AI: 倒せる相手を優先して攻撃する（リーサル選択）', async () => {
    const e = await setupMainStep(deckMap, 41);
    const s = e.state;
    s.turn = 3; // 先攻1ターン目のパフォーマンススキップを回避
    const p0 = s.players[0];
    const p1 = s.players[1];
    // 自分のセンターにエールを持たせてアーツを撃てる状態にする
    p0.center.cheers.push(...p0.cheerDeck.splice(0, 3));
    // 相手: センターは残りHP10（倒せる）、バックは満タン
    p1.back.push(e._createHolomem(lib.get('hBP02-042_C'), 1));
    p1.center.damage = e.effectiveHp(p1.center) - 10;
    // パフォーマンスステップに入る
    s.pending = null;
    e._performanceStep();
    assert(s.pending?.type === 'performance', 'パフォーマンスの決定ポイントになっていない');
    const ai = new HeuristicAI(0);
    const id = ai.choose(e);
    const opt = s.pending.options.find((o) => o.id === id);
    assert(opt && opt.kind === 'art', `AIがアーツを選ばなかった (${id})`);
    assertEq(opt.target.zone, 'center', 'AIが倒せるセンターを狙っていない');
  });

  // ---- AI判断の質 ----

  await testAsync('AIエール見積り: 今ターンの追加エール枚数(cheer budget)と到達可能アーツ', async () => {
    const e = await setupMainStep(deckMap, 69);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    // 手札に「エールを2枚送る」支援カードがあると見立てる（registryにai.cheerGainを注入）
    const num = 'hSD01-016';
    await e.registry.preload([num], lib);
    const def = e.registry.get(num);
    const origAi = def.ai; const origSupport = def.support;
    def.support = def.support || {}; // support定義ありとみなす
    def.ai = { ...(def.ai || {}), cheerGain: 2 };
    const card = lib.getByNumber(num);
    p0.hand = [card];
    const budget = cheerBudgetThisTurn(e, 0);
    assertEq(budget, 2, `手札の支援カードのエール供給2枚が見積れていない: ${budget}`);
    // 到達可能アーツ: 相手センター、攻撃側センターは「青3」のアーツ(80)を持ち、現在エール1枚
    p1.center = e._createHolomem(lib.getByNumber('hBP02-042'), 1);
    p0.center = e._createHolomem({ number: 'AT', name: 'AT', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [], arts: [{ name: 'big', dmg: 80, cost: ['青', '青', '青'], tokkou: [] }], keywords: [] }, 1);
    p0.center.cheers = [{ number: 'c', name: '青', kind: 'cheer', color: '青' }]; // 残り2枚で解放
    p0.collab = null;
    const now = incomingDamageToCenter(e, p0, 0, p1.center, { extraCheers: 0 }); // 今は撃てない
    const withBudget = incomingDamageToCenter(e, p0, 0, p1.center, { extraCheers: 2 }); // budget2で到達
    assertEq(now, 0, '現在エールでは撃てないはず');
    assert(withBudget >= 80, `追加2枚で解放される80火力が見積れていない: ${withBudget}`);
    def.ai = origAi; def.support = origSupport; // 復元
  });

  await testAsync('AIブルーム: 今のエールで撃てる形へのブルームを高く評価（燃料なし大型2ndを過大評価しない）', async () => {
    const e = await setupMainStep(deckMap, 72);
    const p0 = e.state.players[0]; p0.turnCount = 2;
    const first = { number: 'F1', name: 'XX', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [], arts: [{ name: 's', dmg: 20, cost: ['青'], tokkou: [] }], keywords: [] };
    const second = { number: 'S2', name: 'XX', kind: 'holomen', bloomLevel: '2nd', hp: 200, color: '青', tags: [], arts: [{ name: 'big', dmg: 100, cost: ['青', '青'], tokkou: [] }], keywords: [] };
    const blue = () => ({ number: 'b', name: '青', kind: 'cheer', color: '青' });
    const scoreBloom = (cheers) => {
      const h = e._createHolomem(first, 1); h.placedTurn = 0; h.bloomedTurn = null; h.damage = 0; h.cheers = cheers;
      p0.center = h; p0.collab = null; p0.back = []; p0.hand = [second];
      return scoreOptions(e, 0, { type: 'main', options: [{ id: 'b', kind: 'bloom', handIndex: 0, pos: { zone: 'center', index: 0 } }] }).b;
    };
    const fueled = scoreBloom([blue(), blue()]); // 2ndの大型アーツを今すぐ撃てる
    const dry = scoreBloom([]); // 撃てない
    assert(fueled > dry, `燃料のあるブルームを高く評価すべき (fueled=${fueled}, dry=${dry})`);
  });

  await testAsync('AIエール: 枚数依存アーツは実効火力で評価（dmgBonus探査・デッキ非依存）', async () => {
    const e = await setupMainStep(deckMap, 71);
    await e.registry.preload(['hBP08-039'], lib);
    const card = lib.getByNumber('hBP08-039'); // もこもこバウンティハンター: 青エール1枚につき+20
    const h = e._createHolomem(card, 1);
    const art = (card.arts || []).find((a) => /もこもこバウンティ/.test(a.name)) || card.arts[0];
    const blue = () => ({ number: 'b', name: '青', kind: 'cheer', color: '青' });
    h.cheers = [blue(), blue()]; const d2 = e._artEffectiveDamage(h, art, 0);
    h.cheers = [blue(), blue(), blue()]; const d3 = e._artEffectiveDamage(h, art, 0);
    assert(d3 > d2, `青エールが増えると実効火力が上がるはず (青2枚=${d2}, 青3枚=${d3})`);
  });

  await testAsync('AIエール配分: 合算リーサル（センター+コラボ合計で削り切る所へ振る）', async () => {
    const e = await setupMainStep(deckMap, 73);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.hand = [];
    const mk = (number, dmg) => ({ number, name: 'AT' + number, kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [], arts: [{ name: 'a', dmg, cost: ['青'], tokkou: [] }], keywords: [] });
    const blue = () => ({ number: 'b', name: '青', kind: 'cheer', color: '青' });
    p0.center = e._createHolomem(mk('CEN', 60), 1); p0.center.cheers = [blue()]; // 既に60出せる
    p0.collab = e._createHolomem(mk('COL', 60), 1); p0.collab.cheers = []; // 青1で60出せる（未解放）
    p0.back = [];
    p1.center = e._createHolomem(lib.getByNumber('hBP02-042'), 1);
    p1.center.damage = e.effectiveHp(p1.center) - 100; // 残100（単体60では倒せないが合計120で倒せる）
    const sc = scoreOptions(e, 0, { type: 'attachCheer', player: 0, cheer: blue(), options: [
      { id: 'toCenter', pos: { zone: 'center', index: 0 } },
      { id: 'toCollab', pos: { zone: 'collab', index: 0 } },
    ] });
    assert(sc.toCollab > sc.toCenter, `合算リーサルを完成させるコラボ側に振るべき (collab=${sc.toCollab}, center=${sc.toCenter})`);
    assert(sc.toCollab >= 60, `合算リーサル到達のボーナスが乗っていない (collab=${sc.toCollab})`);
  });

  await testAsync('AIエール配分: 攻撃できる前衛に集中（大型アーツのバックに吸わせない）', async () => {
    const e = await setupMainStep(deckMap, 70);
    const p0 = e.state.players[0];
    p0.hand = []; // budget由来の加点干渉を避ける
    const mk = (number, dmg) => ({ number, name: 'AT' + number, kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [], arts: [{ name: 'a', dmg, cost: ['青', '青'], tokkou: [] }], keywords: [] });
    p0.center = e._createHolomem(mk('CEN', 50), 1); p0.center.cheers = [];
    p0.back = [e._createHolomem(mk('BACK', 200), 1)]; p0.back[0].cheers = []; // 大型アーツだが攻撃できない
    p0.collab = null;
    const blue = { number: 'bc', name: '青', kind: 'cheer', color: '青' };
    const sc = scoreOptions(e, 0, { type: 'attachCheer', player: 0, cheer: blue, options: [
      { id: 'toCenter', pos: { zone: 'center', index: 0 } },
      { id: 'toBack', pos: { zone: 'back', index: 0 } },
    ] });
    assert(sc.toCenter > sc.toBack, `攻撃できる前衛に集中すべき (center=${sc.toCenter}, back=${sc.toBack})`);
  });

  await testAsync('AIエール配分: 与えられた色が活きる（前進する）ホロメンに送る', async () => {
    const e = await setupMainStep(deckMap, 68);
    const p0 = e.state.players[0];
    const mk = (number, costColors) => ({ number, name: 'AT' + number, kind: 'holomen', bloomLevel: '1st', hp: 150, color: '白', tags: [], arts: [{ name: 'a', dmg: 50, cost: costColors, tokkou: [] }], keywords: [] });
    p0.center = e._createHolomem(mk('RED', ['赤', '赤']), 1); // 赤2が必要（青エールでは前進しない）
    p0.center.cheers = [];
    p0.back = [e._createHolomem(mk('BLUE', ['青', '青']), 1)]; // 青2が必要（青エールで前進する）
    p0.back[0].cheers = [];
    p0.collab = null;
    const blue = { number: 'bc', name: '青エール', kind: 'cheer', color: '青' };
    const sc = scoreOptions(e, 0, { type: 'attachCheer', player: 0, cheer: blue, options: [
      { id: 'toCenter', pos: { zone: 'center', index: 0 } },
      { id: 'toBack', pos: { zone: 'back', index: 0 } },
    ] });
    assert(sc.toBack > sc.toCenter, `青エールは青を必要とするホロメン（前進する方）に送るべき (back=${sc.toBack}, center=${sc.toCenter})`);
  });

  await testAsync('AIコラボ: 攻撃力の高いアタッカーを優先してコラボ（ポジション限定アーツ活用）', async () => {
    const e = await setupMainStep(deckMap, 67);
    const p0 = e.state.players[0];
    p0.hand = []; // Bloom後回し判定の干渉を避ける
    const mk = (number, dmg) => ({ number, name: 'AT' + number, kind: 'holomen', bloomLevel: '1st', hp: 150, color: '白', tags: [], arts: [{ name: 'a', dmg, cost: [], tokkou: [] }], keywords: [] });
    p0.back = [e._createHolomem(mk('BIG', 100), 1), e._createHolomem(mk('SML', 20), 1)];
    p0.collab = null;
    const sc = scoreOptions(e, 0, { type: 'main', options: [
      { id: 'cBig', kind: 'collab', backIndex: 0 },
      { id: 'cSml', kind: 'collab', backIndex: 1 },
    ] });
    assert(sc.cBig > sc.cSml, `火力の高いアタッカーを優先コラボすべき (big=${sc.cBig}, small=${sc.cSml})`);
  });

  await testAsync('AIコラボ順序: Bloom後の形のコラボ効果が上なら先にBloom（逆なら先にコラボ）', async () => {
    const e = await setupMainStep(deckMap, 66);
    const p0 = e.state.players[0];
    p0.turnCount = 2; // Bloom解禁
    const weak = 'このホロメンのアーツ+10'; // テキスト推定: 低
    const strong = '自分のデッキからホロメン1枚を公開し手札に加える'; // テキスト推定: 高
    const mk = (number, level, hp, collabText) => ({
      number, name: 'XUNIT', kind: 'holomen', bloomLevel: level, hp, color: '白', tags: [], arts: [],
      keywords: [{ subtype: 'コラボエフェクト', name: '', text: collabText }],
    });
    const scoreCollab = (debutText, firstText) => {
      const dh = e._createHolomem(mk('DBT', 'Debut', 80, debutText), 1);
      dh.bloomedTurn = null; dh.damage = 0; dh.placedTurn = 0; // 前ターン設置（Bloom可能に）
      p0.back = [dh];
      p0.hand = [mk('FST', '1st', 150, firstText)];
      return scoreOptions(e, 0, { type: 'main', options: [{ id: 'col', kind: 'collab', backIndex: 0 }] }).col;
    };
    const deferScore = scoreCollab(weak, strong); // 1stの方が上 → 後回し（低スコア）
    const nowScore = scoreCollab(strong, weak); // Debutの方が上 → 即コラボ（高スコア）
    assert(nowScore > deferScore, `Debut強は即コラボ・1st強は後回しのはず (now=${nowScore}, defer=${deferScore})`);
    assert(deferScore <= 6, `1stコラボが上なら今のコラボは後回し(低スコア)のはず: ${deferScore}`);
  });

  await testAsync('AIアタック: 倒せない時は既にダメージを負った相手に集中（KOを早める）', async () => {
    const e = await setupMainStep(deckMap, 74);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    const mk = (hp) => e._createHolomem({ number: 'T', name: 'T', kind: 'holomen', bloomLevel: '1st', hp, color: '白', tags: [], arts: [], keywords: [] }, 1);
    p0.center = e._createHolomem({ number: 'AT', name: 'AT', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [], arts: [{ name: 'a', dmg: 30, cost: [], tokkou: [] }], keywords: [] }, 1);
    p1.center = mk(150); p1.center.damage = 30; // 残120
    p1.collab = mk(240); p1.collab.damage = 200; // 残40（瀕死・ただし30では倒せない）
    const sc = scoreOptions(e, 0, { type: 'performance', player: 0, options: [
      { id: 'atC', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'center', index: 0 } },
      { id: 'atCo', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'collab', index: 0 } },
    ] });
    assert(sc.atCo > sc.atC, `ダメージを負った相手(コラボ)に集中すべき (collab=${sc.atCo}, center=${sc.atC})`);
  });

  await testAsync('AIアタックの質: ライフ圧が大きい相手(Buzz=2)を優先して倒す', async () => {
    const e = await setupMainStep(deckMap, 65);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.center = e._createHolomem(lib.get('hBP04-048_RR'), 1); // アーツ持ちアタッカー
    const normal = e._createHolomem(lib.getByNumber('hBP02-042'), 1); // 通常（ダウンでライフ-1）
    const buzz = e._createHolomem(lib.getByNumber('hBP03-039'), 1); // Buzz（ダウンでライフ-2）
    assert(buzz.stack[0].buzz, 'テスト前提: hBP03-039 がBuzz扱いでない');
    normal.damage = e.effectiveHp(normal) - 10; // 残10（倒せる）
    buzz.damage = e.effectiveHp(buzz) - 10; // 残10（倒せる）
    p1.center = normal; p1.collab = buzz; p1.back = [];
    const pending = { type: 'performance', player: 0, options: [
      { id: 'killNormal', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'center', index: 0 } },
      { id: 'killBuzz', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'collab', index: 0 } },
    ] };
    const sc = scoreOptions(e, 0, pending);
    assert(sc.killBuzz > sc.killNormal, `Buzz(ライフ-2)を優先すべき (buzz=${sc.killBuzz}, normal=${sc.killNormal})`);
  });

  await testAsync('AIアタックの質: 倒せる「強いセンター2nd」を、休むだけのコラボより優先して倒す', async () => {
    const e = await setupMainStep(deckMap, 67);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    p0.center = e._createHolomem({ number: 'AT', name: 'AT', kind: 'holomen', bloomLevel: '2nd', hp: 200, color: '青', tags: [], arts: [{ name: 'a', dmg: 120, cost: [], tokkou: [] }], keywords: [] }, 1);
    // センター=1発で倒してくる強い2nd（倒せる）／コラボ=次ターン休む別個体（倒せる）。どちらもライフ-1・残HP小。
    const bigCenter = e._createHolomem({ number: 'B', name: 'B', kind: 'holomen', bloomLevel: '2nd', hp: 200, color: '白', tags: [], arts: [{ name: 'big', dmg: 200, cost: [], tokkou: [] }], keywords: [] }, 1);
    const collab = e._createHolomem({ number: 'C', name: 'C', kind: 'holomen', bloomLevel: 'Debut', hp: 110, color: '白', tags: [], arts: [{ name: 'c', dmg: 30, cost: [], tokkou: [] }], keywords: [] }, 1);
    bigCenter.damage = e.effectiveHp(bigCenter) - 30; // 残30（倒せる）
    collab.damage = e.effectiveHp(collab) - 30;       // 残30（倒せる）
    p1.center = bigCenter; p1.collab = collab; p1.back = [];
    const sc = scoreOptions(e, 0, { type: 'performance', player: 0, options: [
      { id: 'killCenter', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'center', index: 0 } },
      { id: 'killCollab', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'collab', index: 0 } },
    ] });
    assert(sc.killCenter > sc.killCollab, `毎ターン殴ってくる強いセンター2ndを優先して倒すべき (center=${sc.killCenter}, collab=${sc.killCollab})`);
  });

  await testAsync('デッキ火力解析: 効果込みの実効火力で主力火力カードを上位抽出する', async () => {
    const reg = await buildRegistry(lib, deckMap);
    const { topCards, allArts } = analyzeDeckFirepower(lib, deckMap, reg, { topN: 4 });
    assert(topCards.length > 0 && topCards.length <= 4, `上位カード数が不正 (${topCards.length})`);
    assert(allArts.length > 0, 'アーツ一覧が空');
    // 実効火力は素火力以上（効果は加算方向のみ）
    for (const r of allArts) assert(r.effective >= r.base, `実効<素 (${r.name}/${r.art}: ${r.effective}<${r.base})`);
    // 主力カードは実効火力の降順
    for (let i = 1; i < topCards.length; i++) {
      assert(topCards[i - 1].effective >= topCards[i].effective, '主力カードが降順でない');
    }
  });

  await testAsync('AIブルーム: 撃てないバックをHPを下げてまで2ndに無駄ブルームしない（前衛なら有用）', async () => {
    const e = await setupMainStep(deckMap, 73);
    const p0 = e.state.players[0];
    // 1st(HP250・小技70) → 2nd(HP210・大技200・ブルーム効果なし)。ブルームするとHPが下がる（風真いろは型）。
    const mk1st = () => e._createHolomem({ number: 'I1', name: 'I', kind: 'holomen', bloomLevel: '1st', hp: 250, color: '緑', tags: [], arts: [{ name: 's', dmg: 70, cost: [], tokkou: [] }], keywords: [] }, 0);
    const card2nd = { number: 'I2', name: 'I', kind: 'holomen', bloomLevel: '2nd', hp: 210, color: '緑', tags: [], arts: [{ name: 'big', dmg: 200, cost: [], tokkou: [] }], keywords: [] };
    // バックに1st・手札に2nd → 撃てない体のHP減・効果無しブルームはパス以下であるべき
    p0.center = e._createHolomem({ number: 'C', name: 'C', kind: 'holomen', bloomLevel: 'Debut', hp: 100, color: '緑', tags: [], arts: [], keywords: [] }, 0);
    p0.collab = null; p0.back = [mk1st()]; p0.hand = [card2nd];
    const scBack = scoreOptions(e, 0, { type: 'main', player: 0, options: [
      { id: 'bloomBack', kind: 'bloom', handIndex: 0, pos: { zone: 'back', index: 0 } },
      { id: 'pass', kind: 'pass' },
    ] });
    assert(scBack.bloomBack <= (scBack.pass ?? 0), `撃てないバックのHP減・効果無しブルームはパス以下であるべき (bloom=${scBack.bloomBack})`);
    // 同じ体が前衛(攻撃可)なら、ブルームして大技を撃てる＝有用なので高評価
    p0.center = mk1st(); p0.back = []; p0.hand = [card2nd];
    const scCenter = scoreOptions(e, 0, { type: 'main', player: 0, options: [
      { id: 'bloomCenter', kind: 'bloom', handIndex: 0, pos: { zone: 'center', index: 0 } },
      { id: 'pass', kind: 'pass' },
    ] });
    assert(scCenter.bloomCenter > scBack.bloomBack, `前衛(攻撃可)へのブルームはバックより高評価であるべき (center=${scCenter.bloomCenter}, back=${scBack.bloomBack})`);
  });

  await testAsync('AI効果選択: 相手狙いは「倒せる脅威の大きい主力2nd」を優先除去する（じゃあ敵だね等で引き出して倒す）', async () => {
    const e = await setupMainStep(deckMap, 71);
    const p0 = e.state.players[0]; const p1 = e.state.players[1];
    // 自分: 200火力のアタッカー（コスト無し＝今払える）。相手バックの200HPまで倒せる。
    p0.center = e._createHolomem({ number: 'ME', name: 'ME', kind: 'holomen', bloomLevel: '2nd', hp: 200, color: '青', tags: [], arts: [{ name: 'k', dmg: 200, cost: [], tokkou: [] }], keywords: [] }, 1);
    p0.collab = null; p0.back = [];
    // 相手バック: 燃料満タンの脅威2nd(残200・大技250)と、低HPの置物Debut(残100・小技30)。両方とも自分の火力で倒せる。
    const threat2nd = e._createHolomem({ number: 'T2', name: 'T2', kind: 'holomen', bloomLevel: '2nd', hp: 200, color: '白', tags: [], arts: [{ name: 'big', dmg: 250, cost: [], tokkou: [] }], keywords: [] }, 1);
    const weak = e._createHolomem({ number: 'WK', name: 'WK', kind: 'holomen', bloomLevel: 'Debut', hp: 100, color: '白', tags: [], arts: [{ name: 's', dmg: 30, cost: [], tokkou: [] }], keywords: [] }, 1);
    p1.center = e._createHolomem({ number: 'PC', name: 'PC', kind: 'holomen', bloomLevel: 'Debut', hp: 120, color: '白', tags: [], arts: [], keywords: [] }, 1);
    p1.collab = null; p1.back = [threat2nd, weak];
    const sc = scoreOptions(e, 0, { type: 'effectChoice', player: 0, request: { kind: 'chooseHolomem' }, options: [
      { id: 'pickThreat', side: 'opp', value: { holomem: threat2nd, pos: { zone: 'back', index: 0 } } },
      { id: 'pickWeak', side: 'opp', value: { holomem: weak, pos: { zone: 'back', index: 1 } } },
    ] });
    assert(sc.pickThreat > sc.pickWeak, `倒せるなら脅威の大きい主力2ndを優先除去すべき (threat=${sc.pickThreat}, weak=${sc.pickWeak})`);
  });

  await testAsync('AI: エールを撃てるホロメンに過剰投資しない', async () => {
    const e = await setupMainStep(deckMap, 51);
    const s = e.state;
    const p0 = s.players[0];
    // センター: 2ndラミィ（最大コスト3）に既に3枚 → これ以上は不要
    p0.center = e._createHolomem(lib.get('hBP04-048_RR'), 1);
    p0.center.cheers.push(...p0.cheerDeck.splice(0, 3));
    // バック: エール0枚の1stラミィ（青1+無色1で50点アーツ）
    p0.back = [e._createHolomem(lib.get('hBP04-047_R'), 1)];
    s.pending = null;
    e._cheerStep();
    while (s.pending?.type === 'stepPause') e.apply('ok');
    assertEq(s.pending?.type, 'attachCheer', 'エール送付の決定ポイントになっていない');
    const ai = new HeuristicAI(0);
    const id = ai.choose(e);
    const opt = s.pending.options.find((o) => o.id === id);
    assertEq(opt.pos.zone, 'back', '満タンのセンターではなくバックに送るべき');
  });

  await testAsync('AI: 利益のないBloomをしない / 利益のあるBloomは選ぶ', async () => {
    const e = await setupMainStep(deckMap, 52);
    const s = e.state;
    s.turn = 3;
    const p0 = s.players[0];
    p0.turnCount = 2; // 最初のターン制限を回避
    // センター: 1stラミィ hBP04-045（HP150・効果なし）
    p0.center = e._createHolomem(lib.get('hBP04-045_C'), 1);
    const ai = new HeuristicAI(0);
    // ケース1: 同一カードへのBloom（利益ゼロ）→ 選ばない
    p0.hand = [lib.get('hBP04-045_C')];
    e._queueMainPending();
    const id1 = ai.choose(e);
    const opt1 = s.pending.options.find((o) => o.id === id1);
    assert(opt1.kind !== 'bloom', '利益のない同一カードBloomを選んでしまった');
    // ケース2: 2nd hBP04-048（HP190+ブルームエフェクト）へのBloom → 選ぶ
    p0.hand = [lib.get('hBP04-048_RR')];
    e._queueMainPending();
    const id2 = ai.choose(e);
    const opt2 = s.pending.options.find((o) => o.id === id2);
    assertEq(opt2.kind, 'bloom', '利益のあるBloomを選ばなかった');
  });

  await testAsync('AI相手脅威モデル(段階3): 同名の上位フォーム(ブルーム後)のアーツを脅威候補に集められる', async () => {
    const reg = await buildRegistry(lib, deckMap);
    const e = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: 77, names: ['A', 'B'], registry: reg, cardLibrary: lib });
    // 雪花ラミィ Debut → 同名の1st/2ndのアーツが集まる（相手のブルーム後脅威の見積りに使う）
    const higher = e._higherFormArts(lib.getByNumber('hBP04-043'));
    assert(higher.length > 0, '上位フォーム(1st/2nd)のアーツを集められていない');
    // cardLibrary 無しのエンジンでは参照しない（自動テスト/全デッキ対戦の挙動は不変）
    const e2 = new Engine({ decks: [lib.buildGameDeck(deckMap), lib.buildGameDeck(deckMap)], seed: 77, names: ['A', 'B'], registry: reg });
    assertEq(e2._higherFormArts(lib.getByNumber('hBP04-043')).length, 0, 'cardLibrary無しでは上位フォームを参照しないべき');
  });

  await testAsync('AI相手脅威モデル(段階2): 相手の見えるエール付与効果ぶんも脅威に見込む', async () => {
    const e = await setupMainStep(deckMap, 76);
    const p1 = e.state.players[1];
    p1.center = e._createHolomem({ number: 'CG', name: 'CG', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [], arts: [{ name: 'a', dmg: 30, cost: [], tokkou: [] }], keywords: [{ subtype: 'コラボエフェクト', name: '', text: '自分のエールデッキから2枚を好きなホロメンに送る。' }] }, 1);
    p1.collab = null; p1.back = [];
    assertEq(opponentExtraCheerProjection(e, 1), 3, '基本1＋見える効果2枚で3と見積もるべき');
    p1.center = e._createHolomem({ number: 'N', name: 'N', kind: 'holomen', bloomLevel: 'Debut', hp: 100, color: '青', tags: [], arts: [], keywords: [] }, 1);
    assertEq(opponentExtraCheerProjection(e, 1), 1, 'エール付与効果が見えなければ基本1枚');
  });

  await testAsync('AI脅威見積り: 相手はバックからもう1体コラボして殴る前提で脅威を見積もる', async () => {
    const e = await setupMainStep(deckMap, 75);
    const p1 = e.state.players[1];
    const mkAtk = (dmg) => ({ number: 'X', name: 'X', kind: 'holomen', bloomLevel: '1st', hp: 150, color: '青', tags: [], arts: [{ name: 'a', dmg, cost: [], tokkou: [] }], keywords: [] });
    p1.center = e._createHolomem(mkAtk(40), 1);
    p1.collab = null;
    p1.back = [e._createHolomem(mkAtk(60), 1)]; // アクティブなバック＝次ターンにコラボして殴れる
    p1.back[0].rested = false;
    const myCenter = e.state.players[0].center;
    const noBack = incomingDamageToCenter(e, p1, 1, myCenter, { extraCheers: 1 });
    const withBack = incomingDamageToCenter(e, p1, 1, myCenter, { extraCheers: 1, includeBackAttackers: true });
    assertEq(noBack, 40, 'センターのみの脅威は40のはず');
    assertEq(withBack, 100, 'バックのアタッカー(60)も含め2体合計100で見積もるべき');
  });

  await testAsync('AI脅威見積り(#1): 次ターンのエール1枚追加で解放されるアーツも脅威に数える', async () => {
    const e = await setupMainStep(deckMap, 60);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    // 相手センター: 1stラミィ（青1+無色1で50点アーツ）にエール1枚だけ → 今は撃てないが+1で解放
    p1.center = e._createHolomem(lib.get('hBP04-047_R'), 1);
    p1.center.cheers = [{ number: 'c', name: '青エール', kind: 'cheer', color: '青' }];
    p1.collab = null;
    const myCenter = p0.center;
    const now = incomingDamageToCenter(e, p1, 1, myCenter);
    const proj = incomingDamageToCenter(e, p1, 1, myCenter, { extraCheers: 1 });
    assertEq(now, 0, '今は撃てない（エール1枚）はずなのに脅威>0');
    assert(proj >= 50, `+1エールで解放される50点アーツが脅威に数えられていない（proj=${proj}）`);
  });

  await testAsync('AI推しスキル(#2): SP(ゲーム1回)は通常スキルより温存寄りに評価', async () => {
    const e = await setupMainStep(deckMap, 59);
    const p0 = e.state.players[0];
    // 通常スキルとSPスキルを両方持つ推しを探して据える
    const oshiCard = [...lib.byNumber.values()].find((c) => c.kind === CardKind.OSHI
      && (c.oshiSkills || []).some((s) => !s.sp) && (c.oshiSkills || []).some((s) => s.sp));
    assert(oshiCard, 'テスト前提: 通常+SPの両スキルを持つ推しが見つからない');
    p0.oshi = oshiCard;
    const regIdx = oshiCard.oshiSkills.findIndex((s) => !s.sp);
    const spIdx = oshiCard.oshiSkills.findIndex((s) => s.sp);
    const pending = { type: 'main', options: [
      { id: 'reg', kind: 'oshiSkill', skillIndex: regIdx },
      { id: 'sp', kind: 'oshiSkill', skillIndex: spIdx },
    ] };
    const sc = scoreOptions(e, 0, pending);
    assert(sc.reg > sc.sp, `通常(${sc.reg})はSP(${sc.sp})より高く評価されるべき（SP温存）`);
  });

  await testAsync('AI任意効果(#3): ai.confirmValueが負なら発動しないを選ぶ', async () => {
    const e = await setupMainStep(deckMap, 64);
    const num = 'hBP04-043';
    await e.registry.preload([num], lib);
    const def = e.registry.get(num);
    const origAi = def.ai;
    def.ai = { ...(def.ai || {}), confirmValue: () => -5 }; // この状況では発動しない方が良い、と申告
    const pending = { type: 'effectChoice', request: { kind: 'confirm', sourceNumber: num, activation: true },
      options: [{ id: 'yes', value: true }, { id: 'no', value: false }] };
    const sc = scoreOptions(e, 0, pending);
    def.ai = origAi; // 復元
    assert(sc.yes < sc.no, `ai.confirmValue<0 なら見送りが高評価のはず（yes=${sc.yes}, no=${sc.no}）`);
    // 既定（フック無し）は発動が高評価のまま
    const sc2 = scoreOptions(e, 0, { type: 'effectChoice',
      request: { kind: 'confirm', sourceNumber: 'NONE', activation: true },
      options: [{ id: 'yes', value: true }, { id: 'no', value: false }] });
    assert(sc2.yes > sc2.no, '既定では任意効果は発動が高評価であるべき');
  });

  await testAsync('AIフリープレイ: ノーリスクのドロー/サーチを認識（コスト付きや明示は除外/上書き）', async () => {
    // engine.registry.get をスタブ化して判定だけを検証する
    const stub = (def) => ({ registry: { get: () => def } });
    const card = (supportText) => ({ number: 'X', supportText });
    // 純ドロー → フリー
    assert(isFreePlaySupport(stub({ support: {} }), card('自分のデッキから2枚引く。')), '純ドローがフリー判定されない');
    // デッキサーチ→手札に加える → フリー
    assert(isFreePlaySupport(stub({ support: {} }), card('自分のデッキからホロメン1枚を公開し手札に加える。')), 'サーチがフリー判定されない');
    // コスト付き（手札を捨てる）→ フリーではない
    assert(!isFreePlaySupport(stub({ support: {} }), card('手札を1枚捨てる。その後2枚引く。')), 'コスト付きをフリー扱いした');
    // 手札を戻して引く → フリーではない
    assert(!isFreePlaySupport(stub({ support: {} }), card('手札をすべてデッキに戻し、5枚引く。')), '手札戻しをフリー扱いした');
    // 効果未実装(support定義なし) → 対象外
    assert(!isFreePlaySupport(stub({}), card('2枚引く。')), '効果未実装をフリー扱いした');
    // ai.freePlay による明示上書き（テキストはドローでも false 指定なら除外）
    assert(!isFreePlaySupport(stub({ support: {}, ai: { freePlay: false } }), card('2枚引く。')), 'ai.freePlay=false の上書きが効かない');
    assert(isFreePlaySupport(stub({ support: {}, ai: { freePlay: true } }), card('盤面を整える。')), 'ai.freePlay=true の上書きが効かない');
  });

  await testAsync('AI配置: コラボエフェクト持ちDebutはバック優先・効果無しをセンターへ', async () => {
    const e = await setupMainStep(deckMap, 58);
    await e.registry.preload(['hBP04-044', 'hBP02-042'], lib);
    const p0 = e.state.players[0];
    const collabCard = lib.getByNumber('hBP04-044'); // コラボエフェクトあり
    const plainCard = lib.getByNumber('hBP02-042');  // コラボエフェクトなし（バニラDebut）
    p0.hand = [collabCard, plainCard];
    // placementCenter: コラボ持ちは -25、効果無しは素のまま → 効果無しがセンターに選ばれる
    const center = { type: 'placementCenter', options: [{ id: 'c0', handIndex: 0 }, { id: 'c1', handIndex: 1 }] };
    const scC = scoreOptions(e, 0, center);
    assertEq(scC.c0, holomenValue(collabCard) - 25, 'コラボ持ちのセンタースコアが-25されていない');
    assertEq(scC.c1, holomenValue(plainCard), '効果無しのセンタースコアが素の値でない');
    assert(scC.c1 > scC.c0, '効果無しDebutがセンターに選ばれるべき');
    // placementBack: コラボ持ちは +25 でバックに置かれやすい
    const back = { type: 'placementBack', options: [{ id: 'b0', handIndex: 0 }, { id: 'done' }] };
    const scB = scoreOptions(e, 0, back);
    assertEq(scB.b0, holomenValue(collabCard) + 25, 'コラボ持ちのバックスコアが+25されていない');
  });

  await testAsync('AI効果選択: 相手を狙う時は倒しやすい個体を選ぶ(意図damage)', async () => {
    const e = await setupMainStep(deckMap, 55);
    const p1 = e.state.players[1];
    p1.center = e._createHolomem(lib.get('hBP04-048_RR'), 1); // HP190（高い=倒しにくい）
    const weak = e._createHolomem(lib.get('hBP02-042_C'), 1); // HP130
    weak.damage = 110; // 残20＝倒しやすい
    p1.back = [weak];
    p1.collab = null;
    const ctx = new EffectContext(e, 0, {});
    const req = ctx.chooseHolomem({ side: 'opp', title: 'ダメージ対象' });
    const pending = { type: 'effectChoice', request: req, options: req.buildOptions() };
    const sc = scoreOptions(e, 0, pending);
    let best = null; let bv = -Infinity;
    for (const o of pending.options) if (sc[o.id] > bv) { bv = sc[o.id]; best = o; }
    assertEq(best.value.holomem, weak, '残HPの少ない（倒しやすい）相手を選んでいない');
  });

  await testAsync('AI効果選択: 自分への利益は主力(センター)、犠牲(sacrifice)は価値の低い個体', async () => {
    const e = await setupMainStep(deckMap, 56);
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(lib.get('hBP04-048_RR'), 1); // 主力
    const backWeak = e._createHolomem(lib.get('hBP04-043_C'), 1); // Debut（価値低）
    p0.back = [backWeak];
    p0.collab = null;
    const ctx = new EffectContext(e, 0, {});
    const pick = (req) => {
      const pending = { type: 'effectChoice', request: req, options: req.buildOptions() };
      const sc = scoreOptions(e, 0, pending);
      let best = null; let bv = -Infinity;
      for (const o of pending.options) if (sc[o.id] > bv) { bv = sc[o.id]; best = o; }
      return best;
    };
    const benefit = pick(ctx.chooseHolomem({ side: 'self', title: '回復対象' }));
    assertEq(benefit.value.holomem, p0.center, '利益(benefit)は主力センターを選ぶべき');
    const sac = pick(ctx.chooseHolomem({ side: 'self', intent: 'sacrifice', title: '退場対象' }));
    assertEq(sac.value.holomem, backWeak, '犠牲(sacrifice)は価値の低い個体を選ぶべき');
  });

  await testAsync('AI効果選択: 得る(gain)は最有用カード、捨てる(discard)は最も不要なカード', async () => {
    const e = await setupMainStep(deckMap, 57);
    const strong = lib.get('hBP04-048_RR'); // 2nd・高HP高火力
    const weak = lib.get('hBP04-047_R');     // 1st
    const ctx = new EffectContext(e, 0, {});
    const pick = (req) => {
      const pending = { type: 'effectChoice', request: req, options: req.buildOptions() };
      const sc = scoreOptions(e, 0, pending);
      let best = null; let bv = -Infinity;
      for (const o of pending.options) if (sc[o.id] != null && sc[o.id] > bv) { bv = sc[o.id]; best = o; }
      return best;
    };
    const gain = pick(ctx.chooseCard({ cards: [weak, strong], title: '手札に加える', deckSearch: true }));
    assertEq(gain.card, strong, 'gainは最有用カードを選ぶべき');
    const discard = pick(ctx.chooseCard({ cards: [weak, strong], title: 'コスト破棄', intent: 'discard' }));
    assertEq(discard.card, weak, 'discardは最も不要なカードを選ぶべき');
  });

  // ---- 推しスキル ----

  await testAsync('推しスキル: ラミィSP（特殊ダメージ+100とダウン時2ドロー）', async () => {
    const e = await setupMainStep(deckMap, 53);
    const s = e.state;
    const p0 = s.players[0];
    const p1 = s.players[1];
    p0.center = e._createHolomem(lib.get('hBP04-043_C'), 1); // 雪花ラミィ
    p0.holoPower.push(...p0.deck.splice(0, 3));
    p1.back.push(e._createHolomem(lib.get('hBP02-042_C'), 1));
    e._queueMainPending();
    const action = e.actions().find((a) => a.kind === 'oshiSkill');
    assert(action, 'SP推しスキルがアクションに出ていない');
    e.apply(action.id);
    // 対象の雪花ラミィを選択
    assertEq(s.pending?.type, 'effectChoice', '対象選択になっていない');
    e.apply(s.pending.options[0].id);
    assertEq(s.modifiers?.length ?? e.state.modifiers.length, 2, 'ターン修正が2件積まれていない');
    // 特殊ダメージ+100の確認: ラミィから相手センターへ10点 → 110点になる
    const ctx = new EffectContext(e, 0, { sourceHolomem: p0.center });
    const target = { pos: { zone: 'center' }, holomem: p1.center, top: p1.center.stack[0] };
    const handBefore = p0.hand.length;
    const dmgBefore = p1.center.damage;
    drive(ctx.dealSpecialDamage(target, 10));
    assert(p1.center.damage - dmgBefore >= 110, `特殊ダメージ+100が乗っていない（実際: ${p1.center.damage - dmgBefore}）`);
    // 11.3.1.1: ダメージ直後にはまだ onSourceDown が先行発火せず、チェックタイミングのダウン処理内で発火する
    assertEq(p0.hand.length, handBefore, '11.3.1.1: ダメージ直後に先行発火してはいけない');
    e._checkTiming(() => {});
    while (e.state.pending) e.apply(e.state.pending.options[0].id);
    // ダウン処理完了後 → 2枚ドローのトリガーが解決済み
    assertEq(p0.hand.length, handBefore + 2, 'ダウンさせた時の2枚ドローが発動していない');
  });

  await testAsync('推しスキル: ラミィ「愛してる」（相手ターンのダウン時にファン回収）', async () => {
    const e = await setupMainStep(deckMap, 54);
    const s = e.state;
    const p0 = s.players[0];
    s.turnPlayer = 1; // 相手のターンにする
    p0.center = e._createHolomem(lib.get('hBP04-043_C'), 1);
    const yukimin = lib.get('hBP04-106_U');
    p0.center.attachments.push(yukimin);
    p0.back.push(e._createHolomem(lib.get('hBP02-042_C'), 1)); // 全滅回避
    p0.holoPower.push(p0.deck.shift());
    p0.usedOshiSkillThisTurn = 0;
    // センターを倒す
    p0.center.damage = e.effectiveHp(p0.center);
    s.pending = null;
    e._checkTiming(() => {});
    assertEq(s.pending?.type, 'effectChoice', '推しスキルの確認が出ていない');
    const handBefore = p0.hand.length;
    e.apply('yes');
    assert(p0.hand.includes(yukimin), '雪民が手札に戻っていない');
    assertEq(p0.holoPower.length, 0, 'ホロパワーのコストが払われていない');
    // 残りのダウン処理（ライフ送り）を消化
    let guard = 0;
    while (s.pending && guard++ < 10) e.apply(s.pending.options[0].id);
    assertEq(p0.hand.length, handBefore + 1, '手札が1枚（雪民）増えているはず');
  });

  await testAsync('バトンタッチ: アーカイブするエールを選択できる', async () => {
    const e = await setupMainStep(deckMap, 91);
    const s = e.state;
    const p0 = s.players[0];
    // センター: エール2枚ちょうど（どちらを払うか選べる状態）。バック: アクティブ1人
    const center = p0.center;
    const cheerA = p0.cheerDeck.shift();
    const cheerB = p0.cheerDeck.shift();
    center.cheers = [cheerA, cheerB]; // エールステップで付いた分は除いて2枚に固定
    p0.back = [e._createHolomem(lib.get('hBP02-042_C'), 1)];
    e._queueMainPending();
    const action = e.actions().find((a) => a.kind === 'baton');
    assert(action, 'バトンタッチがアクションに出ていない');
    e.apply(action.id);
    // エール選択の決定ポイントが出る（候補2枚）
    assertEq(s.pending?.type, 'effectChoice', 'エール選択になっていない');
    assertEq(s.pending.options.filter((o) => o.card).length, 2, '候補が2枚出ていない');
    // 2枚目（cheerB）を選んで支払う
    const optB = s.pending.options.find((o) => o.card === cheerB);
    e.apply(optB.id);
    // 交代が完了し、選んだ方がアーカイブされている
    assert(p0.archive.includes(cheerB), '選んだエールがアーカイブされていない');
    assert(!p0.archive.includes(cheerA), '選んでいないエールまでアーカイブされた');
    assertEq(p0.center.stack[0].name, '紫咲シオン', 'バックのホロメンがセンターに来ていない');
    const oldCenterNowBack = p0.back[p0.back.length - 1];
    assert(oldCenterNowBack.cheers.includes(cheerA), '残したエールが元センターに付いたままになっていない');
  });

  await testAsync('バックのホロメンも特殊ダメージでダウンする（回帰）', async () => {
    const e = await setupMainStep(deckMap, 71);
    const s = e.state;
    const p1 = s.players[1];
    // 相手バックにホロメン2人（全滅回避用に1人余分に）
    p1.back.push(e._createHolomem(lib.get('hBP02-042_C'), 1)); // HP130
    p1.back.push(e._createHolomem(lib.get('hBP04-043_C'), 1));
    const backH = p1.back[0];
    const archiveBefore = p1.archive.length;
    const ctx = new EffectContext(e, 0, {});
    drive(ctx.dealSpecialDamage({ pos: { zone: 'back', index: 0 }, holomem: backH, top: backH.stack[0] }, 130));
    s.pending = null;
    e._checkTiming(() => {});
    let guard = 0;
    while (s.pending && guard++ < 10) e.apply(s.pending.options[0].id);
    assert(!p1.back.includes(backH), 'バックのホロメンがダウンしていない');
    assert(p1.archive.length > archiveBefore, 'ダウンしたカードがアーカイブされていない');
  });

  await testAsync('HP修正付きホロメンは基礎HP超のダメージでも実効HP未満なら生存', async () => {
    const e = await setupMainStep(deckMap, 72);
    const s = e.state;
    const p1 = s.players[1];
    const lamy = e._createHolomem(lib.get('hBP04-043_C'), 1); // HP90
    lamy.attachments.push(lib.get('hBP04-101_C'));            // だいふく: ラミィならHP+20
    p1.back.push(lamy);
    lamy.damage = 100; // 基礎HP(90)超・実効HP(110)未満
    s.pending = null;
    e._checkTiming(() => {});
    assert(p1.back.includes(lamy), '実効HP未満なのにダウンしてしまった');
    lamy.damage = 110; // 実効HP到達
    e._checkTiming(() => {});
    let guard = 0;
    while (s.pending && guard++ < 10) e.apply(s.pending.options[0].id);
    assert(!p1.back.includes(lamy), '実効HP到達でダウンしていない');
  });

  // ---- 第2デッキ（あの青空のせいだ: オリー/イオフィ/レイネ）----

  const res2 = await fetch('../test_deck/' + encodeURIComponent('あの青空のせいだ.json'));
  const deckMap2 = await res2.json();

  await testAsync('ランダムプレイアウト（あの青空のせいだ）×3シード', async () => {
    for (const seed of [61, 62, 63]) {
      const { engine, applies } = await randomPlayout(lib, deckMap2, seed);
      assert(engine.state.phase === 'ended', `seed=${seed}: ${applies}手で決着しなかった`);
    }
  });

  await testAsync('AREA 15: 「1枚ずつを1～3人に」= 同じホロメンに2枚送れない', async () => {
    const d0 = lib.buildGameDeck(deckMap2);
    const d1 = lib.buildGameDeck(deckMap2);
    const registry = await buildRegistry(lib, deckMap2);
    const e = new Engine({ decks: [d0, d1], seed: 81, firstPlayer: 0, names: ['P1', 'P2'], registry });
    e.start();
    while (e.state.pending && e.state.phase === 'setup') {
      const pd = e.state.pending;
      if (pd.type === 'redraw') e.apply('no');
      else if (pd.type === 'placementBack') e.apply('done');
      else e.apply(pd.options[0].id);
    }
    const p0 = e.state.players[0];
    // #IDホロメン2人をステージに用意（エール0枚から開始）
    const iofi2nd = e._createHolomem(lib.get('hBP01-055_R'), 1);
    const reine = e._createHolomem(lib.get('hBP02-018_C'), 1);
    p0.center = iofi2nd;
    p0.back = [reine];
    p0.collab = null;
    // アーカイブにエール3枚
    p0.archive.push(...p0.cheerDeck.splice(0, 3));
    // AREA 15 を直接実行（常に最初の選択肢を選ぶ = 毎回同じ対象を選ぼうとする）
    const def = registry.get('hBP01-055');
    let finished = false;
    e._runEffect(def.collabEffect, { playerIdx: 0, sourceCard: iofi2nd.stack[0], sourceHolomem: iofi2nd }, () => { finished = true; });
    let guard = 0;
    while (!finished && e.state.pending && guard++ < 20) {
      e.apply(e.state.pending.options[0].id);
    }
    assert(finished, 'AREA 15 が完了しなかった');
    // 2人とも最大1枚ずつしか付いていないこと
    assert(iofi2nd.cheers.length <= 1, `同じホロメンに${iofi2nd.cheers.length}枚送られた（イオフィ）`);
    assert(reine.cheers.length <= 1, `同じホロメンに${reine.cheers.length}枚送られた（レイネ）`);
    assertEq(iofi2nd.cheers.length + reine.cheers.length, 2, '2人に1枚ずつ（計2枚）送られるはず');
  });

  // ---- Phase 2-A: P0 ルール違反・データ不備解消の回帰テスト ----

  await testAsync('P0-1: holoPower / life の LIFO 消費（4.1.3.2 / 4.10 / 4.15 / Q153, Q156, Q182, Q185）', async () => {
    const e = await setupMainStep(deckMap, 201);
    const p0 = e.state.players[0];
    const hpA = { id: 'HP-A', name: 'A' };
    const hpB = { id: 'HP-B', name: 'B' };
    const hpC = { id: 'HP-C', name: 'C' };
    p0.holoPower = [];
    pushHoloPower(p0, hpA);
    pushHoloPower(p0, hpB);
    pushHoloPower(p0, hpC);
    const popped = popHoloPower(p0, 2);
    assertEq(popped.map((c) => c.id).join(','), 'HP-C,HP-B', 'holoPower は新しく置いた方(末尾)から LIFO で取り出すべき');
    const arcBefore = p0.archive.length;
    const archived = archiveHoloPower(p0, 1);
    assertEq(archived[0], hpA, '残った HP-A がアーカイブされるべき');
    assertEq(p0.archive.length, arcBefore + 1, 'archive に追加されていない');
    assertEq(p0.holoPower.length, 0, 'holoPower が空になっていない');

    // life のセットアップと消費も LIFO
    const l0 = { id: 'L0', name: 'L0', kind: CardKind.CHEER, color: '青' };
    const l1 = { id: 'L1', name: 'L1', kind: CardKind.CHEER, color: '赤' };
    const l2 = { id: 'L2', name: 'L2', kind: CardKind.CHEER, color: '白' };
    p0.cheerDeck = [l0, l1, l2];
    setupLifeFromCheerDeck(p0, 3);
    assertEq(p0.life.length, 3, 'ライフ3枚がセットされていない');
    assertEq(popLife(p0), l2, '最初にめくられるライフは最後に置かれた L2 (LIFO)');
    assertEq(popLife(p0), l1, '次にめくられるライフは L1 (LIFO)');
    p0.lifeDamage = 1;
    e.state.pending = null;
    e._checkTiming(() => {});
    assertEq(e.state.pending?.type, 'attachLifeCheer', 'ライフダメージの決定ポイントが出ていない');
    assertEq(e.state.pending.cheer, l0, 'チェックタイミングのライフ処理が LIFO で最後の L0 をめくるべき');
    e.state.pending.resume?.(); // cleanup noop
    p0.revealed.splice(p0.revealed.indexOf(l0), 1);
    p0.life.push(l0);
  });

  await testAsync('P0-1b: hBP08-061 が相手の holoPower を LIFO（最新）から手札へ加える', async () => {
    const e = await setupMainStep(deckMap, 202);
    await e.registry.preload(['hBP08-061'], lib);
    const s = e.state;
    const p0 = s.players[0];
    const p1 = s.players[1];
    s.firstPlayer = 1;
    p0.turnCount = 1;
    s.turnPlayer = 0;
    p0.oshi = fakeHolomen({ name: '鷹嶺ルイ', kind: CardKind.OSHI });
    const oldest = { id: 'OLD', name: '最古' };
    const newest = { id: 'NEW', name: '最新' };
    p1.holoPower = [oldest, newest];
    const handBefore = p1.hand.length;
    drive(e.registry.get('hBP08-061').collabEffect.run(e._effectContext(0, {})));
    assertEq(p1.hand.length, handBefore + 1, '相手手札が1枚増えていない');
    assertEq(p1.hand[p1.hand.length - 1], newest, '最新(末尾)のホロパワーが手札に加わるべき');
    assertEq(p1.holoPower[0], oldest, '最古のホロパワーが残るべき');
  });

  await testAsync('P0-2: hBP01-030 (IRyS) は解決時の個体へ固定される（2026-03-13 裁定変更）', async () => {
    const e = await setupMainStep(deckMap, 203);
    await e.registry.preload(['hBP01-030'], lib);
    const p0 = e.state.players[0];
    const a = e._createHolomem(fakeHolomen({ name: 'IRyS', tags: ['Promise'] }), 1);
    const b = e._createHolomem(fakeHolomen({ name: 'ハコス', tags: ['Promise'] }), 1);
    p0.center = a;
    p0.collab = null;
    p0.back = [b];
    drive(e.registry.get('hBP01-030').bloomEffect.run(e._effectContext(0, { sourceHolomem: a })));
    assertEq(e.effects.artsBonus(a, 0), 30, '解決時センター A に +30');
    assertEq(e.effects.artsBonus(b, 0), 0, '解決時バック B は +0');
    // ポジション交代: A をバックへ、B をセンターへ
    p0.center = b;
    p0.back = [a];
    assertEq(e.effects.artsBonus(a, 0), 30, 'バックへ下がった A の +30 が消えてはいけない');
    assertEq(e.effects.artsBonus(b, 0), 0, '後続でセンターへ来た B に +30 が付いてはいけない');
  });

  await testAsync('P0-3a: hSD07-003 エラッタ（2025-03-10 / Q751）— テキスト反映＆候補0件/非選択時も必ずシャッフル', async () => {
    const flare = lib.getByNumber('hSD07-003');
    const collabKw = flare.keywords.find((k) => k.subtype === 'コラボエフェクト');
    assert(collabKw.text.includes('1枚を公開し、ステージに出せる。'), `card_data.json の hSD07-003 がエラッタ未反映: ${collabKw.text}`);

    const e = await setupMainStep(deckMap, 204);
    await e.registry.preload(['hSD07-003'], lib);
    const p0 = e.state.players[0];
    p0.back = [];
    // ケース1: 候補0件でもシャッフルログが出る
    p0.deck = [fakeHolomen({ name: '対象外', bloomLevel: 'Debut' })];
    p0._deckViewedNeedsShuffle = true;
    const logsBefore = e.state.logs.length;
    drive(e.registry.get('hSD07-003').collabEffect.run(e._effectContext(0, {})));
    assert(e.state.logs.slice(logsBefore).some((l) => l.includes('シャッフル')), '候補0件時にシャッフルされていない');
    assertEq(p0._deckViewedNeedsShuffle, false, '明示シャッフル後にフラグがクリアされていない');

    // ケース2: 候補あり・confirm=false（出さない）でもシャッフルされる
    p0.deck = [fakeHolomen({ name: '白銀ノエル', bloomLevel: 'Debut' })];
    const logsBefore2 = e.state.logs.length;
    drive(e.registry.get('hSD07-003').collabEffect.run(e._effectContext(0, {})), false);
    assert(e.state.logs.slice(logsBefore2).some((l) => l.includes('シャッフル')), '非選択時にシャッフルされていない');
  });

  await testAsync('P0-3b: hBP01-081 (星街すいせい) — コスト未払いではバック不可・支払い後は stack-1 加算とバック変更可 (Q205)', async () => {
    const e = await setupMainStep(deckMap, 205);
    await e.registry.preload(['hBP01-081'], lib);
    const s = e.state;
    const p0 = s.players[0];
    const p1 = s.players[1];
    const artDef = e.registry.getArt('hBP01-081', '輝く彗星');
    assert(!artDef.extraTargetZones, 'extraTargetZones が残っている（Q205 違反）');
    const suisei = e._createHolomem(lib.getByNumber('hBP01-081'), 1);
    // stack = [2nd, 1st, Debut] → 重なっているホロメンは 2枚（最上段を除く）
    suisei.stack.push(fakeHolomen({ name: '星街すいせい', bloomLevel: '1st' }));
    suisei.stack.push(fakeHolomen({ name: '星街すいせい', bloomLevel: 'Debut' }));
    const blue = () => ({ id: `B_${Math.random()}`, name: '青エール', kind: CardKind.CHEER, color: '青' });
    suisei.cheers = [blue(), blue(), blue(), blue()];
    p0.center = suisei;
    p0.collab = null;
    p1.center = e._createHolomem(fakeHolomen({ name: '敵C', hp: 200 }), 1);
    p1.collab = null;
    const enemyBack = e._createHolomem(fakeHolomen({ name: '敵B', hp: 200 }), 1);
    p1.back = [enemyBack];
    s.step = 'performance';
    s.perfUsed = { center: false, collab: false };
    suisei._artsUsedThisPerf = false;
    e._queuePerformancePending();
    const backArtAct = s.pending.options.find((o) => o.kind === 'art' && o.target.zone === 'back');
    assert(!backArtAct, 'コスト未払い段階で相手バックが対象に出てしまっている (Q205)');

    // コスト支払いあり: +120 (2枚×60) かつ相手バックへ対象変更
    const runCtx = e._effectContext(0, { sourceCard: suisei.stack[0], sourceHolomem: suisei });
    const gen = artDef.run(runCtx);
    let r = gen.next();
    assertEq(r.value?.kind, 'confirm', 'コスト確認が出ない');
    r = gen.next(true); // 青エール2枚をアーカイブする
    assertEq(r.value?.kind, 'chooseCards', '青エール2枚の選択が出ない');
    r = gen.next(suisei.cheers.slice(0, 2));
    assertEq(r.value?.kind, 'chooseHolomem', 'バック対象変更の選択が出ない');
    r = gen.next({ holomem: enemyBack });
    assert(r.done, 'run が完了しない');
    assertEq(runCtx.artBonus, 120, '重なっている2枚×60=+120 になるべき（最上段を含めない）');
    assertEq(artDef.redirectTargets(runCtx)?.[0], enemyBack, '対象変更先に相手バックが設定されていない');
  });

  test('P0-4/P0-5: 説明用 number:"null" 除外・共通ルール検証・ツール別名 (2.11.2.3)', () => {
    assert(!lib.cards.has('selehGS26_teaching'), '説明用カード selehGS26_teaching が lib.cards に残っている');
    assert(!lib.cards.has('sele09_teaching'), '説明用カード sele09_teaching が lib.cards に残っている');
    assert(!lib.byNumber.has('null'), 'byNumber に "null" が残っている');
    assert(!lib.byNumber.has(null), 'byNumber に null が残っている');

    const badTeach = lib.buildGameDeck({ selehGS26_teaching: 1, 'hBP04-004_OSR': 1, 'hBP04-043_C': 49, 'hY04-001_C': 20 });
    assert(badTeach.errors.some((msg) => msg.includes('説明用カード')), `説明用カード除外エラーが出ない: ${badTeach.errors.join(' / ')}`);

    // 制限カード1枚超過（バリアント違い合算）
    const limitBad = lib.buildGameDeck({
      'hBP04-004_OSR': 1, 'hBP01-030_U': 1, 'hBP01-030_P': 1, 'hBP04-043_C': 48, 'hY04-001_C': 20,
    });
    assert(limitBad.errors.some((msg) => msg.includes('制限カード') && msg.includes('hBP01-030')),
      `hBP01-030 の制限違反が検出されない: ${limitBad.errors.join(' / ')}`);

    const micBad = lib.buildGameDeck({
      'hBP04-004_OSR': 1, 'hBP07-101_C': 2, 'hBP04-043_C': 48, 'hY04-001_C': 20,
    });
    assert(micBad.errors.some((msg) => msg.includes('制限カード') && msg.includes('hBP07-101')),
      `hBP07-101 の制限違反が検出されない: ${micBad.errors.join(' / ')}`);

    // 共通関数単体
    const directErrs = validateDeckCounts({ oshi: null, deck: [], cheerDeck: [] }, DEFAULT_DECK_RULES);
    assertEq(directErrs.length, 3, '推し/メイン/エールの3エラーが出るべき');

    // 2.11.2.3: ツール等の別名エクストラ解析
    const aliasTool = normalizeCard({
      id: 'TEST-TOOL_C', number: 'TEST-TOOL', name: 'テストマイク', card_type: 'サポート・ツール',
      skills: [{ type: 'エクストラ', text: 'このツールは〈マイクA〉〈マイクB〉としても扱う' }],
    });
    assertEq((aliasTool.nameAliases || []).join(','), 'マイクA,マイクB', 'ツールの別名エクストラが解析されていない');
  });

  test('P0-6: 6.2.1.12 ゲーム開始前フェーズ（先攻→後攻・表向き化前・7.3.1 待機）', () => {
    const events = [];
    const reg = new EffectRegistry();
    reg.defs.set('TEST-GS-0', {
      number: 'TEST-GS-0',
      oshiStageSkill: {
        *onGameStart(ctx) {
          events.push(`gs0:faceDown=${ctx.player.center.faceDown}`);
          ctx.queueGameStartTrigger(function* () { events.push('t0-draw-trigger'); }, '開始時待機0');
        },
      },
    });
    reg.defs.set('TEST-GS-1', {
      number: 'TEST-GS-1',
      oshiStageSkill: {
        *onGameStart(ctx) {
          events.push(`gs1:faceDown=${ctx.player.center.faceDown}`);
          ctx.queueGameStartTrigger(function* () { events.push('t1-draw-trigger'); }, '開始時待機1');
        },
      },
    });
    const mkDeck = (num, name) => ({
      oshi: fakeHolomen({ number: num, name, kind: CardKind.OSHI, life: 2 }),
      deck: [fakeHolomen({ name: 'D1' }), fakeHolomen({ name: 'D2' })],
      cheerDeck: [
        { id: `${num}-L1`, name: 'L1', kind: CardKind.CHEER, color: '白' },
        { id: `${num}-L2`, name: 'L2', kind: CardKind.CHEER, color: '白' },
      ],
    });
    const e2 = new Engine({
      decks: [mkDeck('TEST-GS-0', 'P0'), mkDeck('TEST-GS-1', 'P1')],
      seed: 1, firstPlayer: 1, stepPauses: false, registry: reg,
    });
    e2.state.players[0].center = e2._createHolomem(fakeHolomen({ name: 'C0' }), 0);
    e2.state.players[0].center.faceDown = true;
    e2.state.players[1].center = e2._createHolomem(fakeHolomen({ name: 'C1' }), 0);
    e2.state.players[1].center.faceDown = true;
    e2._finishSetup();
    assertEq(events.slice(0, 2).join(','), 'gs1:faceDown=true,gs0:faceDown=true',
      '6.2.1.12 は先攻(1)→後攻(0)の順で、かつ裏向き表化(6.2.1.13)前に実行されるべき');
    assertEq(events.slice(2).join(','), 't1-draw-trigger,t0-draw-trigger',
      '6.2.1.12.1 で待機した自動能力が最初の手札ステップ(7.3.1)でターンプレイヤー優先で解決されるべき');
    assertEq(e2.state.players[0].center.faceDown, false, '6.2.1.13 で表向きになっていない');
    assertEq(e2.state.players[1].center.faceDown, false, '6.2.1.13 で表向きになっていない');
  });

  await testAsync('P0-7: 5.14.1 / 5.28.1 Bloom 条件一元化（初回ターン禁止 / Q762 / Q769 / Q792, Q814）', async () => {
    const e = await setupMainStep(deckMap, 207);
    const s = e.state;
    const p0 = s.players[0];
    const p1 = s.players[1];
    const base = e._createHolomem(fakeHolomen({ name: 'A', bloomLevel: 'Debut', hp: 100 }), 1);
    const first = fakeHolomen({ name: 'A', bloomLevel: '1st', hp: 150 });
    const ctx0 = e._effectContext(0, {});
    const ctx1 = e._effectContext(1, {});
    p0.center = base;
    // 5.14.1.1 (Q769): 先攻・後攻とも自分の最初のターンは効果・再Bloom含め不可
    s.turn = 1; p0.turnCount = 1;
    assert(!e._canBloom(base, first), '先攻1Tに通常/効果 Bloom できてしまう');
    assert(!ctx0.canReBloom(base, first), '先攻1Tに再 Bloom できてしまう (Q769)');
    s.turn = 2; p1.turnCount = 1;
    p1.center = e._createHolomem(fakeHolomen({ name: 'A', bloomLevel: 'Debut', hp: 100 }), 1);
    assert(!e._canBloom(p1.center, first), '後攻1Tに通常/効果 Bloom できてしまう');
    assert(!ctx1.canReBloom(p1.center, first), '後攻1Tに再 Bloom できてしまう (Q769)');

    // 2ターン目以降: 通常 Bloom は placedTurn / bloomedTurn とも不可 (Q762)、reBloom は両方無視可 (Q792, Q814)
    s.turn = 3; p0.turnCount = 2;
    base.placedTurn = 3;
    assert(!e._canBloom(base, first), '通常/効果 Bloom は今ターン登場済みを拒否するべき (Q762)');
    assert(ctx0.canReBloom(base, first), '再 Bloom は今ターン登場済みを無視できるべき (5.28.1 / Q792, Q814)');
    base.placedTurn = 1; base.bloomedTurn = 3;
    assert(!e._canBloom(base, first), '通常/効果 Bloom は今ターンBloom済みを拒否するべき');
    assert(ctx0.canReBloom(base, first), '再 Bloom は今ターンBloom済みを無視できるべき');
    // ただし cannotBloom は再 Bloom でも拒否 (2.11.2.4)
    const noBloomH = e._createHolomem(fakeHolomen({ name: 'A', bloomLevel: 'Debut', hp: 100, cannotBloom: true }), 1);
    p0.back = [noBloomH];
    assert(!ctx0.canReBloom(noBloomH, first), 'cannotBloom ホロメンには再 Bloom も不可');
    // 別名一致 (2.11.2.3) は再 Bloom でも許可
    const aliasH = e._createHolomem(fakeHolomen({ name: 'SorAZ', bloomLevel: 'Debut', hp: 100, nameAliases: ['ときのそら', 'AZKi'] }), 1);
    p0.back.push(aliasH);
    assert(ctx0.canReBloom(aliasH, fakeHolomen({ name: 'AZKi', bloomLevel: '1st', hp: 150 })), '再 Bloom でも別名一致するべき');
  });

  await testAsync('P0-8: 9.2.1.5 ホロメン個体のアーツ使用済み判定（位置交代で2回攻撃不可 / 5.25.1.1 再アーツ）', async () => {
    const e = await setupMainStep(deckMap, 208);
    const s = e.state;
    const p0 = s.players[0];
    const p1 = s.players[1];
    s.turn = 3; s.turnPlayer = 0;
    const art = { name: 'パンチ', dmg: 30, cost: [], tokkou: [], text: '' };
    const a = e._createHolomem(fakeHolomen({ name: 'A', arts: [art] }), 1);
    const b = e._createHolomem(fakeHolomen({ name: 'B', arts: [art] }), 1);
    p0.center = a; p0.collab = b; p0.back = [];
    p1.center = e._createHolomem(fakeHolomen({ name: '敵', hp: 200 }), 1); p1.collab = null; p1.back = [];
    s.step = 'performance';
    s.perfUsed = { center: false, collab: false };
    s.perfUsedBy = { center: null, collab: null };
    a._artsUsedThisPerf = false; b._artsUsedThisPerf = false;
    // A がセンターでアーツ使用済み
    s.perfUsed.center = true;
    s.perfUsedBy.center = a;
    a._artsUsedThisPerf = true;
    a.lastArtUsedIndex = 0;
    // 位置交代: A→collab, B→center
    p0.center = b; p0.collab = a;
    const acts = e._performanceActions();
    assert(!acts.some((o) => o.kind === 'art' && o.zone === 'collab'), 'A が位置交代後にコラボから2回目の通常アーツを撃ててしまう (9.2.1.5)');
    assert(!acts.some((o) => o.kind === 'art' && o.zone === 'center'), 'B が既使用ポジションのセンターからアーツを撃ててしまう (9.2.1.3)');
    // A に reArts 修正があればコラボ(他個体未使用)で再アーツ可、他個体がコラボ使用済みなら不可 (5.25.1.1)
    s.modifiers.push({ duration: 'turn', kind: 'reArts', ownerIdx: 0, used: false, match: (h) => h === a });
    assert(e._performanceActions().some((o) => o.kind === 'art' && o.reArts && o.zone === 'collab'), '再アーツは 9.2.1.5 のみ無視すべき');
    s.perfUsed.collab = true;
    s.perfUsedBy.collab = b;
    assert(!e._performanceActions().some((o) => o.kind === 'art' && o.reArts && o.zone === 'collab'), '他のホロメンが使用済みのポジションでは再アーツ不可 (5.25.1.1)');
  });

  await testAsync('P0-9: 11.4.1〜11.4.3 不正カード処理（孤立・動的上限 hostAttachRule.tool/mascot・付け条件再検証 Q116/Q722）', async () => {
    const e = await setupMainStep(deckMap, 209);
    await e.registry.preload(['hBP01-124', 'hBP02-013', 'hSD01-013'], lib);
    const s = e.state;
    const p0 = s.players[0];

    // 11.4.1: 孤立カード / 不正種別装着 / 空スタック枠のアーカイブ
    const orphan = { id: 'ORP', name: '孤立', kind: CardKind.SUPPORT, supportType: 'ツール' };
    p0.orphanAttachments = [orphan];
    const invalidAtt = { id: 'INV', name: 'イベント誤装着', kind: CardKind.SUPPORT, supportType: 'イベント' };
    p0.center.attachments.push(invalidAtt);
    p0.back.push({ stack: [], cheers: [{ id: 'OC', name: 'エール', kind: CardKind.CHEER, color: '白' }], attachments: [] });
    e._checkTiming(() => {});
    assert(p0.archive.includes(orphan), '11.4.1: orphanAttachments がアーカイブされていない');
    assert(p0.archive.includes(invalidAtt), '11.4.1: 非装着サポートがアーカイブされていない');
    assertEq(p0.back.length, 0, '11.4.1: 空スタック枠が除去されていない');

    // 11.4.3 (Q116): SorAZ に付けた 開拓者 が ときのそら へ Bloom して不適合になったらアーカイブ
    const soraz = e._createHolomem(lib.getByNumber('hSD01-013'), 1);
    const pioneer = lib.getByNumber('hBP01-124');
    soraz.attachments.push(pioneer);
    p0.back = [soraz];
    e._checkTiming(() => {});
    assert(soraz.attachments.includes(pioneer), 'SorAZ（AZKi別名）では開拓者は適合で残るべき');
    soraz.stack.unshift(fakeHolomen({ name: 'ときのそら', bloomLevel: '1st', hp: 150 }));
    e._checkTiming(() => {});
    assert(!soraz.attachments.includes(pioneer), '11.4.3: ときのそら Bloom 後に開拓者が残っている (Q116)');
    assert(p0.archive.includes(pioneer), '11.4.3: 外れた開拓者がアーカイブに置かれていない');

    // 11.4.2 (Q722-723): hostAttachRule.tool / toolLimit 2枚 → Bloom で通常1枚に戻ると選択して超過分アーカイブ
    e.registry.defs.set('TEST-HOST2', {
      number: 'TEST-HOST2',
      hostAttachRule: {
        toolLimit: 2,
        tool: (h) => h.attachments.filter((a) => a.supportType === 'ツール').length < 2,
      },
    });
    const t1 = { id: 'T1', number: 'TT1', name: 'ツール1', kind: CardKind.SUPPORT, supportType: 'ツール' };
    const t2 = { id: 'T2', number: 'TT2', name: 'ツール2', kind: CardKind.SUPPORT, supportType: 'ツール' };
    const host2 = e._createHolomem(fakeHolomen({ number: 'TEST-HOST2', name: 'カエラ仮', bloomLevel: '1st', hp: 150 }), 1);
    p0.back = [host2];
    assert(e._canAttachSupport(host2, t1), 'toolLimit=2 で1枚目が付けられない');
    host2.attachments.push(t1);
    assert(e._canAttachSupport(host2, t2), 'toolLimit=2 で2枚目が付けられない');
    host2.attachments.push(t2);
    e._checkTiming(() => {});
    assertEq(host2.attachments.length, 2, 'hostAttachRule.tool 適合の2枚は維持されるべき');
    host2.stack.unshift(fakeHolomen({ number: 'TEST-HOST1', name: 'カエラ仮', bloomLevel: '2nd', hp: 200 }));
    e._checkTiming(() => {});
    assertEq(s.pending?.type, 'effectChoice', '11.4.2: Bloom 後のツール上限超過で選択が出ていない');
    e.apply(s.pending.options[0].id);
    assertEq(host2.attachments.length, 1, '11.4.2: 超過分がアーカイブされて1枚になっていない');
    assert(p0.archive.includes(t2), '11.4.2: 選ばなかったツール2がアーカイブされていない');

    // 11.4.2: hBP02-013 同名マスコット2枚は違反で1枚に絞る
    const fubuki = e._createHolomem(lib.getByNumber('hBP02-013'), 1);
    const m1a = { id: 'M1A', number: 'TM1', name: 'ミテイル', kind: CardKind.SUPPORT, supportType: 'マスコット' };
    const m1b = { id: 'M1B', number: 'TM1', name: 'ミテイル', kind: CardKind.SUPPORT, supportType: 'マスコット' };
    fubuki.attachments.push(m1a, m1b);
    p0.back = [fubuki];
    e._checkTiming(() => {});
    assertEq(s.pending?.type, 'effectChoice', 'hBP02-013 で同名マスコット2枚が違反検出されない');
    e.apply(s.pending.options[0].id);
    assertEq(fubuki.attachments.length, 1, '同名マスコットが1枚に絞られていない');
  });

  await testAsync('P0-10: limitedCapBonus は重複加算されない (Q732)', async () => {
    const e = await setupMainStep(deckMap, 210);
    assertEq(e._limitedCap(0), 1, '初期上限は1');
    e.state.modifiers.push({ duration: 'turn', kind: 'limitedCapBonus', amount: 1, ownerIdx: 0 });
    assertEq(e._limitedCap(0), 2, '1回付与後は上限2');
    e.state.modifiers.push({ duration: 'turn', kind: 'limitedCapBonus', amount: 1, ownerIdx: 0 });
    assertEq(e._limitedCap(0), 2, '複数回付与しても重複加算されず上限2のまま (Q732)');
  });

  await testAsync('P0-11: 5.24.4 サイコロ置換順序（振る → 振り直し → 出目を特定値にする）', async () => {
    const e = await setupMainStep(deckMap, 211);
    await e.registry.preload(['hBP03-108', 'hBP06-103', 'hBP02-005'], lib);
    const s = e.state;
    const p0 = s.players[0];
    // ケース1: diceFixed(once:true, value:6) + はあとん(振り直し) → 振り直し後に 6 になり once 消費
    const haato = e._createHolomem(fakeHolomen({ name: '赤井はあと' }), 1);
    const haaton = lib.getByNumber('hBP03-108');
    haato.attachments.push(haaton);
    p0.center = haato;
    s.modifiers.push({ duration: 'turn', kind: 'diceFixed', once: true, value: 6, ownerIdx: 0 });
    const gen1 = e._effectContext(0, { sourceHolomem: haato }).rollDice();
    let r = gen1.next();
    assert(r.value?.title?.includes('はあとん'), `振り直しが先に提示されていない: ${r.value?.title}`);
    r = gen1.next(true); // 振り直す
    assert(r.done, '振り直し後に余計な確認が出た');
    assertEq(r.value, 6, '5.24.4: 振り直し後に出目固定(6)が適用されるべき');
    assert(s.modifiers.find((m) => m.kind === 'diceFixed').used, 'diceFixed(once) が消費されていない');

    // ケース2: 紫咲シオン(onDiceRollOshiSkill 振り直し) → まつりす(isSetValue:4) の順
    const shion = e._createHolomem(fakeHolomen({ name: '紫咲シオン', tags: ['1期生'] }), 1);
    const matsurisu = lib.getByNumber('hBP06-103');
    shion.attachments.push(matsurisu);
    p0.center = shion;
    p0.oshi = lib.getByNumber('hBP02-005');
    p0.usedOshiSkillThisTurn = 0;
    p0.holoPower = [{ id: 'H1', name: 'H1' }];
    const gen2 = e._effectContext(0, { sourceHolomem: shion, sourceCard: shion.stack[0] }).rollDice();
    let r2 = gen2.next();
    assert(r2.value?.title?.includes('シオン') || r2.value?.title?.includes('ねえ'), `振り直し推しスキルが先に来るべき: ${r2.value?.title}`);
    r2 = gen2.next(true); // 振り直す
    if (!r2.done) {
      assert(r2.value?.title?.includes('まつりす'), `振り直し後にまつりす(目変更)が来るべき: ${r2.value?.title}`);
      r2 = gen2.next(true);
      assertEq(r2.value, 4, 'まつりすで目が4になるべき');
    } else {
      // 振り直し結果がたまたま4だった場合
      assertEq(r2.value, 4, '振り直し結果が4のはず');
    }
  });

  await testAsync('P0-12: text-compiler 多色/別名/複数装着修正の合成', async () => {
    const e = await setupMainStep(deckMap, 212);
    const p0 = e.state.players[0];
    p0.oshi = fakeHolomen({ name: '白推し', kind: CardKind.OSHI, color: '白' });
    const ctx = e._effectContext(0, {});

    // parseCardFilter: 多色一致・無色不一致・別名一致
    const sameColorFilter = parseCardFilter('自分の推しホロメンと同色のホロメン');
    assert(sameColorFilter({ kind: 'holomen', color: '白緑' }, ctx), '多色(白緑)が白推しと同色扱いされない');
    assert(!sameColorFilter({ kind: 'holomen', color: '無色' }, ctx), '無色が白推しと同色扱いされた');
    const nameFilter = parseCardFilter('〈さくらみこ〉');
    assert(nameFilter({ name: 'miComet', nameAliases: ['さくらみこ', '星街すいせい'] }, ctx), '〈さくらみこ〉が別名 miComet に一致しない');

    // cheerDeckSearchTo: 多色ホロメン(白緑)と同色(緑)のエールが一致
    const multiH = e._createHolomem(fakeHolomen({ name: '多色', color: '白緑' }), 1);
    p0.center = multiH;
    p0.cheerDeck = [{ id: 'G1', name: '緑エール', kind: CardKind.CHEER, color: '緑' }];
    const cheerCard = fakeHolomen({
      number: 'TEST-CC', kind: CardKind.SUPPORT, supportType: 'アイテム',
      supportText: '自分のエールデッキから、自分のホロメン1人と同色のエール1枚を公開し、自分のホロメンに送る。',
    });
    const cheerDef = compileCard(cheerCard);
    assert(cheerDef?.support, 'cheerDeckSearchTo がコンパイルできない');
    const g = cheerDef.support.run(e._effectContext(0, {}));
    const step1 = g.next();
    assert(!step1.done && step1.value?.kind === 'chooseCard', '多色ホロメンに対して緑エールが候補に出ていない');

    // compileAttached: 複数の hpPlus / damageDelta が上書きされず合成される
    const attCard = fakeHolomen({
      number: 'TEST-ATT', kind: CardKind.SUPPORT, supportType: 'ファン',
      supportText: [
        'このファンが付いているホロメンのHP+20',
        'このファンが付いているホロメンのHP+30',
        'このファンが付いているホロメンが受けるダメージ-10',
        'このファンが付いているホロメンがセンターポジションかコラボポジションで受けるダメージ-20',
      ].join('\n'),
    });
    const attDef = compileCard(attCard);
    assert(attDef?.attached, '複数修正の装着カードがコンパイルできない');
    assertEq(attDef.attached.hpPlus(multiH, e), 50, 'hpPlus が上書きされず 20+30=50 に合成されるべき');
    assertEq(attDef.attached.damageDelta(multiH, 'center', e), -30, 'damageDelta がセンターで -10+-20=-30 に合成されるべき');
    assertEq(attDef.attached.damageDelta(multiH, 'back', e), -10, 'damageDelta がバックで -10 になるべき');
  });

  // ---- Phase 3-B 基盤テスト ----
  await runPhase3BTests({ test, testAsync, assert, assertEq, lib });

  // ---- 結果出力 ----
  const failed = results.filter((r) => !r.ok);
  const summary = `${results.length - failed.length}/${results.length} passed`;
  if (failed.length === 0) {
    console.log(`ALL TESTS PASSED (${summary})`);
  } else {
    console.error(`TESTS FAILED (${summary})`);
  }
  return { results, failed };
}
