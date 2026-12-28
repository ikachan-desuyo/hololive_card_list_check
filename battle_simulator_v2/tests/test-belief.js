/**
 * BeliefState（相手デッキ構成予測モデル）ユニット＆精度検証テスト
 *
 * 検証項目:
 *   1. 構築ルール整合性（100回サンプリング）:
 *      4枚上限 / 制限カード1枚上限(hBP01-030, hBP07-101) / 無制限Debut例外 /
 *      指定枚数厳守 / 説明用 null カード非混入 / 物理オブジェクト独立性 / デッキバランス
 *   2. 予測精度の単調向上:
 *      - test_deck/ の実在デッキ（同一推し共有の「るい / 塩ルイ / 月ルイ」および「Azki単 / さかまた」等）
 *      - 新弾未登録推し（hBP09-007 黄ラミィ, hBP10-003 赤アキ, hBP09-004 赤カエラ）
 *      - ai.synergyWith ヒント連動・汎用脅威サポート（じゃあ敵だね等）見積り
 *   3. エール色推定:
 *      単色 / 推し色不一致単色 / 2色デッキ / 無色エールの有無
 *   4. 完全決定論 & Math.random() 完全禁止（実行時モンキーパッチ＋ソース検証）
 */

import { CardLibrary, CardKind } from '../core/cards.js';
import {
  DEFAULT_DECK_RULES,
  isExcludedTeachingCard,
  hasUnlimitedInDeck,
} from '../core/deck-rules.js';
import { COLORS, COLORLESS } from '../core/constants.js';
import { createRng } from '../core/rng.js';
import { BeliefState, createBeliefState } from '../core/ai/belief.js';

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

/** test_deck/<name>.json を読み込んで { oshiNumber, mainCounts, cheerCounts, totalMain, totalCheer } に集計 */
async function loadTestDeck(lib, name) {
  const res = await fetch(`../test_deck/${encodeURIComponent(name)}.json`);
  if (!res.ok) throw new Error(`デッキ読み込み失敗: ${name} (HTTP ${res.status})`);
  const raw = await res.json();
  const normalized = CardLibrary.normalizeDeckMap(raw);
  let oshiNumber = null;
  const mainCounts = {};
  const cheerCounts = {};
  let totalMain = 0;
  let totalCheer = 0;
  for (const [id, count] of Object.entries(normalized)) {
    const card = lib.get(id);
    if (!card) continue;
    if (card.kind === CardKind.OSHI) {
      oshiNumber = card.number;
    } else if (card.kind === CardKind.CHEER) {
      cheerCounts[card.color] = (cheerCounts[card.color] || 0) + count;
      totalCheer += count;
    } else {
      mainCounts[card.number] = (mainCounts[card.number] || 0) + count;
      totalMain += count;
    }
  }
  return { name, oshiNumber, mainCounts, cheerCounts, totalMain, totalCheer };
}

/** 観測マップを差し引いた正解の残りデッキ構成 */
function remainingMainDeck(mainCounts, observed) {
  const rem = {};
  let total = 0;
  for (const [num, cnt] of Object.entries(mainCounts)) {
    const r = Math.max(0, cnt - (observed[num] || 0));
    if (r > 0) {
      rem[num] = r;
      total += r;
    }
  }
  return { rem, total };
}

/**
 * 予測期待枚数と正解残りデッキの重複率（0〜1: 1.0 が完全一致）
 * overlap = sum_c min(expectedCopies_c, trueRemaining_c) / totalUnknown
 */
function expectedOverlapRate(pred, trueRem, totalUnknown) {
  if (totalUnknown <= 0) return 0;
  let overlap = 0;
  for (const [num, cnt] of Object.entries(trueRem)) {
    const e = pred.byNumber[num]?.expectedCopies || 0;
    overlap += Math.min(e, cnt);
  }
  return overlap / totalUnknown;
}

/** 100サンプルの平均と正解残りデッキの重複率（実サンプリング品質指標） */
function sampledAvgOverlap(belief, trueRem, totalUnknown, unknownCheer, seedBase, n = 40) {
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const s = belief.sampleHiddenPool({
      unknownMainCount: totalUnknown,
      unknownCheerCount: unknownCheer,
      rng: createRng(seedBase + i * 97),
    });
    let hit = 0;
    for (const [num, cnt] of Object.entries(trueRem)) {
      hit += Math.min(s.meta.mainCounts[num] || 0, cnt);
    }
    sum += hit / totalUnknown;
  }
  return sum / n;
}

/** サンプル配列がデッキ構築ルールに100%適合するか厳密検査 */
function verifySampleLegal(lib, sample, observedOppCards, expectedMainLen, expectedCheerLen, rules = DEFAULT_DECK_RULES) {
  assertEq(sample.main.length, expectedMainLen, 'sample.main 枚数一致');
  assertEq(sample.cheers.length, expectedCheerLen, 'sample.cheers 枚数一致');
  assertEq(new Set(sample.main).size, sample.main.length, 'sample.main の全要素が独立オブジェクト');
  assertEq(new Set(sample.cheers).size, sample.cheers.length, 'sample.cheers の全要素が独立オブジェクト');

  const counts = {};
  for (const c of sample.main) {
    assert(c && typeof c === 'object', 'main に null/非オブジェクト混入');
    assert(!isExcludedTeachingCard(c), `説明用カードが混入: ${c.id}`);
    assert(c.number && c.number !== 'null', `number が null のカードが混入: ${c.id}`);
    assert(c.kind === CardKind.HOLOMEN || c.kind === CardKind.SUPPORT, `main に不正種別が混入: ${c.kind} (${c.number})`);
    counts[c.number] = (counts[c.number] || 0) + 1;
  }

  for (const [num, cnt] of Object.entries(counts)) {
    const card = lib.getByNumber(num);
    assert(card, `未知のカード番号: ${num}`);
    const total = cnt + (observedOppCards[num] || 0);
    assert(!(rules.banned || {})[num], `禁止カードが混入: ${num}`);
    if ((rules.limit1 || {})[num]) {
      assert(total <= 1, `制限カード ${num} の合計枚数超過: observed=${observedOppCards[num] || 0}, sampled=${cnt}`);
    } else if (!hasUnlimitedInDeck(card)) {
      assert(total <= (rules.maxCopies ?? 4), `通常カード ${num} (${card.name}) の上限超過: observed=${observedOppCards[num] || 0}, sampled=${cnt}`);
    }
  }

  for (const ch of sample.cheers) {
    assert(ch && typeof ch === 'object', 'cheers に null/非オブジェクト混入');
    assert(!isExcludedTeachingCard(ch), `cheers に説明用カードが混入: ${ch.id}`);
    assertEq(ch.kind, CardKind.CHEER, `cheers に非エールカード混入: ${ch.number}`);
    assert(COLORS.includes(ch.color) || ch.color === COLORLESS, `cheers に不正色: ${ch.color}`);
  }
}

export async function runBeliefTests() {
  results.length = 0;

  // テスト全体で Math.random() の呼び出しを物理的に禁止
  const origRandom = Math.random;
  Math.random = () => {
    throw new Error('Math.random() が呼び出されました（決定論規約違反）');
  };

  try {
    const lib = await CardLibrary.load('../../json_file/card_data.json', '../../json_file/deck_rules.json');
    assert(lib.byNumber.size > 1500, `CardLibrary 件数異常: ${lib.byNumber.size}`);
    assert(lib.excludedCards.size >= 2, `除外説明用カード件数異常: ${lib.excludedCards.size}`);

    // ------------------------------------------------------------------
    // 1. 構築ルール整合性（100回サンプリング）
    // ------------------------------------------------------------------
    await testAsync('1-1. 構築ルール整合性: 通常観測下100回サンプリングで4枚制限・制限1枚・指定枚数・null除外・バランスが100%守られる', async (detail) => {
      const obs = {
        'hBP08-067': 2,
        'hBP08-061': 3,
        'hBP01-104': 2,
      };
      const obsCheers = { '紫': 3 };
      const belief = new BeliefState(lib, {
        oshi: 'hBP08-005',
        observedOppCards: obs,
        observedOppCheers: obsCheers,
        // 制限カードに過剰重みを与える悪意あるテンプレートでも1枚上限を絶対に破らないことを検証
        deckTemplates: [{
          key: 'limit-stress',
          oshi: ['hBP08-005'],
          cards: { 'hBP01-030': 4, 'hBP07-101': 4, 'hBP08-067': 4 },
        }],
      });

      let sawLimit1IRyS = 0;
      let sawLimit1Mic = 0;
      let minDebut = Infinity;
      let minSupport = Infinity;
      for (let i = 0; i < 100; i++) {
        const sample = belief.sampleHiddenPool({
          unknownMainCount: 43,
          unknownCheerCount: 17,
          rng: createRng(1000 + i),
        });
        verifySampleLegal(lib, sample, obs, 43, 17, lib.deckRules);
        sawLimit1IRyS = Math.max(sawLimit1IRyS, sample.meta.mainCounts['hBP01-030'] || 0);
        sawLimit1Mic = Math.max(sawLimit1Mic, sample.meta.mainCounts['hBP07-101'] || 0);
        minDebut = Math.min(minDebut, sample.meta.categoryCounts.Debut);
        minSupport = Math.min(minSupport, sample.meta.categoryCounts.support);
        assert(!sample.meta.truncated, `sample ${i} が truncated`);
      }
      assert(sawLimit1IRyS <= 1, `hBP01-030 が1枚超過: ${sawLimit1IRyS}`);
      assert(sawLimit1Mic <= 1, `hBP07-101 が1枚超過: ${sawLimit1Mic}`);
      assert(minDebut >= 1, `全100回中 Debut=0 の極端なデッキが発生`);
      assert(minSupport >= 1, `全100回中 support=0 の極端なデッキが発生`);
      detail(`100回全PASS / max(IRyS)=${sawLimit1IRyS} max(ASMR)=${sawLimit1Mic} minDebut=${minDebut} minSupport=${minSupport}`);
    });

    await testAsync('1-2. 制限カード既観測時: hBP01-030 / hBP07-101 を1枚観測後は100回中0回しか出ない', async (detail) => {
      const obs = {
        'hBP01-030': 1,
        'hBP07-101': 1,
        'hBP08-067': 4, // 既に4枚観測済み → 残存0
      };
      const belief = createBeliefState(lib, {
        oshi: 'hBP08-005',
        observedOppCards: obs,
        deckTemplates: [{
          key: 'force-capped',
          oshi: ['hBP08-005'],
          cards: { 'hBP01-030': 4, 'hBP07-101': 4, 'hBP08-067': 4 },
        }],
      });
      assertEq(belief.getRemainCap('hBP01-030'), 0, 'IRyS remainCap');
      assertEq(belief.getRemainCap('hBP07-101'), 0, 'ASMRマイク remainCap');
      assertEq(belief.getRemainCap('hBP08-067'), 0, 'hBP08-067 remainCap');

      const pred = belief.predictCardProbabilities();
      assertEq(pred.byNumber['hBP01-030'].expectedCopies, 0, 'IRyS expectedCopies');
      assertEq(pred.byNumber['hBP07-101'].expectedCopies, 0, 'ASMRマイク expectedCopies');
      assertEq(pred.byNumber['hBP08-067'].expectedCopies, 0, 'hBP08-067 expectedCopies');

      for (let i = 0; i < 100; i++) {
        const s = belief.sampleHiddenPool({
          unknownMainCount: 44,
          unknownCheerCount: 16,
          rng: createRng(5000 + i),
        });
        verifySampleLegal(lib, s, obs, 44, 16, lib.deckRules);
        assertEq(s.meta.mainCounts['hBP01-030'] || 0, 0, '観測済み IRyS が再混入');
        assertEq(s.meta.mainCounts['hBP07-101'] || 0, 0, '観測済み ASMRマイク が再混入');
        assertEq(s.meta.mainCounts['hBP08-067'] || 0, 0, '4枚観測済み hBP08-067 が再混入');
      }
      detail('100回すべて残存0カードを完全排除');
    });

    await testAsync('1-3. 無制限Debut例外: unlimitedInDeck カードは4枚を超えても観測・サンプリング可能', async (detail) => {
      const sako = await loadTestDeck(lib, 'さかまた');
      // 沙花叉クロヱ Debut (hBP02-035) は無制限エクストラ
      const unlimNum = 'hBP02-035';
      const unlimCard = lib.getByNumber(unlimNum);
      assert(unlimCard && hasUnlimitedInDeck(unlimCard), `${unlimNum} が unlimitedInDeck であることを確認`);
      const obs = { [unlimNum]: 6, 'hBP02-038': 2 };
      const belief = new BeliefState(lib, {
        oshi: sako.oshiNumber,
        observedOppCards: obs,
        observedOppCheers: { '青': 3 },
      });
      assertEq(belief.getRemainCap(unlimNum), Infinity, 'unlimitedInDeck remainCap');
      let maxSampled = 0;
      let totalGt4 = 0;
      for (let i = 0; i < 100; i++) {
        const s = belief.sampleHiddenPool({
          unknownMainCount: 42,
          unknownCheerCount: 17,
          rng: createRng(8000 + i),
        });
        verifySampleLegal(lib, s, obs, 42, 17, lib.deckRules);
        const cnt = s.meta.mainCounts[unlimNum] || 0;
        if (cnt > maxSampled) maxSampled = cnt;
        if (obs[unlimNum] + cnt > 4) totalGt4++;
      }
      assert(maxSampled >= 1, `無制限カードが100回で1枚もサンプルされない: maxSampled=${maxSampled}`);
      assert(totalGt4 === 100, `全サンプルで合計>4が許容されるはず`);
      detail(`${unlimNum} observed=6 + maxSampled=${maxSampled}（上限4例外PASS）`);
    });

    // ------------------------------------------------------------------
    // 2. 予測精度の単調向上（実在デッキ＋同一推し識別＋新弾未登録推し）
    // ------------------------------------------------------------------
    await testAsync('2-1. 同一推し共有「るい / 塩ルイ / 月ルイ」識別と一致率の単調向上', async (detail) => {
      const cases = [
        {
          deckName: '塩ルイ',
          expectedProfile: 'shio-rui',
          observed: { 'hBP02-042': 1, 'hBP02-045': 1, 'hBP02-047': 1, 'hBP08-067': 1 },
          observedCheers: { '紫': 3 },
          targetBoostNum: 'hBP02-045', // シオン1stの残り枚数見積りが上昇するか（remain=2）
          targetSecondNum: 'hBP02-047',
        },
        {
          deckName: '月ルイ',
          expectedProfile: 'tsuki-rui',
          observed: { 'hBP06-049': 1, 'hBP01-090': 1, 'hBP06-053': 1, 'hBP08-067': 1 },
          observedCheers: { '紫': 2, '青': 1 },
          targetBoostNum: 'hBP01-090',
          targetSecondNum: 'hBP06-053',
        },
        {
          deckName: 'るい',
          expectedProfile: 'rui-tan',
          observed: { 'hBP08-065': 1, 'hBP08-066': 1, 'hBP06-093': 1, 'hBP08-067': 1 },
          observedCheers: { '紫': 3 },
          targetBoostNum: 'hBP08-065',
          targetSecondNum: 'hBP08-066',
        },
      ];

      const summaryParts = [];
      for (const tc of cases) {
        const deck = await loadTestDeck(lib, tc.deckName);
        const { rem, total } = remainingMainDeck(deck.mainCounts, tc.observed);
        const unknownCheer = Math.max(0, deck.totalCheer - Object.values(tc.observedCheers).reduce((a, b) => a + b, 0));

        const priorBelief = new BeliefState(lib, { oshi: deck.oshiNumber });
        const postBelief = new BeliefState(lib, {
          oshi: deck.oshiNumber,
          observedOppCards: tc.observed,
          observedOppCheers: tc.observedCheers,
        });

        const priorPred = priorBelief.predictCardProbabilities({ unknownMainCount: total });
        const postPred = postBelief.predictCardProbabilities({ unknownMainCount: total });

        const topProf = postPred.profiles[0];
        const priorOv = expectedOverlapRate(priorPred, rem, total);
        const postOv = expectedOverlapRate(postPred, rem, total);
        const priorW = priorPred.byNumber[tc.targetBoostNum].weight;
        const postW = postPred.byNumber[tc.targetBoostNum].weight;
        const prior2ndW = priorPred.byNumber[tc.targetSecondNum].weight;
        const post2ndW = postPred.byNumber[tc.targetSecondNum].weight;
        const priorSampleOv = sampledAvgOverlap(priorBelief, rem, total, unknownCheer, 3100, 30);
        const postSampleOv = sampledAvgOverlap(postBelief, rem, total, unknownCheer, 3100, 30);

        // 確率スコア（対数尤度・観測済み特徴カードの重み・正解残りカードへの平均期待枚数）
        const priorExpFull = Object.entries(deck.mainCounts).reduce((s, [n, c]) => s + Math.min(priorPred.byNumber[n]?.expectedCopies || 0, c), 0) / deck.totalMain;
        const postExpFull = Object.entries(deck.mainCounts).reduce((s, [n, c]) => s + Math.min(postPred.byNumber[n]?.expectedCopies || 0, c), 0) / deck.totalMain;
        const priorObsAvg = Object.keys(tc.observed).reduce((s, n) => s + (priorPred.byNumber[n]?.expectedCopies || 0), 0) / Object.keys(tc.observed).length;
        const postObsAvg = Object.keys(tc.observed).reduce((s, n) => s + (postPred.byNumber[n]?.expectedCopies || 0), 0) / Object.keys(tc.observed).length;
        const priorProfP = priorPred.profiles.find((p) => p.key === tc.expectedProfile)?.probability || 0;
        const postProfP = topProf.probability;

        assertEq(topProf.key, tc.expectedProfile, `${tc.deckName} の最有力プロファイル`);
        assert(postProfP > Math.max(0.70, priorProfP + 0.30), `${tc.deckName} のプロファイル事後確率上昇不足: ${priorProfP.toFixed(3)} -> ${postProfP.toFixed(3)}`);
        assert(postSampleOv > priorSampleOv, `${tc.deckName}: サンプル平均一致率が上昇していない (${priorSampleOv.toFixed(3)} -> ${postSampleOv.toFixed(3)})`);
        assert(postExpFull > priorExpFull, `${tc.deckName}: 全体期待一致率が上昇していない (${priorExpFull.toFixed(3)} -> ${postExpFull.toFixed(3)})`);
        assert(postW > priorW * 1.5, `${tc.deckName}: 特徴カード ${tc.targetBoostNum} の重み上昇不足 (${priorW.toFixed(2)} -> ${postW.toFixed(2)})`);
        assert(post2ndW > prior2ndW * 1.3, `${tc.deckName}: 主役2nd ${tc.targetSecondNum} の重み上昇不足 (${prior2ndW.toFixed(2)} -> ${post2ndW.toFixed(2)})`);
        assert(postObsAvg > priorObsAvg, `${tc.deckName}: 観測特徴ラインの期待枚数が上昇していない (${priorObsAvg.toFixed(2)} -> ${postObsAvg.toFixed(2)})`);

        summaryParts.push(`${tc.deckName}=${topProf.key}(${(topProf.probability * 100).toFixed(0)}%) ${(priorOv * 100).toFixed(1)}%→${(postOv * 100).toFixed(1)}% [sample ${(priorSampleOv * 100).toFixed(1)}%→${(postSampleOv * 100).toFixed(1)}%]`);
      }
      detail(summaryParts.join(', '));
    });

    await testAsync('2-2. その他 test_deck 実在デッキ群（Azki単 / さかまた / FUWAMOCO / わため / セシジジ）の単調向上', async (detail) => {
      const cases = [
        {
          deckName: 'Azki単',
          observed: { 'hBP07-067': 1, 'hBP07-069': 1, 'hBP07-100': 1, 'hBP07-064': 1 },
          cheers: { '紫': 3 },
          target2nd: 'hBP07-069',
          expectedProfile: 'azki-tan',
        },
        {
          deckName: 'さかまた',
          observed: { 'hBP02-035': 4, 'hBP02-038': 1, 'hBP02-040': 1 },
          cheers: { '青': 3 },
          target2nd: 'hBP02-040',
          expectedProfile: 'sakamata-tan',
        },
        {
          deckName: 'FUWAMOCO',
          observed: { 'hBP08-034': 1, 'hBP08-039': 1, 'hBP08-059': 1, 'hBP03-050': 1 },
          cheers: { '赤': 3 },
          target2nd: 'hBP08-039',
          expectedProfile: 'fuwamoco',
        },
        {
          deckName: 'わため',
          observed: { 'hBP07-010': 1, 'hBP07-013': 1, 'hBP07-014': 1, 'hBP07-102': 1 },
          cheers: { '白': 3 },
          target2nd: 'hBP07-014',
          expectedProfile: 'watame-tan',
        },
        {
          deckName: 'セシジジ',
          observed: { 'hBP08-025': 1, 'hBP08-027': 1, 'hBP07-086': 1, 'hBP08-107': 1 },
          cheers: { '緑': 2, '黄': 1 },
          target2nd: 'hBP08-027',
          expectedProfile: 'ceci-gigi',
        },
      ];

      const parts = [];
      for (const tc of cases) {
        const deck = await loadTestDeck(lib, tc.deckName);
        const { rem, total } = remainingMainDeck(deck.mainCounts, tc.observed);

        const priorBelief = new BeliefState(lib, { oshi: deck.oshiNumber });
        const postBelief = new BeliefState(lib, {
          oshi: deck.oshiNumber,
          observedOppCards: tc.observed,
          observedOppCheers: tc.cheers,
        });
        const priorPred = priorBelief.predictCardProbabilities({ unknownMainCount: total });
        const postPred = postBelief.predictCardProbabilities({ unknownMainCount: total });

        assertEq(postPred.profiles[0].key, tc.expectedProfile, `${tc.deckName} プロファイル`);
        const priorOv = expectedOverlapRate(priorPred, rem, total);
        const postOv = expectedOverlapRate(postPred, rem, total);
        assert(postOv > priorOv, `${tc.deckName}: 一致率上昇なし (${priorOv.toFixed(3)} -> ${postOv.toFixed(3)})`);

        const prior2ndW = priorPred.byNumber[tc.target2nd].weight;
        const post2ndW = postPred.byNumber[tc.target2nd].weight;
        assert(post2ndW > prior2ndW, `${tc.deckName}: 主役2nd ${tc.target2nd} 重み上昇なし (${prior2ndW.toFixed(2)} -> ${post2ndW.toFixed(2)})`);
        parts.push(`${tc.deckName}:${(priorOv * 100).toFixed(1)}%→${(postOv * 100).toFixed(1)}%`);
      }
      detail(parts.join(', '));
    });

    await testAsync('2-3. 新弾未登録推し（hBP09-007 黄ラミィ / hBP10-003 赤アキ / hBP09-004 赤カエラ）の自動推定と単調向上', async (detail) => {
      const cases = [
        {
          label: 'hBP09-007黄ラミィ',
          oshi: 'hBP09-007',
          // まだ主役2nd(hBP09-082 / 083)と雪夜月(hBP09-110)は未観測！
          observed: { 'hBP09-077': 2, 'hBP09-079': 1, 'hBP09-095': 1 },
          cheers: { '黄': 3 },
          target2nd: 'hBP09-082',
          targetSynergy: 'hBP09-110', // #ラミィのお酒 ツール
          decoyWrongColor: 'hBP04-048', // 旧弾青ラミィ2nd（混同しないこと）
        },
        {
          label: 'hBP10-003赤アキ',
          oshi: 'hBP10-003',
          // まだ主役2nd(hBP10-038 / 039)とプテラノドン(hBP10-101)は未観測！
          observed: { 'hBP10-033': 2, 'hBP10-036': 1, 'hBP10-100': 1 },
          cheers: { '赤': 3 },
          target2nd: 'hBP10-038',
          targetSynergy: 'hBP10-101', // #恐竜 ツール
          decoyWrongColor: null,
        },
        {
          label: 'hBP09-004赤カエラ',
          oshi: 'hBP09-004',
          // まだ主役2nd(hBP09-043 / 044)とホロソード(hBP09-107)は未観測！
          observed: { 'hBP09-038': 2, 'hBP09-041': 1, 'hBP09-106': 1 },
          cheers: { '赤': 3 },
          target2nd: 'hBP09-043',
          targetSynergy: 'hBP09-107', // #カエラ'sアームズ ツール
          decoyWrongColor: null,
        },
      ];

      const parts = [];
      for (const tc of cases) {
        const prior = new BeliefState(lib, { oshi: tc.oshi });
        const post = new BeliefState(lib, {
          oshi: tc.oshi,
          observedOppCards: tc.observed,
          observedOppCheers: tc.cheers,
        });
        const priorPred = prior.predictCardProbabilities({ unknownMainCount: 46, topN: 40 });
        const postPred = post.predictCardProbabilities({ unknownMainCount: 46, topN: 40 });

        assertEq(postPred.profiles[0].key, 'generic', `${tc.label}: 未登録推しは generic が最有力`);

        const p2Prior = priorPred.byNumber[tc.target2nd];
        const p2Post = postPred.byNumber[tc.target2nd];
        assert(p2Prior.weight > 10, `${tc.label}: 推しのみ時点で主役2nd(${tc.target2nd})が既に高重みであること: ${p2Prior.weight.toFixed(2)}`);
        assert(p2Post.weight > p2Prior.weight * 1.4, `${tc.label}: 観測後に主役2ndの重みが大幅上昇すること (${p2Prior.weight.toFixed(2)} -> ${p2Post.weight.toFixed(2)})`);
        assert(p2Post.expectedCopies > p2Prior.expectedCopies, `${tc.label}: 主役2ndの期待採用枚数が上昇すること (${p2Prior.expectedCopies.toFixed(3)} -> ${p2Post.expectedCopies.toFixed(3)})`);

        const synPrior = priorPred.byNumber[tc.targetSynergy];
        const synPost = postPred.byNumber[tc.targetSynergy];
        assert(synPrior.weight > 8, `${tc.label}: 推しのみ時点でシナジー札(${tc.targetSynergy})が高重み: ${synPrior.weight.toFixed(2)}`);
        assert(synPost.weight > synPrior.weight * 1.3, `${tc.label}: 観測後に未観測シナジー札(${tc.targetSynergy})が大幅上昇 (${synPrior.weight.toFixed(2)} -> ${synPost.weight.toFixed(2)})`);

        if (tc.decoyWrongColor) {
          const decoy = postPred.byNumber[tc.decoyWrongColor];
          assert(p2Post.weight > decoy.weight * 3, `${tc.label}: 同色新弾2nd(${p2Post.weight.toFixed(1)}) >> 色違い旧弾2nd(${decoy.weight.toFixed(1)})`);
        }

        // 進化ライン逆方向補完チェック（2ndだけ見せた場合にDebut/1stが大幅上昇）
        const revOnly = new BeliefState(lib, {
          oshi: tc.oshi,
          observedOppCards: { [tc.target2nd]: 1 },
        }).predictCardProbabilities({ unknownMainCount: 49 });
        const debutNum = Object.keys(tc.observed)[0];
        assert(
          revOnly.byNumber[debutNum].weight > priorPred.byNumber[debutNum].weight * 1.3,
          `${tc.label}: 2nd観測時にDebut(${debutNum})の重みが補完上昇すること`,
        );

        parts.push(`${tc.label}: 2nd重み ${p2Prior.weight.toFixed(1)}→${p2Post.weight.toFixed(1)} / syn ${synPrior.weight.toFixed(1)}→${synPost.weight.toFixed(1)}`);
      }
      detail(parts.join(', '));
    });

    await testAsync('2-4. 汎用必須サポート脅威見積り（じゃあ敵だね/ふつうのパソコン/春先のどか）＆ ai.synergyWith 連動', async (detail) => {
      const mockRegistry = {
        get(num) {
          if (num === 'hBP09-077') {
            return {
              ai: {
                roleTags: ['comboPiece'],
                synergyWith: { numbers: ['hBP09-095'], tags: ['ラミィのお酒'] },
              },
            };
          }
          return null;
        },
      };
      const baseBelief = new BeliefState(lib, { oshi: 'hBP09-007' });
      const synBelief = new BeliefState(lib, {
        oshi: 'hBP09-007',
        observedOppCards: { 'hBP09-077': 1 },
        registry: mockRegistry,
      });
      const basePred = baseBelief.predictCardProbabilities({ topN: 30 });
      const synPred = synBelief.predictCardProbabilities({ topN: 30 });

      for (const staple of ['hBP01-108', 'hBP01-104', 'hSD01-016']) {
        const info = basePred.byNumber[staple];
        assert(info && info.expectedCopies > 0.2 && info.probAtLeastOne > 0.2 && info.probAtLeastOne <= 1,
          `汎用必須札 ${staple} の見積りが不自然: ${JSON.stringify(info)}`);
      }
      assert(
        synPred.byNumber['hBP09-095'].weight > basePred.byNumber['hBP09-095'].weight + 8,
        'ai.synergyWith による関連札ブーストが機能していない',
      );
      detail(`じゃあ敵だね P=${(basePred.byNumber['hBP01-108'].probAtLeastOne * 100).toFixed(1)}% / ふつうPC P=${(basePred.byNumber['hBP01-104'].probAtLeastOne * 100).toFixed(1)}% / synergyWith +${(synPred.byNumber['hBP09-095'].weight - basePred.byNumber['hBP09-095'].weight).toFixed(1)}`);
    });

    // ------------------------------------------------------------------
    // 推し一致を必須にしたデッキは、その推しが見えている対面にだけ混ぜる。
    await testAsync('ムーナ単の事後分布は公開された推しに一致する対面だけに適用する', async () => {
      const observedOppCards = { 'hBP09-059': 2, 'hBP09-060': 1, 'hBP09-061': 1 };
      const moona = new BeliefState(lib, { oshi: 'hBP06-006', observedOppCards });
      assertEq(moona.getProfilePosterior()[0].key, 'moona-id1', 'ムーナ推しではムーナ単を推定');
      const mixed = new BeliefState(lib, { oshi: 'hBP08-005', observedOppCards });
      assert(!mixed.getProfilePosterior().some((p) => p.key === 'moona-id1'), '別の推しではムーナ単を候補から外す');
    });

    // ------------------------------------------------------------------
    // 3. エール色推定（単色・推し不一致・2色・無色有無）
    // ------------------------------------------------------------------
    await testAsync('3-1. エール色推定: 単色・推し不一致単色・2色デッキの色分布と無色エール扱い', async (detail) => {
      // (a) 単色（るい・紫）
      const mono = new BeliefState(lib, {
        oshi: 'hBP08-005',
        observedOppCards: { 'hBP08-065': 1, 'hBP08-067': 1 },
        observedOppCheers: { '紫': 4 },
      });
      const monoDist = mono.predictCheerDistribution();
      assert(monoDist.probs['紫'] > 0.80, `単色紫の確率不足: ${monoDist.probs['紫'].toFixed(3)}`);
      assertEq(monoDist.hasColorlessCheer, false, '実DBには無色エールカードが無い');
      assertEq(monoDist.probs[COLORLESS], 0, '無色エール不在時は確率0');

      // サンプリング平均が分布と整合すること
      const cheerSum = { '白': 0, '緑': 0, '赤': 0, '青': 0, '紫': 0, '黄': 0 };
      const N = 50;
      for (let i = 0; i < N; i++) {
        const s = mono.sampleHiddenPool({ unknownMainCount: 10, unknownCheerCount: 16, rng: createRng(9100 + i) });
        for (const c of s.cheers) cheerSum[c.color]++;
      }
      const empPurple = cheerSum['紫'] / (N * 16);
      assert(empPurple > 0.75, `単色紫サンプル平均不足: ${empPurple.toFixed(3)}`);

      // (b) 推し色不一致単色（さかまた: AZKi紫推し × 青単）
      const offColor = new BeliefState(lib, {
        oshi: 'hBP07-006',
        observedOppCards: { 'hBP02-035': 4, 'hBP02-038': 1, 'hBP02-040': 1 },
        observedOppCheers: { '青': 4 },
      });
      const offDist = offColor.predictCheerDistribution();
      assert(offDist.probs['青'] > 0.70, `推し紫×青単の青確率不足: ${offDist.probs['青'].toFixed(3)}`);
      assert(offDist.probs['青'] > offDist.probs['紫'] * 4, '青が紫を大きく上回ること');

      // (c) 2色（月ルイ: 紫＋青）
      const tsuki = new BeliefState(lib, {
        oshi: 'hBP08-005',
        observedOppCards: { 'hBP06-049': 1, 'hBP06-053': 1, 'hBP08-067': 1 },
        observedOppCheers: { '紫': 3, '青': 1 },
      });
      const tsukiDist = tsuki.predictCheerDistribution();
      assert(tsukiDist.probs['紫'] > 0.45 && tsukiDist.probs['青'] > 0.15,
        `月ルイ2色確率異常: 紫=${tsukiDist.probs['紫'].toFixed(3)}, 青=${tsukiDist.probs['青'].toFixed(3)}`);
      assert(tsukiDist.probs['紫'] + tsukiDist.probs['青'] > 0.85,
        `月ルイ上位2色合計不足: ${(tsukiDist.probs['紫'] + tsukiDist.probs['青']).toFixed(3)}`);

      // (d) 2色（セシジジ: 白推し × 緑＋黄）
      const cegi = new BeliefState(lib, {
        oshi: 'hBP01-004',
        observedOppCards: { 'hBP08-025': 1, 'hBP08-027': 1, 'hBP07-086': 1 },
        observedOppCheers: { '緑': 2, '黄': 1 },
      });
      const cegiDist = cegi.predictCheerDistribution();
      assert(cegiDist.probs['緑'] > 0.30 && cegiDist.probs['黄'] > 0.20,
        `セシジジ2色確率異常: 緑=${cegiDist.probs['緑'].toFixed(3)}, 黄=${cegiDist.probs['黄'].toFixed(3)}`);
      assert(cegiDist.probs['緑'] + cegiDist.probs['黄'] > 0.75,
        `セシジジ上位2色合計不足: ${(cegiDist.probs['緑'] + cegiDist.probs['黄']).toFixed(3)}`);
      assert(cegiDist.probs['緑'] > cegiDist.probs['白'] && cegiDist.probs['黄'] > cegiDist.probs['白'],
        '推し色(白)より実色の緑・黄が高いこと');

      // (e) 観測に無色エールが渡された場合も NaN 等無く安全処理
      const withColorless = new BeliefState(lib, {
        oshi: 'hBP08-005',
        observedOppCheers: { '紫': 2, [COLORLESS]: 2 },
      }).predictCheerDistribution();
      assert(withColorless.hasColorlessCheer === true, '無色観測時は hasColorlessCheer=true');
      assert(Number.isFinite(withColorless.probs[COLORLESS]) && withColorless.probs[COLORLESS] > 0.1,
        `無色観測時の確率が不正: ${withColorless.probs[COLORLESS]}`);

      detail(`紫単=${(monoDist.probs['紫'] * 100).toFixed(1)}% / 推し不一致青=${(offDist.probs['青'] * 100).toFixed(1)}% / 月ルイ=(紫${(tsukiDist.probs['紫'] * 100).toFixed(0)}%+青${(tsukiDist.probs['青'] * 100).toFixed(0)}%) / セシジジ=(緑${(cegiDist.probs['緑'] * 100).toFixed(0)}%+黄${(cegiDist.probs['黄'] * 100).toFixed(0)}%)`);
    });

    // ------------------------------------------------------------------
    // 4. 完全決定論 & Math.random() 不使用
    // ------------------------------------------------------------------
    await testAsync('4-1. 完全決定論: 同一シード rng で100%同一サンプルを返し、別シードでは変化する', async (detail) => {
      const opts = {
        oshi: 'hBP09-007',
        observedOppCards: { 'hBP09-077': 1, 'hBP09-095': 1 },
        observedOppCheers: { '黄': 2 },
      };
      const b1 = new BeliefState(lib, opts);
      const b2 = new BeliefState(lib, opts);

      const s1a = b1.sampleHiddenPool({ unknownMainCount: 48, unknownCheerCount: 18, rng: createRng(20261219) });
      const s2a = b2.sampleHiddenPool({ unknownMainCount: 48, unknownCheerCount: 18, rng: createRng(20261219) });
      const s2b = b2.sampleHiddenPool({ unknownMainCount: 48, unknownCheerCount: 18, rng: createRng(99999) });

      assertEq(
        JSON.stringify(s1a.main.map((c) => c.number)),
        JSON.stringify(s2a.main.map((c) => c.number)),
        '同一シードの main 配列が完全一致',
      );
      assertEq(
        JSON.stringify(s1a.cheers.map((c) => c.color)),
        JSON.stringify(s2a.cheers.map((c) => c.color)),
        '同一シードの cheers 配列が完全一致',
      );
      assertEq(
        JSON.stringify(b1.predictCardProbabilities({ topN: 20 }).topCandidates.map((x) => [x.number, x.expectedCopies])),
        JSON.stringify(b2.predictCardProbabilities({ topN: 20 }).topCandidates.map((x) => [x.number, x.expectedCopies])),
        'predictCardProbabilities が完全一致',
      );
      assert(
        JSON.stringify(s1a.main.map((c) => c.number)) !== JSON.stringify(s2b.main.map((c) => c.number)),
        '異なるシードではサンプル結果が変化すること',
      );
      detail('同一シード完全一致 & 異シード差分確認 & 実行時 Math.random 呼出0回');
    });

    await testAsync('4-2. 静的検証: core/ai/belief.js 内に Math.random 参照が存在しない', async (detail) => {
      const res = await fetch('../core/ai/belief.js');
      assert(res.ok, `belief.js 取得失敗: HTTP ${res.status}`);
      const src = await res.text();
      // コメントを除去してコード本体のみ検証
      const stripped = src
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '');
      assert(!/\bMath\.random\b/.test(stripped), 'belief.js のコード内に Math.random が含まれています');
      detail(`コード内 Math.random 0件（ソース ${src.split('\n').length}行）`);
    });
  } finally {
    Math.random = origRandom;
  }

  const failed = results.filter((r) => !r.ok);
  return { results, failed };
}
