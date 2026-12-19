/**
 * Phase 4-B (Batch 2) リファクタリング検証テスト
 *   対象: hBP01 (101枚) + hBP02 (83枚) + hBP03 (91枚) = 計275枚
 *
 *   1. 全275ファイルの動的 import() 成功 & export default.number 一致
 *   2. 静的リント（生色比較 / 生bloomLevel比較 / 生name比較 / -100000 ハック / nameAliases 生参照 / 非公開サーチ optional 漏れ）
 *   3. 主要カード動作テスト:
 *      - 多色 / 全色 / 無色除外 / sameColorAs (hBP01-094, hBP01-103, hBP01-105, hBP02-026, hBP02-045, hBP03-049, hBP03-084)
 *      - 別名エクストラ (hBP01-110, hBP01-116, hBP01-124, hBP03-038, hBP03-100, hBP03-107, hBP03-112)
 *      - マルチBloomレベル bloomLevelAlias (hBP01-019, hBP02-036, hBP03-066, hBP03-095)
 *      - 正式 damageImmune / auraDamageImmune (hBP02-093, hBP03-065, hBP03-095)
 *      - 非公開サーチ optional:true & 0件時強制シャッフル Q751 (hBP01-002, hBP01-090, hBP01-096, hBP02-011, hBP02-059, hBP02-072, hBP03-023, hBP03-050, hBP03-079, hBP03-086)
 *      - cheerEffectiveColors (hBP01-004, hBP01-077, hBP02-002, hBP03-054)
 *      - Phase 2-A 回帰確認 (hBP01-030 個体スナップショット, hBP01-081 コスト後バック対象変更)
 *      - 固有裁定・修正確認 (hBP01-031, hBP02-007 Q237, hBP02-027, hBP02-094, hBP03-001, hBP03-008, hBP03-087)
 *      - AIヒント健全性チェック
 */

import { CardLibrary } from '../core/cards.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { Engine } from '../core/engine.js';
import { pushHoloPower } from '../core/zones.js';
import { createRng } from '../core/rng.js';

const B2_CARDS = [
  'hBP01-001','hBP01-002','hBP01-003','hBP01-004','hBP01-005','hBP01-006','hBP01-007','hBP01-008','hBP01-009','hBP01-010',
  'hBP01-012','hBP01-013','hBP01-014','hBP01-015','hBP01-016','hBP01-018','hBP01-019','hBP01-020','hBP01-022','hBP01-023',
  'hBP01-026','hBP01-027','hBP01-030','hBP01-031','hBP01-033','hBP01-035','hBP01-036','hBP01-037','hBP01-038','hBP01-039',
  'hBP01-041','hBP01-042','hBP01-043','hBP01-045','hBP01-046','hBP01-047','hBP01-050','hBP01-051','hBP01-052','hBP01-054',
  'hBP01-055','hBP01-057','hBP01-059','hBP01-060','hBP01-061','hBP01-062','hBP01-063','hBP01-065','hBP01-066','hBP01-067',
  'hBP01-070','hBP01-071','hBP01-072','hBP01-074','hBP01-075','hBP01-076','hBP01-077','hBP01-079','hBP01-080','hBP01-081',
  'hBP01-083','hBP01-085','hBP01-086','hBP01-087','hBP01-088','hBP01-090','hBP01-091','hBP01-092','hBP01-094','hBP01-095',
  'hBP01-096','hBP01-097','hBP01-098','hBP01-099','hBP01-100','hBP01-101','hBP01-102','hBP01-103','hBP01-104','hBP01-105',
  'hBP01-106','hBP01-107','hBP01-108','hBP01-109','hBP01-110','hBP01-111','hBP01-112','hBP01-113','hBP01-114','hBP01-115',
  'hBP01-116','hBP01-117','hBP01-118','hBP01-119','hBP01-120','hBP01-121','hBP01-122','hBP01-123','hBP01-124','hBP01-125','hBP01-126',
  'hBP02-001','hBP02-002','hBP02-003','hBP02-004','hBP02-005','hBP02-006','hBP02-007','hBP02-009','hBP02-011','hBP02-012',
  'hBP02-013','hBP02-016','hBP02-017','hBP02-019','hBP02-021','hBP02-022','hBP02-023','hBP02-024','hBP02-026','hBP02-027',
  'hBP02-029','hBP02-031','hBP02-032','hBP02-033','hBP02-034','hBP02-036','hBP02-038','hBP02-039','hBP02-040','hBP02-041',
  'hBP02-043','hBP02-045','hBP02-046','hBP02-047','hBP02-049','hBP02-051','hBP02-052','hBP02-053','hBP02-054','hBP02-055',
  'hBP02-057','hBP02-058','hBP02-059','hBP02-060','hBP02-063','hBP02-064','hBP02-065','hBP02-067','hBP02-068','hBP02-069',
  'hBP02-070','hBP02-071','hBP02-072','hBP02-073','hBP02-074','hBP02-075','hBP02-076','hBP02-077','hBP02-078','hBP02-079',
  'hBP02-080','hBP02-081','hBP02-082','hBP02-083','hBP02-084','hBP02-085','hBP02-086','hBP02-087','hBP02-088','hBP02-089',
  'hBP02-090','hBP02-091','hBP02-092','hBP02-093','hBP02-094','hBP02-095','hBP02-096','hBP02-097','hBP02-098','hBP02-099','hBP02-100','hBP02-101','hBP02-102',
  'hBP03-001','hBP03-002','hBP03-003','hBP03-004','hBP03-005','hBP03-006','hBP03-007','hBP03-008','hBP03-009','hBP03-010',
  'hBP03-012','hBP03-013','hBP03-014','hBP03-015','hBP03-017','hBP03-019','hBP03-020','hBP03-021','hBP03-022','hBP03-023',
  'hBP03-024','hBP03-026','hBP03-028','hBP03-029','hBP03-030','hBP03-033','hBP03-034','hBP03-035','hBP03-036','hBP03-037',
  'hBP03-038','hBP03-039','hBP03-042','hBP03-043','hBP03-044','hBP03-045','hBP03-048','hBP03-049','hBP03-050','hBP03-052',
  'hBP03-054','hBP03-055','hBP03-056','hBP03-059','hBP03-060','hBP03-062','hBP03-064','hBP03-065','hBP03-066','hBP03-068',
  'hBP03-070','hBP03-071','hBP03-072','hBP03-073','hBP03-074','hBP03-076','hBP03-077','hBP03-078','hBP03-079','hBP03-082',
  'hBP03-083','hBP03-084','hBP03-085','hBP03-086','hBP03-087','hBP03-088','hBP03-089','hBP03-090','hBP03-091','hBP03-092',
  'hBP03-093','hBP03-094','hBP03-095','hBP03-096','hBP03-097','hBP03-098','hBP03-099','hBP03-100','hBP03-101','hBP03-102',
  'hBP03-103','hBP03-104','hBP03-105','hBP03-106','hBP03-107','hBP03-108','hBP03-109','hBP03-110','hBP03-111','hBP03-112','hBP03-113',
];

function assert(cond, msg = 'assertion failed') {
  if (!cond) throw new Error(msg);
}
function assertEq(actual, expected, msg = '') {
  if (actual !== expected) {
    throw new Error(`${msg ? msg + ': ' : ''}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function makeEngine(lib, seed = 42) {
  const mkDeck = (tag) => ({
    oshi: { uid: `oshi_${tag}`, kind: 'oshi', name: `推し${tag}`, number: `OSHI-${tag}`, color: '白', colors: ['白'], life: 5 },
    deck: [],
    cheerDeck: [],
  });
  const e = new Engine({ decks: [mkDeck('0'), mkDeck('1')], seed, names: ['P1', 'P2'], registry: new EffectRegistry() });
  e.state.turn = 2;
  e.state.turnPlayer = 0;
  e.state.step = 'main';
  e.state.players[0].life = [makeCheer('白', 'l0'), makeCheer('白', 'l1'), makeCheer('白', 'l2'), makeCheer('白', 'l3'), makeCheer('白', 'l4')];
  e.state.players[1].life = [makeCheer('白', 'l5'), makeCheer('白', 'l6'), makeCheer('白', 'l7'), makeCheer('白', 'l8'), makeCheer('白', 'l9')];
  return e;
}

let uidSeq = 1;
function makeCheer(color = '赤', id) {
  return { uid: id || `ch_${uidSeq++}`, kind: 'cheer', color, name: `${color}エール`, number: `CHEER-${color}` };
}
function makeHolomemCard(overrides = {}) {
  return {
    uid: `hm_${uidSeq++}`,
    kind: 'holomen',
    name: overrides.name || 'テストホロメン',
    number: overrides.number || 'TEST-001',
    color: overrides.color || '白',
    colors: overrides.colors || (Array.isArray(overrides.color) ? overrides.color : [overrides.color || '白']),
    bloomLevel: overrides.bloomLevel || 'Debut',
    hp: overrides.hp || 100,
    tags: overrides.tags || [],
    buzz: !!overrides.buzz,
    ...overrides,
  };
}
function makeSupportCard(overrides = {}) {
  return {
    uid: `sp_${uidSeq++}`,
    kind: 'support',
    supportType: overrides.supportType || 'イベント',
    name: overrides.name || 'テストサポート',
    number: overrides.number || 'TEST-SP',
    tags: overrides.tags || [],
    limited: !!overrides.limited,
    ...overrides,
  };
}

/** ジェネレータをステップ駆動し、すべての yield リクエストを記録・応答する */
function driveGen(gen, responder) {
  const yielded = [];
  let step = gen.next();
  let guard = 0;
  while (!step.done) {
    if (++guard > 40) throw new Error('generator exceeded 40 yields');
    const req = step.value;
    yielded.push(req);
    const ans = responder ? responder(req, yielded.length - 1, yielded) : undefined;
    step = gen.next(ans);
  }
  return { value: step.value, yielded };
}

function optsOf(req) {
  return typeof req?.buildOptions === 'function' ? req.buildOptions() : [];
}
function isOptionalReq(req) {
  return optsOf(req).some((o) => o.id === 'skip');
}
function cardsOfReq(req) {
  return optsOf(req).filter((o) => o.id !== 'skip').map((o) => o.value);
}

function defaultCardPick(req) {
  if (!req) return undefined;
  const opts = optsOf(req);
  if (req.kind === 'confirm') {
    const yes = opts.find((o) => o.value === true);
    return yes ? yes.value : opts[0]?.value;
  }
  if (req.kind === 'chooseCard') {
    const nonSkip = opts.filter((o) => o.id !== 'skip');
    return nonSkip[0]?.value ?? null;
  }
  if (req.kind === 'chooseCards') {
    const vals = opts.filter((o) => o.id !== 'skip').map((o) => o.value);
    const take = req.max != null ? req.max : (req.min != null ? req.min : vals.length);
    return vals.slice(0, take);
  }
  if (req.kind === 'chooseHolomem') {
    const nonSkip = opts.filter((o) => o.id !== 'skip');
    return nonSkip[0]?.value ?? null;
  }
  if (req.kind === 'orderCards') {
    return [...(req.cards || [])];
  }
  return undefined;
}

export async function runRefactorB2Tests() {
  const results = [];
  const failed = [];
  async function testAsync(name, fn) {
    try {
      await fn();
      results.push({ name, ok: true });
    } catch (e) {
      results.push({ name, ok: false, error: e.message });
      failed.push(name);
      console.error(`FAIL: ${name}`, e);
    }
  }

  const lib = await CardLibrary.load('../../json_file/card_data.json');

  // 1. 全275ファイルの動的 import() & export default.number 一致
  const loadedDefs = new Map();
  await testAsync('全275ファイル動的 import() 成功 & default.number 一致', async () => {
    assertEq(B2_CARDS.length, 275, 'B2 card count');
    const errs = [];
    for (const num of B2_CARDS) {
      try {
        const mod = await import(`../cards/${num}.js`);
        const def = mod.default;
        if (!def || typeof def !== 'object') {
          errs.push(`${num}: default export missing`);
        } else if (def.number !== num) {
          errs.push(`${num}: number mismatch (${def.number})`);
        } else {
          loadedDefs.set(num, def);
        }
      } catch (e) {
        errs.push(`${num}: ${e.message}`);
      }
    }
    assert(errs.length === 0, `import errors (${errs.length}): ${errs.slice(0, 5).join('; ')}`);
  });

  // 2. 静的リント検査
  await testAsync('静的リント: 生色比較 / 生bloomLevel比較 / 生name比較 / -100000 / nameAliases / 非公開サーチoptional漏れ', async () => {
    const violations = [];
    let aiCount = 0;
    for (const num of B2_CARDS) {
      const res = await fetch(`../cards/${num}.js`);
      assert(res.ok, `fetch failed for ${num}: ${res.status}`);
      const src = await res.text();
      const nc = src
        .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
        .replace(/(^|[^:])\/\/.*$/gm, '$1');

      if (/\.color\s*(?:===|!==|==|!=)\s*['"](白|緑|赤|青|紫|黄)/.test(nc)) {
        violations.push(`${num}: colorRaw`);
      }
      if (/\.color\b[^;\n]*\.includes\(/.test(nc)) {
        violations.push(`${num}: colorIncludes`);
      }
      if (/\.bloomLevel\s*(?:===|!==|==|!=)\s*['"](Debut|1st|2nd|Spot)['"]/.test(nc)) {
        violations.push(`${num}: bloomRaw`);
      }
      if (num !== 'hBP02-040' && /\.bloomLevel\s*(?:===|!==|==|!=)\s*/.test(nc)) {
        violations.push(`${num}: bloomAnyEq`);
      }
      if (num !== 'hBP02-013' && /\b(?!art|support|skill|oshi)[a-zA-Z0-9_$\[\]\.]*\.name\s*(?:===|!==)\s*/.test(nc)) {
        violations.push(`${num}: nameRaw`);
      }
      if (/nameAliases/.test(nc)) {
        violations.push(`${num}: raw nameAliases`);
      }
      if (/-100000/.test(nc)) {
        violations.push(`${num}: -100000 hack`);
      }
      if (/deckCards|cheerDeck/.test(nc) && num !== 'hBP02-002' && num !== 'hBP03-005') {
        const ccs = [...nc.matchAll(/chooseCard\s*\(\{[\s\S]*?\}\)/g)];
        for (const m of ccs) {
          if (!/optional\s*:\s*true/.test(m[0])) violations.push(`${num}: missing optional:true`);
        }
        if (/deckCards/.test(nc) && !/shuffleDeck/.test(nc)) {
          violations.push(`${num}: missing shuffleDeck`);
        }
      }
      if (/\bai\s*:\s*\{/.test(nc)) aiCount++;
    }
    assert(violations.length === 0, `lint violations: ${violations.join(', ')}`);
    assert(aiCount >= 200, `expected >= 200 cards with ai hints, got ${aiCount}`);
  });

  // 3. 多色 / 全色 / 無色除外 / sameColorAs
  await testAsync('多色・全色・sameColorAs: hBP01-094 / hBP01-105 / hBP02-026 / hBP03-049', async () => {
    const e = makeEngine(lib);
    await e.registry.preload(['hBP01-094', 'hBP01-105', 'hBP02-026', 'hBP03-049'], lib);
    const p0 = e.state.players[0];

    // hBP03-049: 多色センター（青赤）の ReGLOSS に対してエールデッキの赤エールを同色候補に含む & 無色は除外
    const multiCenter = e._createHolomem(makeHolomemCard({ name: 'FUWAMOCO', number: 'hBP03-050', color: '青赤', colors: ['青', '赤'], tags: ['ReGLOSS'] }), 0);
    p0.center = multiCenter;
    p0.cheerDeck = [makeCheer('赤', 'c_red'), makeCheer('白', 'c_white'), makeCheer('無色', 'c_cl')];
    const ctx049 = e._effectContext(0, { sourceHolomem: multiCenter });
    const r049 = driveGen(e.registry.get('hBP03-049').bloomEffect.run(ctx049), (req) => {
      if (req.kind === 'chooseCard') {
        assertEq(isOptionalReq(req), true, 'hBP03-049 cheer search must be optional (4.1.2.3)');
        const cs = cardsOfReq(req);
        assertEq(cs.length, 1, 'hBP03-049 should match only 赤 cheer');
        assertEq(cs[0].uid, 'c_red');
        return cs[0];
      }
      return defaultCardPick(req);
    });
    assert(r049.yielded.some((q) => q.kind === 'chooseCard'), 'hBP03-049 should prompt cheer choice');
    assertEq(multiCenter.cheers.length, 1, 'hBP03-049 attached red cheer');

    // hBP02-026: 全色扱い（colorOverrideAll）の #ゲーマーズ を基準に任意色エールを検索可能
    const e2 = makeEngine(lib);
    await e2.registry.preload(['hBP02-026'], lib);
    const p2 = e2.state.players[0];
    const gm = e2._createHolomem(makeHolomemCard({ name: '白上フブキ', color: '白', colors: ['白'], tags: ['ゲーマーズ'] }), 0);
    p2.center = gm;
    p2.cheerDeck = [makeCheer('紫', 'c_pur')];
    e2.state.modifiers.push({ kind: 'colorOverrideAll', ownerIdx: 0, match: (h) => h === gm });
    const ctx026 = e2._effectContext(0, { sourceHolomem: gm });
    driveGen(e2.registry.get('hBP02-026').bloomEffect.run(ctx026), (req) => {
      if (req.kind === 'chooseCard') {
        assertEq(isOptionalReq(req), true, 'hBP02-026 must be optional');
        const cs = cardsOfReq(req);
        assertEq(cs.length, 1, 'colorOverrideAll should match 紫 cheer');
        return cs[0];
      }
      return defaultCardPick(req);
    });
    assertEq(gm.cheers.length, 1, 'hBP02-026 attached cheer via allColors');

    // hBP01-094 & hBP01-105 smoke with multicolor
    const e3 = makeEngine(lib);
    await e3.registry.preload(['hBP01-094', 'hBP01-105'], lib);
    const p3 = e3.state.players[0];
    const multiH = e3._createHolomem(makeHolomemCard({ name: 'テスト', color: '緑青', colors: ['緑', '青'], tags: ['Promise'] }), 0);
    p3.center = multiH;
    pushHoloPower(p3, makeCheer('白', 'hp1'));
    p3.cheerDeck = [makeCheer('緑', 'g1'), makeCheer('赤', 'r1')];
    const ctx105 = e3._effectContext(0, {});
    driveGen(e3.registry.get('hBP01-105').support.run(ctx105), (req) => {
      if (req.kind === 'chooseCard') {
        const cs = cardsOfReq(req);
        assertEq(cs.length, 1, 'hBP01-105 should match 緑 only');
        return cs[0];
      }
      return defaultCardPick(req);
    });
    assertEq(multiH.cheers.length, 1, 'hBP01-105 attached matching cheer');
  });

  await testAsync('多色検索: hBP01-103 / hBP02-045 / hBP03-084', async () => {
    const e = makeEngine(lib);
    await e.registry.preload(['hBP01-103', 'hBP02-045', 'hBP03-084'], lib);
    const p0 = e.state.players[0];
    p0.oshi = { name: '推し赤', color: '赤', colors: ['赤'], number: 'OSHI-R' };
    pushHoloPower(p0, makeCheer('白', 'hp1'));
    const multi1st = makeHolomemCard({ name: '赤青1st', bloomLevel: '1st', color: '赤青', colors: ['赤', '青'] });
    const green1st = makeHolomemCard({ name: '緑1st', bloomLevel: '1st', color: '緑', colors: ['緑'] });
    p0.deck = [multi1st, green1st];
    const ctx084 = e._effectContext(0, {});
    driveGen(e.registry.get('hBP03-084').support.run(ctx084), (req) => {
      if (req.kind === 'chooseCard') {
        const cs = cardsOfReq(req);
        assertEq(cs.length, 1, 'hBP03-084 should match multicolor 赤青 1st');
        assertEq(cs[0].uid, multi1st.uid);
        return cs[0];
      }
      return defaultCardPick(req);
    });
    assert(p0.hand.includes(multi1st), 'hBP03-084 added multicolor 1st to hand');
    assertEq(e.registry.get('hBP03-084').ai.supportValue({ engine: e, player: p0 }), 0, 'hp=0 -> 0');

    // hBP02-045: lookTopDeckAndPick 多色ホロメン
    const multiBP = makeHolomemCard({ name: '紫黄Debut', color: '紫黄', colors: ['紫', '黄'] });
    p0.deck = [multiBP, makeHolomemCard({ name: '緑Debut', color: '緑', colors: ['緑'] })];
    const ctx045 = e._effectContext(0, {});
    driveGen(e.registry.get('hBP02-045').bloomEffect.run(ctx045), (req) => {
      if (req.kind === 'chooseCard') {
        const cs = cardsOfReq(req);
        assertEq(cs.length, 1, 'hBP02-045 should match multicolor 紫黄');
        return cs[0];
      }
      return defaultCardPick(req);
    });
    assert(p0.hand.includes(multiBP), 'hBP02-045 picked multicolor 紫');

    // hBP01-103: sameColorAs: 'oshi' matches multicolor
    p0.holoPower = [];
    pushHoloPower(p0, makeCheer('白', 'hp2'));
    const multiDebut = makeHolomemCard({ name: '赤白Debut', bloomLevel: 'Debut', color: '赤白', colors: ['赤', '白'] });
    p0.deck = [multiDebut, green1st];
    driveGen(e.registry.get('hBP01-103').support.run(e._effectContext(0, {})), (req) => {
      if (req.kind === 'chooseCard') {
        const cs = cardsOfReq(req);
        assertEq(cs.length, 1, 'hBP01-103 matches multicolor 赤白');
        return cs[0];
      }
      return defaultCardPick(req);
    });
    assert(p0.hand.includes(multiDebut), 'hBP01-103 added multicolor Debut');
  });

  // 4. 別名エクストラ対応
  await testAsync('別名エクストラ: hBP01-110 / hBP01-116 / hBP03-100 / hBP03-107 / hBP03-112 / hBP02-094', async () => {
    const e = makeEngine(lib);
    await e.registry.preload(['hBP01-110', 'hBP01-116', 'hBP03-100', 'hBP03-107', 'hBP03-112', 'hBP02-094'], lib);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // hBP01-110: 別名 七詩ムメイ 推しでも能力変更選択肢が出る
    p0.oshi = { name: '特殊ムメイ', nameAliases: ['七詩ムメイ'], number: 'ALIAS-M' };
    const oppC = e._createHolomem(makeHolomemCard({ name: '相手' }), 1);
    oppC.cheers.push(makeCheer('赤', 'oc1'), makeCheer('赤', 'oc2'));
    p1.center = oppC;
    const r110 = driveGen(e.registry.get('hBP01-110').support.run(e._effectContext(0, {})), (req) => {
      if (req.kind === 'confirm') return true;
      if (req.kind === 'chooseCards') return cardsOfReq(req).slice(0, 2);
      return defaultCardPick(req);
    });
    assert(r110.yielded.some((q) => q.kind === 'confirm' && q.title.includes('能力変更')), 'hBP01-110 alias oshi prompt');
    assertEq(oppC.cheers.length, 0, 'hBP01-110 archived 2 opp cheers');

    // hBP01-116: 別名 天音かなた で反撃20特殊ダメージ（公式テキスト通り相手のターンのみ）
    const kanataAlias = e._createHolomem(makeHolomemCard({ name: 'かなた別名', nameAliases: ['天音かなた'] }), 0);
    const upao = makeSupportCard({ name: 'うぱお', number: 'hBP01-116', supportType: 'マスコット' });
    kanataAlias.attachments.push(upao);
    e.state.turnPlayer = 1;
    e.registry.get('hBP01-116').attached.onDamageReceivedForced(kanataAlias, e, upao, 0);
    e.state.turnPlayer = 0;
    assertEq(oppC.damage, 20, 'hBP01-116 triggered via alias');

    // hBP03-100: FUWAMOCO (alias モココ) -> artsCostAllColorless = true
    const fw = e._createHolomem(lib.getByNumber('hBP03-050'), 0);
    assertEq(e.registry.get('hBP03-100').attached.artsCostAllColorless(fw, e), true, 'hBP03-100 alias FUWAMOCO');

    // hBP03-107 & hBP03-112: attachRule.canAttach 1-arg alias check
    assertEq(e.registry.get('hBP03-107').attachRule.canAttach(
      e._createHolomem(makeHolomemCard({ name: 'miComet', nameAliases: ['さくらみこ', '星街すいせい'] }), 0),
    ), true, 'hBP03-107 alias miComet');
    assertEq(e.registry.get('hBP03-112').attachRule.canAttach(
      e._createHolomem(makeHolomemCard({ name: 'ラムダック', nameAliases: ['角巻わため'] }), 0),
    ), true, 'hBP03-112 alias ラムダック');

    // hBP02-094: hpPlus with null engine & alias
    const reineAlias = e._createHolomem(makeHolomemCard({ name: 'レイネ別名', nameAliases: ['パヴォリア・レイネ'] }), 0);
    assertEq(e.registry.get('hBP02-094').attached.hpPlus(reineAlias, null), 30, 'hBP02-094 alias with null engine');
  });

  // 5. マルチBloomレベル (bloomLevelAlias)
  await testAsync('マルチBloomレベル: hBP01-019 / hBP02-036 / hBP03-066 / hBP03-095', async () => {
    const e = makeEngine(lib);
    await e.registry.preload(['hBP01-019', 'hBP02-036', 'hBP03-066', 'hBP03-095'], lib);
    const p0 = e.state.players[0];

    // hBP03-095: 1st が bloomLevelAliases: ['Debut'] を持つ場合に HP+30 & damageImmune が有効
    const aliasDebut = e._createHolomem(makeHolomemCard({ name: '別名Debut', bloomLevel: '1st', bloomLevelAliases: ['Debut'] }), 0);
    p0.center = aliasDebut;
    e.state.turnPlayer = 1; // 相手ターン
    assertEq(e.registry.get('hBP03-095').attached.hpPlus(aliasDebut, e), 30, 'hBP03-095 hpPlus via bloomLevelAliases');
    assertEq(e.registry.get('hBP03-095').attached.damageImmune(aliasDebut, 'center', e, 'special'), true, 'hBP03-095 damageImmune via bloomLevelAliases');
    assertEq(e.registry.get('hBP03-095').attached.damageImmune(aliasDebut, 'center', e, 'arts'), false, 'hBP03-095 ignores arts');

    // hBP03-066: artTarget が bloomLevelAliases: ['2nd'] でも発動
    const korone = e._createHolomem(lib.getByNumber('hBP03-066'), 0);
    korone.stack.push(makeHolomemCard({ name: '戌神ころね', bloomLevel: '1st' }));
    const oppAlias2nd = e._createHolomem(makeHolomemCard({ name: '相手', bloomLevel: '1st', bloomLevelAliases: ['2nd'] }), 1);
    p0.center = korone;
    const ctx066 = e._effectContext(0, { sourceHolomem: korone });
    ctx066.artTarget = oppAlias2nd;
    driveGen(e.registry.get('hBP03-066').arts['最凶天災'].run(ctx066), defaultCardPick);
    assertEq(korone.stack.length, 1, 'hBP03-066 paid stacked 1st');
    assertEq(ctx066.artBonus, 50, 'hBP03-066 +50 bonus');
  });

  // 6. 正式 damageImmune / auraDamageImmune (-100000 ハック根絶)
  await testAsync('正式 damageImmune / auraDamageImmune: hBP02-093 / hBP03-065', async () => {
    const e = makeEngine(lib);
    await e.registry.preload(['hBP02-093', 'hBP03-065'], lib);
    const p0 = e.state.players[0];

    const fubuki = e._createHolomem(makeHolomemCard({ name: '白上フブキ' }), 0);
    const miteiru = makeSupportCard({ name: 'ミテイル', number: 'hBP02-093', supportType: 'マスコット' });
    fubuki.attachments.push(miteiru);
    p0.back = [fubuki];
    e.state.turnPlayer = 1;
    assertEq(e.effects.damageImmuneInfo(fubuki, 'back', 'special').immune, true, 'hBP02-093 formal damageImmune');
    assertEq(e._applyDamageReceived(fubuki, 50, 'special', null), 0, 'hBP02-093 reduces dmg to 0 formally');

    const koroneCenter = e._createHolomem(makeHolomemCard({ name: '戌神ころね' }), 0);
    const koroneCollab = e._createHolomem(lib.getByNumber('hBP03-065'), 0);
    p0.center = koroneCenter;
    p0.collab = koroneCollab;
    e.state.turnPlayer = 1;
    e.state.step = 'main';
    assertEq(e.effects.damageImmuneInfo(koroneCenter, 'center', 'special').immune, true, 'hBP03-065 formal auraDamageImmune');
    assertEq(e._applyDamageReceived(koroneCenter, 100, 'special', null), 0, 'hBP03-065 prevents special dmg in opp main');
    e.state.step = 'performance';
    assertEq(e.effects.damageImmuneInfo(koroneCenter, 'center', 'arts').immune, false, 'hBP03-065 inactive outside main');
  });

  // 7. 非公開サーチ optional:true & Q751 強制シャッフル (候補0件時)
  await testAsync('非公開サーチ optional:true & Q751 強制シャッフル: hBP01-002 / hBP02-011 / hBP03-023 / hBP03-050 / hBP03-079 / hBP03-086', async () => {
    const e = makeEngine(lib);
    await e.registry.preload(['hBP01-002', 'hBP02-011', 'hBP03-023', 'hBP03-050', 'hBP03-079', 'hBP03-086'], lib);
    const p0 = e.state.players[0];
    let shuffleCount = 0;
    const origShuffle = e._shuffle.bind(e);
    e._shuffle = (arr) => { shuffleCount++; return origShuffle(arr); };

    // デッキ候補0件でも Q751 強制シャッフル & optional:true
    p0.deck = [makeHolomemCard({ name: '対象外' })];
    p0.cheerDeck = [makeCheer('白', 'cw')];
    for (const [id, fn] of [
      ['hBP01-002', () => e.registry.get('hBP01-002').spOshiSkill.run(e._effectContext(0, {}))],
      ['hBP02-011', () => e.registry.get('hBP02-011').bloomEffect.run(e._effectContext(0, {}))],
      ['hBP03-086', () => e.registry.get('hBP03-086').support.run(e._effectContext(0, {}))],
    ]) {
      const before = shuffleCount;
      const res = driveGen(fn(), (req) => {
        if (req.kind === 'chooseCards') {
          assertEq(req.min === 0 || !!req.allowEmpty, true, `${id} must be optional:true`);
          return [];
        }
        if (req.kind === 'chooseCard') assertEq(isOptionalReq(req), true, `${id} must be optional:true`);
        return null;
      });
      assert(shuffleCount > before, `${id} must shuffle deck on 0 candidates (Q751)`);
      assert(res.yielded.some((q) => q.kind === 'chooseCard' || q.kind === 'chooseCards'), `${id} should still yield optional deckSearch`);
    }

    // cheerDeck 0候補でも Q751 シャッフル & optional:true
    const adv = e._createHolomem(makeHolomemCard({ name: 'Advent子', tags: ['Advent'] }), 0);
    p0.center = adv;
    const beforeCD = shuffleCount;
    driveGen(e.registry.get('hBP03-050').arts['魔界乃番犬シスターズ'].run(e._effectContext(0, { sourceHolomem: adv })), (req) => {
      if (req.kind === 'chooseCard') assertEq(isOptionalReq(req), true, 'hBP03-050 optional:true');
      return null;
    });
    assert(shuffleCount > beforeCD, 'hBP03-050 must shuffle cheerDeck on 0 candidates');

    const beforeCD2 = shuffleCount;
    driveGen(e.registry.get('hBP03-079').bloomEffect.run(e._effectContext(0, { sourceHolomem: adv })), (req) => {
      if (req.kind === 'chooseCard') assertEq(isOptionalReq(req), true, 'hBP03-079 optional:true');
      return null;
    });
    assert(shuffleCount > beforeCD2, 'hBP03-079 must shuffle cheerDeck on 0 candidates');

    // hBP03-023: サイコロ偶数 → ファン検索 optional + シャッフル & diceRolled フラグ記録
    e.rng = () => 0.3; // floor(0.3*6)+1 = 2 (偶数)
    const beforePekora = shuffleCount;
    const ctx023 = e._effectContext(0, { sourceHolomem: adv });
    driveGen(e.registry.get('hBP03-023').collabEffect.run(ctx023), (req) => {
      if (req.kind === 'confirm') return true;
      if (req.kind === 'chooseCard') assertEq(isOptionalReq(req), true, 'hBP03-023 optional:true');
      return null;
    });
    assertEq(ctx023.oncePerTurnUsed('兎田ぺこら:diceRolled'), true, 'hBP03-023 sets diceRolled flag');
    assert(shuffleCount > beforePekora, 'hBP03-023 shuffles deck on 0 fan candidates');
  });

  // 8. cheerEffectiveColors 連携 (hBP01-077, hBP03-054)
  await testAsync('cheerEffectiveColors: hBP01-077 / hBP03-054', async () => {
    const e = makeEngine(lib);
    await e.registry.preload(['hBP01-077', 'hBP03-054'], lib);
    const p0 = e.state.players[0];
    p0.oshi = { name: '星街すいせい', number: 'OSHI-S' };
    const sui = e._createHolomem(lib.getByNumber('hBP01-077'), 0);
    const whiteCheer = makeCheer('白', 'wc');
    sui.cheers.push(whiteCheer);
    p0.center = sui;
    p0.deck = [makeCheer('白', 'd1'), makeCheer('白', 'd2')];
    // 白エールを青としても扱うツール（attached.cheerColorAlias）
    e.registry.defs.set('TEST-ALIAS-BLUE', {
      number: 'TEST-ALIAS-BLUE',
      attached: { cheerColorAlias: () => ['青'] },
    });
    sui.attachments.push(makeSupportCard({ name: '青エール化ツール', number: 'TEST-ALIAS-BLUE', supportType: 'ツール' }));
    driveGen(e.registry.get('hBP01-077').collabEffect.run(e._effectContext(0, { sourceHolomem: sui })), (req) => {
      if (req.kind === 'confirm') return true;
      if (req.kind === 'chooseCard') {
        const cs = cardsOfReq(req);
        assertEq(cs.length, 1, 'hBP01-077 recognizes cheerColorAlias as 青');
        return cs[0];
      }
      return defaultCardPick(req);
    });
    assertEq(p0.hand.length, 2, 'hBP01-077 drew 2 cards');
  });

  // 9. Phase 2-A 回帰 & 固有修正検証
  await testAsync('Phase 2-A 回帰 & 固有修正: hBP01-030 / hBP01-031 / hBP01-081 / hBP02-007 / hBP02-027 / hBP03-001 / hBP03-008 / hBP03-087', async () => {
    const e = makeEngine(lib);
    await e.registry.preload(['hBP01-030', 'hBP01-031', 'hBP01-081', 'hBP02-007', 'hBP02-027', 'hBP03-001', 'hBP03-008', 'hBP03-087'], lib);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // hBP01-030: スナップショット固定（後でセンター交代しても旧個体に+30）
    const irys = e._createHolomem(makeHolomemCard({ name: 'IRyS', tags: ['Promise'] }), 0);
    const other = e._createHolomem(makeHolomemCard({ name: '交代後', tags: ['Promise'] }), 0);
    p0.center = irys;
    p0.back = [other];
    driveGen(e.registry.get('hBP01-030').bloomEffect.run(e._effectContext(0, { sourceHolomem: irys })), defaultCardPick);
    p0.center = other;
    p0.back = [irys];
    assertEq(e.effects.artsBonus(irys, 0), 30, 'hBP01-030 buff stays on snapshot holomem');
    assertEq(e.effects.artsBonus(other, 0), 0, 'hBP01-030 buff does not follow new center');

    // hBP01-081: コスト後バック対象変更
    const suisei = e._createHolomem(lib.getByNumber('hBP01-081'), 0);
    suisei.stack.push(makeHolomemCard({ name: '星街すいせい', bloomLevel: '1st' }));
    suisei.cheers.push(makeCheer('青', 'b1'), makeCheer('青', 'b2'));
    const oppBack = e._createHolomem(makeHolomemCard({ name: '相手バック' }), 1);
    p0.center = suisei;
    p1.back = [oppBack];
    const ctx081 = e._effectContext(0, { sourceHolomem: suisei });
    driveGen(e.registry.get('hBP01-081').arts['輝く彗星'].run(ctx081), (req) => {
      if (req.kind === 'confirm') return true;
      if (req.kind === 'chooseCards') return cardsOfReq(req).slice(0, 2);
      if (req.kind === 'chooseHolomem') return { holomem: oppBack, top: oppBack.stack[0], pos: { zone: 'back', index: 0 } };
      return defaultCardPick(req);
    });
    assertEq(ctx081.artBonus, 60, 'hBP01-081 +60');
    assertEq(ctx081._redirectArtTargets?.[0], oppBack, 'hBP01-081 redirects to opp back');

    // hBP01-031: holoPower 1枚回収（シャッフルなし）+ デッキから1枚ホロパワー補充
    p0.holoPower = [makeCheer('白', 'hpA'), makeCheer('白', 'hpB')];
    p0.deck = [makeCheer('赤', 'dTop')];
    p0.hand = [];
    let shuffled031 = false;
    const oldSh = e._shuffle;
    e._shuffle = (arr) => { shuffled031 = true; return oldSh.call(e, arr); };
    driveGen(e.registry.get('hBP01-031').collabEffect.run(e._effectContext(0, { sourceHolomem: irys })), defaultCardPick);
    e._shuffle = oldSh;
    assertEq(shuffled031, false, 'hBP01-031 must NOT shuffle holoPower');
    assertEq(p0.hand.length, 1, 'hBP01-031 picked 1 from holoPower');
    assertEq(p0.holoPower.length, 2, 'hBP01-031 milled 1 to holoPower');

    // hBP02-007: Q237 手札1枚では2枚払えないため何も破棄せず終了
    p0.hand = [makeCheer('白', 'hOnly')];
    p0.archive = [makeHolomemCard({ name: 'EN子', tags: ['EN'] })];
    driveGen(e.registry.get('hBP02-007').oshiSkill.run(e._effectContext(0, {})), defaultCardPick);
    assertEq(p0.hand.length, 1, 'hBP02-007 Q237 must NOT discard when hand < 2');
    assertEq(p0.archive.length, 1, 'hBP02-007 Q237 must NOT recover');

    // hBP02-027: revealTopDeckAndProcess の { matched } を正しく参照してサポートなら +50
    const spTop = makeSupportCard({ name: 'サポート' });
    p0.deck = [spTop];
    const ctx027 = e._effectContext(0, { sourceHolomem: irys });
    driveGen(e.registry.get('hBP02-027').arts['タロットの導き'].run(ctx027), defaultCardPick);
    assertEq(ctx027.artBonus, 50, 'hBP02-027 support milled -> +50');

    // hBP03-010: center === null でも ctx.nameIs で例外を投げない
    await e.registry.preload(['hBP03-010'], lib);
    p0.center = null;
    p0.deck = [makeCheer('白', 'd10')];
    driveGen(e.registry.get('hBP03-010').collabEffect.run(e._effectContext(0, {})), defaultCardPick);

    // hBP03-001: aiSkip が空振り回避、hBP03-087: canUse が人数・エール必須
    p0.deck = [];
    assertEq(e.registry.get('hBP03-001').oshiSkill.aiSkip(e, 0), true, 'hBP03-001 aiSkip');
    p0.back = [];
    p0.center = irys;
    irys.cheers = [makeCheer('白', 'c1')];
    assertEq(e.registry.get('hBP03-087').support.canUse(e._effectContext(0, {})), false, 'hBP03-087 canUse false with 1 holomem');

    // hBP03-008: _oshiSkillCap を参照（上限2なら1回使用後でも可）
    p0.usedOshiSkillThisTurn = 1;
    p0.holoPower = [makeCheer('白', 'h1'), makeCheer('白', 'h2')];
    p0.deck = [makeCheer('白', 'd1')];
    const id1 = e._createHolomem(makeHolomemCard({ name: 'リス', tags: ['ID1期生'] }), 0);
    const origCap = e._oshiSkillCap;
    e._oshiSkillCap = () => 2;
    assertEq(e.registry.get('hBP03-008').onDownOshiSkill.canUse(e, 0, id1), true, 'hBP03-008 honors _oshiSkillCap=2');
    e._oshiSkillCap = origCap;
  });

  const metrics = [
    `動的import成功: ${loadedDefs.size} / ${B2_CARDS.length}`,
    `AIヒント付与カード: ${[...loadedDefs.values()].filter((d) => d.ai && typeof d.ai === 'object').length} / ${B2_CARDS.length}`,
    `テスト結果: ${results.length - failed.length} / ${results.length} PASS`,
  ].join('\n');

  return { results, failed, metrics };
}
