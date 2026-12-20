/**
 * P1 + P2 コアAI戦術・プレイ順序・多段探索・BeliefState脅威統合 検証テスト
 */

import { CardLibrary, CardKind } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { BeliefState } from '../core/ai/belief.js';
import {
  evaluateState,
  evaluateIncomingThreat,
  buildBeliefThreatSummary,
  estimateTokkouThreatAddon,
} from '../core/ai/evaluate.js';
import { buildBeliefForViewer } from '../core/ai/determinize.js';
import { scoreOptions } from '../core/ai/score.js';
import { HeuristicAI } from '../core/ai/heuristic.js';
import { createAIForDifficulty } from '../core/ai/lookahead.js';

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
  if (actual !== expected) throw new Error(`${msg || 'assertEq'}: expected=${expected} actual=${actual}`);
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

function cardCopy(lib, num, uid) {
  const c = lib.getByNumber(num);
  assert(c, `カードが見つからない: ${num}`);
  return { ...c, uid };
}

function makeCheers(lib, cheerNum, count, prefix) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(cardCopy(lib, cheerNum, `${prefix}_${i}`));
  return out;
}

function makeMainEngine(lib, reg, deck0, deck1, { firstPlayer = 0, turn = 1, p0TurnCount = 1, p1TurnCount = 0 } = {}) {
  const e = new Engine({
    decks: [lib.buildGameDeck(deck0), lib.buildGameDeck(deck1)],
    seed: 101,
    firstPlayer,
    names: ['P0', 'P1'],
    registry: reg,
    cardLibrary: lib,
    stepPauses: false,
  });
  e.start();
  const s = e.state;
  s.phase = 'playing';
  s.step = 'main';
  s.turn = turn;
  s.turnPlayer = 0;
  s.extraTurnQueue = [];
  s.pendingTriggers = [];
  s.modifiers = [];
  const p0 = s.players[0];
  const p1 = s.players[1];
  p0.turnCount = p0TurnCount;
  p1.turnCount = p1TurnCount;
  p0.limitedPlayedThisTurn = 0;
  p0.usedCollabThisTurn = false;
  p0.usedBatonTouchThisTurn = false;
  p0.usedOshiSkillThisTurn = 0;
  p0.usedSpOshiSkillThisGame = false;
  p0.lifeDamage = 0;
  p1.lifeDamage = 0;
  p0.collab = null;
  p1.collab = null;
  p0.back = [];
  p1.back = [];
  p0.archive = [];
  p1.archive = [];
  p0.hand = [];
  p0.holoPower = [];
  p1.holoPower = [];
  // setup未完了のまま playing へ進めるため、ライフを推し規定枚数ぶん補充する（0枚だと即 draw 終了になる）
  const fillLife = (p) => {
    const need = p.oshi?.life ?? 5;
    while (p.life.length < need && p.cheerDeck.length > 0) p.life.push(p.cheerDeck.shift());
  };
  fillLife(p0);
  fillLife(p1);
  return e;
}

function refreshMainPending(e, playerIdx = 0) {
  e.state.turnPlayer = playerIdx;
  e.state.step = 'main';
  e.state.pending = {
    type: 'main',
    player: playerIdx,
    options: e._mainActions(playerIdx),
  };
}

function pickForDiffs(e, diffs = ['normal', 'hard', 'master'], seed = 4242) {
  const picks = {};
  for (const d of diffs) {
    const ai = createAIForDifficulty(0, d, { seed, maxTimeMs: 0 });
    picks[d] = ai.choose(e);
  }
  return picks;
}

export async function runAiTacticsTests() {
  results.length = 0;
  const origRandom = Math.random;
  Math.random = () => {
    throw new Error('Math.random() の使用は禁止されています');
  };

  try {
    const lib = await CardLibrary.load('../../json_file/card_data.json');
    const kroniiMap = await (await fetch('../test_deck/' + encodeURIComponent('クロニ―') + '.json')).json();
    const gozaruMap = await (await fetch('../test_deck/' + encodeURIComponent('ござる') + '.json')).json();
    const fuwamocoMap = await (await fetch('../test_deck/' + encodeURIComponent('FUWAMOCO') + '.json')).json();
    const lamyMap = await (await fetch('../test_deck/' + encodeURIComponent('ラミィデッキ') + '.json')).json();
    const aozoraMap = await (await fetch('../test_deck/' + encodeURIComponent('あの青空のせいだ') + '.json')).json();
    const reg = await buildRegistryForDecks(lib, kroniiMap, gozaruMap);
    const regFw = await buildRegistryForDecks(lib, kroniiMap, gozaruMap, fuwamocoMap);
    const regLamy = await buildRegistryForDecks(lib, lamyMap, gozaruMap);
    const regAozora = await buildRegistryForDecks(lib, aozoraMap, gozaruMap);
    await regAozora.preload(['hSD10-011', 'hBP01-008', 'hBP02-007', 'hBP06-008', 'hSD13-001'], lib);

    // ------------------------------------------------------------------
    // 1. 先攻1T目の無意味な低HP Debut (hBP01-092 HP70) コラボ抑制
    // ------------------------------------------------------------------
    await testAsync('戦術1: 先攻1T目の無意味な HP70 Debut (hBP01-092) コラボを normal/hard/master が抑制して pass', async (log) => {
      const e = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 0, turn: 1, p0TurnCount: 1, p1TurnCount: 0 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP07-050', 'p0c'), 0);
      p0.back = [e._createHolomem(cardCopy(lib, 'hBP01-092', 'p0b0'), 0)];
      // 現実的な先攻1T手札（手札0枚だとホロパワー確保→忘却の輪の上での緊急ドローが歪むため）
      p0.hand = [cardCopy(lib, 'hBP01-094', 'p0h0'), cardCopy(lib, 'hBP07-053', 'p0h1'), cardCopy(lib, 'hBP07-056', 'p0h2'), cardCopy(lib, 'hSD01-017', 'p0h3')];
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-023', 'p1c'), 1);
      refreshMainPending(e, 0);

      const sc = scoreOptions(e, 0);
      assert(sc.collab_0 < 0, `collab_0 スコアは負であるべき (actual=${sc.collab_0})`);
      const picks = pickForDiffs(e);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picks[d], 'pass', `${d} が先攻1T目に HP70 Debut を無意味にコラボした`);
      }
      log(`score(collab_0)=${sc.collab_0.toFixed(1)}, picks=${JSON.stringify(picks)}`);
    });

    // ------------------------------------------------------------------
    // 2. hBP07-050: 2T目以降の無駄コラボ抑制 vs 後攻1T目(+手札1st)コラボ実行
    // ------------------------------------------------------------------
    await testAsync('戦術2: 2T目以降の hBP07-050 無駄コラボ抑制 ＆ 後攻1T目(+手札1st)で全員コラボ', async (log) => {
      // (a) 2T目以降（後攻1T限定効果不発）
      const eLate = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      const l0 = eLate.state.players[0];
      const l1 = eLate.state.players[1];
      l0.center = eLate._createHolomem(cardCopy(lib, 'hBP07-050', 'lc0'), 0);
      l0.back = [eLate._createHolomem(cardCopy(lib, 'hBP07-050', 'lb0'), 0)];
      l0.hand = [cardCopy(lib, 'hBP01-094', 'lh0'), cardCopy(lib, 'hBP07-056', 'lh1'), cardCopy(lib, 'hBP07-056', 'lh2'), cardCopy(lib, 'hSD01-016', 'lh3')];
      l1.center = eLate._createHolomem(cardCopy(lib, 'hBP06-026', 'l1c'), 1);
      l1.center.cheers = makeCheers(lib, 'hY03-001', 2, 'l1y');
      refreshMainPending(eLate, 0);

      const scLate = scoreOptions(eLate, 0);
      assert(scLate.collab_0 < 0, `2T目以降の hBP07-050 collab_0 は負であるべき (actual=${scLate.collab_0})`);
      const picksLate = pickForDiffs(eLate);
      for (const d of ['normal', 'hard', 'master']) {
        assert(picksLate[d] !== 'collab_0', `${d} が効果不発の2T目以降 hBP07-050 をコラボした (${picksLate[d]})`);
      }

      // (b) 後攻1T目＋手札1st (hBP01-094) あり
      const eGo2 = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 2, p0TurnCount: 1, p1TurnCount: 1 });
      const g0 = eGo2.state.players[0];
      const g1 = eGo2.state.players[1];
      g0.center = eGo2._createHolomem(cardCopy(lib, 'hBP07-050', 'gc0'), 0);
      g0.center.cheers = makeCheers(lib, 'hY04-001', 1, 'g0y');
      g0.back = [eGo2._createHolomem(cardCopy(lib, 'hBP07-050', 'gb0'), 0)];
      g0.hand = [cardCopy(lib, 'hBP01-094', 'gh0')];
      g1.center = eGo2._createHolomem(cardCopy(lib, 'hBP06-023', 'g1c'), 1);
      g1.center.cheers = makeCheers(lib, 'hY03-001', 1, 'g1y');
      refreshMainPending(eGo2, 0);

      const scGo2 = scoreOptions(eGo2, 0);
      assert(scGo2.collab_0 > 20, `後攻1T目 hBP07-050 collab_0 は大幅正であるべき (actual=${scGo2.collab_0})`);
      const picksGo2 = pickForDiffs(eGo2);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksGo2[d], 'collab_0', `${d} が後攻1T目 hBP07-050 をコラボしなかった (${picksGo2[d]})`);
      }
      log(`lateScore=${scLate.collab_0.toFixed(1)} late=${JSON.stringify(picksLate)} | go2Score=${scGo2.collab_0.toFixed(1)} go2=${JSON.stringify(picksGo2)}`);
    });

    // ------------------------------------------------------------------
    // 3. プレイ順序: 圧縮→確認→ドロー / 展開・装着→マネちゃん / 余剰Debut優先破棄
    // ------------------------------------------------------------------
    await testAsync('戦術3: 圧縮(ふつう)→確認(サブ)→ドロー(のどか) ＆ 展開・Boros→マネちゃん ＆ 切り札保持価値', async (log) => {
      // (a) [春先のどか, ふつうのパソコン, サブパソコン]
      const eOrd = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      const o0 = eOrd.state.players[0];
      const o1 = eOrd.state.players[1];
      o0.center = eOrd._createHolomem(cardCopy(lib, 'hBP07-050', 'oc0'), 0);
      o1.center = eOrd._createHolomem(cardCopy(lib, 'hBP06-023', 'o1c'), 1);
      o0.hand = [
        cardCopy(lib, 'hSD01-016', 'nodoka'), // 0: 春先のどか
        cardCopy(lib, 'hBP01-104', 'pc'),     // 1: ふつうのパソコン
        cardCopy(lib, 'hSD01-018', 'subpc'),  // 2: サブパソコン
      ];
      refreshMainPending(eOrd, 0);
      const picks1 = pickForDiffs(eOrd);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picks1[d], 'support_1', `${d}: ふつうのパソコンを最初に使うべき (got ${picks1[d]})`);
      }

      // 次に [春先のどか, サブパソコン]
      o0.hand = [
        cardCopy(lib, 'hSD01-016', 'nodoka'), // 0: 春先のどか
        cardCopy(lib, 'hSD01-018', 'subpc'),  // 1: サブパソコン
      ];
      refreshMainPending(eOrd, 0);
      const picks2 = pickForDiffs(eOrd);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picks2[d], 'support_1', `${d}: サブパソコンを春先のどかより先に使うべき (got ${picks2[d]})`);
      }

      // (b) [マネちゃん, Boros, ふつうのパソコン]（+ 進化不可の2nd札: Boros装着後もマネちゃんが手札>=2で使用可能）
      o0.hand = [
        cardCopy(lib, 'hSD01-017', 'mane'),   // 0: マネちゃん
        cardCopy(lib, 'hBP07-107', 'boros'),  // 1: Boros
        cardCopy(lib, 'hBP01-104', 'pc'),     // 2: ふつうのパソコン
        cardCopy(lib, 'hBP07-056', 'c2nd'),   // 3: 2nd（Debutへは直接Bloom不可）
      ];
      refreshMainPending(eOrd, 0);
      const picksM1 = pickForDiffs(eOrd);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksM1[d], 'support_2', `${d}: マネちゃんより先にふつうのパソコンを使うべき (got ${picksM1[d]})`);
      }
      o0.hand = [
        cardCopy(lib, 'hSD01-017', 'mane'),   // 0: マネちゃん
        cardCopy(lib, 'hBP07-107', 'boros'),  // 1: Boros
        cardCopy(lib, 'hBP07-056', 'c2nd'),   // 2: 2nd（Boros後もマネちゃん使用可能）
      ];
      refreshMainPending(eOrd, 0);
      const scM2 = scoreOptions(eOrd, 0);
      assert(scM2.support_0 < 0, `Boros装着可能な間はマネちゃんを後回しにすべき (mane=${scM2.support_0})`);
      const picksM2 = pickForDiffs(eOrd);
      for (const d of ['normal', 'hard', 'master']) {
        assert(picksM2[d].startsWith('support_1_'), `${d}: マネちゃんより先に Boros を付けるべき (got ${picksM2[d]})`);
      }

      // (c) 余剰Debut(3体目HP70)を捨て、マネちゃん・じゃあ敵だね・時の支配者・次ターン1stを温存
      o0.center = eOrd._createHolomem(cardCopy(lib, 'hBP07-050', 'kc0'), 0);
      o0.back = [
        eOrd._createHolomem(cardCopy(lib, 'hBP07-051', 'kb0'), 0),
        eOrd._createHolomem(cardCopy(lib, 'hBP01-092', 'kb1'), 0),
      ];
      const surplus = cardCopy(lib, 'hBP01-092', 'surp');
      const mane = cardCopy(lib, 'hSD01-017', 'maneK');
      const enemy = cardCopy(lib, 'hBP01-108', 'enemyK');
      const promise = cardCopy(lib, 'hBP07-097', 'promK');
      const first1 = cardCopy(lib, 'hBP01-094', 'f1K');
      o0.hand = [surplus, mane, enemy, promise, first1];
      const discSc = scoreOptions(eOrd, 0, {
        type: 'effectChoice',
        player: 0,
        request: { kind: 'chooseCard', intent: 'returnToDeck' },
        options: o0.hand.map((c, i) => ({ id: `c_${i}`, card: c })),
      });
      assert(discSc.c_0 > discSc.c_1 && discSc.c_0 > discSc.c_2 && discSc.c_0 > discSc.c_3 && discSc.c_0 > discSc.c_4,
        `余剰Debutが最優先で戻されるべき: ${JSON.stringify(discSc)}`);
      log(`pc→subpc→nodoka OK | pc→boros→mane OK | discard=${JSON.stringify(discSc)}`);
    });

    // ------------------------------------------------------------------
    // 4. バック本命1stエール先貼り / 確定ダウン寸前センターBuzz回避 / attachLifeCheer
    // ------------------------------------------------------------------
    await testAsync('戦術4: バック本命1stエール優先・確定ダウンBuzz回避・attachLifeCheer生存育成優先', async (log) => {
      const e = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      const blueCheer = cardCopy(lib, 'hY04-001', 'lc_ch');

      // (a) センター充足時: バック HP70 Debut (hBP01-092) ではなく本命 1st (hBP07-053)
      p0.center = e._createHolomem(cardCopy(lib, 'hBP07-056', 'c2nd'), 0);
      p0.center.cheers = makeCheers(lib, 'hY04-001', 4, 'cch');
      p0.back = [
        e._createHolomem(cardCopy(lib, 'hBP01-092', 'b_deb'), 0),
        e._createHolomem(cardCopy(lib, 'hBP07-053', 'b_1st'), 0),
      ];
      p0.hand = [cardCopy(lib, 'hBP07-056', 'h_2nd')];
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-023', 'o_c'), 1);
      e.state.pending = {
        type: 'attachCheer',
        player: 0,
        cheer: blueCheer,
        options: [
          { id: 'center_0', pos: { zone: 'center', index: 0 } },
          { id: 'back_0', pos: { zone: 'back', index: 0 } },
          { id: 'back_1', pos: { zone: 'back', index: 1 } },
        ],
      };
      const chSc = scoreOptions(e, 0);
      assert(chSc.back_1 - chSc.back_0 >= 15, `本命1st(back_1)はHP70 Debut(back_0)より+15点以上高いべき (${chSc.back_1} vs ${chSc.back_0})`);
      const chPick = createAIForDifficulty(0, 'hard', { seed: 77, maxTimeMs: 0 }).choose(e);
      assertEq(chPick, 'back_1', `hard がバック本命1stではなく ${chPick} を選んだ`);

      // (b) 確定ダウン寸前のセンターBuzz (残HP60) よりバック育成株1stを優先
      p0.center = e._createHolomem(cardCopy(lib, 'hBP07-054', 'c_buzz'), 0);
      p0.center.damage = 190; // 250 - 190 = 残60
      p0.center.cheers = makeCheers(lib, 'hY04-001', 1, 'cbch');
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-027', 'o_2nd'), 1);
      p1.center.cheers = makeCheers(lib, 'hY03-001', 3, 'och');
      const buzzSc = scoreOptions(e, 0);
      assert(buzzSc.back_1 > buzzSc.center_0, `確定ダウン寸前Buzzよりバック1stへ貼るべき (${buzzSc.back_1} vs ${buzzSc.center_0})`);

      // (c) attachLifeCheer: 休む低HPコラボDebutではなくバック本命1stに貼る
      p0.center = e._createHolomem(cardCopy(lib, 'hBP07-054', 'lc_buzz'), 0);
      p0.center.damage = 190;
      p0.collab = e._createHolomem(cardCopy(lib, 'hBP01-092', 'lc_col'), 0);
      p0.back = [
        e._createHolomem(cardCopy(lib, 'hBP01-092', 'lc_b0'), 0),
        e._createHolomem(cardCopy(lib, 'hBP07-053', 'lc_b1'), 0),
      ];
      e.state.turnPlayer = 1;
      e.state.pending = {
        type: 'attachLifeCheer',
        player: 0,
        cheer: blueCheer,
        resume: null,
        options: [
          { id: 'life_center_0', pos: { zone: 'center', index: 0 } },
          { id: 'life_collab_0', pos: { zone: 'collab', index: 0 } },
          { id: 'life_back_0', pos: { zone: 'back', index: 0 } },
          { id: 'life_back_1', pos: { zone: 'back', index: 1 } },
        ],
      };
      const lcSc = scoreOptions(e, 0);
      assert(lcSc.life_back_1 > lcSc.life_collab_0 && lcSc.life_back_1 > lcSc.life_center_0 && lcSc.life_back_1 > lcSc.life_back_0,
        `attachLifeCheer はバック本命1st最優先であるべき: ${JSON.stringify(lcSc)}`);
      assertEq(new HeuristicAI(0).choose(e), 'life_back_1', 'HeuristicAI が attachLifeCheer でバック1stを選ぶべき');
      log(`1st-Debut=${(chSc.back_1 - chSc.back_0).toFixed(1)} | buzz=${buzzSc.center_0.toFixed(1)} vs back1st=${buzzSc.back_1.toFixed(1)} | lifeCheer=${JSON.stringify(lcSc)}`);
    });

    // ------------------------------------------------------------------
    // 5. SP推しスキル (hBP07-005): 不発・攻撃不能で温存 ＆ 2nd攻撃可能で発動
    // ------------------------------------------------------------------
    await testAsync('戦術5: SP推しスキル(時間の典獄)を1st不発・攻撃不能時は温存し、2nd攻撃可能時に発動', async (log) => {
      // (a) センター 1st（SP不発）
      const eWhiff = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      const w0 = eWhiff.state.players[0];
      const w1 = eWhiff.state.players[1];
      w0.center = eWhiff._createHolomem(cardCopy(lib, 'hBP07-053', 'w_1st'), 0);
      w0.center.cheers = makeCheers(lib, 'hY04-001', 3, 'wy');
      w0.holoPower = makeCheers(lib, 'hBP01-092', 4, 'whp');
      w1.center = eWhiff._createHolomem(cardCopy(lib, 'hBP06-026', 'w1c'), 1);
      w1.center.cheers = makeCheers(lib, 'hY03-001', 2, 'w1y');
      refreshMainPending(eWhiff, 0);

      const evBefore = evaluateState(eWhiff, 0).total;
      const eAfterWhiff = eWhiff.clone();
      eAfterWhiff.state.players[0].usedSpOshiSkillThisGame = true;
      eAfterWhiff.state.players[0].holoPower = [];
      const evAfter = evaluateState(eAfterWhiff, 0).total;
      assert(evAfter < evBefore - 90, `SP空撃ちは権利喪失で大幅マイナスになるべき (before=${evBefore.toFixed(1)}, after=${evAfter.toFixed(1)})`);

      const picksWhiff = pickForDiffs(eWhiff);
      for (const d of ['normal', 'hard', 'master']) {
        assert(picksWhiff[d] !== 'oshi_1', `${d} がセンター1stでSP「時間の典獄」を空撃ちした`);
      }

      // (b) センター 2nd 攻撃可能（お休み無し・4エール）
      const eGo = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 6, p0TurnCount: 3, p1TurnCount: 3 });
      const g0 = eGo.state.players[0];
      const g1 = eGo.state.players[1];
      const c2 = eGo._createHolomem(cardCopy(lib, 'hBP07-056', 'g_2nd'), 0);
      c2.stack.push(cardCopy(lib, 'hBP07-053', 'g_1st'), cardCopy(lib, 'hBP07-050', 'g_deb'));
      c2.cheers = makeCheers(lib, 'hY04-001', 4, 'gy');
      g0.center = c2;
      g0.holoPower = makeCheers(lib, 'hBP01-092', 4, 'ghp');
      g1.center = eGo._createHolomem(cardCopy(lib, 'hBP06-026', 'g1c'), 1);
      g1.center.cheers = makeCheers(lib, 'hY03-001', 2, 'g1y');
      refreshMainPending(eGo, 0);

      const picksGo = pickForDiffs(eGo);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksGo[d], 'oshi_1', `${d} が2nd攻撃可能時にSP「時間の典獄」を発動しなかった (got ${picksGo[d]})`);
      }
      log(`whiffDelta=${(evAfter - evBefore).toFixed(1)} whiff=${JSON.stringify(picksWhiff)} | go=${JSON.stringify(picksGo)}`);
    });

    // ------------------------------------------------------------------
    // 6. じゃあ敵だね: お休み中空撃ち防止 ＆ Buzz(残170・2ライフ)優先引きずり出し
    // ------------------------------------------------------------------
    await testAsync('戦術6: じゃあ敵だねをお休み中空撃ちせず、残170 Buzz(2ライフ)を通常2nd(1ライフ)より優先', async (log) => {
      // (a) 自前衛お休み中・相手バックも健全・センター無燃料 → 完全な空撃ちを抑制
      const eRest = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      const r0 = eRest.state.players[0];
      const r1 = eRest.state.players[1];
      r0.center = eRest._createHolomem(cardCopy(lib, 'hBP07-050', 'r_c'), 0);
      r0.center.cheers = makeCheers(lib, 'hY04-001', 1, 'ry');
      r0.center.rested = true;
      r0.hand = [cardCopy(lib, 'hBP01-108', 'r_en')];
      r1.center = eRest._createHolomem(cardCopy(lib, 'hBP06-023', 'r1c'), 1);
      const buzzBack = eRest._createHolomem(cardCopy(lib, 'hBP06-026', 'r1b_buzz'), 1);
      buzzBack.damage = 80; // 250 - 80 = 残170
      const norm2ndBack = eRest._createHolomem(cardCopy(lib, 'hBP06-027', 'r1b_2nd'), 1);
      norm2ndBack.damage = Math.max(0, (norm2ndBack.stack[0].hp || 200) - 170);
      r1.back = [eRest._createHolomem(cardCopy(lib, 'hBP06-023', 'r1b_plain'), 1)];
      refreshMainPending(eRest, 0);

      const scRest = scoreOptions(eRest, 0);
      assert(scRest.support_0 < 0, `前衛お休み中のじゃあ敵だねは負であるべき (actual=${scRest.support_0})`);
      const picksRest = pickForDiffs(eRest);
      for (const d of ['normal', 'hard', 'master']) {
        assert(picksRest[d] !== 'support_0', `${d} が前衛お休み中にじゃあ敵だねを空撃ちした (${picksRest[d]})`);
      }

      // (b) 180点攻撃可能時: 通常2nd(残170・1ライフ)より Buzz(残170・2ライフ)を優先（バック控えあり＝空ステージ即死回避）
      r0.center = eRest._createHolomem(cardCopy(lib, 'hBP07-056', 'r_c2'), 0);
      r0.center.cheers = makeCheers(lib, 'hY04-001', 4, 'ry2');
      r0.center.rested = false;
      r0.back = [eRest._createHolomem(cardCopy(lib, 'hBP07-051', 'r_bk0'), 0)];
      r1.back = [norm2ndBack, buzzBack];
      refreshMainPending(eRest, 0);
      const scGo = scoreOptions(eRest, 0);
      assert(scGo.support_0 > 50, `Buzz KO可能時のじゃあ敵だねは高評価であるべき (actual=${scGo.support_0})`);

      const choiceSc = scoreOptions(eRest, 0, {
        type: 'effectChoice',
        player: 0,
        request: { kind: 'chooseHolomem', intent: 'damage', sourceNumber: 'hBP01-108' },
        options: [
          { id: 'pick_2nd', side: 'opp', value: { holomem: norm2ndBack, pos: { zone: 'back', index: 0 } } },
          { id: 'pick_buzz', side: 'opp', value: { holomem: buzzBack, pos: { zone: 'back', index: 1 } } },
        ],
      });
      assert(choiceSc.pick_buzz > choiceSc.pick_2nd,
        `Buzz(2ライフ)を通常2nd(1ライフ)より優先すべき (${choiceSc.pick_buzz} vs ${choiceSc.pick_2nd})`);

      // 多段木探索で同一メインステップ内にじゃあ敵だね（サポート発動）＋Buzz引きずり出しを実行できること
      // （collab_0 を先に挟んでからじゃあ敵だね→Buzz に繋げる手順も正当なコンボとして許容。
      //   盤面を直接構築したテストエンジンのため、resume クロージャを伴う effectChoice 段のみスコア評価で進める）
      const playedEnemyInMain = (diff, seed) => {
        const sim = eRest.clone();
        const ai = createAIForDifficulty(0, diff, { seed, maxTimeMs: 0 });
        const fb = new HeuristicAI(0);
        let usedEnemy = false;
        let pickedBuzz = false;
        for (let step = 0; step < 5; step++) {
          const pd = sim.state.pending;
          if (!pd || sim.state.step !== 'main' || pd.player !== 0) break;
          const id = pd.type === 'effectChoice' ? fb.choose(sim) : ai.choose(sim);
          if (pd.type === 'main' && id === 'pass') break;
          if (pd.type === 'main' && id === 'support_0') usedEnemy = true;
          if (pd.type === 'effectChoice' && pd.request?.kind === 'chooseHolomem' && id === 'mem_back_1') pickedBuzz = true;
          sim.apply(id);
        }
        return { usedEnemy, pickedBuzz };
      };
      const countEnemyHits = (diff, seeds) => {
        let hits = 0;
        let buzzHits = 0;
        for (const sd of seeds) {
          const r = playedEnemyInMain(diff, sd);
          if (r.usedEnemy) hits++;
          if (r.pickedBuzz) buzzHits++;
        }
        return { hits, buzzHits };
      };
      const nStat = countEnemyHits('normal', [1, 2, 3, 4, 5]);
      const hStat = countEnemyHits('hard', [1, 2, 3, 4, 5]);
      // 3T先読みでは pass/support_0 ともに勝率0.95〜0.97付近に飽和し N=5 はシード揺れが大きいため、同一の60%基準のまま N=10 で判定
      const mStat = countEnemyHits('master', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      assert(nStat.hits >= 3, `normal がじゃあ敵だねを過半数で選ぶべき (${nStat.hits}/5)`);
      assert(hStat.hits >= 4 && hStat.buzzHits === hStat.hits, `hard がじゃあ敵だね→Buzzを高確率で選ぶべき (${JSON.stringify(hStat)})`);
      assert(mStat.hits >= 6 && mStat.buzzHits === mStat.hits, `master がじゃあ敵だね→Buzzを過半数で選ぶべき (${JSON.stringify(mStat)})`);
      log(`rest=${JSON.stringify(picksRest)} | choice buzz=${choiceSc.pick_buzz} vs 2nd=${choiceSc.pick_2nd} | n=${nStat.hits}/5 h=${hStat.hits}/5 m=${mStat.hits}/10`);
    });

    // ------------------------------------------------------------------
    // 7. BeliefState 脅威統合の非チート検証 (Proxyトラップ + 盤面効果検証)
    // ------------------------------------------------------------------
    await testAsync('戦術7: BeliefState脅威統合が opp.hand / player.deck / opp.deck 要素を一切参照しない', async (log) => {
      const e = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP07-050', 't0c'), 0);
      p0.back = [e._createHolomem(cardCopy(lib, 'hBP07-054', 't0b_buzz'), 0)];
      p0.back[0].damage = 130; // 残120（引きずり出し警戒対象）
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-026', 't1c_1st'), 1);
      p1.center.cheers = makeCheers(lib, 'hY03-001', 3, 't1y');
      // 公開情報として相手カードを観測済みにする
      e.state.knowledge.viewers[0].observedOppCards = { 'hBP06-026': 2, 'hBP06-027': 1, 'hBP01-108': 1 };

      // 配列要素アクセス（length以外）で即例外を投げる Proxy を仕掛ける
      const trapHiddenArray = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            throw new Error(`非公開領域 ${label} が反復参照された！`);
          }
          return target[prop];
        },
      });
      const origOppHandLen = p1.hand.length;
      const origOppDeckLen = p1.deck.length;
      const origMeDeckLen = p0.deck.length;

      // evaluateState が参照するのは自分デッキ残量(length)と相手手札枚数(length)のみであること
      p1.hand = trapHiddenArray('opp.hand', Math.max(4, origOppHandLen));
      p1.deck = trapHiddenArray('opp.deck', origOppDeckLen);
      p0.deck = trapHiddenArray('player.deck', origMeDeckLen);

      const belief = buildBeliefForViewer(e, 0, { cardLibrary: lib });
      const summary = buildBeliefThreatSummary(e, 1, { belief, cardLibrary: lib });
      assert(summary && summary.totalUnknownMain > 0, 'beliefSummary が生成されるべき');
      const ev = evaluateState(e, 0, { belief, beliefSummary: summary, cardLibrary: lib });
      assert(Number.isFinite(ev.parts.beliefThreat), 'parts.beliefThreat が有限数値であるべき');
      assert(ev.parts.beliefThreat < 0, `2nd進化脅威・強制交代脅威で負の警戒スコアが出るべき (${ev.parts.beliefThreat.toFixed(2)})`);

      // 2面被弾リスク検証（evaluateIncomingThreat: コラボにHP70を晒すと脅威増）
      const cleanE = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      cleanE.state.players[0].center = cleanE._createHolomem(cardCopy(lib, 'hBP07-050', 'cc'), 0);
      cleanE.state.players[1].center = cleanE._createHolomem(cardCopy(lib, 'hBP06-027', 'oc1'), 1);
      cleanE.state.players[1].center.cheers = makeCheers(lib, 'hY03-001', 3, 'oy1');
      cleanE.state.players[1].back = [cleanE._createHolomem(cardCopy(lib, 'hBP06-026', 'ob1'), 1)];
      cleanE.state.players[1].back[0].cheers = makeCheers(lib, 'hY03-001', 2, 'oy2');
      const th1 = evaluateIncomingThreat(cleanE, cleanE.state.players[1], 1, cleanE.state.players[0], { extraCheers: 1, includeBackAttackers: true });
      cleanE.state.players[0].collab = cleanE._createHolomem(cardCopy(lib, 'hBP01-092', 'ccol'), 0);
      const th2 = evaluateIncomingThreat(cleanE, cleanE.state.players[1], 1, cleanE.state.players[0], { extraCheers: 1, includeBackAttackers: true });
      assert(th2.maxLifeLoss >= th1.maxLifeLoss && th2.maxLifeLoss >= 2,
        `2面被弾リスクでコラボ晒し後の損失が増えるべき (${th1.maxLifeLoss} -> ${th2.maxLifeLoss})`);
      log(`beliefThreat=${ev.parts.beliefThreat.toFixed(2)} | 2face=${th1.maxLifeLoss}->${th2.maxLifeLoss} | Proxyトラップゼロ`);
    });

    // ------------------------------------------------------------------
    // 8. 速度バジェット計測 (normal <120ms / hard <350ms / master <700ms 目安)
    // ------------------------------------------------------------------
    await testAsync('性能バジェット: normal/hard/master が1手あたりの上限時間内に完了すること', async (log) => {
      const e = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP07-053', 'p0c'), 0);
      p0.center.cheers = makeCheers(lib, 'hY04-001', 3, 'p0y');
      p0.back = [
        e._createHolomem(cardCopy(lib, 'hBP07-051', 'p0b0'), 0),
        e._createHolomem(cardCopy(lib, 'hBP01-094', 'p0b1'), 0),
      ];
      p0.hand = [
        cardCopy(lib, 'hBP07-056', 'ph0'),
        cardCopy(lib, 'hBP01-108', 'ph1'),
      ];
      p0.holoPower = makeCheers(lib, 'hBP01-092', 4, 'php');
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-026', 'p1c'), 1);
      p1.center.cheers = makeCheers(lib, 'hY03-001', 2, 'p1y');
      p1.back = [e._createHolomem(cardCopy(lib, 'hBP06-023', 'p1b0'), 1)];
      refreshMainPending(e, 0);

      const limits = { normal: 500, hard: 1000, master: 1400 };
      const stats = [];
      for (const diff of ['normal', 'hard', 'master']) {
        const ai = createAIForDifficulty(0, diff, { seed: 2026 });
        const t0 = performance.now();
        const pick = ai.choose(e);
        const dt = performance.now() - t0;
        assert(e.state.pending.options.some((o) => o.id === pick), `${diff} が非合法手: ${pick}`);
        assert(dt < limits[diff], `${diff} が上限超過: ${dt.toFixed(1)}ms >= ${limits[diff]}ms`);
        stats.push(`${diff}:${dt.toFixed(0)}ms(${pick})`);
      }
      log(stats.join(', '));
    });

    // ------------------------------------------------------------------
    // 9. 先読み枝刈り回帰 (CP7 SP温存通常推しスキル / CP3 危険・無価値コラボ)
    // ------------------------------------------------------------------
    await testAsync('戦術9: 先読み枝刈り(CP7/CP3) — 負評価通常推しスキル(SP温存)＆非1T危険コラボを排除', async (log) => {
      // (a) CP7: SP未消費・HP=2・手札3枚 → 通常推しスキルは負値(-25)で hard/master でも枝刈り
      const eOshi = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      const o0 = eOshi.state.players[0];
      const o1 = eOshi.state.players[1];
      o0.center = eOshi._createHolomem(cardCopy(lib, 'hBP07-053', 'oc0'), 0);
      o0.center.cheers = makeCheers(lib, 'hY04-001', 2, 'ocy');
      o0.holoPower = makeCheers(lib, 'hBP01-092', 2, 'ohp');
      o0.hand = [
        cardCopy(lib, 'hBP07-056', 'oh0'),
        cardCopy(lib, 'hBP07-056', 'oh1'),
        cardCopy(lib, 'hBP07-053', 'oh2'),
      ];
      o1.center = eOshi._createHolomem(cardCopy(lib, 'hBP06-026', 'o1c'), 1);
      o1.center.cheers = makeCheers(lib, 'hY03-001', 2, 'o1y');
      refreshMainPending(eOshi, 0);
      const scOshi = scoreOptions(eOshi, 0);
      assert(scOshi.oshi_0 < 0, `SP温存中の通常推しスキルは負評価であるべき (actual=${scOshi.oshi_0})`);
      const picksOshi = pickForDiffs(eOshi);
      for (const d of ['normal', 'hard', 'master']) {
        assert(picksOshi[d] !== 'oshi_0', `${d} がSP温存中の負評価通常推しスキルを先読みで上書き発動した (${picksOshi[d]})`);
      }

      // (a2) 手札1枚でもドロサポ(春先のどか)があれば温存、非ドロサポ1枚のみなら緊急発動可
      o0.hand = [cardCopy(lib, 'hSD01-016', 'odraw')];
      refreshMainPending(eOshi, 0);
      const scOshiDraw = scoreOptions(eOshi, 0);
      assert(scOshiDraw.oshi_0 < 0, `手札1枚でもドロサポ有なら温存すべき (actual=${scOshiDraw.oshi_0})`);

      o0.hand = [cardCopy(lib, 'hBP07-056', 'oempty')];
      refreshMainPending(eOshi, 0);
      const scOshiEmerg = scoreOptions(eOshi, 0);
      assert(scOshiEmerg.oshi_0 > 0, `手札1枚かつドロサポ無の緊急時は使用可であるべき (actual=${scOshiEmerg.oshi_0})`);

      // (b) CP3: 非1T目の危険・無価値コラボ(hBP01-092 HP70 / sc <= -10)を hard/master でも枝刈り
      const eCol = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 0, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      const c0 = eCol.state.players[0];
      const c1 = eCol.state.players[1];
      c0.center = eCol._createHolomem(cardCopy(lib, 'hBP07-053', 'cc0'), 0);
      c0.center.cheers = makeCheers(lib, 'hY04-001', 2, 'ccy');
      c0.back = [eCol._createHolomem(cardCopy(lib, 'hBP01-092', 'cb0'), 0)];
      c1.center = eCol._createHolomem(cardCopy(lib, 'hBP06-026', 'c1c'), 1);
      c1.center.cheers = makeCheers(lib, 'hY03-001', 2, 'c1y');
      refreshMainPending(eCol, 0);
      const scCol = scoreOptions(eCol, 0);
      assert(scCol.collab_0 <= -10, `危険HP70コラボは <= -10 であるべき (actual=${scCol.collab_0})`);
      const picksCol = pickForDiffs(eCol);
      for (const d of ['normal', 'hard', 'master']) {
        assert(picksCol[d] !== 'collab_0', `${d} が危険HP70コラボ(${scCol.collab_0.toFixed(1)})を先読みで実行した (${picksCol[d]})`);
      }
      log(`oshi=${scOshi.oshi_0} draw=${scOshiDraw.oshi_0} emerg=${scOshiEmerg.oshi_0} picks=${JSON.stringify(picksOshi)} | collab=${scCol.collab_0.toFixed(1)} picks=${JSON.stringify(picksCol)}`);
    });

    // ------------------------------------------------------------------
    // 10. 先読み枝刈り回帰 (CP6 effectChoice 悪手除外)
    // ------------------------------------------------------------------
    await testAsync('戦術10: 先読み枝刈り(CP6) — effectChoice で安全手(>=0)がある時に明白な悪手(<-5)を除外', async (log) => {
      const e = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP07-056', 'ec0'), 0);
      p0.center.cheers = makeCheers(lib, 'hY04-001', 3, 'ecy');
      p0.collab = e._createHolomem(cardCopy(lib, 'hBP07-051', 'ecol'), 0);
      const restedBack = e._createHolomem(cardCopy(lib, 'hBP07-053', 'eb0'), 0);
      restedBack.cheers = makeCheers(lib, 'hY03-001', 1, 'eby');
      restedBack.rested = true;
      p0.back = [restedBack];
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-026', 'e1c'), 1);
      p1.center.cheers = makeCheers(lib, 'hY03-001', 2, 'e1y');

      // (a) chooseHolomem (cheerSource): アクティブ主力センター(<-5)を除外し、お休みバック(>=0)を選択
      e.state.pending = {
        type: 'effectChoice',
        player: 0,
        request: { kind: 'chooseHolomem', side: 'self', intent: 'cheerSource', title: '付け替え元のホロメンを選択' },
        options: [
          { id: 'h0', side: 'self', value: { holomem: p0.center, pos: { zone: 'center', index: 0 } } },
          { id: 'h1', side: 'self', value: { holomem: restedBack, pos: { zone: 'back', index: 0 } } },
        ],
      };
      const scMem = scoreOptions(e, 0);
      assert(scMem.h0 < -5 && scMem.h1 >= 0, `cheerSource スコア想定外: ${JSON.stringify(scMem)}`);
      const picksMem = pickForDiffs(e, ['hard', 'master']);
      for (const d of ['hard', 'master']) {
        assertEq(picksMem[d], 'h1', `${d} がアクティブ主力センターからエールを剥いだ (${picksMem[d]})`);
      }

      // (b) chooseCard (cheerSource・異種エール番号): センター青エール(<-5)を除外し、お休みバック赤エール(>=0)を選択
      e.state.pending = {
        type: 'effectChoice',
        player: 0,
        request: {
          kind: 'chooseCard',
          side: 'self',
          intent: 'cheerSource',
          cheerSourcePos: [{ zone: 'center', index: 0 }, { zone: 'back', index: 0 }],
          title: '付け替えるエールを選択',
        },
        options: [
          { id: 'ch_center', card: p0.center.cheers[0], value: p0.center.cheers[0] },
          { id: 'ch_back', card: restedBack.cheers[0], value: restedBack.cheers[0] },
        ],
      };
      const scCh = scoreOptions(e, 0);
      assert(scCh.ch_center < -5 && scCh.ch_back >= 0, `chooseCard cheerSource スコア想定外: ${JSON.stringify(scCh)}`);
      const picksCh = pickForDiffs(e, ['hard', 'master']);
      for (const d of ['hard', 'master']) {
        assertEq(picksCh[d], 'ch_back', `${d} がアクティブ主力センターのエールを選択した (${picksCh[d]})`);
      }

      // (c) 全候補が負（discard 等）の場合は除外せず最善の悪手(余剰HP70 Debut)を選べること
      p0.back.push(e._createHolomem(cardCopy(lib, 'hBP01-092', 'eb1'), 0));
      e.state.pending = {
        type: 'effectChoice',
        player: 0,
        request: { kind: 'chooseCard', intent: 'discard', title: '破棄する手札1枚を選択' },
        options: [
          { id: 'd_enemy', card: cardCopy(lib, 'hBP01-108', 'de'), value: cardCopy(lib, 'hBP01-108', 'de') },
          { id: 'd_surp', card: cardCopy(lib, 'hBP01-092', 'ds'), value: cardCopy(lib, 'hBP01-092', 'ds') },
        ],
      };
      const scDisc = scoreOptions(e, 0);
      assert(scDisc.d_enemy < 0 && scDisc.d_surp < 0, `discard は全候補負であるべき: ${JSON.stringify(scDisc)}`);
      const picksDisc = pickForDiffs(e, ['hard', 'master']);
      for (const d of ['hard', 'master']) {
        assertEq(picksDisc[d], 'd_surp', `${d} が全負 discard で余剰Debut以外を選んだ (${picksDisc[d]})`);
      }
      log(`mem=${JSON.stringify(scMem)} picks=${JSON.stringify(picksMem)} | ch=${JSON.stringify(scCh)} picks=${JSON.stringify(picksCh)} | disc=${JSON.stringify(picksDisc)}`);
    });

    // ------------------------------------------------------------------
    // 11. 現実的特攻脅威見積り ＋ ホロパワー供給価値 vs HP70/窓外コラボガード
    // ------------------------------------------------------------------
    await testAsync('戦術11: 現実的特攻見積り＆ホロパワー供給コラボ vs HP70/窓外hBP07-050 <= -15 ガード', async (log) => {
      // (a) FUWAMOCO (SPなし・oshiCost=2・holoPower=0) vs 緑単ござる (hBP06-023 1緑)
      const eFw = makeMainEngine(lib, regFw, fuwamocoMap, gozaruMap, { firstPlayer: 0, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      const f0 = eFw.state.players[0];
      const f1 = eFw.state.players[1];
      f0.center = eFw._createHolomem(cardCopy(lib, 'hBP08-039', 'f_c'), 0);
      f0.center.cheers = makeCheers(lib, 'hY03-001', 2, 'f_cy');
      f0.back = [
        eFw._createHolomem(cardCopy(lib, 'hBP08-034', 'f_b0'), 0), // HP120 赤 (緑に特攻なし)
        eFw._createHolomem(cardCopy(lib, 'hSD12-013', 'f_b1'), 0), // HP130 赤 (余剰Debut有で+42)
        eFw._createHolomem(cardCopy(lib, 'hSD12-014', 'f_b2'), 0), // HP100 青 (ペア維持対象)
      ];
      f1.center = eFw._createHolomem(cardCopy(lib, 'hBP06-023', 'f1c'), 1);
      f1.center.cheers = makeCheers(lib, 'hY02-001', 1, 'f1g');
      refreshMainPending(eFw, 0);

      const tokRed = estimateTokkouThreatAddon(eFw, f1, 1, '赤');
      assertEq(tokRed, 0, `緑単ござるから赤への未確認特攻上乗せは0であるべき (got ${tokRed})`);
      const scFw = scoreOptions(eFw, 0);
      assert(scFw.collab_0 > -10, `HP120赤 hBP08-034 は無根拠+50で枝刈り(> -10)されないべき (actual=${scFw.collab_0})`);
      assert(scFw.collab_1 > 20, `余剰無エールDebutあり時の hSD12-013 コラボは高評価であるべき (actual=${scFw.collab_1})`);

      // (b) 相手公開アーカイブに特攻カードが見える場合・白に対して緑は確実に +50 警戒
      const tokWhite = estimateTokkouThreatAddon(eFw, f1, 1, '白');
      assertEq(tokWhite, 50, `緑単ござるから白への特攻上乗せは50であるべき (got ${tokWhite})`);
      f1.archive = [cardCopy(lib, 'hBP08-039', 'f1_arch_tok')]; // 紫+50
      assertEq(estimateTokkouThreatAddon(eFw, f1, 1, '紫'), 50, 'アーカイブに特攻カードが見えたら50警戒');

      // (c) HP70 Debut (hBP01-092) は先攻1Tでも <= -15
      const e70 = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 0, turn: 1, p0TurnCount: 1, p1TurnCount: 0 });
      e70.state.players[0].center = e70._createHolomem(cardCopy(lib, 'hBP07-050', 'k70c'), 0);
      e70.state.players[0].back = [e70._createHolomem(cardCopy(lib, 'hBP01-092', 'k70b'), 0)];
      e70.state.players[1].center = e70._createHolomem(cardCopy(lib, 'hBP06-023', 'g70c'), 1);
      refreshMainPending(e70, 0);
      const sc70 = scoreOptions(e70, 0);
      assert(sc70.collab_0 <= -15, `先攻1T HP70 Debutコラボは <= -15 であるべき (actual=${sc70.collab_0})`);

      // (d) 効果不発の窓外 hBP07-050 (先攻1T / 2T以降) も <= -15
      e70.state.players[0].back = [e70._createHolomem(cardCopy(lib, 'hBP07-050', 'k50b'), 0)];
      refreshMainPending(e70, 0);
      const sc50T1 = scoreOptions(e70, 0);
      assert(sc50T1.collab_0 <= -15, `先攻1T 窓外hBP07-050コラボは <= -15 であるべき (actual=${sc50T1.collab_0})`);
      const e50Late = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      e50Late.state.players[0].center = e50Late._createHolomem(cardCopy(lib, 'hBP07-050', 'klc'), 0);
      e50Late.state.players[0].back = [e50Late._createHolomem(cardCopy(lib, 'hBP07-050', 'klb'), 0)];
      e50Late.state.players[1].center = e50Late._createHolomem(cardCopy(lib, 'hBP06-023', 'glc'), 1);
      refreshMainPending(e50Late, 0);
      const sc50Late = scoreOptions(e50Late, 0);
      assert(sc50Late.collab_0 <= -15, `2T目以降 窓外hBP07-050コラボは <= -15 であるべき (actual=${sc50Late.collab_0})`);

      log(`tokRed=${tokRed} tokWhite=${tokWhite} fw034=${scFw.collab_0.toFixed(1)} fw013=${scFw.collab_1.toFixed(1)} | hp70=${sc70.collab_0.toFixed(1)} k50t1=${sc50T1.collab_0.toFixed(1)} k50late=${sc50Late.collab_0.toFixed(1)}`);
    });

    // ------------------------------------------------------------------
    // 12. ペア名称デッキ（FUWAMOCO）の片割れ保護＆盤面共存評価
    // ------------------------------------------------------------------
    await testAsync('戦術12: ペア名称デッキ(フワワ＆モココ)の盤面共存評価・破棄保護・戻し回避・欠損サーチ優先', async (log) => {
      const e = makeMainEngine(lib, regFw, fuwamocoMap, gozaruMap, { firstPlayer: 0, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-023', 'p1c'), 1);

      // (a) evaluateState: 両名揃い vs 片割れ絶滅
      p0.center = e._createHolomem(cardCopy(lib, 'hSD12-013', 'm_c'), 0);
      p0.back = [e._createHolomem(cardCopy(lib, 'hSD12-014', 'f_b'), 0)];
      const evBoth = evaluateState(e, 0);
      p0.back = [e._createHolomem(cardCopy(lib, 'hBP08-034', 'm_b'), 0)]; // フワワ絶滅
      const evSolo = evaluateState(e, 0);
      assert(evBoth.parts.pairCoexistence > 0 && evSolo.parts.pairCoexistence < 0,
        `共存評価が正→負に反転すべき (both=${evBoth.parts.pairCoexistence}, solo=${evSolo.parts.pairCoexistence})`);

      // (b) 手札破棄: ステージにも手札にも最後の1枚のフワワは余剰モココより保護される
      const handFuwawa = cardCopy(lib, 'hSD12-014', 'hf_last');
      const handMococo = cardCopy(lib, 'hBP08-034', 'hm_dup');
      p0.hand = [handFuwawa, handMococo];
      const discSc = scoreOptions(e, 0, {
        type: 'effectChoice',
        player: 0,
        request: { kind: 'chooseCard', intent: 'discard', title: '捨てる手札を選択' },
        options: [
          { id: 'drop_fuwawa', card: handFuwawa, value: handFuwawa },
          { id: 'drop_mococo', card: handMococo, value: handMococo },
        ],
      });
      assert(discSc.drop_mococo > discSc.drop_fuwawa,
        `最後のフワワを保護し余剰モココを破棄すべき (${JSON.stringify(discSc)})`);

      // (c) バウンス戻し対象 (intent: 'returnToDeck'): 最後の1体フワワ＆エール付きモココを避け、無エール余剰モココを選ぶ
      const mCheer = e._createHolomem(cardCopy(lib, 'hBP08-034', 'm_ch'), 0);
      mCheer.cheers = makeCheers(lib, 'hY03-001', 1, 'mc_y');
      const mFree = e._createHolomem(cardCopy(lib, 'hBP08-034', 'm_fr'), 0);
      const fLast = e._createHolomem(cardCopy(lib, 'hSD12-014', 'f_last'), 0);
      p0.center = e._createHolomem(cardCopy(lib, 'hSD12-013', 'm_cen'), 0);
      p0.back = [fLast, mCheer, mFree];
      const retSc = scoreOptions(e, 0, {
        type: 'effectChoice',
        player: 0,
        request: { kind: 'chooseHolomem', side: 'self', intent: 'returnToDeck', title: '戻すDebutを選択' },
        options: [
          { id: 'ret_fuwawa', side: 'self', value: { holomem: fLast, pos: { zone: 'back', index: 0 } } },
          { id: 'ret_m_cheer', side: 'self', value: { holomem: mCheer, pos: { zone: 'back', index: 1 } } },
          { id: 'ret_m_free', side: 'self', value: { holomem: mFree, pos: { zone: 'back', index: 2 } } },
        ],
      });
      assert(retSc.ret_m_free > retSc.ret_m_cheer && retSc.ret_m_free > retSc.ret_fuwawa,
        `無エール余剰モココを優先して戻すべき (${JSON.stringify(retSc)})`);

      // (d) サーチ (intent: 'gain'): ステージに欠けている片割れフワワDebutをモココDebutより優先
      p0.back = [e._createHolomem(cardCopy(lib, 'hBP08-034', 'm_b2'), 0)];
      p0.hand = [];
      const srF = cardCopy(lib, 'hSD12-014', 'sr_f');
      const srM = cardCopy(lib, 'hSD12-013', 'sr_m');
      const gainSc = scoreOptions(e, 0, {
        type: 'effectChoice',
        player: 0,
        request: { kind: 'chooseCard', intent: 'gain', title: 'サーチ' },
        options: [
          { id: 'pick_f', card: srF, value: srF },
          { id: 'pick_m', card: srM, value: srM },
        ],
      });
      assert(gainSc.pick_f > gainSc.pick_m, `欠損しているフワワを優先サーチすべき (${JSON.stringify(gainSc)})`);

      log(`coex=${evBoth.parts.pairCoexistence}/${evSolo.parts.pairCoexistence} | disc=${JSON.stringify(discSc)} | ret=${JSON.stringify(retSc)} | gain=${JSON.stringify(gainSc)}`);
    });

    // ------------------------------------------------------------------
    // 13. 0-ply easy含む2面攻撃順序コンボ＆エールリレー＆cheerTransfer制御＆推しカード整備
    // ------------------------------------------------------------------
    await testAsync('戦術13: 2面攻撃順コンボ(2面KO/エールリレー)が0-ply easyで正解＆cheerTransfer制御＆推しカード整備', async (log) => {
      // (a) 2面KO: center=モココ2nd(150), collab=フワワ2nd(80/+50=130), opp.center=残120, opp.collab=残150
      const e2 = makeMainEngine(lib, regFw, fuwamocoMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      const p0 = e2.state.players[0];
      const p1 = e2.state.players[1];
      p0.center = e2._createHolomem(cardCopy(lib, 'hBP08-039', 'm2'), 0);
      p0.center.cheers = makeCheers(lib, 'hY03-001', 3, 'm2y');
      p0.collab = e2._createHolomem(cardCopy(lib, 'hBP08-059', 'f2'), 0);
      p0.collab.cheers = makeCheers(lib, 'hY03-001', 3, 'f2y');
      p0.artsUsedNamesThisTurn = [];
      p1.center = e2._createHolomem(cardCopy(lib, 'hBP06-027', 'o_c'), 1);
      p1.center.damage = Math.max(0, e2.effectiveHp(p1.center) - 120);
      p1.collab = e2._createHolomem(cardCopy(lib, 'hBP06-026', 'o_l'), 1);
      p1.collab.damage = Math.max(0, e2.effectiveHp(p1.collab) - 150);
      e2.state.step = 'performance';
      e2.state.perfUsed = { center: false, collab: false };
      e2.state.pending = { type: 'performance', player: 0, options: e2._performanceActions() };
      const scPos5 = scoreOptions(e2, 0);
      const easyPick5 = new HeuristicAI(0).choose(e2);
      const bestOpt5 = e2.state.pending.options.find((o) => o.id === easyPick5);
      assert(bestOpt5?.zone === 'center' && bestOpt5?.target?.zone === 'collab',
        `0-ply easy は モココ→opp.collab(150KO)→フワワ+50(130KO) の順を選ぶべき (picked=${easyPick5}, scores=${JSON.stringify(scPos5)})`);

      // (b) 高HPエールリレー: opp.center=残290 (collab無し) → フワワ(80)+リレー3赤→モココ(6赤=210)=290 KO!
      const eRel = makeMainEngine(lib, regFw, fuwamocoMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      const r0 = eRel.state.players[0];
      const r1 = eRel.state.players[1];
      r0.center = eRel._createHolomem(cardCopy(lib, 'hBP08-039', 'rm2'), 0);
      r0.center.cheers = makeCheers(lib, 'hY03-001', 3, 'rm2y');
      r0.collab = eRel._createHolomem(cardCopy(lib, 'hBP08-059', 'rf2'), 0);
      r0.collab.cheers = makeCheers(lib, 'hY03-001', 3, 'rf2y');
      r0.artsUsedNamesThisTurn = [];
      r1.center = eRel._createHolomem(cardCopy(lib, 'hBP06-026', 'ro_c'), 1);
      r1.center.hpMod = 40; // 250 + 40 = 290
      r1.collab = null;
      eRel.state.step = 'performance';
      eRel.state.perfUsed = { center: false, collab: false };
      eRel.state.pending = { type: 'performance', player: 0, options: eRel._performanceActions() };
      const scRel = scoreOptions(eRel, 0);
      const easyPickRel = new HeuristicAI(0).choose(eRel);
      const bestOptRel = eRel.state.pending.options.find((o) => o.id === easyPickRel);
      assert(bestOptRel?.zone === 'collab' && bestOptRel?.target?.zone === 'center',
        `0-ply easy は フワワ(80)→エールリレー→モココ(210)=290KO 順を選ぶべき (picked=${easyPickRel}, scores=${JSON.stringify(scRel)})`);

      // (c) cheerTransfer: 攻撃済みcollabへのセンターからの全渡し拒否 vs 未攻撃centerへのcollabからの転送
      r0.collab._artsUsedTurn = eRel.state.turn;
      eRel.state.perfUsed = { center: true, collab: true };
      const scNoDump = scoreOptions(eRel, 0, {
        type: 'effectChoice',
        player: 0,
        multiSelect: { min: 0, max: 3, selected: [] },
        request: {
          kind: 'chooseCards',
          side: 'self',
          intent: 'cheerTransfer',
          cheerSourcePos: r0.center.cheers.map(() => ({ zone: 'center', index: 0 })),
          cheerDestPos: { zone: 'collab', index: 0 },
        },
        options: [
          ...r0.center.cheers.map((c, i) => ({ id: `c_${i}`, card: c, value: c })),
          { id: 'confirm', confirm: true, label: '確定' },
        ],
      });
      assert(scNoDump.c_0 < 0 && scNoDump.confirm === 0,
        `攻撃済みcollabへのセンターからの譲渡は負値(確定=0)であるべき: ${JSON.stringify(scNoDump)}`);

      r0.center._artsUsedTurn = 0;
      eRel.state.perfUsed = { center: false, collab: true };
      const scRelay = scoreOptions(eRel, 0, {
        type: 'effectChoice',
        player: 0,
        multiSelect: { min: 0, max: 3, selected: [] },
        request: {
          kind: 'chooseCards',
          side: 'self',
          intent: 'cheerTransfer',
          cheerSourcePos: r0.collab.cheers.map(() => ({ zone: 'collab', index: 0 })),
          cheerDestPos: { zone: 'center', index: 0 },
        },
        options: [
          ...r0.collab.cheers.map((c, i) => ({ id: `c_${i}`, card: c, value: c })),
          { id: 'confirm', confirm: true, label: '確定' },
        ],
      });
      assert(scRelay.c_0 > 0, `未攻撃centerモココ2ndへのcollabフワワ2ndからの転送は正値であるべき: ${JSON.stringify(scRelay)}`);

      // (d) hBP08-003 推しスキル評価分離 & 全4推しカードのトップレベル ai.cheerGain 確認
      const oshiDef = regFw.get('hBP08-003');
      assert(oshiDef?.ai?.cheerGain != null, 'hBP08-003 トップレベル ai.cheerGain が必要');
      const eO = makeMainEngine(lib, regFw, fuwamocoMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      const o0 = eO.state.players[0];
      o0.center = eO._createHolomem(cardCopy(lib, 'hBP08-039', 'omc'), 0);
      o0.center.cheers = makeCheers(lib, 'hY03-001', 2, 'omy');
      o0.back = [eO._createHolomem(cardCopy(lib, 'hBP08-057', 'ofb'), 0)];
      o0.holoPower = makeCheers(lib, 'hSD12-014', 2, 'ohp');
      o0.archive = [cardCopy(lib, 'hY03-001', 'ar_y'), cardCopy(lib, 'hBP08-059', 'ar_f2')];
      const vBoth = oshiDef.oshiSkill.ai.value({ engine: eO, idx: 0 });
      o0.archive = [cardCopy(lib, 'hY03-001', 'ar_y2')];
      const vCheer = oshiDef.oshiSkill.ai.value({ engine: eO, idx: 0 });
      o0.archive = [cardCopy(lib, 'hBP08-059', 'ar_f2b')];
      const vHolNeed = oshiDef.oshiSkill.ai.value({ engine: eO, idx: 0 });
      o0.archive = [cardCopy(lib, 'hBP08-034', 'ar_dup')];
      o0.back.push(eO._createHolomem(cardCopy(lib, 'hSD12-013', 'om_b1'), 0), eO._createHolomem(cardCopy(lib, 'hSD12-013', 'om_b2'), 0));
      const vHolLow = oshiDef.oshiSkill.ai.value({ engine: eO, idx: 0 });
      assert(vBoth > vCheer && vCheer > vHolNeed && vHolNeed > vHolLow,
        `hBP08-003 推しスキル評価順が想定外: both=${vBoth} cheer=${vCheer} holNeed=${vHolNeed} holLow=${vHolLow}`);

      await regFw.preload(['hBP07-007', 'hBP08-002', 'hBP08-007'], lib);
      for (const onum of ['hBP07-007', 'hBP08-002', 'hBP08-003', 'hBP08-007']) {
        assert(regFw.get(onum)?.ai?.cheerGain != null, `${onum} トップレベル ai.cheerGain 欠落`);
      }

      log(`pos5=${easyPick5} rel=${easyPickRel} | dump=${scNoDump.c_0} relay=${scRelay.c_0} | oshi=${vBoth}/${vCheer}/${vHolNeed}/${vHolLow}`);
    });

    // ------------------------------------------------------------------
    // 14. FUWAMOCO 非チート Proxy トラップ検査
    // ------------------------------------------------------------------
    await testAsync('戦術14: FUWAMOCO強化ロジック全体が非公開領域(deck/life/cheerDeck/opp.hand/opp.deck)を一切参照しない', async (log) => {
      const e = makeMainEngine(lib, regFw, fuwamocoMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP08-039', 'px_c'), 0);
      p0.center.cheers = makeCheers(lib, 'hY03-001', 3, 'px_cy');
      p0.back = [
        e._createHolomem(cardCopy(lib, 'hBP08-056', 'px_b0'), 0),
        e._createHolomem(cardCopy(lib, 'hSD12-013', 'px_b1'), 0),
        e._createHolomem(cardCopy(lib, 'hSD12-014', 'px_b2'), 0),
      ];
      p0.hand = [cardCopy(lib, 'hBP08-059', 'px_h0'), cardCopy(lib, 'hBP03-038', 'px_h1')];
      p0.archive = [cardCopy(lib, 'hY03-001', 'px_ay')];
      p0.holoPower = makeCheers(lib, 'hSD12-014', 2, 'px_hp');
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-026', 'px_o1'), 1);
      p1.center.cheers = makeCheers(lib, 'hY02-001', 2, 'px_oy');
      refreshMainPending(e, 0);

      const trap = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            throw new Error(`非公開領域 ${label} が反復参照された！`);
          }
          return target[prop];
        },
      });
      p0.deck = trap('p0.deck', p0.deck.length);
      p0.life = trap('p0.life', p0.life.length);
      p0.cheerDeck = trap('p0.cheerDeck', p0.cheerDeck.length);
      p1.deck = trap('p1.deck', p1.deck.length);
      p1.hand = trap('p1.hand', Math.max(4, p1.hand.length));

      const ev = evaluateState(e, 0, { cardLibrary: lib });
      assert(Number.isFinite(ev.total), 'evaluateState が有限値を返すべき');
      const scMain = scoreOptions(e, 0);
      assert(Object.keys(scMain).length > 0, 'scoreOptions(main) が動作すべき');

      // hBP08-056: 公開領域の1stモココ枚数に応じて期待値が低下すること（山札を見ない）
      const vLowSeen = regFw.get('hBP08-056').ai.collabValue({ engine: e, player: p0 });
      p0.archive.push(
        cardCopy(lib, 'hBP03-038', 's1'), cardCopy(lib, 'hBP03-038', 's2'),
        cardCopy(lib, 'hBP03-050', 's3'), cardCopy(lib, 'hBP03-050', 's4'),
        cardCopy(lib, 'hBP03-050', 's5'), cardCopy(lib, 'hBP03-050', 's6'),
        cardCopy(lib, 'hBP03-038', 's7'),
      );
      const vHighSeen = regFw.get('hBP08-056').ai.collabValue({ engine: e, player: p0 });
      assert(vLowSeen > vHighSeen && vHighSeen <= 15,
        `hBP08-056 は公開領域1stモココ増で期待値が下がるべき (low=${vLowSeen}, high=${vHighSeen})`);

      // performance スコアも Proxy トラップ下で例外ゼロ
      e.state.step = 'performance';
      e.state.perfUsed = { center: false, collab: false };
      e.state.pending = { type: 'performance', player: 0, options: e._performanceActions() };
      const scPerf = scoreOptions(e, 0);
      assert(Object.keys(scPerf).length > 0, 'scoreOptions(performance) が動作すべき');

      log(`ev=${ev.total.toFixed(1)} | hBP08-056=${vLowSeen}->${vHighSeen} | Proxyトラップゼロ`);
    });

    // ------------------------------------------------------------------
    // 15. 特殊ダメージ対象選択 (intent: 'specialDamage') センター補正KO & Buzz & noLifeOnDown 識別
    // ------------------------------------------------------------------
    await testAsync('戦術15: 特殊ダメージ(intent:specialDamage)のセンター補正KO・Buzz優先・noLifeOnDown識別', async (log) => {
      // (a) 雪民×2付き hBP04-048: 相手センター残50 (30+20=50 KO!) vs バック残50 (30非KO)
      const e = makeMainEngine(lib, regLamy, lamyMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      const lamy = e._createHolomem(cardCopy(lib, 'hBP04-048', 'l15c'), 0);
      lamy.cheers = makeCheers(lib, 'hY04-001', 3, 'l15y');
      lamy.attachments = [cardCopy(lib, 'hBP04-106', 'yk1'), cardCopy(lib, 'hBP04-106', 'yk2')];
      p0.center = lamy;
      const oppC = e._createHolomem(cardCopy(lib, 'hBP06-027', 'o15c'), 1);
      oppC.damage = Math.max(0, e.effectiveHp(oppC) - 50);
      const oppB = e._createHolomem(cardCopy(lib, 'hBP06-026', 'o15b'), 1);
      oppB.damage = Math.max(0, e.effectiveHp(oppB) - 50);
      p1.center = oppC;
      p1.back = [oppB];

      const scCenterKO = scoreOptions(e, 0, {
        type: 'effectChoice',
        player: 0,
        request: {
          kind: 'chooseHolomem',
          intent: 'specialDamage',
          specialAmount: 30,
          noLifeOnDown: false,
          sourceHolomemUid: lamy.uid,
          sourceHolomemPos: { zone: 'center', index: 0 },
          sourceNumber: 'hBP04-048',
        },
        options: [
          { id: 'c', side: 'opp', value: { holomem: oppC, pos: { zone: 'center', index: 0 } } },
          { id: 'b', side: 'opp', value: { holomem: oppB, pos: { zone: 'back', index: 0 } } },
        ],
      });
      assert(scCenterKO.c >= 190 && scCenterKO.c > scCenterKO.b + 100,
        `雪民×2センター50点確定KOがバック30点非KOを大幅に上回るべき: ${JSON.stringify(scCenterKO)}`);

      // (a2) 実フロー検証: dealSpecialDamageTo が intent:'specialDamage' / specialAmount / noLifeOnDown を自動伝播
      e.state.step = 'performance';
      e.state.perfUsed = { center: false, collab: false };
      e.state.pending = { type: 'performance', player: 0, options: e._performanceActions() };
      const artOpt = e.state.pending.options.find((o) => o.kind === 'art' && o.zone === 'center');
      e.apply(artOpt.id);
      let sawSpecialMeta = false;
      let pickedTargetZone = null;
      let guard = 0;
      while (e.state.pending && e.state.pending.type === 'effectChoice' && guard++ < 6) {
        const pd = e.state.pending;
        if (pd.request?.kind === 'chooseHolomem') {
          assertEq(pd.request.intent, 'specialDamage', 'dealSpecialDamageTo が intent:specialDamage を伝播すべき');
          assertEq(pd.request.specialAmount, 30, 'specialAmount=30 が伝播されるべき');
          assertEq(pd.request.noLifeOnDown, false, 'noLifeOnDown=false が伝播されるべき');
          sawSpecialMeta = true;
          const scLive = scoreOptions(e, 0, pd);
          const pickId = Object.entries(scLive).sort((a, b) => b[1] - a[1])[0][0];
          pickedTargetZone = pd.options.find((o) => o.id === pickId)?.pos?.zone;
          e.apply(pickId);
        } else {
          const scLive = scoreOptions(e, 0, pd);
          const pickId = Object.entries(scLive).sort((a, b) => b[1] - a[1])[0][0];
          e.apply(pickId);
        }
      }
      assert(sawSpecialMeta && pickedTargetZone === 'center',
        `実フローで特殊ダメージ対象に center が選ばれるべき (saw=${sawSpecialMeta}, zone=${pickedTargetZone})`);

      // (b) 雪民なし: バックBuzz残30 (2ライフKO >= 320) vs 通常1st/2nd残30 (1ライフKO)
      const eBuzz = makeMainEngine(lib, regLamy, lamyMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      const b0 = eBuzz.state.players[0];
      const b1 = eBuzz.state.players[1];
      b0.center = eBuzz._createHolomem(cardCopy(lib, 'hBP04-048', 'b15c'), 0);
      const buzzBack = eBuzz._createHolomem(cardCopy(lib, 'hBP06-026', 'b15bz'), 1);
      buzzBack.damage = Math.max(0, eBuzz.effectiveHp(buzzBack) - 30);
      const normCenter = eBuzz._createHolomem(cardCopy(lib, 'hBP06-027', 'b15nc'), 1);
      normCenter.damage = Math.max(0, eBuzz.effectiveHp(normCenter) - 30);
      b1.center = normCenter;
      b1.back = [buzzBack];
      const scBuzz = scoreOptions(eBuzz, 0, {
        type: 'effectChoice',
        player: 0,
        request: {
          kind: 'chooseHolomem', intent: 'specialDamage', specialAmount: 30, noLifeOnDown: false,
          sourceHolomemUid: b0.center.uid, sourceHolomemPos: { zone: 'center', index: 0 },
        },
        options: [
          { id: 'norm', side: 'opp', value: { holomem: normCenter, pos: { zone: 'center', index: 0 } } },
          { id: 'buzz', side: 'opp', value: { holomem: buzzBack, pos: { zone: 'back', index: 0 } } },
        ],
      });
      assert(scBuzz.buzz >= 320 && scBuzz.buzz > scBuzz.norm + 80,
        `Buzz 2ライフKO(>=320)が通常1ライフKOを上回るべき: ${JSON.stringify(scBuzz)}`);

      // (c) noLifeOnDown: true の KO スコアは !noLifeOnDown より明確に低く、かつ非KOよりは高い
      const scNoLife = scoreOptions(eBuzz, 0, {
        type: 'effectChoice',
        player: 0,
        request: {
          kind: 'chooseHolomem', intent: 'specialDamage', specialAmount: 30, noLifeOnDown: true,
          sourceHolomemUid: b0.center.uid, sourceHolomemPos: { zone: 'center', index: 0 },
        },
        options: [
          { id: 'ko', side: 'opp', value: { holomem: buzzBack, pos: { zone: 'back', index: 0 } } },
        ],
      });
      assert(scNoLife.ko >= 95 && scNoLife.ko < scBuzz.norm,
        `noLifeOnDown KO は 95〜(1ライフKO未満)であるべき: noLife=${scNoLife.ko}, 1life=${scBuzz.norm}`);

      log(`centerKO=${scCenterKO.c.toFixed(1)} vs back=${scCenterKO.b.toFixed(1)} | buzz=${scBuzz.buzz.toFixed(1)} vs norm=${scBuzz.norm.toFixed(1)} | noLife=${scNoLife.ko.toFixed(1)}`);
    });

    // ------------------------------------------------------------------
    // 16. 装備 supportAttach 生存性・育成ライン優先 & 条件付きコラボ先撃ち順序
    // ------------------------------------------------------------------
    await testAsync('戦術16: 装備supportAttachの瀕死前衛回避・育成ライン優先＆不在条件コラボ先撃ち＆排他コラボ選択', async (log) => {
      // (a) 不在条件コラボ先撃ち順序: 雪民なし・バック044・手札雪民
      const eOrd = makeMainEngine(lib, regLamy, lamyMap, gozaruMap, { firstPlayer: 0, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      const o0 = eOrd.state.players[0];
      const o1 = eOrd.state.players[1];
      o0.center = eOrd._createHolomem(cardCopy(lib, 'hBP04-043', 'l16c'), 0);
      o0.center.cheers = makeCheers(lib, 'hY04-001', 1, 'l16y');
      o0.back = [eOrd._createHolomem(cardCopy(lib, 'hBP04-044', 'l16b0'), 0)];
      o0.hand = [cardCopy(lib, 'hBP04-106', 'l16yk')];
      o1.center = eOrd._createHolomem(cardCopy(lib, 'hBP06-023', 'o16c'), 1);
      refreshMainPending(eOrd, 0);
      const scOrd = scoreOptions(eOrd, 0);
      const attachOpts = eOrd.state.pending.options.filter((o) => o.kind === 'supportAttach');
      assert(scOrd.collab_0 > 0, `雪民なしの hBP04-044 collab は正評価であるべき (actual=${scOrd.collab_0})`);
      for (const ao of attachOpts) {
        assert(scOrd[ao.id] < 0 && scOrd.collab_0 > scOrd[ao.id],
          `044コラボ先行(${scOrd.collab_0.toFixed(1)})が雪民手貼り(${scOrd[ao.id].toFixed(1)} < 0)を上回るべき (${ao.id})`);
      }
      const picksOrd = pickForDiffs(eOrd, ['easy', 'normal', 'hard', 'master']);
      for (const d of ['easy', 'normal', 'hard', 'master']) {
        assert(!picksOrd[d].startsWith('support_'), `${d} が 044 コラボ前に雪民を先貼りして自爆不発にした (${picksOrd[d]})`);
      }
      assertEq(picksOrd.easy, 'collab_0', 'easy は雪民手貼りより先に hBP04-044 でコラボすべき');

      // 控えバック(045)ありなら normal/master も即 044 コラボ先行
      o0.back.push(eOrd._createHolomem(cardCopy(lib, 'hBP04-045', 'l16bk'), 0));
      refreshMainPending(eOrd, 0);
      const picksOrdBk = pickForDiffs(eOrd, ['easy', 'normal', 'hard', 'master']);
      for (const d of ['easy', 'normal', 'hard', 'master']) {
        assert(!picksOrdBk[d].startsWith('support_'), `${d}(控え有)が雪民を先貼りした (${picksOrdBk[d]})`);
      }
      assert(picksOrdBk.normal === 'collab_0' && picksOrdBk.master === 'collab_0',
        `控え有で normal/master は collab_0 を選ぶべき (${JSON.stringify(picksOrdBk)})`);

      // (b) 排他コラボ: 雪民あり時は hBP04-044 (0) を抑制し hBP04-047 (28) を選択
      o0.center.attachments = [cardCopy(lib, 'hBP04-106', 'l16yk_on')];
      o0.back = [
        eOrd._createHolomem(cardCopy(lib, 'hBP04-044', 'l16_044'), 0),
        eOrd._createHolomem(cardCopy(lib, 'hBP04-047', 'l16_047'), 0),
      ];
      o0.hand = [];
      refreshMainPending(eOrd, 0);
      const scExcl = scoreOptions(eOrd, 0);
      assert(scExcl.collab_1 > scExcl.collab_0 && scExcl.collab_0 < 0,
        `雪民あり時は 047(${scExcl.collab_1}) > 044(${scExcl.collab_0} < 0) であるべき`);

      // (c) 瀕死前衛回避 & 育成1st優先 (雪民 & だいふく)
      const eHost = makeMainEngine(lib, regLamy, lamyMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      const h0 = eHost.state.players[0];
      const h1 = eHost.state.players[1];
      h0.center = eHost._createHolomem(cardCopy(lib, 'hBP04-044', 'h16c'), 0);
      h0.center.damage = 50; // 残HP30（即死圏）
      h0.collab = eHost._createHolomem(cardCopy(lib, 'hBP04-043', 'h16col'), 0);
      h0.back = [
        eHost._createHolomem(cardCopy(lib, 'hBP04-045', 'h16b1'), 0), // 1st育成ライン
        eHost._createHolomem(cardCopy(lib, 'hBP02-042', 'h16bs'), 0), // シオン
      ];
      h0.back[0].cheers = makeCheers(lib, 'hY04-001', 2, 'h16y');
      h0.hand = [cardCopy(lib, 'hBP04-106', 'h16yk'), cardCopy(lib, 'hBP04-101', 'h16df')];
      h1.center = eHost._createHolomem(cardCopy(lib, 'hBP06-026', 'h16o'), 1);
      h1.center.cheers = makeCheers(lib, 'hY02-001', 2, 'h16oy');
      refreshMainPending(eHost, 0);
      const scHost = scoreOptions(eHost, 0);
      const ykCenter = eHost.state.pending.options.find((o) => o.kind === 'supportAttach' && o.handIndex === 0 && o.pos.zone === 'center');
      const ykBack0 = eHost.state.pending.options.find((o) => o.kind === 'supportAttach' && o.handIndex === 0 && o.pos.zone === 'back' && o.pos.index === 0);
      const dfCenter = eHost.state.pending.options.find((o) => o.kind === 'supportAttach' && o.handIndex === 1 && o.pos.zone === 'center');
      const dfBack0 = eHost.state.pending.options.find((o) => o.kind === 'supportAttach' && o.handIndex === 1 && o.pos.zone === 'back' && o.pos.index === 0);
      const dfShion = eHost.state.pending.options.find((o) => o.kind === 'supportAttach' && o.handIndex === 1 && o.pos.zone === 'back' && o.pos.index === 1);
      assert(scHost[ykBack0.id] > scHost[ykCenter.id] && scHost[ykCenter.id] < 0,
        `雪民は瀕死センター(${scHost[ykCenter.id]})を避け育成1st(${scHost[ykBack0.id]})に貼るべき`);
      assert(scHost[dfBack0.id] > scHost[dfShion.id] && scHost[dfBack0.id] > scHost[dfCenter.id] && scHost[dfCenter.id] < 0,
        `だいふくは瀕死センター(${scHost[dfCenter.id]})・シオン(${scHost[dfShion.id]})より育成1st(${scHost[dfBack0.id]})を優先すべき`);

      log(`ord=${scOrd.collab_0.toFixed(1)} picks=${JSON.stringify(picksOrd)} | excl=${scExcl.collab_0.toFixed(1)}/${scExcl.collab_1.toFixed(1)} | yk=${scHost[ykCenter.id].toFixed(1)}/${scHost[ykBack0.id].toFixed(1)}`);
    });

    // ------------------------------------------------------------------
    // 17. onDownOshiSkill SP温存ガード & SP評価・対象選択
    // ------------------------------------------------------------------
    await testAsync('戦術17: 相手ターンonDownOshiSkillのSP温存見送り vs 余剰/使用後発動 & SP対象選択', async (log) => {
      // (a) SP未消費・ホロパワー3 (3->2 < SP3): 見送り (-18)
      const e = makeMainEngine(lib, regLamy, lamyMap, gozaruMap, { firstPlayer: 1, turn: 6, p0TurnCount: 3, p1TurnCount: 3 });
      const p0 = e.state.players[0];
      p0.holoPower = makeCheers(lib, 'hBP04-043', 3, 'hp17');
      const downReq = {
        kind: 'confirm',
        sourceNumber: 'hBP04-004',
        intent: 'oshiSkillConfirm',
        oshiSkillKey: 'onDownOshiSkill',
        oshiSkillCost: 1,
        isSpOshiSkill: false,
        title: '推しスキル「愛してる」: ダウンしたホロメンのファン1枚を手札に戻しますか？',
      };
      const scSave = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0, request: downReq,
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      assertEq(scSave.yes, -18, 'SP未消費でHP3->2は -18 で温存すべき');

      // (b) 余剰ホロパワー4 (4->3 >= SP3): 発動 (+10)
      p0.holoPower = makeCheers(lib, 'hBP04-043', 4, 'hp17b');
      const scSurp = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0, request: downReq,
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      assert(scSurp.yes > 0, `余剰HP4->3は発動すべき (actual=${scSurp.yes})`);

      // (c) SP使用済み (HP1->0): 発動 (+10)
      p0.holoPower = makeCheers(lib, 'hBP04-043', 1, 'hp17c');
      p0.usedSpOshiSkillThisGame = true;
      const scAfter = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0, request: downReq,
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      assert(scAfter.yes > 0, `SP使用済みなら発動すべき (actual=${scAfter.yes})`);

      // (d) SP「ぶーん、バリバリバリバリ」: バニラ不在時は空撃ち回避、2nd 048あり時は高評価&対象048優先
      p0.usedSpOshiSkillThisGame = false;
      p0.holoPower = makeCheers(lib, 'hBP04-043', 3, 'hp17d');
      p0.center = e._createHolomem(cardCopy(lib, 'hBP04-045', 'v17'), 0);
      e.state.players[1].center = e._createHolomem(cardCopy(lib, 'hBP06-027', 'o17'), 1);
      refreshMainPending(e, 0);
      const spOptWhiff = e.state.pending.options.find((o) => o.kind === 'oshiSkill');
      const scSpWhiff = scoreOptions(e, 0);
      assert(spOptWhiff == null || scSpWhiff[spOptWhiff.id] <= 0, `特殊ダメ持ち不在時はSPを温存すべき (actual=${scSpWhiff[spOptWhiff?.id]})`);
      if (spOptWhiff) {
        const whiffPicks = pickForDiffs(e, ['normal', 'hard', 'master']);
        for (const d of ['normal', 'hard', 'master']) {
          assert(whiffPicks[d] !== spOptWhiff.id, `${d} が特殊ダメ持ち不在時にSPを空撃ちした`);
        }
      }

      p0.center = e._createHolomem(cardCopy(lib, 'hBP04-043', 'd17'), 0);
      p0.center.cheers = makeCheers(lib, 'hY04-001', 1, 'd17y');
      p0.collab = e._createHolomem(cardCopy(lib, 'hBP04-048', 's17'), 0);
      p0.collab.cheers = makeCheers(lib, 'hY04-001', 3, 's17y');
      refreshMainPending(e, 0);
      const spOptGo = e.state.pending.options.find((o) => o.kind === 'oshiSkill');
      const scSpGo = scoreOptions(e, 0);
      assert(spOptGo && scSpGo[spOptGo.id] >= 80, `2nd 048攻撃可能時はSPが高評価であるべき (${scSpGo[spOptGo?.id]})`);
      e.apply(spOptGo.id);
      const spTargetSc = scoreOptions(e, 0, e.state.pending);
      const bestT = Object.entries(spTargetSc).sort((a, b) => b[1] - a[1])[0][0];
      assertEq(bestT, 'mem_collab_0', `SP対象は noLifeOnDown Debut 043 ではなく 2nd 048(collab) を選ぶべき (${JSON.stringify(spTargetSc)})`);

      log(`save=${scSave.yes} surp=${scSurp.yes} after=${scAfter.yes} | spGo=${scSpGo[spOptGo.id]} target=${bestT}`);
    });

    // ------------------------------------------------------------------
    // 18. 任意エール破棄コスト (intent: 'optionalCheerCost') の次ターン維持ガード
    // ------------------------------------------------------------------
    await testAsync('戦術18: 任意エール破棄コストのKO/SPバフ時支払い vs 無傷3エール時の攻撃維持見送り', async (log) => {
      const runCase = ({ oppBackRem, cheers, spActive = false }) => {
        const e = makeMainEngine(lib, regLamy, lamyMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
        const p0 = e.state.players[0];
        const p1 = e.state.players[1];
        p0.center = e._createHolomem(cardCopy(lib, 'hBP04-048', 'c18'), 0);
        p0.center.cheers = makeCheers(lib, 'hY04-001', cheers, 'y18');
        p1.center = e._createHolomem(cardCopy(lib, 'hBP06-027', 'o18c'), 1);
        p1.back = [e._createHolomem(cardCopy(lib, 'hBP06-026', 'o18b'), 1)];
        p1.back[0].damage = Math.max(0, e.effectiveHp(p1.back[0]) - oppBackRem);
        if (spActive) {
          e.state.modifiers.push({
            kind: 'specialDmgPlus', amount: 100, ownerIdx: 0, targetUids: [p0.center.uid],
            match: (h) => h === p0.center, turnsLeft: 1,
          });
        }
        e.state.step = 'performance';
        e.state.perfUsed = { center: false, collab: false };
        e.state.pending = { type: 'performance', player: 0, options: e._performanceActions() };
        const artOpt = e.state.pending.options.find((o) => o.kind === 'art' && o.zone === 'center');
        e.apply(artOpt.id);
        assertEq(e.state.pending?.request?.intent, 'optionalCheerCost', 'optionalCheerCost intent が伝播すべき');
        return scoreOptions(e, 0, e.state.pending);
      };

      const scKO = runCase({ oppBackRem: 30, cheers: 3 });
      const scHold = runCase({ oppBackRem: 250, cheers: 3 });
      const scSp = runCase({ oppBackRem: 130, cheers: 3, spActive: true });
      const scSurplus = runCase({ oppBackRem: 250, cheers: 4 });
      assert(scKO.yes >= 70, `KO成立時は支払うべき (${JSON.stringify(scKO)})`);
      assert(scHold.yes < 0, `無傷・3エールちょうど・非SP時は見送るべき (${JSON.stringify(scHold)})`);
      assert(scSp.yes >= 80, `SPバフ中は支払うべき (${JSON.stringify(scSp)})`);
      assert(scSurplus.yes > 0, `余剰4エール時は支払うべき (${JSON.stringify(scSurplus)})`);
      log(`KO=${scKO.yes} hold=${scHold.yes} sp=${scSp.yes} surplus=${scSurplus.yes}`);
    });

    // ------------------------------------------------------------------
    // 19. 第3弾全5ピラーの非公開領域 Proxy トラップ検査
    // ------------------------------------------------------------------
    await testAsync('戦術19: 第3弾強化ロジック全体が非公開領域(deck/life/cheerDeck/opp.hand/opp.deck)を一切参照しない', async (log) => {
      const e = makeMainEngine(lib, regLamy, lamyMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP04-048', 'px19c'), 0);
      p0.center.cheers = makeCheers(lib, 'hY04-001', 3, 'px19y');
      p0.center.attachments = [cardCopy(lib, 'hBP04-106', 'px19yk')];
      p0.back = [
        e._createHolomem(cardCopy(lib, 'hBP04-044', 'px19b0'), 0),
        e._createHolomem(cardCopy(lib, 'hBP04-047', 'px19b1'), 0),
      ];
      p0.hand = [cardCopy(lib, 'hBP04-106', 'px19hy'), cardCopy(lib, 'hBP04-101', 'px19hd')];
      p0.holoPower = makeCheers(lib, 'hBP04-043', 3, 'px19hp');
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-026', 'px19o'), 1);
      p1.center.cheers = makeCheers(lib, 'hY02-001', 2, 'px19oy');
      refreshMainPending(e, 0);

      const trap = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            throw new Error(`非公開領域 ${label} が反復参照された！`);
          }
          return target[prop];
        },
      });
      p0.deck = trap('p0.deck', p0.deck.length);
      p0.life = trap('p0.life', p0.life.length);
      p0.cheerDeck = trap('p0.cheerDeck', p0.cheerDeck.length);
      p1.deck = trap('p1.deck', p1.deck.length);
      p1.hand = trap('p1.hand', Math.max(4, p1.hand.length));

      const scMain = scoreOptions(e, 0);
      assert(Object.keys(scMain).length > 0, 'main スコアが動作すべき');

      const scSp = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0,
        request: {
          kind: 'chooseHolomem', intent: 'specialDamage', specialAmount: 30, noLifeOnDown: false,
          sourceHolomemUid: p0.center.uid, sourceHolomemPos: { zone: 'center', index: 0 },
        },
        options: [{ id: 'oc', side: 'opp', value: { holomem: p1.center, pos: { zone: 'center', index: 0 } } }],
      });
      assert(Number.isFinite(scSp.oc), 'specialDamage スコアが動作すべき');

      const scDown = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0,
        request: {
          kind: 'confirm', sourceNumber: 'hBP04-004', intent: 'oshiSkillConfirm',
          oshiSkillKey: 'onDownOshiSkill', oshiSkillCost: 1, isSpOshiSkill: false,
        },
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      assertEq(scDown.yes, -18, 'oshiSkillConfirm が Proxy 下で動作すべき');

      const scOpt = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0,
        request: {
          kind: 'confirm', sourceNumber: 'hBP04-048', intent: 'optionalCheerCost',
          cheerCostType: 'selfCheer', cheerCostCount: 1, bonusSpecialDamage: 30,
          sourceHolomemUid: p0.center.uid, sourceHolomemPos: { zone: 'center', index: 0 },
        },
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      assert(Number.isFinite(scOpt.yes), 'optionalCheerCost が Proxy 下で動作すべき');

      // collabValue / bloomValue 直接呼び出し検査（条件付き代表的カード）
      assert(Number.isFinite(regLamy.get('hBP04-044').ai.collabValue({ engine: e, idx: 0, player: p0, opp: p1 })), '044 collabValue OK');
      assert(Number.isFinite(regLamy.get('hBP04-047').ai.collabValue({ engine: e, idx: 0, player: p0, opp: p1 })), '047 collabValue OK');
      assert(Number.isFinite(regLamy.get('hBP04-048').ai.bloomValue({ engine: e, idx: 0, player: p0, opp: p1, holomem: p0.center })), '048 bloomValue OK');

      log(`main=${Object.keys(scMain).length} sp=${scSp.oc.toFixed(1)} down=${scDown.yes} opt=${scOpt.yes} | Proxyトラップゼロ`);
    });

    // ------------------------------------------------------------------
    // 20. intent:'cheerPick' 未所持色優先・複数選択重複回避・不足アーツコスト色優先
    // ------------------------------------------------------------------
    await testAsync('戦術20: エール選択(intent:cheerPick)の未所持色優先・複数選択別色化・不足アーツ色優先', async (log) => {
      // (a) Kanjeng実フロー: ステージ既所持 [緑, 赤, 青] → 未所持色 [白, 紫, 黄] が重複色を大きく上回る
      const e = makeMainEngine(lib, regAozora, aozoraMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP02-022', 'c20'), 0);
      p0.center.stack.push(cardCopy(lib, 'hBP02-018', 'd20'));
      p0.center.bloomedTurn = 3;
      p0.center.cheers = [
        cardCopy(lib, 'hY02-001', 'ch20_g'),
        cardCopy(lib, 'hY03-001', 'ch20_r'),
        cardCopy(lib, 'hY04-001', 'ch20_b'),
      ];
      p0.hand = [cardCopy(lib, 'hBP02-023', 'h20_r2')];
      p0.cheerDeck = [
        cardCopy(lib, 'hY02-001', 'cd20_g'),
        cardCopy(lib, 'hY03-001', 'cd20_r'),
        cardCopy(lib, 'hY04-001', 'cd20_b'),
        cardCopy(lib, 'hY01-002', 'cd20_w'),
        cardCopy(lib, 'hY05-001', 'cd20_p'),
        cardCopy(lib, 'hY06-001', 'cd20_y'),
      ];
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-026', 'o20'), 1);
      refreshMainPending(e, 0);
      const blmOpt = e.state.pending.options.find((o) => o.kind === 'bloom');
      e.apply(blmOpt.id);
      assertEq(e.state.pending?.request?.intent, 'cheerPick', 'searchCheerDeckAndSend が intent:cheerPick を伝播すべき');
      const scK = scoreOptions(e, 0, e.state.pending);
      const dupMax = Math.max(scK.card_0, scK.card_1, scK.card_2);
      const newMin = Math.min(scK.card_3, scK.card_4, scK.card_5);
      assert(newMin >= dupMax + 26, `未所持色(${newMin})は重複色(${dupMax})より+26点以上高いべき: ${JSON.stringify(scK)}`);
      const pickedK = e.state.pending.options.find((o) => o.id === new HeuristicAI(0).choose(e));
      assert(['白', '紫', '黄'].includes(pickedK?.card?.color), `未所持色を選ぶべき (picked=${pickedK?.card?.color})`);

      // (b) 複数枚同時選択(chooseCards): 1枚目 白 を選択済みの状態で 2枚目は重複 白 ではなく別未所持色 紫/黄 を選ぶ
      const chCards = [
        cardCopy(lib, 'hY02-001', 'm20_g'),
        cardCopy(lib, 'hY01-002', 'm20_w'),
        cardCopy(lib, 'hY05-001', 'm20_p'),
      ];
      const scMulti = scoreOptions(e, 0, {
        type: 'effectChoice',
        player: 0,
        multiSelect: { min: 2, max: 2, selected: ['card_1'] }, // 白エール選択済み
        request: { kind: 'chooseCards', intent: 'cheerPick', side: 'self', cheerDestPos: { zone: 'center', index: 0 } },
        options: [
          ...chCards.map((c, i) => ({ id: `card_${i}`, label: c.name, card: c, value: c })),
          { id: 'confirm', confirm: true, label: '確定' },
        ],
      });
      assert(scMulti.card_2 > scMulti.card_0, `2枚目は未所持の紫(card_2=${scMulti.card_2})が重複緑(card_0=${scMulti.card_0})を上回るべき`);
      // さらに 紫 をまだ選んでおらず白を重複候補に含めた時も、別色 紫 が重複 白 より上
      const chCardsDupW = [
        cardCopy(lib, 'hY01-002', 'm20_w0'),
        cardCopy(lib, 'hY01-002', 'm20_w1'),
        cardCopy(lib, 'hY05-001', 'm20_p2'),
      ];
      const scMultiDup = scoreOptions(e, 0, {
        type: 'effectChoice',
        player: 0,
        multiSelect: { min: 2, max: 2, selected: ['card_0'] },
        request: { kind: 'chooseCards', intent: 'cheerPick', side: 'self', cheerDestPos: { zone: 'center', index: 0 } },
        options: [
          ...chCardsDupW.map((c, i) => ({ id: `card_${i}`, label: c.name, card: c, value: c })),
          { id: 'confirm', confirm: true, label: '確定' },
        ],
      });
      assert(scMultiDup.card_2 > scMultiDup.card_1, `2枚目は未所持紫(${scMultiDup.card_2})が選択済み重複白(${scMultiDup.card_1})を上回るべき`);

      // (c) 不足アーツコスト色優先: レイネ2nd(緑無無無)に赤青のみ付いている時、緑が白/黄より最優先
      p0.center.cheers = [cardCopy(lib, 'hY03-001', 'need_r'), cardCopy(lib, 'hY04-001', 'need_b')];
      const needOpts = [
        { id: 'pick_w', card: cardCopy(lib, 'hY01-002', 'nw'), value: cardCopy(lib, 'hY01-002', 'nw') },
        { id: 'pick_g', card: cardCopy(lib, 'hY02-001', 'ng'), value: cardCopy(lib, 'hY02-001', 'ng') },
        { id: 'pick_r', card: cardCopy(lib, 'hY03-001', 'nr'), value: cardCopy(lib, 'hY03-001', 'nr') },
      ];
      const scNeed = scoreOptions(e, 0, {
        type: 'effectChoice',
        player: 0,
        request: { kind: 'chooseCard', intent: 'cheerPick', side: 'self', cheerDestPos: { zone: 'center', index: 0 } },
        options: needOpts,
      });
      assert(scNeed.pick_g > scNeed.pick_w && scNeed.pick_w > scNeed.pick_r,
        `不足アーツ色(緑) > 未所持色(白) > 重複色(赤) であるべき: ${JSON.stringify(scNeed)}`);

      // (d) アーカイブ送り(sendCheerFromArchive)も intent:'cheerPick' を伝播
      p0.center = e._createHolomem(cardCopy(lib, 'hBP02-021', 'c20_021'), 0);
      p0.center.cheers = [cardCopy(lib, 'hY02-001', 'c20_021g')];
      p0.archive = [cardCopy(lib, 'hY02-001', 'ar20_g'), cardCopy(lib, 'hY05-001', 'ar20_p')];
      e.state.step = 'performance';
      e.state.perfUsed = { center: false, collab: false };
      e.state.pending = { type: 'performance', player: 0, options: e._performanceActions() };
      e.apply(e.state.pending.options.find((o) => o.kind === 'art' && o.zone === 'center').id);
      assertEq(e.state.pending?.request?.intent, 'cheerPick', 'sendCheerFromArchive が intent:cheerPick を伝播すべき');
      const scAr = scoreOptions(e, 0, e.state.pending);
      assert(scAr.card_1 > scAr.card_0, `アーカイブ紫(${scAr.card_1}) > 重複緑(${scAr.card_0})`);

      log(`kanjeng dup=${dupMax} new=${newMin} | multiDup p=${scMultiDup.card_2} vs w=${scMultiDup.card_1} | need g=${scNeed.pick_g}>w=${scNeed.pick_w}>r=${scNeed.pick_r}`);
    });

    // ------------------------------------------------------------------
    // 21. 手札上限サポート(アイドルサインペン)の先撃ち順序保護 ＆ ふつうのパソコン先行維持
    // ------------------------------------------------------------------
    await testAsync('戦術21: アイドルサインペン(手札6枚以下)の春先のどかより先撃ち ＆ ふつうのパソコン先行維持', async (log) => {
      // (a) 手札6枚: [サインペン, 春先のどか, ふつうのパソコン, 1st, 2nd, 2nd]
      const e = makeMainEngine(lib, regAozora, aozoraMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      const p0 = e.state.players[0];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP02-018', 'c21'), 0);
      p0.hand = [
        cardCopy(lib, 'hBP02-075', 'spen21'), // 0: アイドルサインペン
        cardCopy(lib, 'hSD01-016', 'nod21'),  // 1: 春先のどか (+2 net)
        cardCopy(lib, 'hBP01-104', 'pc21'),   // 2: ふつうのパソコン (0 net)
        cardCopy(lib, 'hBP02-022', 'r1_21'),
        cardCopy(lib, 'hBP02-023', 'r2_21'),
        cardCopy(lib, 'hBP01-055', 'i2_21'),
      ];
      e.state.players[1].center = e._createHolomem(cardCopy(lib, 'hBP06-023', 'o21'), 1);
      refreshMainPending(e, 0);

      const sc6 = scoreOptions(e, 0);
      assert(sc6.support_2 > sc6.support_0 && sc6.support_0 > sc6.support_1,
        `順序は ふつうのパソコン(${sc6.support_2}) > アイドルサインペン(${sc6.support_0}) > 春先のどか(${sc6.support_1}) であるべき`);
      const picksPC = pickForDiffs(e);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksPC[d], 'support_2', `${d}: ふつうのパソコンを最初に使うべき (got ${picksPC[d]})`);
      }

      // (b) ふつうのパソコン無し（手札6枚: サインペン vs 春先のどか + プレイ不可の2nd札4枚）→ 先撃ち保護により サインペン > のどか
      p0.hand = [
        cardCopy(lib, 'hBP02-075', 'spen21b'), // 0
        cardCopy(lib, 'hSD01-016', 'nod21b'),  // 1
        cardCopy(lib, 'hBP02-023', 'r2a_21b'),
        cardCopy(lib, 'hBP02-023', 'r2b_21b'),
        cardCopy(lib, 'hBP01-055', 'i2a_21b'),
        cardCopy(lib, 'hBP01-055', 'i2b_21b'),
      ];
      refreshMainPending(e, 0);
      const scPair = scoreOptions(e, 0);
      assert(scPair.support_0 > scPair.support_1,
        `手札6枚ではサインペン(${scPair.support_0})が春先のどか(${scPair.support_1})より高評価であるべき`);
      assertEq(new HeuristicAI(0).choose(e), 'support_0', 'easy(0-ply)はサインペンを先に選ぶべき');
      // limitedCapBonus(夏色まつり等)で両方撃てる状態なら normal/hard/master でも必ずサインペン先行
      e.state.modifiers.push({ kind: 'limitedCapBonus', amount: 1, ownerIdx: 0, duration: 'turn' });
      const picksCap2 = pickForDiffs(e);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksCap2[d], 'support_0', `${d}(LIMITED2枚枠)が春先のどかを先に撃ってサインペンをロックした (${picksCap2[d]})`);
      }

      // (c) 手札5枚: 春先のどか後(7枚・自身除き6枚)もサインペンが撃てる → ロックアウト無しでのどか70を維持
      p0.hand.pop();
      refreshMainPending(e, 0);
      const sc5 = scoreOptions(e, 0);
      assert(sc5.support_1 > sc5.support_0 && sc5.support_1 === 70,
        `手札5枚ではロックアウトされないため春先のどか(70)が優先のまま: ${JSON.stringify({ spen: sc5.support_0, nod: sc5.support_1 })}`);

      log(`h6 pc=${sc6.support_2}>spen=${sc6.support_0}>nod=${sc6.support_1} | cap2=${JSON.stringify(picksCap2)} | h5 nod=${sc5.support_1}`);
    });

    // ------------------------------------------------------------------
    // 22. 蘇生系SPの空撃ち防止 ＆ 「4ドロー2捨て→即アーカイブBloom」コンボ破棄＋装備温存
    // ------------------------------------------------------------------
    await testAsync('戦術22: 蘇生系SP(蘇るオリー)の空撃ち防止 ＆ 2nd破棄→即アーカイブBloom・Tatang温存コンボ', async (log) => {
      // (a) アーカイブに ID1 のみ・手札空 → SP空撃ち防止
      const eWhiff = makeMainEngine(lib, regAozora, aozoraMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      const w0 = eWhiff.state.players[0];
      w0.center = eWhiff._createHolomem(cardCopy(lib, 'hBP02-022', 'w22c'), 0);
      w0.center.cheers = makeCheers(lib, 'hY02-001', 2, 'w22y');
      w0.holoPower = [cardCopy(lib, 'hBP02-018', 'w22hp0'), cardCopy(lib, 'hBP02-018', 'w22hp1')];
      w0.archive = [cardCopy(lib, 'hBP01-055', 'w22_id1')];
      w0.hand = [];
      eWhiff.state.players[1].center = eWhiff._createHolomem(cardCopy(lib, 'hBP06-026', 'w22o'), 1);
      refreshMainPending(eWhiff, 0);
      const scW = scoreOptions(eWhiff, 0);
      assert(scW.oshi_0 <= 0 && scW.oshi_1 <= 0, `蘇生先なし時は通常/SPどちらも <= 0 であるべき: ${JSON.stringify(scW)}`);
      const picksW = pickForDiffs(eWhiff);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksW[d], 'pass', `${d} が蘇生先なしで SP を空撃ちした (${picksW[d]})`);
      }

      // (b) 4ドロー2捨て→即アーカイブBloom: 2ndレイネ破棄(1枚目)→HP60レイネ破棄(2枚目)→Tatang温存→即2nd蘇生Bloom!
      const eCombo = makeMainEngine(lib, regAozora, aozoraMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      const c0 = eCombo.state.players[0];
      c0.center = eCombo._createHolomem(cardCopy(lib, 'hBP02-022', 'c22c'), 0);
      c0.center.stack.push(cardCopy(lib, 'hBP02-018', 'c22d'));
      c0.center.bloomedTurn = 3;
      c0.center.cheers = [
        cardCopy(lib, 'hY02-001', 'c22g'),
        cardCopy(lib, 'hY03-001', 'c22r'),
        cardCopy(lib, 'hY04-001', 'c22b'),
      ];
      c0.back = [eCombo._createHolomem(cardCopy(lib, 'hBP02-018', 'c22b0'), 0)];
      c0.holoPower = [cardCopy(lib, 'hBP02-018', 'c22hp0'), cardCopy(lib, 'hBP02-018', 'c22hp1')];
      c0.hand = [cardCopy(lib, 'hBP02-023', 'c22_r2')];
      c0.archive = [];
      c0.deck.unshift(
        cardCopy(lib, 'hSD01-016', 'c22_d1'),
        cardCopy(lib, 'hBP01-108', 'c22_d2'),
        cardCopy(lib, 'hBP02-094', 'c22_tat'),
        cardCopy(lib, 'hBP02-019', 'c22_019'),
      );
      eCombo.state.players[1].center = eCombo._createHolomem(cardCopy(lib, 'hBP06-026', 'c22o'), 1);
      refreshMainPending(eCombo, 0);
      const spOpt = eCombo.state.pending.options.find((o) => o.kind === 'oshiSkill' && /SP/.test(o.label));
      eCombo.apply(spOpt.id);
      assertEq(eCombo.state.pending?.request?.discardForArchiveBloom, true, 'discardForArchiveBloom が伝播すべき');
      const fb = new HeuristicAI(0);
      let guard = 0;
      while (eCombo.state.pending && eCombo.state.pending.type === 'effectChoice' && guard++ < 10) {
        eCombo.apply(fb.choose(eCombo));
      }
      assertEq(c0.center.stack[0].number, 'hBP02-023', '手札の2ndレイネを落として即アーカイブBloomすべき');
      assert(c0.hand.some((c) => c.number === 'hBP02-094'), 'Tatang を捨てずに手札へ温存すべき');
      assert(c0.archive.some((c) => c.number === 'hBP02-019'), '余剰HP60 Debut(019)が2枚目の破棄に選ばれるべき');

      // (c) 横断整備された他SPの ai.value 存在確認（固定2.0フォールバック脱却）
      for (const onum of ['hBP01-008', 'hBP02-006', 'hBP02-007', 'hBP06-008', 'hSD13-001']) {
        assert(typeof regAozora.get(onum)?.spOshiSkill?.ai?.value === 'function', `${onum} spOshiSkill.ai.value 欠落`);
      }
      log(`whiff=${JSON.stringify(picksW)} | center=${c0.center.stack[0].number} tatangKept=${c0.hand.some((c) => c.number === 'hBP02-094')} arch019=${c0.archive.some((c) => c.number === 'hBP02-019')}`);
    });

    // ------------------------------------------------------------------
    // 23. 第4弾全ピラーの非公開領域 Proxy トラップ検査
    // ------------------------------------------------------------------
    await testAsync('戦術23: 第4弾強化ロジック全体が非公開領域(deck/life/cheerDeck/opp.hand/opp.deck)を一切参照しない', async (log) => {
      const e = makeMainEngine(lib, regAozora, aozoraMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP02-022', 'px23c'), 0);
      p0.center.stack.push(cardCopy(lib, 'hBP02-018', 'px23d'));
      p0.center.bloomedTurn = 3;
      p0.center.cheers = [cardCopy(lib, 'hY02-001', 'px23g'), cardCopy(lib, 'hY03-001', 'px23r')];
      p0.back = [e._createHolomem(cardCopy(lib, 'hBP02-018', 'px23b'), 0)];
      p0.hand = [
        cardCopy(lib, 'hBP02-075', 'px23sp'),
        cardCopy(lib, 'hSD01-016', 'px23nd'),
        cardCopy(lib, 'hBP02-076', 'px23cp'),
        cardCopy(lib, 'hBP02-019', 'px23_19'),
        cardCopy(lib, 'hBP02-023', 'px23_23'),
        cardCopy(lib, 'hBP02-094', 'px23_tt'),
      ];
      p0.holoPower = [cardCopy(lib, 'hBP02-018', 'px23hp0'), cardCopy(lib, 'hBP02-018', 'px23hp1')];
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-026', 'px23o'), 1);
      p1.center.cheers = makeCheers(lib, 'hY02-001', 2, 'px23oy');
      refreshMainPending(e, 0);

      const trap = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            throw new Error(`非公開領域 ${label} が反復参照された！`);
          }
          return target[prop];
        },
      });
      p0.deck = trap('p0.deck', p0.deck.length);
      p0.life = trap('p0.life', p0.life.length);
      p0.cheerDeck = trap('p0.cheerDeck', p0.cheerDeck.length);
      p1.deck = trap('p1.deck', p1.deck.length);
      p1.hand = trap('p1.hand', Math.max(4, p1.hand.length));

      const scMain = scoreOptions(e, 0);
      assert(Object.keys(scMain).length > 0, 'main スコアが Proxy 下で動作すべき');

      // cheerPick (self & opp side!) under Proxy trap
      const scCheerSelf = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0,
        request: { kind: 'chooseCard', intent: 'cheerPick', side: 'self', cheerDestPos: { zone: 'center', index: 0 } },
        options: [
          { id: 'cg', card: cardCopy(lib, 'hY02-001', 'pg'), value: cardCopy(lib, 'hY02-001', 'pg') },
          { id: 'cw', card: cardCopy(lib, 'hY01-002', 'pw'), value: cardCopy(lib, 'hY01-002', 'pw') },
        ],
      });
      assert(scCheerSelf.cw > scCheerSelf.cg, 'cheerPick(self) が Proxy 下で未所持色優先すべき');

      const scCheerOpp = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0,
        request: { kind: 'chooseCard', intent: 'cheerPick', side: 'opp', cheerDestPos: { zone: 'center', index: 0 } },
        options: [
          { id: 'og', card: cardCopy(lib, 'hY02-001', 'opg'), value: cardCopy(lib, 'hY02-001', 'opg') },
          { id: 'ow', card: cardCopy(lib, 'hY01-002', 'opw'), value: cardCopy(lib, 'hY01-002', 'opw') },
        ],
      });
      assert(Number.isFinite(scCheerOpp.og) && Number.isFinite(scCheerOpp.ow), 'cheerPick(opp) が opp.hand を参照せず動作すべき');

      // discardForArchiveBloom under Proxy trap
      const scDisc = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0,
        multiSelect: { min: 2, max: 2, selected: [] },
        request: { kind: 'chooseCards', intent: 'discard', discardForArchiveBloom: true, sourceNumber: 'hBP02-006' },
        options: [
          ...p0.hand.map((c, i) => ({ id: `card_${i}`, label: c.name, card: c, value: c })),
          { id: 'confirm', confirm: true, label: '確定' },
        ],
      });
      assert(scDisc.card_4 > scDisc.card_3 && scDisc.card_4 > scDisc.card_5, 'discardForArchiveBloom が Proxy 下で 2nd を優先すべき');

      // カスタムパソコン supportValue / オリー oshi・SP value under Proxy trap
      assert(Number.isFinite(regAozora.get('hBP02-076').ai.supportValue({ engine: e, player: p0 })), 'hBP02-076 OK');
      assert(Number.isFinite(regAozora.get('hBP02-006').oshiSkill.ai.value({ engine: e, idx: 0, player: p0 })), 'hBP02-006 oshi OK');
      assert(Number.isFinite(regAozora.get('hBP02-006').spOshiSkill.ai.value({ engine: e, idx: 0, player: p0 })), 'hBP02-006 SP OK');

      log(`main=${Object.keys(scMain).length} cheer=${scCheerSelf.cw}>${scCheerSelf.cg} opp=${scCheerOpp.ow} disc2nd=${scDisc.card_4} | Proxyトラップゼロ`);
    });
  } finally {
    Math.random = origRandom;
  }

  const failed = results.filter((r) => !r.ok);
  return { results, failed };
}
