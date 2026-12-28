/**
 * P1 + P2 コアAI戦術・プレイ順序・多段探索・BeliefState脅威統合 検証テスト
 */

import { CardLibrary, CardKind } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { BeliefState } from '../core/ai/belief.js';
import {
  evaluateState,
  evaluateWinProb,
  deckOutRisk,
  canPayCheersPerf,
  evaluateIncomingThreat,
  buildBeliefThreatSummary,
  estimateTokkouThreatAddon,
  estimateOppReachDamage,
  expectedLifeLossOf,
  effectiveCheerCapFor,
  analyzeCheerDeckRampSpTiming,
} from '../core/ai/evaluate.js';
import { buildBeliefForViewer } from '../core/ai/determinize.js';
import { gamePlanOf } from '../core/ai/gameplan.js';
import {
  scoreOptions,
  scorePlaceDebut,
  isRefreshSupport,
  estimateSupportNetHandDelta,
  evaluateRefreshSupport,
} from '../core/ai/score.js';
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
    const hajimeMap = await (await fetch('../test_deck/' + encodeURIComponent('轟はじめ') + '.json')).json();
    const haatoMap = await (await fetch('../test_deck/' + encodeURIComponent('はあと') + '.json')).json();
    const reg = await buildRegistryForDecks(lib, kroniiMap, gozaruMap);
    const regFw = await buildRegistryForDecks(lib, kroniiMap, gozaruMap, fuwamocoMap);
    const regLamy = await buildRegistryForDecks(lib, lamyMap, gozaruMap);
    const regAozora = await buildRegistryForDecks(lib, aozoraMap, gozaruMap);
    await regAozora.preload(['hSD10-011', 'hBP01-008', 'hBP02-007', 'hBP06-008', 'hSD13-001'], lib);
    const regHajime = await buildRegistryForDecks(lib, hajimeMap, gozaruMap);
    await regHajime.preload(['hBP02-076', 'hBP05-074', 'hBP02-077', 'hBP08-099', 'hBP07-100', 'hBP06-089', 'hEB01-032', 'hBP09-098', 'hEB01-026', 'hBP06-087', 'hBP09-104', 'hBP07-094'], lib);
    const regHaato = await buildRegistryForDecks(lib, haatoMap, gozaruMap);
    await regHaato.preload(['hSD01-017', 'hBP09-016', 'hBP01-092', 'hBP10-047'], lib);
    const radenMap = await (await fetch('../test_deck/' + encodeURIComponent('儒烏風亭らでん') + '.json')).json();
    const lunaMap = await (await fetch('../test_deck/' + encodeURIComponent('姫森ルーナ') + '.json')).json();
    const nikoMap = await (await fetch('../test_deck/' + encodeURIComponent('虎金妃笑虎') + '.json')).json();
    const akiMap = await (await fetch('../test_deck/' + encodeURIComponent('アキ・ローゼンタール') + '.json')).json();
    const pekoraMap = await (await fetch('../test_deck/' + encodeURIComponent('兎田ぺこら') + '.json')).json();
    const tsuzuriMap = await (await fetch('../test_deck/' + encodeURIComponent('鈴鳴つづり') + '.json')).json();
    const botanMap = await (await fetch('../test_deck/' + encodeURIComponent('獅白ぼたん') + '.json')).json();
    const ririkaMap = await (await fetch('../test_deck/' + encodeURIComponent('一条莉々華') + '.json')).json();
    const risuMap = await (await fetch('../test_deck/' + encodeURIComponent('アユンダ・リス') + '.json')).json();
    const moonaMap = await (await fetch('../test_deck/' + encodeURIComponent('ムーナ') + '.json')).json();
    const regHbp10 = await buildRegistryForDecks(lib, radenMap, lunaMap, nikoMap, akiMap, pekoraMap, tsuzuriMap, botanMap, ririkaMap, risuMap, gozaruMap);
    await regHbp10.preload(['hBP10-094', 'hBP10-093', 'hBP10-100', 'hBP10-101', 'hBP10-102', 'hBP09-090', 'hBP05-074', 'hBP01-104', 'hSD01-018', 'hSD01-016', 'hBP01-028'], lib);
    const regMoona = await buildRegistryForDecks(lib, moonaMap, gozaruMap);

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

      // 2面被弾リスク検証（evaluateIncomingThreat: 共有エール予算下でコラボにHP70を晒すと脅威増）
      const cleanE = makeMainEngine(lib, reg, kroniiMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      cleanE.state.players[0].center = cleanE._createHolomem(cardCopy(lib, 'hBP07-050', 'cc'), 0);
      cleanE.state.players[1].center = cleanE._createHolomem(cardCopy(lib, 'hBP06-027', 'oc1'), 1);
      cleanE.state.players[1].center.cheers = makeCheers(lib, 'hY02-001', 3, 'oy1');
      cleanE.state.players[1].back = [cleanE._createHolomem(cardCopy(lib, 'hBP06-026', 'ob1'), 1)];
      cleanE.state.players[1].back[0].cheers = makeCheers(lib, 'hY02-001', 2, 'oy2');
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
      r1.center.stack[0] = { ...r1.center.stack[0], hp: 290 }; // 250 + 40 = 290（effectiveHp で反映）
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

    // ------------------------------------------------------------------
    // 24. isRefreshSupport() 精密化 ＆ 非引き直しサポート一斉解禁
    // ------------------------------------------------------------------
    await testAsync('戦術24: isRefreshSupport()精密化 — マネちゃんは抑制しカスタム/フレンドリーPC等は正スコア＆純増減正確', async (log) => {
      // (a) 真の全手札リフレッシュのみ true、非リフレッシュ系はすべて false
      assertEq(isRefreshSupport(lib.getByNumber('hSD01-017')), true, 'マネちゃんは true');
      assertEq(isRefreshSupport(lib.getByNumber('hBP07-094')), true, 'ギリわるロボは true');
      const nonRefresh = [
        'hBP02-076', 'hBP05-074', 'hBP02-077', 'hBP08-099', 'hBP07-100',
        'hBP06-089', 'hEB01-032', 'hBP09-098', 'hEB01-026', 'hBP06-087',
      ];
      for (const num of nonRefresh) {
        assertEq(isRefreshSupport(lib.getByNumber(num)), false, `${num} はリフレッシュ誤判定されないべき`);
      }

      // (b) estimateSupportNetHandDelta() 検証
      assertEq(estimateSupportNetHandDelta(lib.getByNumber('hSD01-017')), 0, 'マネちゃんは0');
      assertEq(estimateSupportNetHandDelta(lib.getByNumber('hBP02-076')), -1, 'カスタムパソコンは-1');
      assertEq(estimateSupportNetHandDelta(lib.getByNumber('hEB01-032')), 1, 'STAR STAR☆Tは+1');
      assertEq(estimateSupportNetHandDelta(lib.getByNumber('hSD01-016')), 2, '春先のどかは+2');
      assertEq(estimateSupportNetHandDelta(lib.getByNumber('hBP08-099')), 0, 'HOLOTORIは0');

      // (c) 手札6枚（余剰Debut・装着可能状態）: マネちゃんは -1、カスタムパソコン・フレンドリーパソコンは正スコア
      const e = makeMainEngine(lib, regAozora, aozoraMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      await e.registry.preload(['hBP02-076', 'hBP05-074', 'hSD01-017', 'hBP01-104'], lib);
      const p0 = e.state.players[0];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP02-018', 'c24'), 0);
      p0.hand = [
        cardCopy(lib, 'hSD01-017', 'm24'),   // 0: マネちゃん
        cardCopy(lib, 'hBP02-076', 'cp24'),  // 1: カスタムパソコン
        cardCopy(lib, 'hBP05-074', 'fp24'),  // 2: フレンドリーパソコン
        cardCopy(lib, 'hBP02-018', 'd24a'),  // 3: 余剰Debut（レイネ）
        cardCopy(lib, 'hBP02-023', 'r2_24'), // 4
        cardCopy(lib, 'hBP01-055', 'i2_24'), // 5
      ];
      e.state.players[1].center = e._createHolomem(cardCopy(lib, 'hBP06-023', 'o24'), 1);
      refreshMainPending(e, 0);
      const sc = scoreOptions(e, 0);
      assert(sc.support_0 < 0, `手札6枚かつ展開/交換札ありでマネちゃんは負(${sc.support_0})`);
      assert(sc.support_1 >= 30, `カスタムパソコンは -1 に潰されず高評価(${sc.support_1})`);
      assert(sc.support_2 > 0, `フレンドリーパソコンは -1 に潰されず正評価(${sc.support_2})`);
      log(`mane=${sc.support_0} customPc=${sc.support_1} friendlyPc=${sc.support_2}`);
    });

    // ------------------------------------------------------------------
    // 25. サポート評価経路統一 & playValue 低スケール正規化 & 空撃ち・閾値保護
    // ------------------------------------------------------------------
    await testAsync('戦術25: サポート評価経路統一(コンコ/ばんちょーダンス/コラボPC)・純バフ空撃ち抑止・閾値直前HP消費抑制', async (log) => {
      const e = makeMainEngine(lib, regHajime, hajimeMap, gozaruMap, { firstPlayer: 1, turn: 6, p0TurnCount: 3, p1TurnCount: 3 });
      const p0 = e.state.players[0];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP09-021', 'c25'), 0);
      p0.center.cheers = makeCheers(lib, 'hY01-001', 2, 'w25');
      p0.back = [e._createHolomem(cardCopy(lib, 'hBP09-015', 'b25'), 0)];
      p0.archive = [cardCopy(lib, 'hY01-001', 'ar25_w')];
      p0.holoPower = makeCheers(lib, 'hSD05-002', 2, 'hp25');
      p0.hand = [
        cardCopy(lib, 'hBP09-096', 'kk25'),  // 0: コンコ (supportHints=32, playValue=4)
        cardCopy(lib, 'hBP09-102', 'bd25'),  // 1: ばんちょーダンス (playValue=4)
        cardCopy(lib, 'hBP09-090', 'cpc25'), // 2: コラボパソコン (playValue=4, HP消費1)
        cardCopy(lib, 'hBP09-104', 'bf25'),  // 3: 純バフ (ホロライブ体力王決定戦, playValue=3)
      ];
      e.state.players[1].center = e._createHolomem(cardCopy(lib, 'hBP06-026', 'o25'), 1);
      refreshMainPending(e, 0);
      const sc2 = scoreOptions(e, 0);
      assert(sc2.support_0 >= 28, `コンコは4.0に潰されずsupportHints=32で評価されるべき (actual=${sc2.support_0})`);
      assert(sc2.support_1 >= 40, `ばんちょーダンスは4.0に潰されず正規化評価されるべき (actual=${sc2.support_1})`);
      assert(sc2.support_2 >= 20, `閾値から遠いHP=2時のコラボパソコンは正評価であるべき (actual=${sc2.support_2})`);
      assert(sc2.support_3 >= 15, `攻撃可能時の純バフは正評価であるべき (actual=${sc2.support_3})`);

      // 閾値7直前のHP=6 → コラボパソコン(HP-1で6->5)は抑制されること
      p0.holoPower = makeCheers(lib, 'hSD05-002', 6, 'hp25_6');
      refreshMainPending(e, 0);
      const sc6 = scoreOptions(e, 0);
      assert(sc6.support_2 <= 0, `閾値7直前のHP=6でコラボパソコンは抑制されるべき (actual=${sc6.support_2})`);

      // 閾値7ちょうどのHP=7 → コラボパソコン(7->6で閾値割れ)も抑制されること
      p0.holoPower = makeCheers(lib, 'hSD05-002', 7, 'hp25_7');
      refreshMainPending(e, 0);
      const sc7 = scoreOptions(e, 0);
      assert(sc7.support_2 <= 0, `閾値7ちょうどのHP=7でコラボパソコンは抑制されるべき (actual=${sc7.support_2})`);

      // 余剰HP=8 → 8->7で閾値維持のため正評価に戻ること
      p0.holoPower = makeCheers(lib, 'hSD05-002', 8, 'hp25_8');
      refreshMainPending(e, 0);
      const sc8 = scoreOptions(e, 0);
      assert(sc8.support_2 >= 20, `余剰HP=8時のコラボパソコンは正評価であるべき (actual=${sc8.support_2})`);

      // 攻撃不能（全員お休み）時の純バフ空撃ち抑止
      p0.center.rested = true;
      p0.back[0].rested = true;
      refreshMainPending(e, 0);
      const scRest = scoreOptions(e, 0);
      assert(scRest.support_3 < 0, `攻撃不能時の純バフは負で空撃ち抑止されるべき (actual=${scRest.support_3})`);

      log(`konko=${sc2.support_0} dance=${sc2.support_1} cpc(hp2/6/7/8)=${sc2.support_2}/${sc6.support_2}/${sc7.support_2}/${sc8.support_2} buff(ok/rest)=${sc2.support_3}/${scRest.support_3}`);
    });

    // ------------------------------------------------------------------
    // 26. 実効0コストバトン連動 & 可変[-X]推しスキル(貯蓄/payX=7/最小KO X)
    // ------------------------------------------------------------------
    await testAsync('戦術26: 実効0コストバトン連動(021 160点KO+推しHP+1) ＆ [-X]推しスキル(6枚温存/7枚payX=7/最小X)', async (log) => {
      // (a) 実効0コストバトン連動: センター hBP09-015 (ステージ3人→実効バトン0) + バック hBP09-021 (白白: 80+80=160 KO!)
      const eBat = makeMainEngine(lib, regHajime, hajimeMap, gozaruMap, { firstPlayer: 1, turn: 6, p0TurnCount: 3, p1TurnCount: 3 });
      const b0 = eBat.state.players[0];
      const b1 = eBat.state.players[1];
      const c015 = eBat._createHolomem(cardCopy(lib, 'hBP09-015', 'b26_c'), 0);
      c015.cheers = makeCheers(lib, 'hY01-001', 1, 'b26_cw');
      const bk021 = eBat._createHolomem(cardCopy(lib, 'hBP09-021', 'b26_21'), 0);
      bk021.cheers = makeCheers(lib, 'hY01-001', 2, 'b26_21w');
      const bkSub = eBat._createHolomem(cardCopy(lib, 'hSD05-002', 'b26_sub'), 0);
      b0.center = c015;
      b0.back = [bk021, bkSub];
      // hBP09-015 onEnter 修飾子を付与（ステージ3人以上で実効バトン0）
      eBat.state.modifiers.push({
        duration: 'permanent', sourceKey: `hBP09-015:${c015.uid}`,
        kind: 'batonCostReduce', color: '無色', amount: 1, ownerIdx: 0, targetUids: [c015.uid],
        match: (h) => h === c015 && eBat._stageCount(b0) >= 3,
      });
      b0.holoPower = makeCheers(lib, 'hSD05-002', 6, 'b26_hp');
      b1.center = eBat._createHolomem(cardCopy(lib, 'hBP06-027', 'b26_oc'), 1);
      b1.center.damage = Math.max(0, eBat.effectiveHp(b1.center) - 160); // 残160
      refreshMainPending(eBat, 0);
      const scBat = scoreOptions(eBat, 0);
      assert(scBat.baton_0 > 40 && scBat.baton_0 > (scBat.collab_0 ?? -Infinity),
        `実効0コスト攻めバトン(baton_0=${scBat.baton_0})がコラボ(${scBat.collab_0})を明確に上回るべき`);
      assert(scBat.oshi_0 < 0, `非KO時ホロパワー6枚では推しスキルを温存すべき (actual=${scBat.oshi_0})`);
      const easyPickBat = new HeuristicAI(0).choose(eBat);
      assertEq(easyPickBat, 'baton_0', 'easy(0-ply) は baton_0 を選ぶべき');
      const picksBat = pickForDiffs(eBat, ['hard', 'master']);
      for (const d of ['hard', 'master']) {
        assertEq(picksBat[d], 'baton_0', `${d} は実効0コスト攻めバトン baton_0 を選ぶべき (got ${picksBat[d]})`);
      }
      // normal はノイズ有でも同一メインステップ内に baton_0 か HP7バースト(collab_1→oshi_0)へ必ず到達する
      const normalSim = eBat.clone();
      const normalAi = createAIForDifficulty(0, 'normal', { seed: 4242, maxTimeMs: 0 });
      const fbNorm = new HeuristicAI(0);
      let normalDidBaton = false;
      let normalDidBurst = false;
      for (let st = 0; st < 6; st++) {
        const pd = normalSim.state.pending;
        if (!pd || normalSim.state.step !== 'main' || pd.player !== 0) break;
        const pick = pd.type === 'effectChoice' ? fbNorm.choose(normalSim) : normalAi.choose(normalSim);
        if (pd.type === 'main' && pick === 'pass') break;
        if (pd.type === 'main' && pick === 'baton_0') normalDidBaton = true;
        if (pd.type === 'main' && pick === 'oshi_0') normalDidBurst = true;
        normalSim.apply(pick);
      }
      assert(normalDidBaton || normalDidBurst,
        `normal は同一メインステップ内で攻めバトンまたはHP7バーストへ繋ぐべき (baton=${normalDidBaton}, burst=${normalDidBurst})`);

      // (b) [-X] ホロパワー6枚・非KO時貯蓄 → pass
      const eSave = makeMainEngine(lib, regHajime, hajimeMap, gozaruMap, { firstPlayer: 1, turn: 8, p0TurnCount: 4, p1TurnCount: 4 });
      const s0 = eSave.state.players[0];
      const s1 = eSave.state.players[1];
      s0.center = eSave._createHolomem(cardCopy(lib, 'hBP09-021', 's26_c'), 0);
      s0.center.cheers = makeCheers(lib, 'hY01-001', 2, 's26_cw');
      s0.usedBatonTouchThisTurn = true; // 160点
      s0.holoPower = makeCheers(lib, 'hSD05-002', 6, 's26_hp');
      s1.center = eSave._createHolomem(cardCopy(lib, 'hBP06-026', 's26_oc'), 1); // HP250（160+60=220 非KO）
      refreshMainPending(eSave, 0);
      const scSave = scoreOptions(eSave, 0);
      assert(scSave.oshi_0 < 0, `HP6枚で非KO(220<250)時は端数吐きせず負スコアで温存 (actual=${scSave.oshi_0})`);
      assertEq(new HeuristicAI(0).choose(eSave), 'pass', 'easy(0-ply) はHP6枚非KOで pass して温存すべき');
      const picksSave = pickForDiffs(eSave, ['normal', 'hard', 'master']);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksSave[d], 'pass', `${d} はHP6枚非KOで pass して温存すべき (got ${picksSave[d]})`);
      }

      // (c) [-X] ホロパワー7枚到達 → 発動＆実フロー payX=7 選択（余剰9枚でも7枚でぴったり停止！）
      s0.holoPower = makeCheers(lib, 'hSD05-002', 9, 's26_hp9');
      refreshMainPending(eSave, 0);
      const scBurst = scoreOptions(eSave, 0);
      assert(scBurst.oshi_0 >= 90, `HP7枚以上到達時はバースト高評価 (actual=${scBurst.oshi_0})`);
      eSave.apply('oshi_0');
      const fbBurst = new HeuristicAI(0);
      let guard = 0;
      while (eSave.state.pending && eSave.state.pending.type === 'effectChoice' && guard++ < 15) {
        eSave.apply(fbBurst.choose(eSave));
      }
      assertEq(s0.holoPower.length, 2, `9枚保有から正確に payX=7 支払い、残り2枚を温存すべき (actual=${s0.holoPower.length})`);
      const burstMods = eSave.state.modifiers.filter((m) => m.kind === 'artsPlus' && m.ownerIdx === 0);
      assert(burstMods.some((m) => m.amount === 100), '7枚以上ボーナス(+100)が付与されるべき');

      // (d) [-X] 閾値未満(5枚)でも確定KO成立(160 vs 180 → 最小X=2)なら発動＆payX=2選択
      const eMinX = makeMainEngine(lib, regHajime, hajimeMap, gozaruMap, { firstPlayer: 1, turn: 8, p0TurnCount: 4, p1TurnCount: 4 });
      const x0 = eMinX.state.players[0];
      const x1 = eMinX.state.players[1];
      x0.center = eMinX._createHolomem(cardCopy(lib, 'hBP09-021', 'x26_c'), 0);
      x0.center.cheers = makeCheers(lib, 'hY01-001', 2, 'x26_cw');
      x0.usedBatonTouchThisTurn = true; // 160点
      x0.holoPower = makeCheers(lib, 'hSD05-002', 5, 'x26_hp');
      x1.center = eMinX._createHolomem(cardCopy(lib, 'hBP06-027', 'x26_oc'), 1);
      x1.center.damage = Math.max(0, eMinX.effectiveHp(x1.center) - 180); // 残180 (最小X=2)
      refreshMainPending(eMinX, 0);
      const scMinX = scoreOptions(eMinX, 0);
      assert(scMinX.oshi_0 >= 60, `確定KO成立時は閾値未満でも発動すべき (actual=${scMinX.oshi_0})`);
      // (e) chooseNumber プロンプト汎用動作検証（apply('oshi_0') で +20 が乗る前の盤面で確認）
      const numSc = scoreOptions(eMinX, 0, {
        type: 'effectChoice', player: 0,
        request: { kind: 'chooseNumber', intent: 'payX', sourceNumber: 'hBP09-002', min: 1, max: 5, oshiSkillKey: 'oshiSkill', isSpOshiSkill: false },
        options: [1, 2, 3, 4, 5].map((n) => ({ id: `num_${n}`, label: String(n), value: n })),
      });
      const bestNum = Object.entries(numSc).sort((a, b) => b[1] - a[1])[0][0];
      assertEq(bestNum, 'num_2', `chooseNumber(payX) は最小KO枚数 num_2 を選ぶべき (${JSON.stringify(numSc)})`);

      eMinX.apply('oshi_0');
      const fbMinX = new HeuristicAI(0);
      guard = 0;
      while (eMinX.state.pending && eMinX.state.pending.type === 'effectChoice' && guard++ < 15) {
        eMinX.apply(fbMinX.choose(eMinX));
      }
      assertEq(x0.holoPower.length, 3, `5枚保有から最小十分 payX=2 支払い、3枚温存すべき (actual=${x0.holoPower.length})`);

      log(`baton=${scBat.baton_0.toFixed(1)} vs col=${(scBat.collab_0 ?? 0).toFixed(1)} | save=${scSave.oshi_0} burst=${scBurst.oshi_0}(left=${s0.holoPower.length}) minX=${scMinX.oshi_0}(left=${x0.holoPower.length}) num=${bestNum}`);
    });

    // ------------------------------------------------------------------
    // 27. 第5弾全追加・変更経路の非公開領域 Proxy トラップ検査
    // ------------------------------------------------------------------
    await testAsync('戦術27: 第5弾強化ロジック全体が非公開領域(deck/life/cheerDeck/opp.hand/opp.deck)を一切参照しない', async (log) => {
      const e = makeMainEngine(lib, regHajime, hajimeMap, gozaruMap, { firstPlayer: 1, turn: 6, p0TurnCount: 3, p1TurnCount: 3 });
      await e.registry.preload(['hBP02-076', 'hBP05-074', 'hSD01-017'], lib);
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      const c015 = e._createHolomem(cardCopy(lib, 'hBP09-015', 'px27_c'), 0);
      c015.cheers = makeCheers(lib, 'hY01-001', 1, 'px27_cw');
      const bk021 = e._createHolomem(cardCopy(lib, 'hBP09-021', 'px27_21'), 0);
      bk021.cheers = makeCheers(lib, 'hY01-001', 2, 'px27_21w');
      p0.center = c015;
      p0.back = [bk021, e._createHolomem(cardCopy(lib, 'hSD05-002', 'px27_sub'), 0)];
      e.state.modifiers.push({
        duration: 'permanent', sourceKey: `hBP09-015:${c015.uid}`,
        kind: 'batonCostReduce', color: '無色', amount: 1, ownerIdx: 0, targetUids: [c015.uid],
        match: (h) => h === c015 && e._stageCount(p0) >= 3,
      });
      p0.hand = [
        cardCopy(lib, 'hSD01-017', 'px27_m'),
        cardCopy(lib, 'hBP02-076', 'px27_cp'),
        cardCopy(lib, 'hBP05-074', 'px27_fp'),
        cardCopy(lib, 'hBP09-096', 'px27_kk'),
        cardCopy(lib, 'hBP09-102', 'px27_bd'),
        cardCopy(lib, 'hBP09-090', 'px27_cpc'),
      ];
      p0.archive = [cardCopy(lib, 'hY01-001', 'px27_ar')];
      p0.holoPower = makeCheers(lib, 'hSD05-002', 6, 'px27_hp');
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-026', 'px27_o'), 1);
      p1.center.cheers = makeCheers(lib, 'hY02-001', 2, 'px27_oy');
      refreshMainPending(e, 0);

      let trapHits = 0;
      const trap = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            trapHits++;
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            trapHits++;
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
      assert(Number.isFinite(ev.total), 'evaluateState が Proxy 下で有限値を返すべき');
      const scMain = scoreOptions(e, 0);
      assert(Object.keys(scMain).length > 0, 'scoreOptions(main) が Proxy 下で動作すべき');

      const scPayXCont = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0,
        request: {
          kind: 'confirm', sourceNumber: 'hBP09-002', intent: 'payXContinue',
          paidSoFar: 2, remainingHoloPower: 5, oshiSkillKey: 'oshiSkill', isSpOshiSkill: false,
        },
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      assert(Number.isFinite(scPayXCont.yes), 'payXContinue が Proxy 下で動作すべき');

      const scChooseNum = scoreOptions(e, 0, {
        type: 'effectChoice', player: 0,
        request: {
          kind: 'chooseNumber', sourceNumber: 'hBP09-002', intent: 'payX',
          min: 1, max: 7, oshiSkillKey: 'oshiSkill', isSpOshiSkill: false,
        },
        options: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: `num_${n}`, label: String(n), value: n })),
      });
      assert(Number.isFinite(scChooseNum.num_7), 'chooseNumber(payX) が Proxy 下で動作すべき');

      assertEq(trapHits, 0, '非公開領域へのアクセスは0回であるべき');
      log(`ev=${ev.total.toFixed(1)} main=${Object.keys(scMain).length} payX=${scPayXCont.yes} num7=${scChooseNum.num_7} | trapHits=${trapHits}`);
    });

    // ------------------------------------------------------------------
    // 28. Buzz 終盤低ライフ＆相手公開打点連動リスク制御
    // ------------------------------------------------------------------
    await testAsync('戦術28: Buzz終盤低ライフリスク制御(序中盤優位/残ライフ2即敗北回避/壁Buzz維持/非Buzz2nd進化解消/リーサル例外)', async (log) => {
      const setupRealMain = (firstPlayer = 1) => {
        const e = new Engine({
          decks: [lib.buildGameDeck(haatoMap), lib.buildGameDeck(gozaruMap)],
          seed: 101, firstPlayer, names: ['P0', 'P1'], registry: regHaato, cardLibrary: lib, stepPauses: false,
        });
        e.start();
        const a0 = new HeuristicAI(0);
        const a1 = new HeuristicAI(1);
        while (e.state.phase !== 'ended' && e.state.step !== 'main') {
          e.apply((e.state.pending.player === 0 ? a0 : a1).choose(e));
        }
        const s = e.state;
        const tp = s.turnPlayer;
        s.turn = 8;
        s.modifiers = [];
        s.extraTurnQueue = [];
        s.pendingTriggers = [];
        const me = s.players[tp];
        const op = s.players[1 - tp];
        me.turnCount = 4; op.turnCount = 4;
        me.limitedPlayedThisTurn = 0; me.usedCollabThisTurn = false; me.usedBatonTouchThisTurn = false;
        me.usedOshiSkillThisTurn = 0; me.usedSpOshiSkillThisGame = false;
        me.collab = null; op.collab = null;
        me.back = []; op.back = [];
        me.archive = []; op.archive = [];
        me.holoPower = []; op.holoPower = [];
        return { e, tp, me, op };
      };

      // (a) ライフ5 (序中盤): Buzz Bloom 高評価
      const e5 = makeMainEngine(lib, regHaato, haatoMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      e5.state.players[0].life = makeCheers(lib, 'hY03-001', 5, 'l28a');
      e5.state.players[0].center = e5._createHolomem(cardCopy(lib, 'hBP03-031', 'c28a'), 0);
      e5.state.players[0].center.cheers = makeCheers(lib, 'hY03-001', 2, 'cr28a');
      e5.state.players[0].hand = [cardCopy(lib, 'hBP03-034', 'buzz28a'), cardCopy(lib, 'hBP07-038', 'n1_28a')];
      e5.state.players[1].center = e5._createHolomem(cardCopy(lib, 'hBP06-027', 'o2_28a'), 1);
      e5.state.players[1].center.cheers = makeCheers(lib, 'hY02-001', 3, 'og28a');
      e5.state.players[1].back = [e5._createHolomem(cardCopy(lib, 'hBP07-042', 'ob28a'), 1)];
      e5.state.players[1].back[0].cheers = makeCheers(lib, 'hY03-001', 2, 'ob28ar');
      refreshMainPending(e5, 0);
      const sc5 = scoreOptions(e5, 0);
      assert(sc5.bloom_0_center_0 > sc5.bloom_1_center_0, `ライフ5ではBuzz Bloomが高評価であるべき (${sc5.bloom_0_center_0} vs ${sc5.bloom_1_center_0})`);

      // (b) ライフ2 & 相手公開到達打点240+ (非リーサル): 通常1stを選びBuzzは負スコア
      const r2 = setupRealMain(1);
      r2.me.life = makeCheers(lib, 'hY03-001', 2, 'l28b');
      r2.op.life = makeCheers(lib, 'hY02-001', 4, 'ol28b');
      r2.me.center = r2.e._createHolomem(cardCopy(lib, 'hBP03-031', 'c28b'), r2.tp);
      r2.me.center.cheers = makeCheers(lib, 'hY03-001', 2, 'cr28b');
      r2.me.hand = [cardCopy(lib, 'hBP03-034', 'buzz28b'), cardCopy(lib, 'hBP07-038', 'n1_28b')];
      r2.op.center = r2.e._createHolomem(cardCopy(lib, 'hBP06-027', 'o2_28b'), 1 - r2.tp);
      r2.op.center.cheers = makeCheers(lib, 'hY02-001', 3, 'og28b');
      r2.op.back = [r2.e._createHolomem(cardCopy(lib, 'hBP07-042', 'ob28b'), 1 - r2.tp)];
      r2.op.back[0].cheers = makeCheers(lib, 'hY03-001', 2, 'ob28br');
      refreshMainPending(r2.e, r2.tp);
      const sc2 = scoreOptions(r2.e, r2.tp);
      const reachB = estimateOppReachDamage(r2.e, r2.op, 1 - r2.tp, lib.getByNumber('hBP03-034'));
      assert(reachB.maxTurnTotal >= 240, `相手公開到達打点が240以上であるべき (${JSON.stringify(reachB)})`);
      assert(sc2.bloom_0_center_0 < 0 && sc2.bloom_1_center_0 > sc2.bloom_0_center_0,
        `ライフ2非リーサルではBuzzを回避し通常1stを選ぶべき (buzz=${sc2.bloom_0_center_0}, norm=${sc2.bloom_1_center_0})`);
      assertEq(new HeuristicAI(r2.tp).choose(r2.e), 'bloom_1_center_0', 'easy(0-ply) は通常1stを選ぶべき');
      for (const d of ['normal', 'hard', 'master']) {
        const pick = createAIForDifficulty(r2.tp, d, { seed: 4242, maxTimeMs: 0 }).choose(r2.e);
        assertEq(pick, 'bloom_1_center_0', `${d} は通常1stを選ぶべき (got ${pick})`);
      }

      // (c) ライフ2・相手公開到達打点160のみ (通常1st HP150は倒れるが Buzz HP240 は耐える壁!): Buzzにペナルティ無し
      const eW = makeMainEngine(lib, regHaato, haatoMap, gozaruMap, { firstPlayer: 1, turn: 8, p0TurnCount: 4, p1TurnCount: 4 });
      eW.state.players[0].life = makeCheers(lib, 'hY03-001', 2, 'l28w');
      eW.state.players[0].center = eW._createHolomem(cardCopy(lib, 'hBP03-031', 'c28w'), 0);
      eW.state.players[0].center.cheers = makeCheers(lib, 'hY03-001', 2, 'cr28w');
      eW.state.players[0].hand = [cardCopy(lib, 'hBP03-034', 'buzz28w'), cardCopy(lib, 'hBP07-038', 'n1_28w')];
      eW.state.players[1].center = eW._createHolomem(cardCopy(lib, 'hBP06-027', 'o2_28w'), 1);
      eW.state.players[1].center.cheers = makeCheers(lib, 'hY02-001', 3, 'og28w');
      refreshMainPending(eW, 0);
      const scW = scoreOptions(eW, 0);
      assert(scW.bloom_0_center_0 > scW.bloom_1_center_0 && scW.bloom_0_center_0 > 100,
        `壁Buzzはペナルティ無しで通常1stを上回るべき (buzz=${scW.bloom_0_center_0}, norm=${scW.bloom_1_center_0})`);

      // (d) ライフ2・フロントBuzz → 非Buzz 2nd へのリスク解消進化ボーナス
      const eRes = makeMainEngine(lib, regHaato, haatoMap, gozaruMap, { firstPlayer: 1, turn: 8, p0TurnCount: 4, p1TurnCount: 4 });
      eRes.state.players[0].life = makeCheers(lib, 'hY03-001', 2, 'l28r');
      eRes.state.players[0].center = eRes._createHolomem(cardCopy(lib, 'hBP03-034', 'cbuzz28r'), 0);
      eRes.state.players[0].center.cheers = makeCheers(lib, 'hY03-001', 2, 'cr28r');
      eRes.state.players[0].hand = [cardCopy(lib, 'hBP07-042', 'n2_28r')];
      eRes.state.players[1].center = eRes._createHolomem(cardCopy(lib, 'hBP06-027', 'o2_28r'), 1);
      eRes.state.players[1].center.cheers = makeCheers(lib, 'hY02-001', 3, 'og28r');
      eRes.state.players[1].back = [eRes._createHolomem(cardCopy(lib, 'hBP07-042', 'ob28r'), 1)];
      eRes.state.players[1].back[0].cheers = makeCheers(lib, 'hY03-001', 2, 'ob28rr');
      refreshMainPending(eRes, 0);
      const scRes = scoreOptions(eRes, 0);
      assert(scRes.bloom_0_center_0 >= 95, `Buzz→非Buzz2ndリスク解消進化は高生存ボーナスを得るべき (${scRes.bloom_0_center_0})`);

      // (e) ライフ2でも今ターン即リーサル成立なら Buzz Bloom にペナルティ無し
      const eLeth = makeMainEngine(lib, regHaato, haatoMap, gozaruMap, { firstPlayer: 1, turn: 8, p0TurnCount: 4, p1TurnCount: 4 });
      eLeth.state.players[0].life = makeCheers(lib, 'hY03-001', 2, 'l28l');
      eLeth.state.players[1].life = makeCheers(lib, 'hY02-001', 1, 'ol28l');
      eLeth.state.players[0].center = eLeth._createHolomem(cardCopy(lib, 'hBP03-031', 'c28l'), 0);
      eLeth.state.players[0].center.cheers = makeCheers(lib, 'hY03-001', 2, 'cr28l');
      eLeth.state.players[0].hand = [cardCopy(lib, 'hBP03-034', 'buzz28l')];
      eLeth.state.players[1].center = eLeth._createHolomem(cardCopy(lib, 'hBP06-027', 'o2_28l'), 1);
      eLeth.state.players[1].center.damage = Math.max(0, eLeth.effectiveHp(eLeth.state.players[1].center) - 40);
      eLeth.state.players[1].center.cheers = makeCheers(lib, 'hY02-001', 3, 'og28l');
      eLeth.state.players[1].back = [eLeth._createHolomem(cardCopy(lib, 'hBP07-042', 'ob28l'), 1)];
      eLeth.state.players[1].back[0].cheers = makeCheers(lib, 'hY03-001', 2, 'ob28lr');
      refreshMainPending(eLeth, 0);
      const scLeth = scoreOptions(eLeth, 0);
      assert(scLeth.bloom_0_center_0 > 80, `リーサル成立時のBuzz Bloomはペナルティ無しであるべき (${scLeth.bloom_0_center_0})`);

      // (f) ライフ2・非リーサル時のバックBuzz不要コラボ抑制
      const eCol = makeMainEngine(lib, regHaato, haatoMap, gozaruMap, { firstPlayer: 1, turn: 8, p0TurnCount: 4, p1TurnCount: 4 });
      eCol.state.players[0].life = makeCheers(lib, 'hY03-001', 2, 'l28c');
      eCol.state.players[0].center = eCol._createHolomem(cardCopy(lib, 'hBP03-031', 'c28c'), 0);
      eCol.state.players[0].back = [eCol._createHolomem(cardCopy(lib, 'hBP03-034', 'bbuzz28c'), 0)];
      eCol.state.players[1].center = eCol._createHolomem(cardCopy(lib, 'hBP06-027', 'o2_28c'), 1);
      eCol.state.players[1].center.cheers = makeCheers(lib, 'hY02-001', 3, 'og28c');
      eCol.state.players[1].back = [eCol._createHolomem(cardCopy(lib, 'hBP07-042', 'ob28c'), 1)];
      eCol.state.players[1].back[0].cheers = makeCheers(lib, 'hY03-001', 2, 'ob28cr');
      refreshMainPending(eCol, 0);
      const scCol = scoreOptions(eCol, 0);
      assert(scCol.collab_0 < -100, `ライフ2・非リーサル時のバックBuzzコラボは大幅抑制されるべき (${scCol.collab_0})`);

      log(`life5=${sc5.bloom_0_center_0}>${sc5.bloom_1_center_0} | life2=${sc2.bloom_0_center_0}<${sc2.bloom_1_center_0} | wall=${scW.bloom_0_center_0} | resolve=${scRes.bloom_0_center_0} | lethal=${scLeth.bloom_0_center_0} | col=${scCol.collab_0}`);
    });

    // ------------------------------------------------------------------
    // 29. リフレッシュ＆相手手札破壊の公開枚数差ダイナミック評価
    // ------------------------------------------------------------------
    await testAsync('戦術29: リフレッシュ＆相手手札破壊動的評価(良手札誤爆抑止/ライフ2相手7枚破壊最優先/全難易度検証)', async (log) => {
      const setupRealMain = (life, hand, oppHandLen, turn = 6) => {
        const e = new Engine({
          decks: [lib.buildGameDeck(haatoMap), lib.buildGameDeck(gozaruMap)],
          seed: 101, firstPlayer: 1, names: ['P0', 'P1'], registry: regHaato, cardLibrary: lib, stepPauses: false,
        });
        e.start();
        const a0 = new HeuristicAI(0);
        const a1 = new HeuristicAI(1);
        while (e.state.phase !== 'ended' && e.state.step !== 'main') {
          e.apply((e.state.pending.player === 0 ? a0 : a1).choose(e));
        }
        const s = e.state;
        const tp = s.turnPlayer;
        s.turn = turn;
        s.modifiers = [];
        s.extraTurnQueue = [];
        s.pendingTriggers = [];
        const me = s.players[tp];
        const op = s.players[1 - tp];
        me.turnCount = 3; op.turnCount = 3;
        me.limitedPlayedThisTurn = 0; me.usedCollabThisTurn = false; me.usedBatonTouchThisTurn = false;
        me.collab = null; op.collab = null;
        me.back = []; op.back = [];
        me.holoPower = []; op.holoPower = [];
        me.life = makeCheers(lib, 'hY03-001', life, 'l29m');
        op.life = makeCheers(lib, 'hY02-001', 4, 'l29o');
        me.center = e._createHolomem(cardCopy(lib, 'hBP03-031', 'c29m'), tp);
        op.center = e._createHolomem(cardCopy(lib, 'hBP06-023', 'c29o'), 1 - tp);
        me.hand = hand;
        op.hand = makeCheers(lib, 'hY02-001', oppHandLen, 'oh29');
        refreshMainPending(e, tp);
        return { e, tp, me, op };
      };

      // (a) C6a: ライフ5・良手札6枚 → ギリわるロボ / マネちゃん は明確に負(<= -5)で全難易度が回避
      const rA = setupRealMain(5, [
        cardCopy(lib, 'hBP07-094', 'giri29a'),
        cardCopy(lib, 'hBP07-036', 'd29a'),
        cardCopy(lib, 'hBP07-038', 'f1_29a'),
        cardCopy(lib, 'hBP07-039', 'f2_29a'),
        cardCopy(lib, 'hSD01-016', 'nod29a'),
        cardCopy(lib, 'hSD01-017', 'mane29a'),
      ], 4);
      const giriScoreA = evaluateRefreshSupport(rA.e, rA.tp, rA.me.hand[0]);
      const maneScoreA = evaluateRefreshSupport(rA.e, rA.tp, rA.me.hand[5]);
      const scA = scoreOptions(rA.e, rA.tp);
      assert(giriScoreA <= -5 && scA.support_0 <= -5, `C6a ギリわるロボは <= -5 であるべき (ev=${giriScoreA}, sc=${scA.support_0})`);
      assert(maneScoreA <= -5 && scA.support_5 <= -5, `C6a マネちゃんは <= -5 であるべき (ev=${maneScoreA}, sc=${scA.support_5})`);
      const easyA = new HeuristicAI(rA.tp).choose(rA.e);
      assert(easyA !== 'support_0' && easyA !== 'support_5', `easy が良手札リフレッシュを誤爆 (${easyA})`);
      for (const d of ['normal', 'hard', 'master']) {
        const pick = createAIForDifficulty(rA.tp, d, { seed: 4242, maxTimeMs: 0 }).choose(rA.e);
        assert(pick !== 'support_0' && pick !== 'support_5', `${d} が良手札リフレッシュを誤爆 (${pick})`);
      }

      // (b) C6b: ライフ2(<=3)・自手札2枚・相手手札7枚 → ギリわるロボ 75〜95 で place より優先＆全難易度最優先
      const rBScore = setupRealMain(2, [
        cardCopy(lib, 'hBP07-094', 'giri29b'),
        cardCopy(lib, 'hBP07-036', 'd29b'),
      ], 7, 8);
      const giriScoreB = evaluateRefreshSupport(rBScore.e, rBScore.tp, rBScore.me.hand[0]);
      const scB = scoreOptions(rBScore.e, rBScore.tp);
      assert(giriScoreB >= 75 && giriScoreB <= 95, `C6b ギリわるロボは 75〜95 であるべき (${giriScoreB})`);
      assert(scB.support_0 > scB.place_1, `C6b ギリわるロボ(${scB.support_0})は place(${scB.place_1})を上回るべき`);
      const rBPick = setupRealMain(2, [
        cardCopy(lib, 'hBP07-094', 'giri29bp'),
        cardCopy(lib, 'hBP07-042', 'x2_29bp'),
      ], 7, 8);
      assertEq(new HeuristicAI(rBPick.tp).choose(rBPick.e), 'support_0', 'easy(0-ply) は C6b ギリわるロボを選ぶべき');
      for (const d of ['normal', 'hard', 'master']) {
        const pick = createAIForDifficulty(rBPick.tp, d, { seed: 4242, maxTimeMs: 0 }).choose(rBPick.e);
        assertEq(pick, 'support_0', `${d} は C6b ギリわるロボを選ぶべき (got ${pick})`);
      }

      // (c) 相手手札が少ない(1枚)と相手へドローを献上するため大幅減点
      const rLowOpp = setupRealMain(2, [
        cardCopy(lib, 'hBP07-094', 'giri29c'),
        cardCopy(lib, 'hBP07-036', 'd29c'),
      ], 1, 8);
      const giriLowOpp = evaluateRefreshSupport(rLowOpp.e, rLowOpp.tp, rLowOpp.me.hand[0]);
      assert(giriLowOpp < 10, `相手手札1枚時はハンデス加点なし・献上減点されるべき (${giriLowOpp})`);

      log(`giriA=${giriScoreA} maneA=${maneScoreA} | giriB=${giriScoreB}>place=${scB.place_1} | lowOpp=${giriLowOpp}`);
    });

    // ------------------------------------------------------------------
    // 30. アーツ付随特殊ダメKO / セルフバウンス / 先攻後攻初期センター / フレンドリーPC2枚展開
    // ------------------------------------------------------------------
    await testAsync('戦術30: 付随特殊ダメExactKO&2面KO・セルフバウンス連鎖・先攻/後攻別初期センター・フレンドリーPC2枚展開', async (log) => {
      // (a) C8: hBP07-039 ちゃまお 50 + センター特殊20 = 70 Exact KO
      const e8 = makeMainEngine(lib, regHaato, haatoMap, gozaruMap, { firstPlayer: 1, turn: 4, p0TurnCount: 2, p1TurnCount: 2 });
      e8.state.players[0].center = e8._createHolomem(cardCopy(lib, 'hBP07-039', 'c30_39'), 0);
      e8.state.players[0].center.cheers = makeCheers(lib, 'hY03-001', 2, 'cr30_39');
      e8.state.players[1].center = e8._createHolomem(cardCopy(lib, 'hBP01-092', 'o30_70'), 1); // HP70
      e8.state.players[1].collab = e8._createHolomem(cardCopy(lib, 'hBP06-023', 'o30_col'), 1);
      e8.state.step = 'performance';
      e8.state.pending = {
        type: 'performance', player: 0,
        options: [
          { id: 'art_c', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'center', index: 0 } },
          { id: 'art_l', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'collab', index: 0 } },
          { id: 'pass', kind: 'pass' },
        ],
      };
      const sc8 = scoreOptions(e8, 0);
      assert(sc8.art_c >= 100 && sc8.art_c > sc8.art_l + 60, `ちゃまお Exact KO(art_c=${sc8.art_c}) が art_l(${sc8.art_l}) を大幅上回るべき`);

      // (b) C4a: hBP07-042 純心タランテラ 80+40(センター120KO)+40(コラボ40KO) = 2面同時KO
      const e4 = makeMainEngine(lib, regHaato, haatoMap, gozaruMap, { firstPlayer: 1, turn: 6, p0TurnCount: 3, p1TurnCount: 3 });
      e4.state.players[0].center = e4._createHolomem(cardCopy(lib, 'hBP07-042', 'c30_42'), 0);
      e4.state.players[0].center.cheers = makeCheers(lib, 'hY03-001', 3, 'cr30_42');
      e4.state.players[0].holomemReturnedToDeckThisTurn = true;
      e4.state.players[1].center = e4._createHolomem(cardCopy(lib, 'hBP06-023', 'o30_4c'), 1);
      e4.state.players[1].center.damage = Math.max(0, e4.effectiveHp(e4.state.players[1].center) - 120);
      e4.state.players[1].collab = e4._createHolomem(cardCopy(lib, 'hBP06-023', 'o30_4l'), 1);
      e4.state.players[1].collab.damage = Math.max(0, e4.effectiveHp(e4.state.players[1].collab) - 40);
      e4.state.step = 'performance';
      e4.state.pending = {
        type: 'performance', player: 0,
        options: [
          { id: 'tar_c', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'center', index: 0 } },
          { id: 'tar_l', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'collab', index: 0 } },
          { id: 'hap_c', kind: 'art', zone: 'center', artIndex: 1, target: { zone: 'center', index: 0 } },
          { id: 'pass', kind: 'pass' },
        ],
      };
      const sc4 = scoreOptions(e4, 0);
      assert(sc4.tar_c > sc4.hap_c + 80 && sc4.tar_c > sc4.tar_l + 80,
        `純心タランテラ2面同時KO(${sc4.tar_c})が単体190(${sc4.hap_c})および誤対象(${sc4.tar_l})を大きく上回るべき`);

      // (c) セルフバウンス連鎖（ちゃま旅）＆最後の0エールDebutコラボ保護
      const eCh = makeMainEngine(lib, regHaato, haatoMap, gozaruMap, { firstPlayer: 1, turn: 6, p0TurnCount: 3, p1TurnCount: 3 });
      eCh.state.players[0].center = eCh._createHolomem(cardCopy(lib, 'hBP07-042', 'c30_ch'), 0);
      eCh.state.players[0].center.cheers = makeCheers(lib, 'hY03-001', 2, 'cr30_ch');
      eCh.state.players[0].back = [eCh._createHolomem(cardCopy(lib, 'hBP07-039', 'b30_39'), 0), eCh._createHolomem(cardCopy(lib, 'hBP03-031', 'b30_deb'), 0)];
      eCh.state.players[0].archive = [cardCopy(lib, 'hY03-001', 'ar30_ch')];
      eCh.state.players[0].hand = [cardCopy(lib, 'hBP07-096', 'chama30')];
      eCh.state.players[1].center = eCh._createHolomem(cardCopy(lib, 'hBP06-023', 'o30_ch'), 1);
      refreshMainPending(eCh, 0);
      const scCh = scoreOptions(eCh, 0);
      assert(scCh.support_0 >= 70 && scCh.collab_1 < 0,
        `ちゃま旅連鎖は高prior(>=70)かつ最後の0エールDebut不要コラボは負であるべき (sup=${scCh.support_0}, col=${scCh.collab_1})`);

      // (d) C1 / C1b: 先攻確定時のみ「後攻1T限定コラボDebut」初期センター制限解除（他コラボ持ちは温存維持）
      const mkPlace = (fp, cards) => {
        const e = new Engine({
          decks: [lib.buildGameDeck(haatoMap), lib.buildGameDeck(gozaruMap)],
          seed: 7, firstPlayer: fp, names: ['P0', 'P1'], registry: regHaato, cardLibrary: lib, stepPauses: false,
        });
        e.start();
        e.state.players[0].hand = cards;
        e.state.pending = {
          type: 'placementCenter', player: 0,
          options: cards.map((_, i) => ({ id: `c${i}`, handIndex: i })),
        };
        return e;
      };
      const eGo2 = mkPlace(1, [cardCopy(lib, 'hBP07-036', 'p36_2'), cardCopy(lib, 'hBP03-031', 'p31_2')]);
      assertEq(new HeuristicAI(0).choose(eGo2), 'c1', '後攻時は hBP07-036 をバック温存して hBP03-031 をセンターに置くべき');
      const eGo1 = mkPlace(0, [cardCopy(lib, 'hBP07-036', 'p36_1'), cardCopy(lib, 'hBP03-031', 'p31_1')]);
      assertEq(new HeuristicAI(0).choose(eGo1), 'c0', '先攻確定時は HP110/バトン0 の hBP07-036 をセンターに置くべき');
      // 他の常時コラボ効果も持つ Debut (hBP10-047) は先攻時でも温存ペナルティを維持
      const eMixed = mkPlace(0, [cardCopy(lib, 'hBP10-047', 'p47_1'), cardCopy(lib, 'hBP03-031', 'p31_m')]);
      const scMixed = scoreOptions(eMixed, 0);
      assert(scMixed.c0 < scMixed.c1, `別コラボ効果持ち(hBP10-047)は先攻でも温存されるべき (${JSON.stringify(scMixed)})`);

      // (e) C7: フレンドリーパソコン (hBP05-074) 2枚フル展開
      const eFpc = new Engine({
        decks: [lib.buildGameDeck(haatoMap), lib.buildGameDeck(gozaruMap)],
        seed: 7, firstPlayer: 0, names: ['P0', 'P1'], registry: regHaato, cardLibrary: lib, stepPauses: false,
      });
      eFpc.start();
      const sa0 = new HeuristicAI(0);
      const sa1 = new HeuristicAI(1);
      while (eFpc.state.phase !== 'ended' && eFpc.state.step !== 'main') {
        eFpc.apply((eFpc.state.pending.player === 0 ? sa0 : sa1).choose(eFpc));
      }
      const tp = eFpc.state.turnPlayer;
      const fp0 = eFpc.state.players[tp];
      fp0.back = [];
      fp0.hand = [cardCopy(lib, 'hBP05-074', 'fpc30'), cardCopy(lib, 'hBP07-096', 't30_1'), cardCopy(lib, 'hBP07-038', 't30_2')];
      fp0.deck = [cardCopy(lib, 'hBP03-031', 'd30_0'), cardCopy(lib, 'hBP03-031', 'd30_1'), cardCopy(lib, 'hBP03-031', 'd30_2'), cardCopy(lib, 'hSD01-016', 'ds30')];
      refreshMainPending(eFpc, tp);
      const fpcOpt = eFpc.state.pending.options.find((o) => o.kind === 'support' && o.handIndex === 0);
      eFpc.apply(fpcOpt.id);
      const fpcAi = createAIForDifficulty(tp, 'master', { seed: 42, maxTimeMs: 0 });
      let fpcGuard = 0;
      while (eFpc.state.pending?.type === 'effectChoice' && fpcGuard++ < 8) {
        if (eFpc.state.pending.request?.kind !== 'chooseCards') {
          eFpc.apply(new HeuristicAI(tp).choose(eFpc));
          break;
        }
        eFpc.apply(fpcAi.choose(eFpc));
      }
      assertEq(fp0.back.length, 2, `フレンドリーパソコンは空き5枠・余剰手札時に2枚フル展開すべき (actual=${fp0.back.length})`);

      log(`chamao=${sc8.art_c.toFixed(1)} tar=${sc4.tar_c.toFixed(1)}>${sc4.hap_c.toFixed(1)} | chama=${scCh.support_0}/col=${scCh.collab_1} | go2/go1 OK | fpcBack=${fp0.back.length}`);
    });

    // ------------------------------------------------------------------
    // 31. 第6弾全追加・変更経路の非公開領域 Proxy トラップ検査
    // ------------------------------------------------------------------
    await testAsync('戦術31: 第6弾強化ロジック全体が非公開領域(deck/life要素/cheerDeck/opp.hand要素/opp.deck)を一切参照しない', async (log) => {
      const e = makeMainEngine(lib, regHaato, haatoMap, gozaruMap, { firstPlayer: 1, turn: 8, p0TurnCount: 4, p1TurnCount: 4 });
      const p0 = e.state.players[0];
      const p1 = e.state.players[1];
      p0.center = e._createHolomem(cardCopy(lib, 'hBP03-031', 'px31_c'), 0);
      p0.center.cheers = makeCheers(lib, 'hY03-001', 2, 'px31_cr');
      p0.back = [e._createHolomem(cardCopy(lib, 'hBP07-039', 'px31_b1'), 0), e._createHolomem(cardCopy(lib, 'hBP03-031', 'px31_b2'), 0)];
      p0.archive = [cardCopy(lib, 'hY03-001', 'px31_ar')];
      p0.hand = [
        cardCopy(lib, 'hBP03-034', 'px31_buzz'),
        cardCopy(lib, 'hBP07-038', 'px31_n1'),
        cardCopy(lib, 'hBP07-094', 'px31_giri'),
        cardCopy(lib, 'hBP07-096', 'px31_chama'),
        cardCopy(lib, 'hBP07-036', 'px31_36'),
      ];
      p1.center = e._createHolomem(cardCopy(lib, 'hBP06-027', 'px31_oc'), 1);
      p1.center.cheers = makeCheers(lib, 'hY02-001', 3, 'px31_og');
      p1.collab = e._createHolomem(cardCopy(lib, 'hBP06-023', 'px31_ol'), 1);
      p1.back = [e._createHolomem(cardCopy(lib, 'hBP07-042', 'px31_ob'), 1)];
      p1.back[0].cheers = makeCheers(lib, 'hY03-001', 2, 'px31_obr');
      refreshMainPending(e, 0);

      let trapHits = 0;
      const trap = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            trapHits++;
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            trapHits++;
            throw new Error(`非公開領域 ${label} が反復参照された！`);
          }
          return target[prop];
        },
      });
      p0.deck = trap('p0.deck', Math.max(10, p0.deck.length));
      p0.life = trap('p0.life', 2);
      p0.cheerDeck = trap('p0.cheerDeck', p0.cheerDeck.length);
      p1.deck = trap('p1.deck', p1.deck.length);
      p1.hand = trap('p1.hand', 7);
      p1.life = trap('p1.life', 4);

      const ev = evaluateState(e, 0, { cardLibrary: lib });
      assert(Number.isFinite(ev.total), 'evaluateState が Proxy 下で有限値を返すべき');
      const reach = estimateOppReachDamage(e, p1, 1, lib.getByNumber('hBP03-034'));
      assert(reach.maxTurnTotal > 0, 'estimateOppReachDamage が Proxy 下で動作すべき');
      const scMain = scoreOptions(e, 0);
      assert(Object.keys(scMain).length > 0, 'scoreOptions(main) が Proxy 下で動作すべき');
      const giriVal = evaluateRefreshSupport(e, 0, p0.hand[2]);
      assert(Number.isFinite(giriVal), 'evaluateRefreshSupport が Proxy 下で動作すべき');

      // パフォーマンス（アーツ付随特殊ダメ解析）
      const p0CenterSaved = p0.center;
      p0.center = e._createHolomem(cardCopy(lib, 'hBP07-042', 'px31_42'), 0);
      p0.center.cheers = makeCheers(lib, 'hY03-001', 3, 'px31_42r');
      const scPerf = scoreOptions(e, 0, {
        type: 'performance', player: 0,
        options: [
          { id: 'tar_c', kind: 'art', zone: 'center', artIndex: 0, target: { zone: 'center', index: 0 } },
          { id: 'pass', kind: 'pass' },
        ],
      });
      assert(Number.isFinite(scPerf.tar_c), 'scoreOptions(performance) が Proxy 下で動作すべき');
      p0.center = p0CenterSaved;

      // 初期配置（placementCenter）
      const scPlace = scoreOptions(e, 0, {
        type: 'placementCenter', player: 0,
        options: [{ id: 'c0', handIndex: 4 }, { id: 'c1', handIndex: 0 }],
      });
      assert(Number.isFinite(scPlace.c0), 'scoreOptions(placementCenter) が Proxy 下で動作すべき');

      assertEq(trapHits, 0, '非公開領域へのアクセスは0回であるべき');
      log(`ev=${ev.total.toFixed(1)} reach=${reach.maxSingle}/${reach.maxTurnTotal} giri=${giriVal} tar=${scPerf.tar_c.toFixed(1)} | trapHits=${trapHits}`);
    });

    // ------------------------------------------------------------------
    // 32. P1検証: 前提未達任意コスト空払い防止・弾薬温存・2枚破棄KO/過剰停止・エール破棄ドロー/倍率
    // ------------------------------------------------------------------
    await testAsync('戦術32: P1任意コスト空払い防止(052)・弾薬温存＆ExactKO停止(030)・エール破棄報酬連動(083/hSD11-006)', async (log) => {
      let uidSeq = 1;
      const mc = (num) => cardCopy(lib, num, `t32_${uidSeq++}`);
      const mh = (e, ownerIdx, nums, { cheers = [], attachments = [], damage = 0 } = {}) => {
        const h = e._createHolomem(mc(nums[0]), ownerIdx);
        h.stack = nums.map((n) => mc(n));
        h.cheers = cheers.map((n) => mc(n));
        h.attachments = attachments.map((n) => mc(n));
        h.damage = damage;
        return h;
      };
      const runArt = (e, num, artName, targetPos = { zone: 'center', index: 0 }) => {
        const p0 = e.state.players[0];
        const p1 = e.state.players[1];
        const art = p0.center.stack[0].arts.find((a) => a.name === artName);
        const target = e._holomemAt(p1, targetPos);
        e.state.step = 'performance';
        e.state.turnPlayer = 0;
        e._runEffect(
          regHbp10.getArt(num, artName),
          { playerIdx: 0, sourceCard: p0.center.stack[0], sourceHolomem: p0.center, artObj: art, artTarget: target, artTargetPos: targetPos },
          () => { e.state.pending = null; },
        );
      };

      // (a) hBP10-052: #文化=2 (<5) は confirm=no (-50), #文化=5 かつ非Debut2体は confirm=yes (>=100)
      const eR2 = makeMainEngine(lib, regHbp10, radenMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eR2.state.players[0].center = mh(eR2, 0, ['hBP10-052', 'hBP10-050', 'hBP10-046'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001', 'hY04-001'] });
      eR2.state.players[0].archive = [mc('hBP10-093'), mc('hBP10-094')];
      eR2.state.players[0].holoPower = Array.from({ length: 8 }, () => mc('hBP04-020'));
      eR2.state.players[1].center = mh(eR2, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048']);
      runArt(eR2, 'hBP10-052', 'マジ雅じゃんそれ～！');
      const scR2 = scoreOptions(eR2, 0);
      assert(scR2.yes <= -40 && scR2.no === 0, `052 #文化<5 は no を選ぶべき (${JSON.stringify(scR2)})`);
      assertEq(new HeuristicAI(0).choose(eR2), 'no', '052 #文化<5 で空払いしてはならない');

      const eR3 = makeMainEngine(lib, regHbp10, radenMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eR3.state.players[0].center = mh(eR3, 0, ['hBP10-052', 'hBP10-050', 'hBP10-046'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001', 'hY04-001'] });
      eR3.state.players[0].archive = [mc('hBP10-093'), mc('hBP10-093'), mc('hBP10-094'), mc('hBP10-094'), mc('hBP10-094')];
      eR3.state.players[0].holoPower = Array.from({ length: 8 }, () => mc('hBP04-020'));
      eR3.state.players[1].center = mh(eR3, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048']);
      eR3.state.players[1].back = [
        mh(eR3, 1, ['hBP06-026', 'hBP01-048'], { damage: 150 }),
        mh(eR3, 1, ['hSD06-005', 'hBP01-048'], { damage: 40 }),
      ];
      runArt(eR3, 'hBP10-052', 'マジ雅じゃんそれ～！');
      const scR3 = scoreOptions(eR3, 0);
      assert(scR3.yes >= 100, `052 #文化>=5 は yes 高評価であるべき (${JSON.stringify(scR3)})`);
      assertEq(new HeuristicAI(0).choose(eR3), 'yes', '052 #文化>=5 で発動すべき');

      // (b) hBP10-030: P_luna_1 弾薬PCを greedy shortcut で消費せず pass ＆ P_luna_2 2枚破棄 Exact KO (190) / 140HPでは1枚停止
      const eL1 = makeMainEngine(lib, regHbp10, lunaMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eL1.state.players[0].center = mh(eL1, 0, ['hBP10-030', 'hBP10-029', 'hBP10-028'], { cheers: ['hY02-001', 'hY02-001'] });
      eL1.state.players[0].back = [mh(eL1, 0, ['hBP06-028']), mh(eL1, 0, ['hBP06-028']), mh(eL1, 0, ['hBP06-028'])];
      eL1.state.players[0].hand = [mc('hBP01-104'), mc('hSD01-018')];
      eL1.state.players[1].center = mh(eL1, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { damage: 10, cheers: ['hY02-001', 'hY02-001', 'hY02-001'] });
      refreshMainPending(eL1, 0);
      const scL1 = scoreOptions(eL1, 0);
      assert(scL1.support_0 < 0 && scL1.support_1 < 0, `030 Exact KO弾薬PCは負値で温存すべき (${JSON.stringify(scL1)})`);
      const picksL1 = pickForDiffs(eL1);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksL1[d], 'pass', `${d} は030のKO弾薬PCを消費せず pass すべき (got ${picksL1[d]})`);
      }

      const eL2 = makeMainEngine(lib, regHbp10, lunaMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eL2.state.players[0].center = mh(eL2, 0, ['hBP10-030', 'hBP10-029', 'hBP10-028'], { cheers: ['hY02-001', 'hY02-001'] });
      eL2.state.players[0].back = [mh(eL2, 0, ['hBP06-028'])];
      eL2.state.players[0].hand = [mc('hBP01-104'), mc('hSD01-018')];
      eL2.state.players[1].center = mh(eL2, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { damage: 10 }); // rem 190
      runArt(eL2, 'hBP10-030', '姫は強きパソコンを所望する');
      const hAi = new HeuristicAI(0);
      while (eL2.state.pending) eL2.apply(hAi.choose(eL2));
      assertEq(eL2.state.players[0].hand.length, 0, '030 相手残190ではPC2枚とも破棄して200点KOすべき');

      const eL2Stop = makeMainEngine(lib, regHbp10, lunaMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eL2Stop.state.players[0].center = mh(eL2Stop, 0, ['hBP10-030', 'hBP10-029', 'hBP10-028'], { cheers: ['hY02-001', 'hY02-001'] });
      eL2Stop.state.players[0].back = [mh(eL2Stop, 0, ['hBP06-028'])];
      eL2Stop.state.players[0].hand = [mc('hBP01-104'), mc('hSD01-018')];
      eL2Stop.state.players[1].center = mh(eL2Stop, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { damage: 60 }); // rem 140
      runArt(eL2Stop, 'hBP10-030', '姫は強きパソコンを所望する');
      while (eL2Stop.state.pending) eL2Stop.apply(hAi.choose(eL2Stop));
      assertEq(eL2Stop.state.players[0].hand.length, 1, '030 相手残140ではPC1枚(150KO)でピタリ停止すべき');

      // (c) hBP10-083 (2破棄2ドロー+SP60KO) ＆ hSD11-006 (倍率+80×2枚=200KOで3枚目残し)
      const eN2 = makeMainEngine(lib, regHbp10, nikoMap, gozaruMap, { firstPlayer: 0, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      eN2.state.players[0].center = mh(eN2, 0, ['hBP10-083', 'hSD11-002'], { cheers: ['hY06-001', 'hY06-001'] });
      eN2.state.players[0].holoPower = [mc('hSD11-002'), mc('hSD11-002')];
      eN2.state.players[1].center = mh(eN2, 1, ['hBP06-026', 'hBP01-048'], { damage: 150 }); // rem 100
      runArt(eN2, 'hBP10-083', '笑いに捧げた人生');
      const scN2 = scoreOptions(eN2, 0);
      assert(scN2.yes >= 50, `083 2破棄2ドロー+SP60KO は高評価yesであるべき (${JSON.stringify(scN2)})`);
      assertEq(hAi.choose(eN2), 'yes', '083 で yes を選ぶべき');

      const eN3 = makeMainEngine(lib, regHbp10, nikoMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eN3.state.players[0].center = mh(eN3, 0, ['hSD11-006', 'hSD11-005', 'hSD11-002'], { cheers: ['hY06-001', 'hY06-001', 'hY06-001'] });
      eN3.state.players[0].back = [mh(eN3, 0, ['hBP10-084', 'hSD11-005', 'hSD11-002'])];
      eN3.state.players[0].holoPower = [mc('hSD11-002'), mc('hSD11-002')];
      eN3.state.players[1].center = mh(eN3, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { damage: 20 }); // rem 180
      runArt(eN3, 'hSD11-006', '虎嘯風生');
      let guard = 0;
      while (eN3.state.pending && guard++ < 8) eN3.apply(hAi.choose(eN3));
      assertEq(eN3.state.players[0].center.cheers.length, 1, 'hSD11-006(084共存)は黄2枚破棄(200KO)で3枚目を残すべき');

      log(`raden=${scR2.yes}/${scR3.yes} | luna=${JSON.stringify(picksL1)},hand=0/1 | niko2=${scN2.yes},niko3Left=${eN3.state.players[0].center.cheers.length}`);
    });

    // ------------------------------------------------------------------
    // 33. P2検証: cheerCountMultiplier 過剰エール回避 ＆ 条件付き装備・downLifeAdd 統合
    // ------------------------------------------------------------------
    await testAsync('戦術33: P2エール2枚扱い過剰付与回避(084)＆条件付き装備非適格回避・downLifeAdd統合(ティラノ/ライフル)', async (log) => {
      let uidSeq = 1;
      const mc = (num) => cardCopy(lib, num, `t33_${uidSeq++}`);
      const mh = (e, ownerIdx, nums, { cheers = [], attachments = [] } = {}) => {
        const h = e._createHolomem(mc(nums[0]), ownerIdx);
        h.stack = nums.map((n) => mc(n));
        h.cheers = cheers.map((n) => mc(n));
        h.attachments = attachments.map((n) => mc(n));
        return h;
      };

      // (a) hBP10-084 黄2枚(=実質4枚>=コスト3)は過剰減点、バック083(0枚)へ配分
      const eN1 = makeMainEngine(lib, regHbp10, nikoMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eN1.state.players[0].center = mh(eN1, 0, ['hBP10-084', 'hSD11-005', 'hSD11-002'], { cheers: ['hY06-001', 'hY06-001'] });
      eN1.state.players[0].back = [mh(eN1, 0, ['hBP10-083', 'hSD11-002'])];
      eN1.state.players[1].center = mh(eN1, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001'] });
      eN1.state.step = 'cheer';
      eN1.state.pending = {
        type: 'attachCheer', player: 0, cheer: mc('hY06-001'),
        options: [
          { id: 'cheer_center_0', pos: { zone: 'center', index: 0 } },
          { id: 'cheer_back_0', pos: { zone: 'back', index: 0 } },
        ],
      };
      const scN1 = scoreOptions(eN1, 0);
      assert(scN1.cheer_center_0 < -50 && scN1.cheer_back_0 > 0, `084(実質4黄)への3枚目は大幅負、バック083へ振るべき (${JSON.stringify(scN1)})`);
      const picksN1 = pickForDiffs(eN1);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksN1[d], 'cheer_back_0', `${d} が実質充足済みの084に過剰エールを貼った (${picksN1[d]})`);
      }

      // (b) ティラノサウルス: downLifeAdd=+2 認識、非適格1st 035 装着回避、本命2nd 039 優先
      const eA1 = makeMainEngine(lib, regHbp10, akiMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eA1.state.players[0].center = mh(eA1, 0, ['hBP10-039', 'hBP10-035', 'hBP01-032'], { cheers: ['hY03-001', 'hY03-001', 'hY03-001'] });
      eA1.state.players[0].collab = mh(eA1, 0, ['hBP10-036', 'hBP10-033'], { cheers: ['hY03-001'] });
      eA1.state.players[0].back = [
        mh(eA1, 0, ['hBP10-038', 'hBP10-035', 'hBP01-032']),
        mh(eA1, 0, ['hBP10-035', 'hBP01-032']),
      ];
      eA1.state.players[0].usedCollabThisTurn = true;
      eA1.state.players[0].hand = [mc('hBP10-100')];
      eA1.state.players[1].center = mh(eA1, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001'] });
      eA1.state.players[1].collab = mh(eA1, 1, ['hBP01-048']);
      refreshMainPending(eA1, 0);
      const scA1 = scoreOptions(eA1, 0);
      assert(scA1.support_0_center_0 >= 90, `2nd 039 へのティラノ装着は高評価であるべき (${scA1.support_0_center_0})`);
      assert(scA1.support_0_back_1 <= -60, `非適格 1st 035 へのティラノ装着は <= -60 であるべき (${scA1.support_0_back_1})`);
      assertEq(new HeuristicAI(0).choose(eA1), 'support_0_center_0', 'easy は2nd 039にティラノを装着すべき');
      const picksA1 = pickForDiffs(eA1, ['hard', 'master']);
      for (const d of ['hard', 'master']) {
        assertEq(picksA1[d], 'support_0_center_0', `${d} は2nd 039にティラノを装着すべき (got ${picksA1[d]})`);
      }
      const normA1 = createAIForDifficulty(0, 'normal', { seed: 4242, maxTimeMs: 0, noiseTemperature: 0 }).choose(eA1);
      assertEq(normA1, 'support_0_center_0', `normal(ノイズ0) は2nd 039にティラノを装着すべき (got ${normA1})`);
      const normNoisy = createAIForDifficulty(0, 'normal', { seed: 4242, maxTimeMs: 0 }).choose(eA1);
      assert(normNoisy !== 'support_0_back_1' && normNoisy !== 'support_0_collab_0', `normal が非適格ホストにティラノを装着してはならない (${normNoisy})`);
      eA1.state.players[0].center.attachments.push(mc('hBP10-100'));
      assertEq(expectedLifeLossOf(eA1.state.players[0].center, eA1, 0), 3, '2ndアキ+ティラノのダウン時ライフ喪失は3であるべき');

      // (c) ライフル (hBP10-102): ◆1st以上条件を満たさない Debut 装着回避
      const eT = makeMainEngine(lib, regHbp10, tsuzuriMap, gozaruMap, { firstPlayer: 0, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      eT.state.players[0].center = mh(eT, 0, ['hBP10-072'], { cheers: ['hY06-001'] });
      eT.state.players[0].hand = [mc('hBP10-102')];
      eT.state.players[1].center = mh(eT, 1, ['hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      refreshMainPending(eT, 0);
      const scRifle = scoreOptions(eT, 0);
      assert(scRifle.support_0_center_0 <= -60, `1st以上条件のライフルをDebutへ装着する手は <= -60 であるべき (${scRifle.support_0_center_0})`);

      log(`niko1=${scN1.cheer_center_0}/${scN1.cheer_back_0} | aki=${scA1.support_0_center_0}/${scA1.support_0_back_1} | rifle=${scRifle.support_0_center_0}`);
    });

    // ------------------------------------------------------------------
    // 34. P3検証: コラボ攻撃ロック解除&誘導 / ダイス6固定SP / 可変特殊ダメSP / 墓地#文化閾値
    // ------------------------------------------------------------------
    await testAsync('戦術34: P3コラボ攻撃解除＆誘導(036)・ダイス6固定SP(幸運兎)・エール比例SP(お届け)・墓地#タグ閾値(093/094)', async (log) => {
      let uidSeq = 1;
      const mc = (num) => cardCopy(lib, num, `t34_${uidSeq++}`);
      const mh = (e, ownerIdx, nums, { cheers = [], attachments = [], damage = 0 } = {}) => {
        const h = e._createHolomem(mc(nums[0]), ownerIdx);
        h.stack = nums.map((n) => mc(n));
        h.cheers = cheers.map((n) => mc(n));
        h.attachments = attachments.map((n) => mc(n));
        h.damage = damage;
        return h;
      };

      // (a) hBP10-036 コラボ: センター039(ティラノ装着済)の攻撃ロック解除 ＋ 誘導(collabThreat=0)
      const eA3 = makeMainEngine(lib, regHbp10, akiMap, gozaruMap, { firstPlayer: 0, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      eA3.state.players[0].center = mh(eA3, 0, ['hBP10-039', 'hBP10-035', 'hBP01-032'], { cheers: ['hY03-001', 'hY03-001', 'hY03-001'], attachments: ['hBP10-100'] });
      eA3.state.players[0].back = [
        mh(eA3, 0, ['hBP10-036', 'hBP10-033'], { cheers: ['hY03-001'] }),
        mh(eA3, 0, ['hBP01-032']),
      ];
      eA3.state.players[1].center = mh(eA3, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001'] });
      eA3.state.players[1].collab = mh(eA3, 1, ['hBP01-048']);
      eA3.state.players[1].back = [mh(eA3, 1, ['hBP01-048'])];
      refreshMainPending(eA3, 0);
      const scA3 = scoreOptions(eA3, 0);
      assert(scA3.collab_0 > scA3.collab_1 && scA3.collab_0 >= 100 && scA3.collab_1 > 0,
        `036誘導コラボ>バニラコラボ>0であるべき (${JSON.stringify(scA3)})`);
      assertEq(new HeuristicAI(0).choose(eA3), 'collab_0', '036誘導コラボを最優先に選ぶべき');
      const eA3After = eA3.clone();
      eA3After.apply('collab_0');
      const thA3 = evaluateIncomingThreat(eA3After, eA3After.state.players[1], 1, eA3After.state.players[0], { extraCheers: 1, includeBackAttackers: true });
      assertEq(thA3.collabThreat, 0, '036誘導時は oppArtsTargetRestrict により collabThreat=0 であるべき');

      // (b) ダイス6固定SP『幸運兎』: 在場時高評価(45〜75) / 不在・先攻1T時 <= -15 で pass
      const eP2 = makeMainEngine(lib, regHbp10, pekoraMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eP2.state.players[0].center = mh(eP2, 0, ['hBP10-017', 'hBP05-015', 'hBP10-015'], { cheers: ['hY01-001', 'hY01-001', 'hY01-001'] });
      eP2.state.players[0].collab = mh(eP2, 0, ['hBP10-017', 'hBP05-015', 'hBP10-015']);
      eP2.state.players[0].usedCollabThisTurn = true;
      eP2.state.players[0].holoPower = [mc('hBP01-038'), mc('hBP01-038'), mc('hBP01-038')];
      eP2.state.players[0].hand = [mc('hBP05-015'), mc('hBP05-016')];
      eP2.state.modifiers.push({ kind: 'spOshiCostOverride', ownerIdx: 0, match: (sk) => !!sk?.text?.includes('幸運兎') || sk?.name === '幸運兎', cost: 1, description: 'test' });
      eP2.state.players[1].center = mh(eP2, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001'] });
      refreshMainPending(eP2, 0);
      const scP2 = scoreOptions(eP2, 0);
      assert(scP2.oshi_1 >= 45 && scP2.oshi_1 <= 75, `幸運兎SPはダイスアタッカー在場時 45〜75 であるべき (${scP2.oshi_1})`);
      assert(scP2.bloom_1_center_0 < 0, `3エール017→4エール05-016の自爆ブルームは負であるべき (${scP2.bloom_1_center_0})`);

      const eP3 = makeMainEngine(lib, regHbp10, pekoraMap, gozaruMap, { firstPlayer: 0, turn: 1, p0TurnCount: 1, p1TurnCount: 0 });
      eP3.state.players[0].center = mh(eP3, 0, ['hBP10-015'], { cheers: ['hY01-001'] });
      eP3.state.players[0].holoPower = [mc('hBP01-038'), mc('hBP01-038'), mc('hBP01-038')];
      eP3.state.players[1].center = mh(eP3, 1, ['hBP01-048']);
      refreshMainPending(eP3, 0);
      const picksP3 = pickForDiffs(eP3);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksP3[d], 'pass', `${d} は攻撃不能/ダイス不在時に幸運兎SPを空撃ちしないべき (${picksP3[d]})`);
      }

      // (c) 相手エール比例SP『お届けの報酬』: 1エール(30点非KO)温存 / 5エール(150点KO)高評価
      const eTLow = makeMainEngine(lib, regHbp10, tsuzuriMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eTLow.state.players[0].center = mh(eTLow, 0, ['hBP10-078', 'hBP10-075', 'hBP10-072'], { cheers: ['hY06-001', 'hY06-001'] });
      eTLow.state.players[0].holoPower = [mc('hBP10-072'), mc('hBP10-072')];
      eTLow.state.players[1].center = mh(eTLow, 1, ['hBP06-026', 'hBP01-048'], { cheers: ['hY02-001'] });
      refreshMainPending(eTLow, 0);
      const scTLow = scoreOptions(eTLow, 0);
      assert(scTLow.oshi_1 < 0, `相手1エール(30点)でのお届けの報酬SPは負で温存すべき (${scTLow.oshi_1})`);
      for (const d of ['normal', 'hard', 'master']) {
        assert(pickForDiffs(eTLow, [d])[d] !== 'oshi_1', `${d} は1エール相手へSPを空撃ちしないべき`);
      }

      const eTHigh = makeMainEngine(lib, regHbp10, tsuzuriMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eTHigh.state.players[0].center = mh(eTHigh, 0, ['hBP10-078', 'hBP10-075', 'hBP10-072'], { cheers: ['hY06-001', 'hY06-001'] });
      eTHigh.state.players[0].holoPower = [mc('hBP10-072'), mc('hBP10-072')];
      eTHigh.state.players[1].center = mh(eTHigh, 1, ['hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001', 'hY02-001', 'hY02-001'], damage: 100 });
      refreshMainPending(eTHigh, 0);
      const scTHigh = scoreOptions(eTHigh, 0);
      assert(scTHigh.oshi_1 >= 90, `相手5エール(150点KO)でのお届けの報酬SPは高評価であるべき (${scTHigh.oshi_1})`);

      // (d) 墓地 #文化 4→5枚閾値到達ボーナス (hBP10-093 / hBP10-094)
      const eRa = makeMainEngine(lib, regHbp10, radenMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eRa.state.players[0].center = mh(eRa, 0, ['hBP10-052', 'hBP10-050', 'hBP10-046'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001', 'hY04-001'] });
      eRa.state.players[0].archive = [mc('hBP10-093'), mc('hBP10-093'), mc('hBP10-094'), mc('hBP10-094')];
      eRa.state.players[0].holoPower = Array.from({ length: 10 }, () => mc('hBP04-020'));
      eRa.state.players[0].hand = [mc('hSD01-016'), mc('hBP10-093'), mc('hBP10-094')];
      eRa.state.players[1].center = mh(eRa, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      refreshMainPending(eRa, 0);
      const scRa4 = scoreOptions(eRa, 0);
      eRa.state.players[0].archive.push(mc('hBP10-094'));
      const scRa5 = scoreOptions(eRa, 0);
      assert(scRa4.support_1 > scRa4.support_0 + 25, `#文化=4 では093(${scRa4.support_1})がのどか(${scRa4.support_0})を大きく上回るべき`);
      assert(scRa4.support_2 - scRa5.support_2 >= 25, `#文化=4→5 到達で094評価が大きく跳ねるべき (${scRa4.support_2} vs ${scRa5.support_2})`);

      log(`aki3=${scA3.collab_0}>${scA3.collab_1} | pek2=${scP2.oshi_1},brick=${scP2.bloom_1_center_0} | tsuz=${scTLow.oshi_1}/${scTHigh.oshi_1} | raden=${scRa4.support_1}/${scRa4.support_2}`);
    });

    // ------------------------------------------------------------------
    // 35. P4検証: 反応型推しHP保護(E6)・2枚サーチ推し均衡(P_aki_2)・初期ライフ10正規化(P_ririka_1)・山札差deckOutRisk
    // ------------------------------------------------------------------
    await testAsync('戦術35: P4反応型推しHP保護(E6)・2枚サーチ推し発動(P_aki_2)・初期ライフ10非飽和(P_ririka_1)・段階的deckOutRisk', async (log) => {
      let uidSeq = 1;
      const mc = (num) => cardCopy(lib, num, `t35_${uidSeq++}`);
      const mh = (e, ownerIdx, nums, { cheers = [], attachments = [], damage = 0 } = {}) => {
        const h = e._createHolomem(mc(nums[0]), ownerIdx);
        h.stack = nums.map((n) => mc(n));
        h.cheers = cheers.map((n) => mc(n));
        h.attachments = attachments.map((n) => mc(n));
        h.damage = damage;
        return h;
      };

      // (a) E6: hBP10-001 反応型推しスキル(onDamageDealtOshiSkills コスト3)圏内のホロパワー消費(コラボPC)抑止
      const e6 = makeMainEngine(lib, regHbp10, botanMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      e6.state.players[0].center = mh(e6, 0, ['hBP10-013', 'hBP10-011', 'hBP10-008'], { cheers: ['hY01-001', 'hY01-001'] });
      e6.state.players[0].collab = mh(e6, 0, ['hBP10-012', 'hBP10-011', 'hBP10-008'], { cheers: ['hY01-001'] });
      e6.state.players[0].usedCollabThisTurn = true;
      e6.state.players[0].holoPower = [mc('hBP10-008'), mc('hBP10-008'), mc('hBP10-008')];
      e6.state.players[0].hand = [mc('hBP09-090')];
      e6.state.players[1].center = mh(e6, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001'] });
      e6.state.players[1].back = [mh(e6, 1, ['hBP01-048'])];
      refreshMainPending(e6, 0);
      const scE6 = scoreOptions(e6, 0);
      assert(scE6.support_0 < 0, `E6 反応型コスト3圏内のコラボPCは負値であるべき (${scE6.support_0})`);
      assertEq(new HeuristicAI(0).choose(e6), 'pass', 'E6 easy(決定的) はコラボPCを使わず pass すべき');
      const e6Aft = e6.clone();
      e6Aft.state.players[0].holoPower.pop();
      e6Aft.state.players[0].hand = [mc('hBP10-008')];
      assert(evaluateState(e6Aft, 0).parts.oshi < evaluateState(e6, 0).parts.oshi - 20,
        'E6 HP3→2割れは evaluateState.parts.oshi で大幅減点されるべき');
      const picksE6 = pickForDiffs(e6, ['normal', 'hard', 'master']);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksE6[d], 'pass', `${d} は E6 で反応型HP3を割らず pass すべき (got ${picksE6[d]})`);
      }

      // (b) P_aki_2: 手札 #恐竜ツール0枚・HP2枚時の2枚サーチ推しスキル『最強テイマー』発動
      const eA2 = makeMainEngine(lib, regHbp10, akiMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eA2.state.players[0].center = mh(eA2, 0, ['hBP10-039', 'hBP10-035', 'hBP01-032'], { cheers: ['hY03-001', 'hY03-001', 'hY03-001'] });
      eA2.state.players[0].collab = mh(eA2, 0, ['hBP10-036', 'hBP01-032'], { cheers: ['hY03-001'] });
      eA2.state.players[0].usedCollabThisTurn = true;
      eA2.state.players[0].hand = [];
      eA2.state.players[0].holoPower = [mc('hBP01-032'), mc('hBP01-032')];
      eA2.state.players[0].deck = [
        ...Array.from({ length: 4 }, () => mc('hBP10-100')),
        ...Array.from({ length: 4 }, () => mc('hBP10-101')),
        ...Array.from({ length: 22 }, () => mc('hBP01-032')),
      ];
      eA2.state.players[1].center = mh(eA2, 1, ['hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      eA2.state.players[1].back = [mh(eA2, 1, ['hBP01-048'])];
      refreshMainPending(eA2, 0);
      const scA2 = scoreOptions(eA2, 0);
      assert(scA2.oshi_0 > 0, `P_aki_2 最強テイマーは正評価であるべき (${scA2.oshi_0})`);
      const eA2After = eA2.clone();
      eA2After.state.players[0].holoPower = [];
      eA2After.state.players[0].hand.push(mc('hBP10-100'), mc('hBP10-101'));
      assert(evaluateState(eA2After, 0).total > evaluateState(eA2, 0).total,
        'P_aki_2 2種#恐竜ツール獲得は SP貯蓄減を上回り純増であるべき');
      const picksA2 = pickForDiffs(eA2, ['normal', 'hard', 'master']);
      for (const d of ['normal', 'hard', 'master']) {
        assertEq(picksA2[d], 'oshi_0', `${d} は P_aki_2 で『最強テイマー』(oshi_0) を発動すべき (got ${picksA2[d]})`);
      }

      // (c) P_ririka_1: initialLife=10 の開幕 winProb 非飽和（< 0.80）＆展開勾配確認
      const eRi = makeMainEngine(lib, regHbp10, ririkaMap, gozaruMap, { firstPlayer: 0, turn: 1, p0TurnCount: 1, p1TurnCount: 0 });
      eRi.state.players[0].initialLife = eRi.state.players[0].life.length;
      eRi.state.players[1].initialLife = eRi.state.players[1].life.length;
      eRi.state.players[0].center = mh(eRi, 0, ['hBP10-059'], { cheers: ['hY05-001'] });
      eRi.state.players[0].hand = [mc('hBP10-059'), mc('hSD01-016')];
      eRi.state.players[1].center = mh(eRi, 1, ['hBP01-048']);
      const evRi0 = evaluateState(eRi, 0);
      const wpRi0 = evaluateWinProb(eRi, 0);
      assert(wpRi0 > 0.40 && wpRi0 < 0.80, `P_ririka_1 開幕 winProb は非飽和(0.40〜0.80)であるべき (${wpRi0.toFixed(4)})`);
      assert(evRi0.parts.life < 120, `P_ririka_1 parts.life は +600 暴走せず正規化されるべき (${evRi0.parts.life.toFixed(1)})`);
      const eRi1 = eRi.clone();
      eRi1.state.players[0].back.push(mh(eRi1, 0, ['hBP10-059']));
      const wpRi1 = evaluateWinProb(eRi1, 0);
      assert(wpRi1 > wpRi0 + 0.02, `P_ririka_1 盤面展開による winProb 勾配が十分効くべき (${wpRi0.toFixed(4)} -> ${wpRi1.toFixed(4)})`);

      // (d) 公開山札枚数差による段階的 deckOutRisk
      assertEq(deckOutRisk(8, 9), 0, '山札差が小さい(8 vs 9)時は通常通り 0 であるべき');
      assertEq(deckOutRisk(12, 22), 0, '残11枚超(12 vs 22)はまだ 0 であるべき');
      assert(deckOutRisk(8, 18) < 0 && deckOutRisk(5, 18) < deckOutRisk(8, 18),
        `山札大幅劣勢(<=10枚)で段階的に警戒ペナルティが強まるべき (8:${deckOutRisk(8, 18)}, 5:${deckOutRisk(5, 18)})`);

      log(`E6=${scE6.support_0}/${JSON.stringify(picksE6)} | aki2=${JSON.stringify(picksA2)} | ririka=${wpRi0.toFixed(3)}->${wpRi1.toFixed(3)}(life=${evRi0.parts.life.toFixed(1)}) | deckRisk=${deckOutRisk(8, 18)}/${deckOutRisk(5, 18)}`);
    });

    // ------------------------------------------------------------------
    // 36. P5検証: 4連撃reArts&N回目順序(E4)・強制退避ロック(E8)・6エール集中・エール押し付け閾値・フレンドリーPC2枚展開
    // ------------------------------------------------------------------
    await testAsync('戦術36: P5 4連撃reArts順序(E4全難易度)・スタンコンボ(E8)・6エール集中・相手エール閾値・フレンドリーPC2枚', async (log) => {
      let uidSeq = 1;
      const mc = (num) => cardCopy(lib, num, `t36_${uidSeq++}`);
      const mh = (e, ownerIdx, nums, { cheers = [], attachments = [], damage = 0 } = {}) => {
        const h = e._createHolomem(mc(nums[0]), ownerIdx);
        h.stack = nums.map((n) => mc(n));
        h.cheers = cheers.map((n) => mc(n));
        h.attachments = attachments.map((n) => mc(n));
        h.damage = damage;
        return h;
      };

      // (a) E4: コラボ2連撃(ラッシュ！) → センター(どんどん行こうか[3回目] → ずっと、ぼターン！[4回目] 200点KO) を全4難易度で実行
      const e4Summary = {};
      for (const diff of ['easy', 'normal', 'hard', 'master']) {
        const e4 = makeMainEngine(lib, regHbp10, botanMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
        e4.state.players[0].center = mh(e4, 0, ['hBP10-013', 'hBP10-011', 'hBP10-008'], { cheers: ['hY01-001', 'hY01-001'] });
        e4.state.players[0].collab = mh(e4, 0, ['hBP10-012', 'hBP10-011', 'hBP10-008'], { cheers: ['hY01-001'] });
        e4.state.players[0].holoPower = [mc('hBP10-008'), mc('hBP10-008'), mc('hBP10-008')];
        e4.state.players[1].center = mh(e4, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001'] });
        e4.state.players[1].back = [mh(e4, 1, ['hBP01-048'])];
        e4.state.step = 'performance';
        e4.state.perfUsed = { center: false, collab: false };
        e4.state.perfUsedBy = { center: null, collab: null };
        e4.state.reArtsPending = null;
        e4.state.pending = { type: 'performance', player: 0, options: e4._performanceActions() };
        const ai = createAIForDifficulty(0, diff, { seed: 4242, maxTimeMs: 0 });
        const seq = [];
        let guard = 0;
        while (e4.state.pending && e4.state.step === 'performance' && e4.state.phase === 'playing' && guard++ < 12) {
          const pd = e4.state.pending;
          if (pd.type === 'performance') {
            const id = ai.choose(e4);
            if (id === 'pass') break;
            seq.push(id);
            e4.apply(id);
          } else {
            e4.apply(new HeuristicAI(pd.player).choose(e4));
          }
        }
        assertEq(seq.length, 4, `${diff} は E4 で4連撃完走すべき (got ${JSON.stringify(seq)})`);
        assert(seq[0].startsWith('art_collab_0_') && seq[1].startsWith('artre_collab_0_'),
          `${diff} はコラボ『ラッシュ！』を先に2連撃すべき (${JSON.stringify(seq)})`);
        assert(seq[2].startsWith('art_center_0_') && seq[3].startsWith('artre_center_1_'),
          `${diff} はセンター『どんどん行こうか』→4回目『ずっと、ぼターン！』順に撃つべき (${JSON.stringify(seq)})`);
        assertEq(e4.state.players[0].artsUsedCountThisTurn, 4, `${diff} E4 のターン内アーツ回数は4であるべき`);
        assertEq(e4.state.players[1].life.length, 4, `${diff} E4 で相手センター(HP200)がKOされライフ-1されるべき`);
        e4Summary[diff] = e4.state.players[0].artsUsedCountThisTurn;
      }

      // (b) E8: 被ダウン返し強制退避＋お休みロック『スタンコンボ！』
      const e8 = makeMainEngine(lib, regHbp10, botanMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      e8.state.players[0].center = mh(e8, 0, ['hBP10-010', 'hBP10-008'], { cheers: ['hY01-001', 'hY01-001'] });
      e8.state.players[0].downedCardsLastOppTurn = [mc('hBP10-008')];
      e8.state.players[1].center = mh(e8, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001'] });
      e8.state.step = 'performance';
      e8.state.perfUsed = { center: false, collab: false };
      e8.state.perfUsedBy = { center: null, collab: null };
      e8.state.pending = { type: 'performance', player: 0, options: e8._performanceActions() };
      const scE8On = scoreOptions(e8, 0);
      e8.state.players[0].downedCardsLastOppTurn = [];
      const scE8Off = scoreOptions(e8, 0);
      assert(scE8On.art_center_0_center_0 >= 100 && scE8On.art_center_0_center_0 > scE8Off.art_center_0_center_0 + 80,
        `E8 スタンコンボ！は被ダウン返し時に大幅加点されるべき (on=${scE8On.art_center_0_center_0}, off=${scE8Off.art_center_0_center_0})`);

      // (c) 6エール3色フィニッシャー(hBP10-026)への集中エール投資
      const eRi = makeMainEngine(lib, regHbp10, risuMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eRi.state.players[0].center = mh(eRi, 0, ['hBP10-026', 'hBP10-022', 'hBP03-073'], { cheers: ['hY02-001', 'hY02-001', 'hY04-001'] });
      eRi.state.players[0].back = [mh(eRi, 0, ['hBP10-022', 'hBP03-073']), mh(eRi, 0, ['hBP03-073'])];
      eRi.state.players[0].hand = [mc('hBP10-026')];
      eRi.state.players[1].center = mh(eRi, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      eRi.state.step = 'cheer';
      eRi.state.pending = {
        type: 'attachCheer', player: 0, cheer: mc('hY04-001'),
        options: [
          { id: 'center_0', pos: { zone: 'center', index: 0 } },
          { id: 'back_0', pos: { zone: 'back', index: 0 } },
          { id: 'back_1', pos: { zone: 'back', index: 1 } },
        ],
      };
      const scRisu = scoreOptions(eRi, 0);
      assert(scRisu.center_0 > scRisu.back_0 + 25 && scRisu.back_0 > scRisu.back_1,
        `6エール本命 hBP10-026(center_0) へのエール集中がバック分散を上回るべき (${JSON.stringify(scRisu)})`);

      // (d) 相手エール閾値連動（鈴鳴つづり: 相手エール3→5到達で推しスキル評価加点）
      const eTs = makeMainEngine(lib, regHbp10, tsuzuriMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eTs.state.players[0].center = mh(eTs, 0, ['hBP10-078', 'hBP10-075', 'hBP10-072'], { cheers: ['hY06-001', 'hY06-001'] });
      eTs.state.players[0].holoPower = [mc('hBP10-072'), mc('hBP10-072')];
      eTs.state.players[1].center = mh(eTs, 1, ['hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001'] });
      refreshMainPending(eTs, 0);
      const scTs3 = scoreOptions(eTs, 0);
      eTs.state.players[1].center.cheers = makeCheers(lib, 'hY02-001', 5, 'ts5y');
      const scTs5 = scoreOptions(eTs, 0);
      assert(scTs3.oshi_0 > scTs5.oshi_0,
        `相手エール3→5閾値到達時の『運び屋のお仕事』が非到達時を上回るべき (3:${scTs3.oshi_0}, 5:${scTs5.oshi_0})`);

      // (e) フレンドリーパソコン (hBP05-074) 同名無制限Debut 2枚展開確認
      const eFpc = makeMainEngine(lib, regHbp10, haatoMap, gozaruMap, { firstPlayer: 0, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      eFpc.state.players[0].center = mh(eFpc, 0, ['hBP03-031']);
      eFpc.state.players[0].back = [];
      eFpc.state.players[0].hand = [mc('hBP05-074'), mc('hBP03-031'), mc('hBP03-031')];
      eFpc.state.players[0].deck = [mc('hBP01-028'), mc('hBP01-028'), mc('hBP01-028'), mc('hSD01-016')];
      eFpc.state.players[1].center = mh(eFpc, 1, ['hBP01-048']);
      refreshMainPending(eFpc, 0);
      eFpc.apply('support_0');
      const fpcAi = createAIForDifficulty(0, 'master', { seed: 42, maxTimeMs: 0 });
      let fpcGuard = 0;
      while (eFpc.state.pending?.type === 'effectChoice' && fpcGuard++ < 8) {
        if (eFpc.state.pending.request?.kind !== 'chooseCards') {
          eFpc.apply(new HeuristicAI(0).choose(eFpc));
          break;
        }
        eFpc.apply(fpcAi.choose(eFpc));
      }
      assertEq(eFpc.state.players[0].back.length, 2, `hBP05-074 は同名無制限Debutを2枚展開すべき (actual=${eFpc.state.players[0].back.length})`);

      log(`E4=${JSON.stringify(e4Summary)} | E8=${scE8On.art_center_0_center_0}/${scE8Off.art_center_0_center_0} | risu=${scRisu.center_0}/${scRisu.back_0}/${scRisu.back_1} | ts=${scTs3.oshi_0}/${scTs5.oshi_0} | fpc=${eFpc.state.players[0].back.length}`);
    });

    // ------------------------------------------------------------------
    // 37. 第7弾 P1〜P5 全体 非チート検証 (Proxy トラップ trapHits === 0)
    // ------------------------------------------------------------------
    await testAsync('戦術37: 第7弾 P1〜P5 全経路が非公開領域(deck/life/cheerDeck/opp.hand/opp.deck要素)を一切参照しない', async (log) => {
      let uidSeq = 1;
      const mc = (num) => cardCopy(lib, num, `t37_${uidSeq++}`);
      const mh = (e, ownerIdx, nums, { cheers = [], attachments = [], damage = 0 } = {}) => {
        const h = e._createHolomem(mc(nums[0]), ownerIdx);
        h.stack = nums.map((n) => mc(n));
        h.cheers = cheers.map((n) => mc(n));
        h.attachments = attachments.map((n) => mc(n));
        h.damage = damage;
        return h;
      };

      let trapHits = 0;
      const trap = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            trapHits++;
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            trapHits++;
            throw new Error(`非公開領域 ${label} が反復参照された！`);
          }
          return target[prop];
        },
      });
      const installTraps = (e, p0DeckLen, p0LifeLen, p1HandLen = 6) => {
        const p0 = e.state.players[0];
        const p1 = e.state.players[1];
        p0.deck = trap('p0.deck', p0DeckLen);
        p0.life = trap('p0.life', p0LifeLen);
        p0.cheerDeck = trap('p0.cheerDeck', p0.cheerDeck.length);
        p1.hand = trap('p1.hand', p1HandLen);
        p1.deck = trap('p1.deck', p1.deck.length);
      };

      // (a) P1/P2/P3/P4: evaluateState + scoreOptions(main) + canPayCheersPerf（初期ライフ10・反応型HP3・弾薬温存・山札差・自手札シナジー装備）
      const eRi = makeMainEngine(lib, regHbp10, ririkaMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eRi.state.players[0].initialLife = 10;
      eRi.state.players[0].center = mh(eRi, 0, ['hBP10-065', 'hBP10-061', 'hBP10-059'], { cheers: ['hY05-001', 'hY05-001', 'hY05-001'] });
      eRi.state.players[0].hand = [mc('hBP10-100'), mc('hBP10-101'), mc('hBP09-090')];
      eRi.state.players[0].holoPower = [mc('hBP10-059'), mc('hBP10-059'), mc('hBP10-059')];
      eRi.state.players[1].center = mh(eRi, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      refreshMainPending(eRi, 0);
      installTraps(eRi, 8, 10, 7);
      const evRi = evaluateState(eRi, 0, { cardLibrary: lib });
      assert(Number.isFinite(evRi.total), 'P4 初期ライフ10 evaluateState が有限値を返すべき');
      const scRi = scoreOptions(eRi, 0);
      assert(Object.keys(scRi).length > 0, 'P4 scoreOptions(main) が動作すべき');

      // (b) P2/P5: canPayCheersPerf + attachCheer (6エール本命集中)
      const eRisu = makeMainEngine(lib, regHbp10, risuMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eRisu.state.players[0].center = mh(eRisu, 0, ['hBP10-026', 'hBP10-022', 'hBP03-073'], { cheers: ['hY02-001', 'hY02-001', 'hY04-001'] });
      eRisu.state.players[0].back = [mh(eRisu, 0, ['hBP10-022', 'hBP03-073'])];
      eRisu.state.players[0].hand = [mc('hBP10-026')];
      eRisu.state.players[1].center = mh(eRisu, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      installTraps(eRisu, 20, 5, 5);
      const canPay = canPayCheersPerf(eRisu, eRisu.state.players[0].center.cheers, ['緑', '緑', '青'], eRisu.state.players[0].center, 0);
      assertEq(canPay, true, 'canPayCheersPerf が Proxy 下で動作すべき');
      const scCheer = scoreOptions(eRisu, 0, {
        type: 'attachCheer', player: 0, cheer: mc('hY04-001'),
        options: [{ id: 'c0', pos: { zone: 'center', index: 0 } }, { id: 'b0', pos: { zone: 'back', index: 0 } }],
      });
      assert(scCheer.c0 > scCheer.b0, 'Proxy 下で6エール集中評価が動作すべき');

      // (c) P4/P5: 反応型推しスキル(HP3) + reArts 4連撃 + スタンコンボ！ + chooseCards
      const eBo = makeMainEngine(lib, regHbp10, botanMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eBo.state.players[0].center = mh(eBo, 0, ['hBP10-013', 'hBP10-011', 'hBP10-008'], { cheers: ['hY01-001', 'hY01-001'] });
      eBo.state.players[0].collab = mh(eBo, 0, ['hBP10-012', 'hBP10-011', 'hBP10-008'], { cheers: ['hY01-001'] });
      eBo.state.players[0].holoPower = [mc('hBP10-008'), mc('hBP10-008'), mc('hBP10-008')];
      eBo.state.players[0].hand = [mc('hBP09-090')];
      eBo.state.players[0].downedCardsLastOppTurn = [mc('hBP10-008')];
      eBo.state.players[1].center = mh(eBo, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      installTraps(eBo, 15, 5, 6);
      const evBo = evaluateState(eBo, 0, { cardLibrary: lib });
      assert(Number.isFinite(evBo.parts.oshi), '反応型推し evaluateState が Proxy 下で動作すべき');
      refreshMainPending(eBo, 0);
      const scBoMain = scoreOptions(eBo, 0);
      assert(scBoMain.support_0 < 0, 'Proxy 下で反応型HP3保護が動作すべき');
      eBo.state.step = 'performance';
      eBo.state.perfUsed = { center: false, collab: false };
      eBo.state.perfUsedBy = { center: null, collab: null };
      eBo.state.reArtsPending = null;
      const scBoPerf = scoreOptions(eBo, 0, { type: 'performance', player: 0, options: eBo._performanceActions() });
      assert(scBoPerf.art_collab_0_center_0 > scBoPerf.art_center_0_center_0, 'Proxy 下で reArts/Nth 順序評価が動作すべき');

      const eStun = makeMainEngine(lib, regHbp10, botanMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eStun.state.players[0].center = mh(eStun, 0, ['hBP10-010', 'hBP10-008'], { cheers: ['hY01-001', 'hY01-001'] });
      eStun.state.players[0].downedCardsLastOppTurn = [mc('hBP10-008')];
      eStun.state.players[1].center = mh(eStun, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      installTraps(eStun, 12, 4, 5);
      eStun.state.step = 'performance';
      eStun.state.perfUsed = { center: false, collab: false };
      eStun.state.perfUsedBy = { center: null, collab: null };
      const scStun = scoreOptions(eStun, 0, { type: 'performance', player: 0, options: eStun._performanceActions() });
      assert(scStun.art_center_0_center_0 >= 100, 'Proxy 下でスタンコンボ！評価が動作すべき');

      // (d) P4 自手札シナジー装備・P5 chooseCards (2枚目選択)
      const eAk = makeMainEngine(lib, regHbp10, akiMap, gozaruMap, { firstPlayer: 0, turn: 3, p0TurnCount: 2, p1TurnCount: 1 });
      eAk.state.players[0].center = mh(eAk, 0, ['hBP10-035', 'hBP01-032'], { cheers: ['hY03-001', 'hY03-001'] });
      eAk.state.players[0].hand = [mc('hBP10-100'), mc('hBP10-101')];
      eAk.state.players[1].center = mh(eAk, 1, ['hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      installTraps(eAk, 20, 5, 6);
      const evAk = evaluateState(eAk, 0, { cardLibrary: lib });
      assert(evAk.parts.ownSynergyEquip >= 40, `Proxy 下で自手札シナジー装備評価が動作すべき (${evAk.parts.ownSynergyEquip})`);
      const d1 = mc('hBP01-028');
      const d2 = mc('hBP01-028');
      const scChoose = scoreOptions(eAk, 0, {
        type: 'effectChoice', player: 0,
        request: { kind: 'chooseCards', intent: 'gain', deckSearch: true, sourceMeta: { cardNumber: 'hBP05-074' } },
        multiSelect: { min: 0, max: 2, selected: ['card_0'], distinctBy: null, validateSelection: null, allowEmpty: false },
        options: [
          { id: 'card_0', card: d1, value: d1 },
          { id: 'card_1', card: d2, value: d2 },
          { id: 'confirm', confirm: true },
        ],
      });
      assert(Number.isFinite(scChoose.card_1) && scChoose.card_1 > 0, `Proxy 下で chooseCards 2枚目選択が動作すべき (${JSON.stringify(scChoose)})`);

      assert(deckOutRisk(7, 17) < 0, 'deckOutRisk が正常動作すべき');
      assertEq(trapHits, 0, '第7弾 P1〜P5 全経路で非公開領域へのアクセスは0回であるべき');
      log(`evRi=${evRi.total.toFixed(1)} bo=${scBoPerf.art_collab_0_center_0.toFixed(1)} stun=${scStun.art_center_0_center_0.toFixed(1)} akEq=${evAk.parts.ownSynergyEquip} card1=${scChoose.card_1} | trapHits=${trapHits}`);
    });

    // ------------------------------------------------------------------
    // 38. 汎用戦術強化: エール閾値集中/上限・ダメージミラーコラボ＆ギフト・エール山0順序・任意5破棄・人数閾値・Proxy罠
    // ------------------------------------------------------------------
    await testAsync('戦術38: 汎用エール閾値集中/上限・ダメージミラー・エール山0順序・任意破棄最適化・反応型推しKO・Proxy罠0回', async (log) => {
      let uidSeq = 1;
      const mc = (num) => cardCopy(lib, num, `t38_${uidSeq++}`);
      const mh = (e, ownerIdx, nums, { cheers = [], attachments = [], damage = 0 } = {}) => {
        const h = e._createHolomem(mc(nums[0]), ownerIdx);
        h.stack = nums.map((n) => mc(n));
        h.cheers = cheers.map((n) => mc(n));
        h.attachments = attachments.map((n) => mc(n));
        h.damage = damage;
        return h;
      };
      let trapHits = 0;
      const trap = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            trapHits++;
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            trapHits++;
            throw new Error(`非公開領域 ${label} が反復参照された！`);
          }
          return target[prop];
        },
      });
      const installTraps = (e, p0DeckLen, p0LifeLen, p0CdLen, p1HandLen = 5) => {
        const p0 = e.state.players[0];
        const p1 = e.state.players[1];
        p0.deck = trap('p0.deck', p0DeckLen);
        p0.life = trap('p0.life', p0LifeLen);
        p0.cheerDeck = trap('p0.cheerDeck', p0CdLen);
        p1.hand = trap('p1.hand', p1HandLen);
        p1.deck = trap('p1.deck', p1.deck.length);
      };

      // (a) コスト2だが「エール4枚以上」追加特殊ダメージ90を持つ2nd: 2→3→4は高評価で集中し、4→5は過剰減点
      const eThr = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eThr.state.players[0].center = mh(eThr, 0, ['hBP06-053', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] });
      eThr.state.players[0].back = [mh(eThr, 0, ['hBP09-059'])];
      eThr.state.players[1].center = mh(eThr, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      installTraps(eThr, 20, 5, 8);
      const scThr2 = scoreOptions(eThr, 0, {
        type: 'attachCheer', player: 0, cheer: mc('hY04-001'),
        options: [{ id: 'c0', pos: { zone: 'center', index: 0 } }, { id: 'b0', pos: { zone: 'back', index: 0 } }],
      });
      assert(scThr2.c0 > scThr2.b0 && scThr2.c0 > 30, `2→3エール閾値前進はバックDebutより明確に高評価であるべき (${JSON.stringify(scThr2)})`);
      eThr.state.players[0].center.cheers = ['hY04-001', 'hY04-001', 'hY04-001', 'hY04-001'].map((n) => mc(n));
      const scThr4 = scoreOptions(eThr, 0, {
        type: 'attachCheer', player: 0, cheer: mc('hY04-001'),
        options: [{ id: 'c0', pos: { zone: 'center', index: 0 } }, { id: 'b0', pos: { zone: 'back', index: 0 } }],
      });
      assert(scThr4.c0 < -50 && scThr4.b0 > scThr4.c0, `4→5エール超過は過剰減点されバックへ振るべき (${JSON.stringify(scThr4)})`);

      // (b) ダメージミラーコラボ: 相手被ダメ0ならコラボ価値<=0、被ダメ120(HP210→120特殊KO)なら大幅プラス
      const eMir0 = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      eMir0.state.players[0].center = mh(eMir0, 0, ['hBP08-054', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001'] });
      eMir0.state.players[0].back = [mh(eMir0, 0, ['hBP06-053', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001'] })];
      eMir0.state.players[1].center = mh(eMir0, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'], damage: 0 });
      refreshMainPending(eMir0, 0);
      installTraps(eMir0, 18, 5, 6);
      const scMir0 = scoreOptions(eMir0, 0);
      const eMir120 = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      eMir120.state.players[0].center = mh(eMir120, 0, ['hBP08-054', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001'] });
      eMir120.state.players[0].back = [mh(eMir120, 0, ['hBP06-053', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001'] })];
      eMir120.state.players[1].center = mh(eMir120, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'], damage: 120 });
      refreshMainPending(eMir120, 0);
      installTraps(eMir120, 18, 5, 6);
      const scMir120 = scoreOptions(eMir120, 0);
      assert(scMir120.collab_0 > scMir0.collab_0 + 80 && scMir120.collab_0 >= 100,
        `ダメージミラーコラボは被ダメ120(確定KO)で大幅高評価であるべき (0:${scMir0.collab_0}, 120:${scMir120.collab_0})`);

      // (c) エールデッキ残り1枚: 1枚加速Bloomを先撃ちし、0枚条件LIMITEDサポートを後回しにする順序制御
      const eOrd = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 9, p0TurnCount: 5, p1TurnCount: 4 });
      eOrd.state.players[0].center = mh(eOrd, 0, ['hBP06-053', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001', 'hY04-001'] });
      eOrd.state.players[0].back = [mh(eOrd, 0, ['hBP09-059'])];
      eOrd.state.players[0].hand = [mc('hBP06-095'), mc('hBP01-090')];
      eOrd.state.players[1].center = mh(eOrd, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'], damage: 50 });
      refreshMainPending(eOrd, 0);
      installTraps(eOrd, 12, 4, 1);
      const scOrd = scoreOptions(eOrd, 0);
      assert(scOrd.support_0 < 0 && scOrd.bloom_1_back_0 > 70,
        `エール山1枚時は加速Bloomを先撃ちし0枚条件サポートを後回しにすべき (${JSON.stringify(scOrd)})`);
      assertEq(new HeuristicAI(0).choose(eOrd), 'bloom_1_back_0', '加速Bloomを先に選ぶべき');

      // (d) 任意5青エール破棄: 確定KO到達(collab含む)ならYES、素点/特攻で既にKO(オーバーキル)ならNO
      const eOptOver = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 9, p0TurnCount: 5, p1TurnCount: 4 });
      eOptOver.state.players[0].center = mh(eOptOver, 0, ['hBP09-062', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001', 'hY04-001', 'hY04-001'] });
      eOptOver.state.players[1].center = mh(eOptOver, 1, ['hBP01-048'], { cheers: ['hY02-001'] }); // HP120, base 120 KO
      installTraps(eOptOver, 12, 4, 0);
      const scOver = scoreOptions(eOptOver, 0, {
        type: 'effectChoice', player: 0,
        request: {
          kind: 'confirm', intent: 'optionalCheerCost', sourceNumber: 'hBP09-062',
          cheerCostCount: 5, cheerCostType: 'selfCheer', costReward: { bonusArtDmgFlat: 100 },
          pendingArtDmg: 120, pendingArtTargetPos: { zone: 'center', index: 0 },
        },
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      assert(scOver.yes < 0, `オーバーキル時の5エール破棄は見送るべき (yes=${scOver.yes})`);

      const eOptKo = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 9, p0TurnCount: 5, p1TurnCount: 4 });
      assertEq(gamePlanOf(eOptKo, 0).profile?.key, 'moona-id1', 'ムーナ単を構成から判別');
      eOptKo.state.players[0].center = mh(eOptKo, 0, ['hBP09-059']);
      eOptKo.state.players[0].collab = mh(eOptKo, 0, ['hBP09-062', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001', 'hY04-001', 'hY04-001'] });
      eOptKo.state.players[1].center = mh(eOptKo, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] }); // HP210, base 120 -> +100=220 KO
      installTraps(eOptKo, 12, 4, 0);
      const scKo = scoreOptions(eOptKo, 0, {
        type: 'effectChoice', player: 0,
        request: {
          kind: 'confirm', intent: 'optionalCheerCost', sourceNumber: 'hBP09-062',
          sourceHolomemUid: eOptKo.state.players[0].collab.uid,
          sourceHolomemPos: { zone: 'collab', index: 0 },
          cheerCostCount: 5, cheerCostType: 'selfCheer', costReward: { bonusArtDmgFlat: 100 },
          pendingArtDmg: 120, pendingArtTargetPos: { zone: 'center', index: 0 },
        },
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      assert(scKo.yes > 80, `コラボ位置でもKO到達の5エール破棄は実行すべき (yes=${scKo.yes})`);
      eOptKo.state.step = 'performance';
      const [m0, m1] = eOptKo.state.players;
      m0.center = mh(eOptKo, 0, ['hBP08-054', 'hBP09-060', 'hBP09-059'], { cheers: Array(3).fill('hY04-001') });
      m0.back = Array.from({ length: 3 }, () => mh(eOptKo, 0, ['hBP09-059']));
      m1.collab = mh(eOptKo, 1, ['hBP01-048'], { damage: 85 });
      const attack = (id, zone, target) => ({ id, kind: 'art', zone, artIndex: 0, target: { zone: target, index: 0 } });
      const scFinish = scoreOptions(eOptKo, 0, {
        type: 'performance', player: 0,
        options: [attack('boostAndGift', 'collab', 'center'), attack('takeCollab', 'center', 'collab')],
      });
      assert(scFinish.boostAndGift > scFinish.takeCollab, `青5枚でセンターを取りギフト特殊50で2面を取れる攻撃を優先 (${JSON.stringify(scFinish)})`);

      // 同じダウンを未行動のセンターのアーツ（130）でも取れるなら、青5枚は残す
      const eKeep = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 9, p0TurnCount: 5, p1TurnCount: 4 });
      eKeep.state.step = 'performance';
      eKeep.state.players[0].center = mh(eKeep, 0, ['hBP08-054', 'hBP09-060', 'hBP09-059'], { cheers: Array(3).fill('hY04-001') });
      eKeep.state.players[0].collab = mh(eKeep, 0, ['hBP09-062', 'hBP09-060', 'hBP09-059'], { cheers: Array(5).fill('hY04-001') });
      eKeep.state.players[1].center = mh(eKeep, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] }); // HP210
      installTraps(eKeep, 12, 4, 0);
      const scKeep = scoreOptions(eKeep, 0, {
        type: 'effectChoice', player: 0,
        request: {
          kind: 'confirm', intent: 'optionalCheerCost', sourceNumber: 'hBP09-062',
          sourceHolomemUid: eKeep.state.players[0].collab.uid,
          sourceHolomemPos: { zone: 'collab', index: 0 },
          cheerCostCount: 5, cheerCostType: 'selfCheer', costReward: { bonusArtDmgFlat: 100, cheerCostColor: '青' },
          pendingArtDmg: 120, pendingArtTargetPos: { zone: 'center', index: 0 },
        },
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      assert(scKeep.yes < 0, `別のアーツで同じダウンが取れるなら青5枚の破棄を見送る (yes=${scKeep.yes})`);

      // (e) 反応型特殊20推しスキル: エール山0でSP死滅なら発動、また確定KO(180/200)ならSP温存より発動優先
      const eOshi = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 9, p0TurnCount: 5, p1TurnCount: 4 });
      eOshi.state.players[0].holoPower = [mc('hBP09-059'), mc('hBP09-059')];
      eOshi.state.players[1].center = mh(eOshi, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { damage: 190 }); // 残20
      installTraps(eOshi, 12, 4, 4);
      const scOshiKo = scoreOptions(eOshi, 0, {
        type: 'effectChoice', player: 0,
        request: {
          kind: 'confirm', intent: 'oshiSkillConfirm', sourceNumber: eOshi.state.players[0].oshi.number,
          oshiSkillKey: 'onSpecialDamageDealtOshiSkill', oshiSkillCost: 1, isSpOshiSkill: false,
        },
        options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
      });
      assert(scOshiKo.yes > 60, `確定KOを生む反応型特殊ダメ推しスキルはSP温存より優先すべき (yes=${scOshiKo.yes})`);

      // (f) ステージ5人以上条件ギフト: 4人→5人到達するDebut配置に加点
      const eSt = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      eSt.state.players[0].center = mh(eSt, 0, ['hBP09-062', 'hBP09-060', 'hBP09-059']);
      eSt.state.players[0].back = [mh(eSt, 0, ['hBP09-059']), mh(eSt, 0, ['hBP09-059']), mh(eSt, 0, ['hBP09-059'])];
      const d5 = mc('hBP09-059');
      eSt.state.players[0].hand = [d5];
      installTraps(eSt, 12, 4, 2);
      const scPlace5 = scorePlaceDebut(eSt, 0, d5);
      eSt.state.players[0].back.push(mh(eSt, 0, ['hBP09-059']));
      const scPlace6 = scorePlaceDebut(eSt, 0, d5);
      assert(scPlace5 > scPlace6 + 40, `5人閾値到達Debut配置は6人目より大幅高評価であるべき (5th:${scPlace5}, 6th:${scPlace6})`);

      // (g) active onSourceDown (相手センターダウン時ライフ-1) がある時はセンター撃破をコラボ撃破より大幅優先
      const eMod = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 9, p0TurnCount: 5, p1TurnCount: 4 });
      eMod.state.players[0].center = mh(eMod, 0, ['hBP08-054', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001'] });
      eMod.state.players[1].center = mh(eMod, 1, ['hBP01-048']);
      eMod.state.players[1].collab = mh(eMod, 1, ['hBP01-048']);
      eMod.state.modifiers.push({
        kind: 'onSourceDown', ownerIdx: 0, fromTurn: 9,
        match: (h) => (h.stack[0].tags || []).includes('ID1期生'),
        description: 'このターン、#ID1期生が相手センターをダウンさせた時 相手のライフ-1',
      });
      installTraps(eMod, 10, 4, 0);
      eMod.state.step = 'performance';
      eMod.state.perfUsed = { center: false, collab: false };
      eMod.state.perfUsedBy = { center: null, collab: null };
      const scMod = scoreOptions(eMod, 0, { type: 'performance', player: 0, options: eMod._performanceActions() });
      assert(scMod.art_center_0_center_0 > scMod.art_center_0_collab_0 + 100,
        `センター撃破ライフ-1修飾子有効時はセンター撃破を最優先すべき (${JSON.stringify(scMod)})`);

      assertEq(trapHits, 0, '戦術38の全経路で非公開領域へのアクセスは0回であるべき');
      log(`thr=${scThr2.c0.toFixed(1)}/${scThr4.c0.toFixed(1)} | mir=${scMir0.collab_0.toFixed(1)}->${scMir120.collab_0.toFixed(1)} | ord=${scOrd.support_0}/${scOrd.bloom_1_back_0.toFixed(1)} | opt=${scOver.yes}/${scKo.yes} | oshi=${scOshiKo.yes} | place=${scPlace5.toFixed(1)}/${scPlace6.toFixed(1)} | trapHits=${trapHits}`);
    });

    // ------------------------------------------------------------------
    // 39. 進化見越しエールキャップ ＆ 純粋エールデッキ加速型 SP 発火タイミング最適化 ＆ Proxy罠
    // ------------------------------------------------------------------
    await testAsync('戦術39: 進化見越しエールキャップ(既知領域/主力ソフト上限)と純粋エール加速SP発火最適化・Proxy罠0回', async (log) => {
      let uidSeq = 1;
      const mc = (num) => cardCopy(lib, num, `t39_${uidSeq++}`);
      const mh = (e, ownerIdx, nums, { cheers = [], attachments = [], damage = 0 } = {}) => {
        const h = e._createHolomem(mc(nums[0]), ownerIdx);
        h.stack = nums.map((n) => mc(n));
        h.cheers = cheers.map((n) => mc(n));
        h.attachments = attachments.map((n) => mc(n));
        h.damage = damage;
        return h;
      };
      let trapHits = 0;
      const trap = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            trapHits++;
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            trapHits++;
            throw new Error(`非公開領域 ${label} が反復参照された！`);
          }
          return target[prop];
        },
      });
      const installTraps = (e, p0DeckLen, p0LifeLen, p0CdLen, p1HandLen = 5) => {
        const p0 = e.state.players[0];
        const p1 = e.state.players[1];
        p0.deck = trap('p0.deck', p0DeckLen);
        p0.life = trap('p0.life', p0LifeLen);
        p0.cheerDeck = trap('p0.cheerDeck', p0CdLen);
        p1.hand = trap('p1.hand', p1HandLen);
        p1.deck = trap('p1.deck', p1.deck.length);
      };

      // (a) 進化見越しエールキャップ: 手札/アーカイブに高閾値2ndがあるDebutは higherFormArts=[] でも cap>=4/5
      const eCapHand = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eCapHand.state.players[0].center = mh(eCapHand, 0, ['hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] });
      eCapHand.state.players[0].hand = [mc('hBP06-053')]; // 4エール閾値2nd
      eCapHand.state.players[0].back = [mh(eCapHand, 0, ['hBP09-059'])];
      eCapHand.state.players[1].center = mh(eCapHand, 1, ['hBP01-048'], { cheers: ['hY02-001'] });
      installTraps(eCapHand, 20, 5, 10);
      const capHand4 = effectiveCheerCapFor(eCapHand, eCapHand.state.players[0].center, 0, [], { includeHand: true });
      assert(capHand4 >= 4, `手札に4エール閾値2ndがあれば higherFormArts=[] でも Debut の cap>=4 であるべき (actual=${capHand4})`);
      const capOppBlind = effectiveCheerCapFor(eCapHand, eCapHand.state.players[0].center, 0, [], { includeHand: false });
      assertEq(capOppBlind, 3, 'includeHand=false では手札の2ndを見ずに主力Debut汎用上限3となるべき');

      eCapHand.state.players[0].hand = [];
      eCapHand.state.players[0].archive = [mc('hBP09-062')]; // 5エールコスト2nd
      const capArch5 = effectiveCheerCapFor(eCapHand, eCapHand.state.players[0].center, 0, [], { includeHand: false });
      assert(capArch5 >= 5, `アーカイブ(公開)に5エール2ndがあれば includeHand=false でも cap>=5 であるべき (actual=${capArch5})`);

      // (b) 既知領域に2ndが無くても主力センターDebutは3エールまでハードキャップ(-100)されない
      const eCapSoft = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eCapSoft.state.players[0].center = mh(eCapSoft, 0, ['hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] });
      eCapSoft.state.players[0].back = [mh(eCapSoft, 0, ['hBP09-059'])];
      eCapSoft.state.players[1].center = mh(eCapSoft, 1, ['hBP01-048']);
      installTraps(eCapSoft, 20, 5, 10);
      const capSoft3 = effectiveCheerCapFor(eCapSoft, eCapSoft.state.players[0].center, 0, [], { includeHand: true });
      assertEq(capSoft3, 3, '主力センターDebutは上位未公開でも汎用次段階 cap=3 であるべき');
      const scSoft = scoreOptions(eCapSoft, 0, {
        type: 'attachCheer', player: 0, cheer: mc('hY04-001'),
        options: [{ id: 'c0', pos: { zone: 'center', index: 0 } }, { id: 'b0', pos: { zone: 'back', index: 0 } }],
      });
      assert(scSoft.c0 > scSoft.b0 && scSoft.c0 > 0, `主力センターDebutへの2→3エール付与は減点キャップされずバックDebutより高評価であるべき (${JSON.stringify(scSoft)})`);

      // (c) 純粋エール加速SP: 序盤空撃ち(cd=9, hp=2, 2nd無し, 即時打点増無し)は温存
      const eSpHold = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eSpHold.state.players[0].center = mh(eSpHold, 0, ['hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] });
      eSpHold.state.players[0].back = [mh(eSpHold, 0, ['hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] })];
      eSpHold.state.players[0].holoPower = [mc('hBP09-059'), mc('hBP09-059')];
      eSpHold.state.players[1].center = mh(eSpHold, 1, ['hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      refreshMainPending(eSpHold, 0);
      installTraps(eSpHold, 18, 5, 9);
      const spSkillObj = eSpHold.state.players[0].oshi.oshiSkills.find((sk) => sk.sp);
      const tHold = analyzeCheerDeckRampSpTiming(eSpHold, eSpHold.state.players[0], 0, spSkillObj, { includeHand: true });
      assertEq(tHold.shouldHold, true, '序盤空撃ち(cd=9, hp=2, 2nd無し, 即時打点増無し)は shouldHold=true であるべき');
      const scSpHold = scoreOptions(eSpHold, 0);
      const spOptHold = eSpHold.state.pending.options.find((o) => o.kind === 'oshiSkill');
      assert(spOptHold && scSpHold[spOptHold.id] < 0, `序盤空撃ちSPは負スコアで温存されるべき (${scSpHold[spOptHold?.id]})`);

      // (d) 純粋エール加速SP: 即時閾値達成(Tidal Eclipse c=2→4)なら cd=8, hp=2 でも積極発火
      const eSpThr = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 7, p0TurnCount: 4, p1TurnCount: 3 });
      eSpThr.state.players[0].center = mh(eSpThr, 0, ['hBP06-053', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] });
      eSpThr.state.players[0].back = [mh(eSpThr, 0, ['hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] })];
      eSpThr.state.players[0].holoPower = [mc('hBP09-059'), mc('hBP09-059')];
      eSpThr.state.players[1].center = mh(eSpThr, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      refreshMainPending(eSpThr, 0);
      installTraps(eSpThr, 16, 4, 8);
      const tThr = analyzeCheerDeckRampSpTiming(eSpThr, eSpThr.state.players[0], 0, spSkillObj, { includeHand: true });
      assert(tThr.immediateThrUnlock && !tThr.shouldHold, `即時閾値達成時は発火すべき (${JSON.stringify(tThr)})`);
      const scSpThr = scoreOptions(eSpThr, 0);
      const spOptThr = eSpThr.state.pending.options.find((o) => o.kind === 'oshiSkill');
      assert(spOptThr && scSpThr[spOptThr.id] >= 48, `即時閾値達成SPは高スコアであるべき (${scSpThr[spOptThr?.id]})`);

      // (e) 純粋エール加速SP: エール山<=3枚＋エール山0枚条件サポート手札あり → 最優先発火
      const eSpEmpty = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 11, p0TurnCount: 6, p1TurnCount: 5 });
      eSpEmpty.state.players[0].center = mh(eSpEmpty, 0, ['hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] });
      eSpEmpty.state.players[0].back = [mh(eSpEmpty, 0, ['hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] })];
      eSpEmpty.state.players[0].hand = [mc('hBP06-095')];
      eSpEmpty.state.players[0].holoPower = [mc('hBP09-059'), mc('hBP09-059')];
      eSpEmpty.state.players[1].center = mh(eSpEmpty, 1, ['hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] });
      refreshMainPending(eSpEmpty, 0);
      installTraps(eSpEmpty, 14, 4, 3);
      const tEmpty = analyzeCheerDeckRampSpTiming(eSpEmpty, eSpEmpty.state.players[0], 0, spSkillObj, { includeHand: true });
      assert(tEmpty.emptiesCheerDeck && tEmpty.enablesZeroCheerSupport && !tEmpty.shouldHold, `エール山掘り切り＋0枚サポート手札を検出するべき (${JSON.stringify(tEmpty)})`);
      const scSpEmpty = scoreOptions(eSpEmpty, 0);
      const spOptEmpty = eSpEmpty.state.pending.options.find((o) => o.kind === 'oshiSkill');
      assert(spOptEmpty && scSpEmpty[spOptEmpty.id] >= 80, `エール山0枚条件サポート連動SPは最優先スコアであるべき (${scSpEmpty[spOptEmpty?.id]})`);

      // (f) 純粋エール加速SP: ホロパワー潤沢(hp=3 >= spCost+reactiveCost)＋2nd在場 → 積極発火
      const eSpRich = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 9, p0TurnCount: 5, p1TurnCount: 4 });
      eSpRich.state.players[0].center = mh(eSpRich, 0, ['hBP08-054', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001'] });
      eSpRich.state.players[0].back = [mh(eSpRich, 0, ['hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] })];
      eSpRich.state.players[0].holoPower = [mc('hBP09-059'), mc('hBP09-059'), mc('hBP09-059')];
      eSpRich.state.players[1].center = mh(eSpRich, 1, ['hBP01-048'], { cheers: ['hY02-001'] });
      refreshMainPending(eSpRich, 0);
      installTraps(eSpRich, 14, 4, 8);
      const tRich = analyzeCheerDeckRampSpTiming(eSpRich, eSpRich.state.players[0], 0, spSkillObj, { includeHand: true });
      assert(tRich.richHp && tRich.has2ndOnStage && !tRich.shouldHold, `HP潤沢＋2nd在場時は温存しないべき (${JSON.stringify(tRich)})`);
      const scSpRich = scoreOptions(eSpRich, 0);
      const spOptRich = eSpRich.state.pending.options.find((o) => o.kind === 'oshiSkill');
      assert(spOptRich && scSpRich[spOptRich.id] >= 32, `HP潤沢＋2nd在場時SPは発火推奨スコアであるべき (${scSpRich[spOptRich?.id]})`);

      assertEq(trapHits, 0, '戦術39の全経路で非公開領域へのアクセスは0回であるべき');
      log(`cap=${capHand4}/${capOppBlind}/${capArch5}/${capSoft3} | soft=${scSoft.c0.toFixed(1)}/${scSoft.b0.toFixed(1)} | sp=${scSpHold[spOptHold.id]}/${scSpThr[spOptThr.id]}/${scSpEmpty[spOptEmpty.id]}/${scSpRich[spOptRich.id]} | trapHits=${trapHits}`);
    });

    // ------------------------------------------------------------------
    // 40. 1手ずつ分析で発見した汎用修正検証（満杯時展開札保持価値・残ライフ1 Buzz判定・自爆/無利得同格Bloom抑止・エール山0枚3破棄抑止）＋Proxy罠
    // ------------------------------------------------------------------
    await testAsync('戦術40: ステージ満杯展開札・残ライフ1 Buzz・同格自爆/無利得Bloom・エール山0枚任意3破棄・Proxy罠0回', async (log) => {
      let uidSeq = 1;
      const mc = (num) => cardCopy(lib, num, `t40_${uidSeq++}`);
      const mh = (e, ownerIdx, nums, { cheers = [], attachments = [], damage = 0 } = {}) => {
        const h = e._createHolomem(mc(nums[0]), ownerIdx);
        h.stack = nums.map((n) => mc(n));
        h.cheers = cheers.map((n) => mc(n));
        h.attachments = attachments.map((n) => mc(n));
        h.damage = damage;
        return h;
      };
      let trapHits = 0;
      const trap = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            trapHits++;
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            trapHits++;
            throw new Error(`非公開領域 ${label} が反復参照された！`);
          }
          return target[prop];
        },
      });
      const installTraps = (e, p0DeckLen, p0LifeLen, p0CdLen, p1HandLen = 4) => {
        const p0 = e.state.players[0];
        const p1 = e.state.players[1];
        p0.deck = trap('p0.deck', p0DeckLen);
        p0.life = trap('p0.life', p0LifeLen);
        p0.cheerDeck = trap('p0.cheerDeck', p0CdLen);
        p1.hand = trap('p1.hand', p1HandLen);
        p1.deck = trap('p1.deck', p1.deck.length);
      };

      // (a) ステージ満杯(6/6)時は純粋Debut展開サポート(ふつうのパソコン)の保持価値を下げ、手札を戻す選択で有効サポートより優先して手放す
      const eFull = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 11, p0TurnCount: 6, p1TurnCount: 5 });
      eFull.state.players[0].center = mh(eFull, 0, ['hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] });
      eFull.state.players[0].back = [0, 1, 2, 3, 4].map(() => mh(eFull, 0, ['hBP09-059'])); // 合計6/6
      const devCard = mc('hBP01-104');
      const actCard = mc('hBP06-095');
      eFull.state.players[0].hand = [devCard, actCard];
      eFull.state.players[1].center = mh(eFull, 1, ['hBP01-048']);
      installTraps(eFull, 12, 3, 2);
      const scBottom = scoreOptions(eFull, 0, {
        type: 'effectChoice', player: 0,
        request: { kind: 'chooseCards', intent: 'returnToDeck', title: 'デッキの下に戻す手札を選択（1枚）', count: 1, min: 1, max: 1 },
        options: [
          { id: 'c0', card: devCard, value: devCard, label: devCard.name },
          { id: 'c1', card: actCard, value: actCard, label: actCard.name },
        ],
      });
      assert(scBottom.c0 > scBottom.c1, `満杯(6/6)時は展開札(hBP01-104)を有効札(hBP06-095)より先にデッキ下へ戻すべき (${JSON.stringify(scBottom)})`);

      // (b) 残ライフ1では Buzz(240HP)→非Buzz 1st(110HP) はどちらも即死で軽減価値0（HP大幅減で負値）。残ライフ2では軽減価値+95で正値。
      const makeBuzzCase = (lifeLen) => {
        const e = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 15, p0TurnCount: 8, p1TurnCount: 7 });
        e.state.players[0].center = mh(e, 0, ['hBP06-052', 'hBP09-059'], { cheers: ['hY04-001'] });
        e.state.players[0].hand = [mc('hBP01-090')];
        e.state.players[1].center = mh(e, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001'] });
        refreshMainPending(e, 0);
        installTraps(e, 10, lifeLen, 0); // エール山0で hBP01-090 bloomEffect は不発
        return e;
      };
      const eLife1 = makeBuzzCase(1);
      const scLife1 = scoreOptions(eLife1, 0);
      assert(scLife1.bloom_0_center_0 < 0, `残ライフ1では240HP Buzz→110HP非Buzzへの軽減価値は0で負評価であるべき (${scLife1.bloom_0_center_0})`);
      const eLife2 = makeBuzzCase(2);
      const scLife2 = scoreOptions(eLife2, 0);
      assert(scLife2.bloom_0_center_0 > 0, `残ライフ2ではBuzz→非Buzzのライフ損失2→1軽減(+95)が効くべき (${scLife2.bloom_0_center_0})`);

      // (c) 同レベル自爆Bloom（即殴れる1st→未充足3エール1st, 効果なし）は <= -50 で枝刈り。上位1st→2ndは -55 のみで > -50 を維持
      const eBrick = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 9, p0TurnCount: 5, p1TurnCount: 4 });
      eBrick.state.players[0].center = mh(eBrick, 0, ['hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] });
      eBrick.state.players[0].hand = [mc('hBP09-061'), mc('hBP09-062')];
      eBrick.state.players[1].center = mh(eBrick, 1, ['hBP01-048'], { cheers: ['hY02-001'] });
      refreshMainPending(eBrick, 0);
      installTraps(eBrick, 15, 4, 6);
      const scBrick = scoreOptions(eBrick, 0);
      assert(scBrick.bloom_0_center_0 <= -50, `同格自爆Bloom(hBP09-060→09-061)は枝刈り閾値<=-50であるべき (${scBrick.bloom_0_center_0})`);
      assert(scBrick.bloom_1_center_0 > -50, `上位進化(1st→2nd)はSP連動探索を阻害しないよう>-50を維持すべき (${scBrick.bloom_1_center_0})`);

      // (d) 無利得の同レベル重ねBloom（被弾0エール2nd→2nd、および同カード2nd→2nd）は <= -50
      const eZero = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 15, p0TurnCount: 8, p1TurnCount: 7 });
      eZero.state.players[0].center = mh(eZero, 0, ['hBP08-054', 'hBP09-060', 'hBP09-059'], { damage: 150 });
      eZero.state.players[0].back = [mh(eZero, 0, ['hBP09-062', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] })];
      eZero.state.players[0].hand = [mc('hBP06-053'), mc('hBP09-062')];
      eZero.state.players[1].center = mh(eZero, 1, ['hBP01-048'], { cheers: ['hY02-001'] });
      refreshMainPending(eZero, 0);
      installTraps(eZero, 12, 3, 0);
      const scZero = scoreOptions(eZero, 0);
      assert(scZero.bloom_0_center_0 <= -50, `0エール被弾2ndへの無利得2nd重ねは<=-50であるべき (${scZero.bloom_0_center_0})`);
      assert(scZero.bloom_1_back_0 <= -50, `同カード2nd→2nd(onOpponentDown持ち含む)は<=-50であるべき (${scZero.bloom_1_back_0})`);

      // (e) エール山0枚・次ターン生存・代替アタッカー無し・アーカイブ回収手段無し時の任意3エール破棄3ドローは NO、確定ダウン寸前なら YES
      const makeOpt3 = (dmg) => {
        const e = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 15, p0TurnCount: 8, p1TurnCount: 7 });
        e.state.step = 'performance';
        const src = mh(e, 0, ['hBP08-054', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001'], damage: dmg });
        e.state.players[0].center = src;
        e.state.players[0].back = [mh(e, 0, ['hBP09-059'])];
        e.state.players[0].hand = [mc('hBP09-059')];
        e.state.players[1].center = mh(e, 1, ['hBP01-048'], { cheers: ['hY02-001'] });
        installTraps(e, 18, 2, 0);
        return scoreOptions(e, 0, {
          type: 'effectChoice', player: 0,
          request: {
            kind: 'confirm', intent: 'optionalCheerCost', sourceNumber: 'hBP08-054',
            sourceHolomemUid: src.uid, sourceHolomemPos: { zone: 'center', index: 0 },
            cheerCostCount: 3, cheerCostType: 'selfCheer', costReward: { drawCards: 3 },
          },
          options: [{ id: 'yes', value: true }, { id: 'no', value: false }],
        });
      };
      const scOptSurv = makeOpt3(60); // 残140HP vs 相手20-50点
      const scOptDoom = makeOpt3(180); // 残20HP vs 相手確定圏内
      assert(scOptSurv.yes < 0, `エール山0枚・生存・代替無し時の任意3エール破棄ドローはNOであるべき (${JSON.stringify(scOptSurv)})`);
      assert(scOptDoom.yes > 0, `エール山0枚でも確定ダウン寸前なら道連れ3ドローYESであるべき (${JSON.stringify(scOptDoom)})`);

      assertEq(trapHits, 0, '戦術40の全経路で非公開領域へのアクセスは0回であるべき');
      log(`bottom=${scBottom.c0}/${scBottom.c1} | buzz=${scLife1.bloom_0_center_0.toFixed(1)}/${scLife2.bloom_0_center_0.toFixed(1)} | brick=${scBrick.bloom_0_center_0.toFixed(1)}/${scBrick.bloom_1_center_0.toFixed(1)} | zero=${scZero.bloom_0_center_0.toFixed(1)}/${scZero.bloom_1_back_0.toFixed(1)} | opt3=${scOptSurv.yes}/${scOptDoom.yes} | trapHits=${trapHits}`);
    });

    // ------------------------------------------------------------------
    // 41. 被ダメ脅威の現実化（共有エール予算・Rule7.2.3コラボ帰還・誤バトン/誤減点抑止）＆後攻1T目エール加速コラボ評価＋Proxy罠
    // ------------------------------------------------------------------
    await testAsync('戦術41: 共有エール予算・コラボ帰還お休み・過剰isDoomed/underLethal抑止・後攻1Tエール加速コラボ・Proxy罠0回', async (log) => {
      let uidSeq = 1;
      const mc = (num) => cardCopy(lib, num, `t41_${uidSeq++}`);
      const mh = (e, ownerIdx, nums, { cheers = [], damage = 0, rested = false } = {}) => {
        const h = e._createHolomem(mc(nums[0]), ownerIdx);
        h.stack = nums.map((n) => mc(n));
        h.cheers = cheers.map((n) => mc(n));
        h.damage = damage;
        h.rested = rested;
        return h;
      };
      let trapHits = 0;
      const trap = (label, len) => new Proxy(new Array(len), {
        get(target, prop) {
          if (prop === 'length') return target.length;
          if (typeof prop === 'string' && /^\d+$/.test(prop)) {
            trapHits++;
            throw new Error(`非公開領域 ${label}[${prop}] が直接参照された！`);
          }
          if (prop === Symbol.iterator) {
            trapHits++;
            throw new Error(`非公開領域 ${label} が反復参照された！`);
          }
          return target[prop];
        },
      });
      const installTraps = (e, p0DeckLen = 15, p0LifeLen = 4, p0CdLen = 8, p1HandLen = 5) => {
        const p0 = e.state.players[0];
        const p1 = e.state.players[1];
        p0.deck = trap('p0.deck', p0DeckLen);
        p0.life = trap('p0.life', p0LifeLen);
        p0.cheerDeck = trap('p0.cheerDeck', p0CdLen);
        p1.hand = trap('p1.hand', p1HandLen);
        p1.deck = trap('p1.deck', p1.deck.length);
      };

      // (a) 共有エール予算 + 総合ルール 7.2.3（相手コラボは次リセットでお休みのため除外）
      const eThr = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 1, turn: 8, p0TurnCount: 4, p1TurnCount: 4 });
      eThr.state.players[0].center = mh(eThr, 0, ['hBP09-062', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001'], damage: 50 });
      eThr.state.players[1].center = mh(eThr, 1, ['hBP06-026', 'hBP01-048'], { cheers: ['hY02-001'] }); // +1で60
      eThr.state.players[1].collab = mh(eThr, 1, ['hBP06-027', 'hBP06-026', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001', 'hY02-001'] }); // 次リセットでお休み
      eThr.state.players[1].back = [mh(eThr, 1, ['hBP06-026', 'hBP01-048'], { cheers: ['hY02-001'] })]; // +1で60（共有予算1なので同時不可）
      installTraps(eThr);
      const reachShared = estimateOppReachDamage(eThr, eThr.state.players[1], 1, eThr.state.players[0].center.stack[0], { extraCheers: 1, includeBackAttackers: true });
      assertEq(reachShared.maxTurnTotal, 60, `共有エール予算1かつcollab帰還お休み下で60であるべき (actual=${reachShared.maxTurnTotal})`);

      // (b) 公開盤面で倒されない健康な150/200HP 2ndへの attachCheer が過剰 isDoomedHost(-31) 減点を受けないこと
      const eCh = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 1, turn: 8, p0TurnCount: 4, p1TurnCount: 4 });
      eCh.state.players[0].center = mh(eCh, 0, ['hBP06-053', 'hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001'], damage: 50 }); // 残150HP
      eCh.state.players[0].back = [mh(eCh, 0, ['hBP09-059'])];
      eCh.state.players[1].center = mh(eCh, 1, ['hBP01-051', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'] }); // 公開最大70点
      eCh.state.players[1].back = [mh(eCh, 1, ['hBP01-048'])];
      installTraps(eCh);
      const scCh = scoreOptions(eCh, 0, {
        type: 'attachCheer', player: 0, cheer: mc('hY04-001'),
        options: [{ id: 'c0', pos: { zone: 'center', index: 0 } }, { id: 'b0', pos: { zone: 'back', index: 0 } }],
      });
      assert(scCh.c0 > 0, `公開打点70の1stに対して残150HP 2ndへのエール付与は正評価であるべき (${scCh.c0})`);

      // (c) 公開盤面で倒されない健康な Buzz 1st(残160/250HP) が過剰 underLethal で誤バトンしないこと vs 公開打点確定圏内(残50HP)なら退避すること
      const makeBuzzRetreat = (dmg) => {
        const e = makeMainEngine(lib, regMoona, gozaruMap, moonaMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
        e.state.players[0].center = mh(e, 0, ['hBP01-051', 'hBP01-048'], { cheers: ['hY02-001', 'hY02-001'], damage: dmg });
        e.state.players[0].back = [mh(e, 0, ['hBP06-026', 'hBP01-048'], { cheers: ['hY02-001'] })];
        e.state.players[1].center = mh(e, 1, ['hBP09-061', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001', 'hY04-001'] }); // 公開打点80
        e.state.players[1].back = [mh(e, 1, ['hBP09-060', 'hBP09-059'], { cheers: ['hY04-001', 'hY04-001'] })]; // 公開打点50
        refreshMainPending(e, 0);
        installTraps(e);
        return scoreOptions(e, 0);
      };
      const scBuzzSafe = makeBuzzRetreat(90); // 残160HP > 公開130
      const scBuzzDoom = makeBuzzRetreat(200); // 残50HP <= 公開130
      assert(scBuzzSafe.baton_0 < 0, `残160HP Buzz 1stは未確認進化で誤バトンしないべき (${scBuzzSafe.baton_0})`);
      assert(scBuzzDoom.baton_0 > 0, `残50HP Buzz 1stは確定圏内のため退避バトンすべき (${scBuzzDoom.baton_0})`);

      // (d) 後攻1T目限定エールデッキ加速コラボ(hBP06-049)が hs>=20 かつ normal/hard/master 全員が pass より優先して選択すること
      const eGo2Ramp = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 1, turn: 2, p0TurnCount: 1, p1TurnCount: 1 });
      eGo2Ramp.state.players[0].center = mh(eGo2Ramp, 0, ['hBP09-059'], { cheers: ['hY04-001'] });
      eGo2Ramp.state.players[0].back = [mh(eGo2Ramp, 0, ['hBP06-049'])];
      eGo2Ramp.state.players[1].center = mh(eGo2Ramp, 1, ['hBP01-048'], { cheers: ['hY02-001'] });
      eGo2Ramp.state.players[1].back = [mh(eGo2Ramp, 1, ['hBP06-023'])];
      refreshMainPending(eGo2Ramp, 0);
      const savedP0Deck = eGo2Ramp.state.players[0].deck;
      const savedP0Life = eGo2Ramp.state.players[0].life;
      const savedP0Cd = eGo2Ramp.state.players[0].cheerDeck;
      const savedP1Hand = eGo2Ramp.state.players[1].hand;
      const savedP1Deck = eGo2Ramp.state.players[1].deck;
      installTraps(eGo2Ramp, 25, 5, 14, 5);
      const scGo2Ramp = scoreOptions(eGo2Ramp, 0);
      assert(scGo2Ramp.collab_0 >= 20, `後攻1T目限定エール加速コラボ(hBP06-049)は hs>=20 であるべき (${scGo2Ramp.collab_0})`);
      // LookaheadAI.choose() 内の engine.clone() (structuredClone) は配列を走査するため実配列へ復元し、決定は別途非公開情報不変で確認
      eGo2Ramp.state.players[0].deck = savedP0Deck;
      eGo2Ramp.state.players[0].life = savedP0Life;
      eGo2Ramp.state.players[0].cheerDeck = savedP0Cd;
      eGo2Ramp.state.players[1].hand = savedP1Hand;
      eGo2Ramp.state.players[1].deck = savedP1Deck;
      const picksGo2Ramp = {};
      for (const d of ['normal', 'hard', 'master']) {
        const ai = createAIForDifficulty(0, d, { seed: 1031, maxTimeMs: 0 });
        picksGo2Ramp[d] = ai.choose(eGo2Ramp);
        assertEq(picksGo2Ramp[d], 'collab_0', `${d} が後攻1T目エール加速コラボ(hBP06-049)を選ばなかった (${picksGo2Ramp[d]})`);
      }

      // (e) boardPower: 相手ターン中の collab には collabActive 偽加点が入らないこと
      const eBP = makeMainEngine(lib, regMoona, moonaMap, gozaruMap, { firstPlayer: 0, turn: 5, p0TurnCount: 3, p1TurnCount: 2 });
      eBP.state.players[0].center = mh(eBP, 0, ['hBP09-059'], { cheers: ['hY04-001'] });
      eBP.state.players[1].center = mh(eBP, 1, ['hBP01-048'], { cheers: ['hY02-001'] });
      const evNoCol = evaluateState(eBP, 0);
      eBP.state.players[1].collab = mh(eBP, 1, ['hBP01-048']);
      const evWithOppCol = evaluateState(eBP, 0);
      assert(Math.abs((evNoCol.parts.board - evWithOppCol.parts.board) - (120 * 0.30 + 20 * 0.1 * 0.4 * 0.35)) < 1e-6,
        `相手ターン外の相手collabにcollabActive(+6)が加算されてはいけない (diff=${(evNoCol.parts.board - evWithOppCol.parts.board).toFixed(2)})`);

      assertEq(trapHits, 0, '戦術41の全経路で非公開領域へのアクセスは0回であるべき');
      log(`reach=${reachShared.maxTurnTotal} | ch=${scCh.c0.toFixed(1)} | buzz=${scBuzzSafe.baton_0.toFixed(1)}/${scBuzzDoom.baton_0.toFixed(1)} | go2=${scGo2Ramp.collab_0.toFixed(1)} picks=${JSON.stringify(picksGo2Ramp)} | trapHits=${trapHits}`);
    });
  } finally {
    Math.random = origRandom;
  }

  const failed = results.filter((r) => !r.ok);
  return { results, failed };
}
