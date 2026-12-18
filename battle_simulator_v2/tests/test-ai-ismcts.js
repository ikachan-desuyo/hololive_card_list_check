/**
 * Phase 5-AIコア: 不完全情報決定化・勝率予測モンテカルロ先読み・CardAIHints・難易度4段階テスト
 */

import { CardLibrary, CardKind } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { KnowledgeTracker } from '../core/knowledge.js';
import { createRng } from '../core/rng.js';
import { BeliefState } from '../core/ai/belief.js';
import { determinizeEngine, buildBeliefForViewer } from '../core/ai/determinize.js';
import {
  evaluateState,
  evaluateWinProb,
  scoreToWinProb,
  opponentExtraCheerProjection,
  WIN_PROB_SCALE,
} from '../core/ai/evaluate.js';
import { scoreOptions, isDevelopSupport, isFreePlaySupport } from '../core/ai/score.js';
import { HeuristicAI } from '../core/ai/heuristic.js';
import {
  LookaheadAI,
  AI_DIFFICULTIES,
  createAIForDifficulty,
} from '../core/ai/lookahead.js';

const results = [];

async function testAsync(name, fn) {
  let detail = '';
  const logDetail = (s) => { detail = detail ? `${detail} | ${s}` : s; };
  try {
    await fn(logDetail);
    results.push({ name, ok: true, detail });
    console.log(`TEST PASS: ${name}${detail ? ` [${detail}]` : ''}`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message, detail });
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

function assertClose(actual, expected, eps, msg) {
  if (Math.abs(actual - expected) > eps) {
    throw new Error(`${msg || 'assertClose'}: expected=${expected} actual=${actual} (eps=${eps})`);
  }
}

async function buildRegistryForDecks(lib, ...deckMaps) {
  const reg = new EffectRegistry();
  const nums = new Set();
  for (const dm of deckMaps) {
    for (const id of Object.keys(CardLibrary.normalizeDeckMap(dm))) {
      const c = lib.get(id);
      if (c?.number) nums.add(c.number);
    }
  }
  await reg.preload([...nums], lib);
  return reg;
}

/** main 決定で LookaheadAI の貪欲ショートカット（freeDraw/devSup/place）に当たらない局面か判定 */
function isNonShortcutMain(engine, playerIdx) {
  const pd = engine.state.pending;
  if (!pd || pd.type !== 'main' || pd.player !== playerIdx) return false;
  const me = engine.state.players[playerIdx];
  const cands = pd.options || [];
  if (cands.length < 3) return false;
  if (cands.some((o) => o.kind === 'place')) return false;
  if (cands.some((o) => o.kind === 'support' && me.hand[o.handIndex] && isDevelopSupport(engine, me.hand[o.handIndex]))) return false;
  const hasTacticalLimited = cands.some((o) => o.kind === 'support' && me.hand[o.handIndex]?.limited
    && !isFreePlaySupport(engine, me.hand[o.handIndex]));
  const hasFreeDraw = me.deck.length > 8 && cands.some((o) => {
    if (o.kind !== 'support') return false;
    const c = me.hand[o.handIndex];
    if (!c || !isFreePlaySupport(engine, c)) return false;
    if (c.limited && hasTacticalLimited) return false;
    return true;
  });
  return !hasFreeDraw;
}

/** 指定ターン/決定ポイントタイプまでフェアなヒューリスティックで進める */
function advanceTo(engine, predicate, maxSteps = 500) {
  const ais = [new HeuristicAI(0), new HeuristicAI(1)];
  let steps = 0;
  while (engine.state.phase !== 'ended' && engine.state.pending && steps < maxSteps) {
    if (predicate(engine)) return true;
    const pd = engine.state.pending;
    const id = pd.player == null ? pd.options[0].id : ais[pd.player].choose(engine);
    if (id == null) break;
    engine.apply(id);
    steps++;
  }
  return predicate(engine);
}

/** カード番号配列のマルチセット署名 */
function multisetSig(cards) {
  const map = {};
  for (const c of cards || []) {
    const k = c?.number || c?.color || '?';
    map[k] = (map[k] || 0) + 1;
  }
  return Object.keys(map).sort().map((k) => `${k}:${map[k]}`).join(',');
}

/** プレイヤーの全非公開領域のカード番号配列スナップショット */
function hiddenZoneSig(player) {
  const key = (arr) => (arr || []).map((c) => `${c?.number || ''}:${c?.color || ''}:${c?.uid || ''}`).join('|');
  return {
    hand: key(player.hand),
    deck: key(player.deck),
    holoPower: key(player.holoPower),
    cheerDeck: key(player.cheerDeck),
    life: key(player.life),
  };
}

export async function runAiIsmctsTests() {
  results.length = 0;
  const origRandom = Math.random;
  Math.random = () => {
    throw new Error('Math.random() の使用は禁止されています（core/rng.js を使用すること）');
  };

  try {
    const lib = await CardLibrary.load('../../json_file/card_data.json');
    const r1 = await fetch('../test_deck/' + encodeURIComponent('FUWAMOCO') + '.json');
    const fuwamocoMap = await r1.json();
    const r2 = await fetch('../test_deck/' + encodeURIComponent('ラミィデッキ') + '.json');
    const lamyMap = await r2.json();
    const reg = await buildRegistryForDecks(lib, fuwamocoMap, lamyMap);

    // ------------------------------------------------------------------
    // 1. カンニングゼロ（非公開不変性）テスト — determinizeEngine / evaluate / LookaheadAI
    // ------------------------------------------------------------------
    await testAsync('カンニングゼロ: 相手非公開手札・山札・ホロパワー・ライフ・未来RNG置換で determinizeEngine と全難易度が100%不変', async (log) => {
      const makeEngine = (seed) => new Engine({
        decks: [lib.buildGameDeck(fuwamocoMap), lib.buildGameDeck(lamyMap)],
        seed,
        firstPlayer: 0,
        names: ['P0', 'P1'],
        registry: reg,
        cardLibrary: lib,
        stepPauses: false,
      });

      const e1 = makeEngine(101);
      e1.start();
      const reached = advanceTo(
        e1,
        (e) => e.state.turn >= 2 && isNonShortcutMain(e, 0) && e.state.pending.options.length >= 4,
      );
      assert(reached, 'P0 の非ショートカット main 決定ポイント（4候補以上）に到達しなかった');

      // e2 は e1 のクローンをベースに、P1 の全非公開領域・相手視点プライベート記憶・未来 RNG を別物へ置換
      const e2 = e1.clone();
      const p1 = e2.state.players[1];
      const fakeCheerSupport = [...lib.byNumber.values()].find(
        (c) => c.kind === CardKind.SUPPORT && /エール/.test(c.supportText || '') && /(送る|付け)/.test(c.supportText || ''),
      ) || lib.getByNumber('hSD01-016');
      const fakeHolomen = lib.getByNumber('hBP04-048') || [...lib.byNumber.values()].find((c) => c.kind === CardKind.HOLOMEN && c.bloomLevel === '2nd');
      const fakeCheerRed = [...lib.byNumber.values()].find((c) => c.kind === CardKind.CHEER && c.color === '赤');
      assert(fakeCheerSupport && fakeHolomen && fakeCheerRed, 'テスト用差し替えカードが見つからない');

      p1.hand = p1.hand.map((_, i) => ({ ...fakeCheerSupport, uid: `FAKE_H_${i}` }));
      p1.deck = p1.deck.map((_, i) => ({ ...fakeHolomen, uid: `FAKE_D_${i}` }));
      p1.holoPower = p1.holoPower.map((_, i) => ({ ...fakeHolomen, uid: `FAKE_HP_${i}` }));
      p1.cheerDeck = p1.cheerDeck.map((_, i) => ({ ...fakeCheerRed, uid: `FAKE_C_${i}` }));
      p1.life = p1.life.map((_, i) => ({ ...fakeCheerRed, uid: `FAKE_L_${i}` }));
      // 相手視点自身のプライベート領域記憶も汚染してサニタイズを確認
      e2.state.knowledge.viewers[1].zones[1].deckTop = ['hBP04-048', 'hBP04-048'];
      e2.state.knowledge.viewers[1].zones[1].holoPowerTop = ['hBP04-048'];
      // 実試合の未来 RNG 状態も別物に変更
      e2.rng = createRng(0xdeadbeef);

      // (a) determinizeEngine のビット完全一致
      const belief1 = buildBeliefForViewer(e1, 0, { cardLibrary: lib });
      const belief2 = buildBeliefForViewer(e2, 0, { cardLibrary: lib });
      const sim1 = determinizeEngine(e1, 0, { belief: belief1, rng: createRng(77777) });
      const sim2 = determinizeEngine(e2, 0, { belief: belief2, rng: createRng(77777) });

      assertEq(JSON.stringify(hiddenZoneSig(sim1.state.players[0])), JSON.stringify(hiddenZoneSig(sim2.state.players[0])), 'P0 非公開領域が一致していない');
      assertEq(JSON.stringify(hiddenZoneSig(sim1.state.players[1])), JSON.stringify(hiddenZoneSig(sim2.state.players[1])), 'P1 決定化領域が元非公開札に依存している（カンニング疑い）');
      assertEq(sim1.rng.getState(), sim2.rng.getState(), 'sim.rng が元エンジン rng から分離されていない');
      assertEq(sim1._replayInfo, null, 'sim._replayInfo が消去されていない');
      assert(sim1.rng.getState() !== e1.rng.getState(), 'sim.rng が元エンジン rng のまま');
      assertEq(sim2.state.knowledge.viewers[1].zones[1].deckTop.length, 0, '相手視点のプライベート記憶がサニタイズされていない');

      // (b) evaluateState / opponentExtraCheerProjection の完全不変性
      const proj1 = opponentExtraCheerProjection(e1, 1);
      const proj2 = opponentExtraCheerProjection(e2, 1);
      assertEq(proj1, proj2, `opponentExtraCheerProjection が相手非公開手札に依存している (${proj1} vs ${proj2})`);
      const ev1 = evaluateState(e1, 0).total;
      const ev2 = evaluateState(e2, 0).total;
      assertEq(ev1, ev2, `evaluateState が相手非公開手札に依存している (${ev1} vs ${ev2})`);

      // (c) 全先読み難易度（default / normal / hard / master）で選択手が 100% 同一（非ショートカット main）
      const configs = [
        ['default', () => new LookaheadAI(0, { seed: 4242, maxTimeMs: 0 })],
        ['normal', () => createAIForDifficulty(0, 'normal', { seed: 4242, maxTimeMs: 0 })],
        ['hard', () => createAIForDifficulty(0, 'hard', { seed: 4242, maxTimeMs: 0 })],
        ['master', () => createAIForDifficulty(0, 'master', { seed: 4242, maxTimeMs: 0 })],
      ];
      const picks = [];
      for (const [label, makeAi] of configs) {
        const c1 = makeAi().choose(e1);
        const c2 = makeAi().choose(e2);
        assertEq(c1, c2, `${label} の選択手が相手非公開領域書き換えで変化した (${c1} vs ${c2})`);
        assert(e1.state.pending.options.some((o) => o.id === c1), `${label} が非合法手を返した: ${c1}`);
        picks.push(`${label}=${c1}`);
      }

      // (d) attachCheer 決定ポイントでも非公開置換に対して 100% 同一
      const eCheer1 = makeEngine(202);
      eCheer1.start();
      const reachedCheer = advanceTo(
        eCheer1,
        (e) => e.state.turn >= 3 && e.state.pending?.type === 'attachCheer' && e.state.pending?.player === 0 && e.state.pending.options.length >= 2,
      );
      let cheerMsg = '';
      if (reachedCheer) {
        const eCheer2 = eCheer1.clone();
        const cp1 = eCheer2.state.players[1];
        cp1.hand = cp1.hand.map((_, i) => ({ ...fakeCheerSupport, uid: `FAKE_CH_${i}` }));
        cp1.deck = cp1.deck.map((_, i) => ({ ...fakeHolomen, uid: `FAKE_CD_${i}` }));
        eCheer2.rng = createRng(0xcafebabe);
        const ch1 = createAIForDifficulty(0, 'hard', { seed: 8888, maxTimeMs: 0 }).choose(eCheer1);
        const ch2 = createAIForDifficulty(0, 'hard', { seed: 8888, maxTimeMs: 0 }).choose(eCheer2);
        assertEq(ch1, ch2, `attachCheer hard が相手非公開置換で変化した (${ch1} vs ${ch2})`);
        cheerMsg = ` | attachCheer=${ch1}`;
      }
      log(`turn=${e1.state.turn} opts=${e1.state.pending.options.length} ${picks.join(', ')}${cheerMsg}`);
    });

    // ------------------------------------------------------------------
    // 2. opponentExtraCheerProjection フェア化 & モックフォールバック検証
    // ------------------------------------------------------------------
    await testAsync('evaluate.js: oppHandKnown エール加速サポート・BeliefState 期待値・knowledge無しモックの安全フォールバック', async (log) => {
      const e = new Engine({
        decks: [lib.buildGameDeck(fuwamocoMap), lib.buildGameDeck(lamyMap)],
        seed: 19,
        firstPlayer: 0,
        names: ['P0', 'P1'],
        registry: reg,
        cardLibrary: lib,
        stepPauses: false,
      });
      e.start();
      advanceTo(e, (eng) => eng.state.phase === 'playing' && eng.state.pending?.type === 'main');
      const p1 = e.state.players[1];
      p1.center = e._createHolomem({
        number: 'PLAIN', name: 'PLAIN', kind: 'holomen', bloomLevel: 'Debut', hp: 100, color: '青', tags: [], arts: [], keywords: [],
      }, 1);
      p1.collab = null;
      p1.back = [];

      // モック互換: knowledge が無い場合も落ちずに安全動作
      const savedK = e.state.knowledge;
      e.state.knowledge = null;
      const fallbackProj = opponentExtraCheerProjection(e, 1, { useBelief: false });
      assertEq(fallbackProj, 1, 'knowledge無し＆useBelief=false時は基本1枚');
      e.state.knowledge = savedK;

      // 既知手札に ai.cheerGain = 2 のサポートを登録（実際の p1.hand の中身は空/別物でも反映されること）
      const mockNum = '__MOCK_CHEER_SUP__';
      reg.defs.set(mockNum, { support: {}, ai: { cheerGain: 2 } });
      p1.hand = [{ number: 'DECOY', name: 'ダミー', kind: 'holomen', bloomLevel: 'Debut', hp: 80, color: '白', arts: [], keywords: [] }];
      e.state.knowledge.viewers[0].oppHandKnown = [{ cardNumber: mockNum, exactId: 'p1_mk', source: 'search' }];
      const knownProj = opponentExtraCheerProjection(e, 1, { useBelief: false });
      reg.defs.delete(mockNum);
      assertEq(knownProj, 3, `oppHandKnown の cheerGain=2 が加算されるべき (expected=3, actual=${knownProj})`);

      // BeliefState 期待値（大量のエール加速サポートを持つカスタム Belief モック）
      e.state.knowledge.viewers[0].oppHandKnown = [];
      p1.hand = new Array(6).fill({ number: 'DECOY', kind: 'holomen' });
      const fakeSup = { number: '__FAST_CHEER__', name: '加速', kind: 'support', supportText: '自分のエールデッキから2枚を送る。' };
      reg.defs.set(fakeSup.number, { support: {}, ai: { cheerGain: 2 } });
      const fakeBelief = {
        lib: { getByNumber: (num) => (num === fakeSup.number ? fakeSup : null) },
        predictCardProbabilities: () => ({
          totalUnknownMain: 20,
          topCandidates: [{ number: fakeSup.number, kind: 'support', expectedCopies: 8 }],
        }),
      };
      const beliefProj = opponentExtraCheerProjection(e, 1, { belief: fakeBelief });
      reg.defs.delete(fakeSup.number);
      // 6 * (8 * 2 / 20) = 4.8 -> capped at 4 -> 1 + 4 = 5
      assertEq(beliefProj, 5, `BeliefState 推定期待値が反映されるべき (actual=${beliefProj})`);
      log(`fallback=${fallbackProj}, known=${knownProj}, belief=${beliefProj}`);
    });

    // ------------------------------------------------------------------
    // 3. 既知情報活用（oppHandKnown / deckBottom / holoPowerTop / 集合保存 / UID一意性）
    // ------------------------------------------------------------------
    await testAsync('既知情報活用: oppHandKnown 全ワールド保持 / 自 deckBottom 順序固定 / LIFO holoPowerTop / 集合保存・UID一意', async (log) => {
      const e = new Engine({
        decks: [lib.buildGameDeck(fuwamocoMap), lib.buildGameDeck(lamyMap)],
        seed: 23,
        firstPlayer: 0,
        names: ['P0', 'P1'],
        registry: reg,
        cardLibrary: lib,
        stepPauses: false,
      });
      e.start();
      advanceTo(e, (eng) => eng.state.phase === 'playing' && eng.state.pending?.type === 'main');

      const p0 = e.state.players[0];
      const p1 = e.state.players[1];

      // 相手が公開サーチで手札に回収したカードを KnowledgeTracker に記録
      const searchedOppCard = p1.deck[0];
      assert(searchedOppCard?.number, '相手デッキカードが無い');
      KnowledgeTracker.notifyDeckSearch(e.state.knowledge, {
        ownerIdx: 1,
        picked: [searchedOppCard],
        dest: 'hand',
        reveal: true,
        oppHandLength: p1.hand.length,
      });
      // 実手札を別物で上書きしても、oppHandKnown が全決定化ワールドに保持されることを確認
      p1.hand[0] = { number: '__CORRUPTED__', name: '別物', kind: 'holomen', bloomLevel: 'Debut', hp: 100, color: '白', arts: [], keywords: [] };

      // 自分が lookTopDeck でデッキ下に正確な順序で戻したカードを記録
      assert(p0.deck.length >= 5, 'P0 デッキ枚数不足');
      const looked = p0.deck.slice(0, 3);
      const restBottom = [looked[1], looked[2]]; // restBottom[1] が最下段
      KnowledgeTracker.notifyLookTopDeck(e.state.knowledge, {
        ownerIdx: 0,
        looked,
        picked: [looked[0]],
        rest: restBottom,
        dest: 'hand',
        restDest: 'bottom',
        revealPicked: true,
      });
      // 自分のホロパワー上(LIFO)に既知カード1枚を固定
      const hpCard = p0.deck[3];
      p0.holoPower.push(hpCard);
      e.state.knowledge.viewers[0].zones[0].holoPowerTop = [hpCard.number];

      const origMeMainSig = multisetSig([...p0.deck, ...p0.holoPower]);
      const origMeCheerSig = multisetSig([...p0.cheerDeck, ...p0.life]);
      const expectedBottomNumbers = restBottom.map((c) => c.number);

      const belief = buildBeliefForViewer(e, 0, { cardLibrary: lib });
      const topCardSamples = new Set();
      for (let i = 0; i < 20; i++) {
        const sim = determinizeEngine(e, 0, { belief, rng: createRng(1000 + i * 31) });
        const s0 = sim.state.players[0];
        const s1 = sim.state.players[1];

        // 相手既知手札が全ワールドに存在
        assert(
          s1.hand.some((c) => c.number === searchedOppCard.number),
          `seed=${i}: 相手既知手札 ${searchedOppCard.number} が保持されていない`,
        );
        // 相手各領域の長さ保存
        assertEq(s1.hand.length, p1.hand.length, 'P1 hand length mismatch');
        assertEq(s1.deck.length, p1.deck.length, 'P1 deck length mismatch');
        assertEq(s1.holoPower.length, p1.holoPower.length, 'P1 holoPower length mismatch');
        assertEq(s1.cheerDeck.length, p1.cheerDeck.length, 'P1 cheerDeck length mismatch');
        assertEq(s1.life.length, p1.life.length, 'P1 life length mismatch');

        // 相手全領域 UID 一意性
        const oppAllUids = [];
        for (const c of [...s1.hand, ...s1.deck, ...s1.holoPower, ...s1.cheerDeck, ...s1.life, ...s1.archive, ...s1.revealed]) {
          if (c?.uid != null) oppAllUids.push(c.uid);
        }
        assertEq(oppAllUids.length, new Set(oppAllUids).size, `seed=${i}: P1 仮想カードに UID 重複あり`);

        // 自分の deckBottom 正確順固定
        const botSlice = s0.deck.slice(-2).map((c) => c.number);
        assertEq(botSlice.join(','), expectedBottomNumbers.join(','), `seed=${i}: 自 deckBottom 順序が崩れた (${botSlice} vs ${expectedBottomNumbers})`);

        // 自分の holoPowerTop (LIFO末尾) 固定
        assertEq(s0.holoPower[s0.holoPower.length - 1]?.number, hpCard.number, `seed=${i}: 自 holoPowerTop が固定されていない`);

        // 自分の集合保存則（50枚メイン系・20枚エール系）
        assertEq(multisetSig([...s0.deck, ...s0.holoPower]), origMeMainSig, `seed=${i}: 自メイン集合が保存されていない`);
        assertEq(multisetSig([...s0.cheerDeck, ...s0.life]), origMeCheerSig, `seed=${i}: 自エール集合が保存されていない`);

        topCardSamples.add(s0.deck[0]?.number || '?');
      }
      assert(topCardSamples.size >= 2, `未知の自デッキトップがシャッフルされていない (samples=${topCardSamples.size})`);
      log(`20ワールド確認: oppKnown=${searchedOppCard.number}, bottom=${expectedBottomNumbers.join('→')}, topVar=${topCardSamples.size}`);
    });

    // ------------------------------------------------------------------
    // 4. cardLibrary 不在時の公開情報フォールバック決定化
    // ------------------------------------------------------------------
    await testAsync('determinizeEngine: cardLibrary / BeliefState 無しでも公開情報フォールバックで完全フェア＆枚数保存', async () => {
      const e1 = new Engine({
        decks: [lib.buildGameDeck(fuwamocoMap), lib.buildGameDeck(lamyMap)],
        seed: 31,
        firstPlayer: 0,
        names: ['P0', 'P1'],
        registry: reg,
        stepPauses: false,
      });
      e1.start();
      advanceTo(e1, (eng) => eng.state.phase === 'playing' && eng.state.pending?.type === 'main');
      const e2 = e1.clone();
      e2.state.players[1].hand = e2.state.players[1].hand.map((_, i) => ({ number: `X${i}`, name: `X${i}`, kind: 'support', uid: `fx${i}` }));
      e2.state.players[1].deck = e2.state.players[1].deck.map((_, i) => ({ number: `D${i}`, name: `D${i}`, kind: 'holomen', uid: `fd${i}` }));

      const sim1 = determinizeEngine(e1, 0, { rng: createRng(909) });
      const sim2 = determinizeEngine(e2, 0, { rng: createRng(909) });
      assertEq(JSON.stringify(hiddenZoneSig(sim1.state.players[1])), JSON.stringify(hiddenZoneSig(sim2.state.players[1])), 'フォールバック決定化が相手非公開札に依存した');
      assertEq(sim1.state.players[1].deck.length, e1.state.players[1].deck.length, 'P1 deck length mismatch');
      assertEq(sim1.state.players[1].cheerDeck.length, e1.state.players[1].cheerDeck.length, 'P1 cheerDeck length mismatch');
    });

    // ------------------------------------------------------------------
    // 5. 期待勝率 winProb (シグモイド / 終端値) テスト
    // ------------------------------------------------------------------
    await testAsync('期待勝率: scoreToWinProb と evaluateWinProb（勝=1.0 / 引分=0.5 / 負=0.0 / 120点スケール整合）', async (log) => {
      assertClose(scoreToWinProb(0), 0.5, 1e-9, 'score=0 -> 0.5');
      assertClose(scoreToWinProb(WIN_PROB_SCALE), 1 / (1 + Math.exp(-1)), 1e-9, 'score=+scale');
      assertClose(scoreToWinProb(-WIN_PROB_SCALE), 1 / (1 + Math.exp(1)), 1e-9, 'score=-scale');
      assert(scoreToWinProb(300) > scoreToWinProb(120) && scoreToWinProb(120) > 0.5, '単調増加');
      assert(scoreToWinProb(-100000) >= 0 && scoreToWinProb(100000) <= 1, '有界 [0, 1]');

      const stubWin = { state: { phase: 'ended', winner: 0 } };
      const stubDraw = { state: { phase: 'ended', winner: null } };
      const stubLose = { state: { phase: 'ended', winner: 1 } };
      assertEq(evaluateWinProb(stubWin, 0), 1.0, '勝ち=1.0');
      assertEq(evaluateWinProb(stubDraw, 0), 0.5, '引分=0.5');
      assertEq(evaluateWinProb(stubLose, 0), 0.0, '負け=0.0');
      log(`scale=${WIN_PROB_SCALE}, +120→${scoreToWinProb(120).toFixed(3)}, -120→${scoreToWinProb(-120).toFixed(3)}`);
    });

    // ------------------------------------------------------------------
    // 6. 標準 CardAIHints (§4.6 新旧スキーマ互換) 統合テスト
    // ------------------------------------------------------------------
    await testAsync('CardAIHints 統合: playValue / develop / bloomValue(数値) / confirmValue(数値) / searchPriority / discardCost / targetScore / aiSkip', async () => {
      const e = new Engine({
        decks: [lib.buildGameDeck(fuwamocoMap), lib.buildGameDeck(fuwamocoMap)],
        seed: 55,
        firstPlayer: 0,
        names: ['P0', 'P1'],
        registry: reg,
        cardLibrary: lib,
        stepPauses: false,
      });
      e.start();
      advanceTo(e, (eng) => eng.state.phase === 'playing' && eng.state.pending?.type === 'main');
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];

      // playValue & develop
      const pvCard = { number: '__AI_PV__', name: 'PV', kind: 'support', supportType: 'アイテム', limited: false, supportText: '' };
      reg.defs.set(pvCard.number, { support: {}, ai: { playValue: 88, develop: true } });
      p0.hand = [pvCard];
      const pvScore = scoreOptions(e, 0, { type: 'main', options: [{ id: 's0', kind: 'support', handIndex: 0 }] });
      assertEq(pvScore.s0, 88, 'ai.playValue（数値）が反映されていない');
      assert(isDevelopSupport(e, pvCard), 'ai.develop=true が反映されていない');
      assert(!isFreePlaySupport(e, { ...pvCard, supportText: '' }), 'freePlay 未指定の空テキストは false');

      // playValue（関数）
      reg.defs.set(pvCard.number, { support: {}, ai: { playValue: ({ opp }) => (opp ? 77 : 0), develop: false } });
      const pvFnScore = scoreOptions(e, 0, { type: 'main', options: [{ id: 's0', kind: 'support', handIndex: 0 }] });
      assertEq(pvFnScore.s0, 77, 'ai.playValue（関数）が opp 付きで呼ばれていない');
      assert(!isDevelopSupport(e, pvCard), 'ai.develop=false が反映されていない');
      reg.defs.delete(pvCard.number);

      // bloomValue（数値）
      const baseDebut = p0.center;
      const bCard = { number: '__AI_BL__', name: baseDebut.stack[0].name, kind: 'holomen', bloomLevel: '1st', hp: baseDebut.stack[0].hp, color: '白', arts: [], keywords: [] };
      reg.defs.set(bCard.number, { bloomEffect: { *run() {} }, ai: { bloomValue: 65 } });
      p0.hand = [bCard];
      const blScore = scoreOptions(e, 0, { type: 'main', options: [{ id: 'b0', kind: 'bloom', handIndex: 0, pos: { zone: 'center', index: 0 } }] });
      reg.defs.delete(bCard.number);
      assertClose(blScore.b0, 65, 25, `ai.bloomValue（数値=65）が反映されるべき (actual=${blScore.b0})`);

      // confirmValue（数値）
      const cfNum = '__AI_CF__';
      reg.defs.set(cfNum, { ai: { confirmValue: -12 } });
      const cfSc = scoreOptions(e, 0, {
        type: 'effectChoice',
        request: { kind: 'confirm', sourceNumber: cfNum },
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      reg.defs.delete(cfNum);
      assertEq(cfSc.yes, -12, 'ai.confirmValue（数値）が反映されていない');

      // searchPriority & discardCost
      const spA = { number: '__AI_SPA__', name: 'A', kind: 'support', supportText: '' };
      const spB = { number: '__AI_SPB__', name: 'B', kind: 'support', supportText: '' };
      reg.defs.set(spA.number, { support: {}, ai: { searchPriority: 100, discardCost: -50 } });
      reg.defs.set(spB.number, { support: {}, ai: { searchPriority: 0, discardCost: 90 } });
      const gainSc = scoreOptions(e, 0, {
        type: 'effectChoice',
        request: { kind: 'chooseCard', intent: 'gain' },
        options: [{ id: 'a', card: spA }, { id: 'b', card: spB }],
      });
      assert(gainSc.a > gainSc.b, `ai.searchPriority が効いていない (a=${gainSc.a}, b=${gainSc.b})`);
      const discSc = scoreOptions(e, 0, {
        type: 'effectChoice',
        request: { kind: 'chooseCard', intent: 'discard' },
        options: [{ id: 'a', card: spA }, { id: 'b', card: spB }],
      });
      assert(discSc.b > discSc.a, `ai.discardCost が効いていない (a=${discSc.a}, b=${discSc.b})`);
      reg.defs.delete(spA.number);
      reg.defs.delete(spB.number);

      // targetScore
      const srcNum = '__AI_TS__';
      const oppB = e._createHolomem({ number: 'OB', name: 'OB', kind: 'holomen', bloomLevel: 'Debut', hp: 100, color: '青', arts: [], keywords: [] }, 1);
      p1.back = [oppB];
      reg.defs.set(srcNum, {
        ai: {
          targetScore: ({ targetEntry }) => (targetEntry.pos.zone === 'back' ? 500 : 0),
        },
      });
      const tsSc = scoreOptions(e, 0, {
        type: 'effectChoice',
        request: { kind: 'chooseHolomem', intent: 'damage', sourceNumber: srcNum },
        options: [
          { id: 'c', side: 'opp', value: { holomem: p1.center, pos: { zone: 'center', index: 0 } } },
          { id: 'b', side: 'opp', value: { holomem: oppB, pos: { zone: 'back', index: 0 } } },
        ],
      });
      reg.defs.delete(srcNum);
      assert(tsSc.b > tsSc.c, `ai.targetScore が効いていない (c=${tsSc.c}, b=${tsSc.b})`);

      // aiSkip (root ai)
      const oshiNum = p0.oshi.number;
      const origOshiDef = reg.defs.get(oshiNum);
      reg.defs.set(oshiNum, {
        ...(origOshiDef || {}),
        ai: { aiSkip: () => true },
      });
      const skSc = scoreOptions(e, 0, {
        type: 'main',
        options: [{ id: 'os', kind: 'oshiSkill', skillIndex: 0 }],
      });
      if (origOshiDef) reg.defs.set(oshiNum, origOshiDef);
      else reg.defs.delete(oshiNum);
      assertEq(skSc.os, 0, 'root ai.aiSkip が効いていない');
    });

    // ------------------------------------------------------------------
    // 7. 難易度4段階プリセット & Sequential Halving & 決定論再現テスト
    // ------------------------------------------------------------------
    await testAsync('難易度4段階プリセット: Easy/Normal/Hard/Master の合法手・決定論再現・Sequential Halving・時間上限セーフティ', async (log) => {
      for (const id of ['easy', 'normal', 'hard', 'master']) {
        assert(AI_DIFFICULTIES[id], `AI_DIFFICULTIES.${id} が存在しない`);
      }
      assert(AI_DIFFICULTIES.normal.samples === 4, 'normal samples=4');
      assert(AI_DIFFICULTIES.hard.samples >= 8 && AI_DIFFICULTIES.hard.samples <= 12, 'hard samples 8-12');
      assert(AI_DIFFICULTIES.master.samples >= 16 && AI_DIFFICULTIES.master.samples <= 24, 'master samples 16-24');
      assert(AI_DIFFICULTIES.master.sequentialHalving === true, 'master は Sequential Halving 有効');
      assert(AI_DIFFICULTIES.master.maxTimeMs > 0, 'master は maxTimeMs 付き');

      const base = new Engine({
        decks: [lib.buildGameDeck(fuwamocoMap), lib.buildGameDeck(lamyMap)],
        seed: 88,
        firstPlayer: 0,
        names: ['P0', 'P1'],
        registry: reg,
        cardLibrary: lib,
        stepPauses: false,
      });
      base.start();
      const reachedNS = advanceTo(base, (eng) => eng.state.turn >= 2 && isNonShortcutMain(eng, 0) && eng.state.pending.options.length >= 4);
      assert(reachedNS, '非ショートカット main（4候補以上）に到達しなかった');

      const timings = [];
      for (const diff of ['easy', 'normal', 'hard', 'master']) {
        const aiA = createAIForDifficulty(0, diff, { seed: 999, maxTimeMs: diff === 'easy' ? 0 : 1500 });
        const aiB = createAIForDifficulty(0, diff, { seed: 999, maxTimeMs: diff === 'easy' ? 0 : 1500 });
        const t0 = performance.now();
        const pickA = aiA.choose(base);
        const elapsed = performance.now() - t0;
        const pickB = aiB.choose(base);
        assert(base.state.pending.options.some((o) => o.id === pickA), `${diff} が非合法手を返した: ${pickA}`);
        assertEq(pickA, pickB, `${diff} が同一シードで再現しなかった (${pickA} vs ${pickB})`);
        timings.push(`${diff}:${pickA}(${elapsed.toFixed(0)}ms)`);
      }

      // Easy のノイズ多様性確認（複数シードで少なくとも合法・エラーゼロ）
      const easyPicks = new Set();
      for (let s = 1; s <= 15; s++) {
        const ai = createAIForDifficulty(0, 'easy', { seed: s * 1337 });
        const id = ai.choose(base);
        assert(base.state.pending.options.some((o) => o.id === id), `easy seed=${s} が非合法手`);
        easyPicks.add(id);
      }
      assert(easyPicks.size >= 2, `easy に評価ノイズ多様性が無い (picks=${[...easyPicks]})`);

      // Master を短い maxTimeMs=5ms で呼んでも落ちずに合法手を返す（ブラウザ応答性セーフティ）
      const fastMaster = createAIForDifficulty(0, 'master', { seed: 777, maxTimeMs: 5 });
      const fastPick = fastMaster.choose(base);
      assert(base.state.pending.options.some((o) => o.id === fastPick), `短時間制限 master が非合法手: ${fastPick}`);

      log(`opts=${base.state.pending.options.length} ${timings.join(', ')} | easyVar=${easyPicks.size}`);
    });

    // ------------------------------------------------------------------
    // 8. 4難易度それぞれの短距離実戦スモークテスト（クラッシュゼロ・全手合法）
    // ------------------------------------------------------------------
    await testAsync('実戦スモーク: Easy / Normal / Hard / Master すべてが複数ターン進行でクラッシュゼロ・全手合法', async (log) => {
      const counts = [];
      for (const diff of ['easy', 'normal', 'hard', 'master']) {
        const e = new Engine({
          decks: [lib.buildGameDeck(fuwamocoMap), lib.buildGameDeck(lamyMap)],
          seed: 303,
          firstPlayer: 0,
          names: [diff, 'H'],
          registry: reg,
          cardLibrary: lib,
          stepPauses: false,
        });
        e.start();
        const ai0 = createAIForDifficulty(0, diff, { seed: 1234 });
        const ai1 = new HeuristicAI(1);
        let steps = 0;
        let p0Moves = 0;
        while (e.state.phase !== 'ended' && e.state.turn <= 4 && steps < 400) {
          const pd = e.state.pending;
          if (!pd) break;
          const id = pd.player == null ? pd.options[0].id : (pd.player === 0 ? ai0.choose(e) : ai1.choose(e));
          assert(id != null && pd.options.some((o) => o.id === id), `${diff} 非合法手: ${id} (${pd.type})`);
          if (pd.player === 0) p0Moves++;
          e.apply(id);
          steps++;
        }
        assert(p0Moves > 0, `${diff} が一度も行動しなかった`);
        counts.push(`${diff}:${p0Moves}手`);
      }
      log(counts.join(', '));
    });
  } finally {
    Math.random = origRandom;
  }

  const failed = results.filter((r) => !r.ok);
  return { results, failed };
}
