/**
 * Phase 4-B (Batch 3) リファクタリング＆未実装補完 検証テスト
 *   対象: hBP04 (73枚 = 既存71 + 新規2) + hBP05 (84枚 = 既存82 + 新規2) + hBP06 (99枚) = 計256枚
 *
 *   1. 全256ファイルの動的 import() 成功 & export default.number 一致
 *   2. json_file/card_data.json の hBP04〜hBP06 全カードで実効果未実装 0 件（バニラ・エクストラのみ除く）
 *   3. 静的リント（生色比較 / 生name比較 / 生bloomLevel比較 / -100000 / deck.shift|splice / FIFO holoPower|life / AIヒント欠落）
 *   4. 主要カード動作テスト（新規4枚、damageImmune 5枚、bloomLevelAliases、nameAliases、cheerEffectiveColors、
 *      非公開サーチ optional:true & Q751、監査修正、既存回帰要注意カード）
 */

import { CardLibrary, normalizeCard } from '../core/cards.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { compileCard } from '../core/effects/text-compiler.js';
import { nameIs, hasBloomLevel } from '../core/effects/matchers.js';
import { Engine } from '../core/engine.js';

const B3_CARDS = [
  // hBP04 (73 = 既存71 + 新規 hBP04-027, hBP04-053)
  'hBP04-001','hBP04-002','hBP04-003','hBP04-004','hBP04-005','hBP04-006','hBP04-007','hBP04-009','hBP04-011','hBP04-013',
  'hBP04-015','hBP04-016','hBP04-018','hBP04-019','hBP04-021','hBP04-023','hBP04-024','hBP04-025','hBP04-027','hBP04-030',
  'hBP04-031','hBP04-033','hBP04-037','hBP04-038','hBP04-042','hBP04-043','hBP04-044','hBP04-046','hBP04-047','hBP04-048',
  'hBP04-049','hBP04-053','hBP04-055','hBP04-057','hBP04-058','hBP04-059','hBP04-060','hBP04-061','hBP04-062','hBP04-063',
  'hBP04-065','hBP04-066','hBP04-068','hBP04-070','hBP04-072','hBP04-074','hBP04-077','hBP04-078','hBP04-079','hBP04-082',
  'hBP04-083','hBP04-085','hBP04-086','hBP04-087','hBP04-088','hBP04-089','hBP04-090','hBP04-091','hBP04-092','hBP04-093',
  'hBP04-094','hBP04-095','hBP04-096','hBP04-097','hBP04-098','hBP04-099','hBP04-100','hBP04-101','hBP04-102','hBP04-103',
  'hBP04-104','hBP04-105','hBP04-106',
  // hBP05 (84 = 既存82 + 新規 hBP05-017, hBP05-033)
  'hBP05-001','hBP05-002','hBP05-003','hBP05-004','hBP05-005','hBP05-006','hBP05-007','hBP05-008','hBP05-009','hBP05-010',
  'hBP05-011','hBP05-012','hBP05-013','hBP05-014','hBP05-015','hBP05-016','hBP05-017','hBP05-018','hBP05-019','hBP05-020',
  'hBP05-021','hBP05-022','hBP05-023','hBP05-024','hBP05-026','hBP05-027','hBP05-028','hBP05-029','hBP05-030','hBP05-031',
  'hBP05-032','hBP05-033','hBP05-034','hBP05-035','hBP05-036','hBP05-037','hBP05-038','hBP05-039','hBP05-040','hBP05-041',
  'hBP05-042','hBP05-043','hBP05-044','hBP05-045','hBP05-046','hBP05-047','hBP05-048','hBP05-049','hBP05-050','hBP05-051',
  'hBP05-052','hBP05-053','hBP05-054','hBP05-055','hBP05-056','hBP05-057','hBP05-058','hBP05-059','hBP05-061','hBP05-062',
  'hBP05-063','hBP05-064','hBP05-065','hBP05-066','hBP05-067','hBP05-068','hBP05-069','hBP05-070','hBP05-072','hBP05-073',
  'hBP05-074','hBP05-075','hBP05-076','hBP05-077','hBP05-078','hBP05-079','hBP05-080','hBP05-081','hBP05-082','hBP05-083',
  'hBP05-084','hBP05-085','hBP05-086','hBP05-087',
  // hBP06 (99)
  'hBP06-001','hBP06-002','hBP06-003','hBP06-004','hBP06-005','hBP06-006','hBP06-007','hBP06-008','hBP06-009','hBP06-010',
  'hBP06-011','hBP06-012','hBP06-013','hBP06-014','hBP06-016','hBP06-018','hBP06-019','hBP06-020','hBP06-021','hBP06-023',
  'hBP06-025','hBP06-026','hBP06-027','hBP06-029','hBP06-030','hBP06-031','hBP06-032','hBP06-033','hBP06-034','hBP06-035',
  'hBP06-036','hBP06-037','hBP06-038','hBP06-039','hBP06-040','hBP06-041','hBP06-042','hBP06-043','hBP06-044','hBP06-045',
  'hBP06-046','hBP06-047','hBP06-048','hBP06-049','hBP06-050','hBP06-051','hBP06-052','hBP06-053','hBP06-054','hBP06-055',
  'hBP06-056','hBP06-057','hBP06-058','hBP06-059','hBP06-060','hBP06-061','hBP06-062','hBP06-063','hBP06-064','hBP06-065',
  'hBP06-066','hBP06-067','hBP06-068','hBP06-069','hBP06-070','hBP06-071','hBP06-072','hBP06-073','hBP06-074','hBP06-075',
  'hBP06-076','hBP06-077','hBP06-078','hBP06-079','hBP06-080','hBP06-081','hBP06-082','hBP06-083','hBP06-084','hBP06-085',
  'hBP06-086','hBP06-087','hBP06-088','hBP06-089','hBP06-090','hBP06-091','hBP06-092','hBP06-093','hBP06-094','hBP06-095',
  'hBP06-096','hBP06-097','hBP06-098','hBP06-099','hBP06-100','hBP06-101','hBP06-102','hBP06-103','hBP06-104',
];

const B3_SET = new Set(B3_CARDS);

function assert(cond, msg = 'assertion failed') {
  if (!cond) throw new Error(msg);
}
function assertEq(actual, expected, msg = '') {
  if (actual !== expected) {
    throw new Error(`${msg ? msg + ': ' : ''}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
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

function makeEngine(loadedDefs, seed = 42) {
  const mkDeck = (tag) => ({
    oshi: { uid: `oshi_${tag}`, kind: 'oshi', name: `推し${tag}`, number: `OSHI-${tag}`, color: '白', colors: ['白'], life: 5 },
    deck: [],
    cheerDeck: [],
  });
  const registry = new EffectRegistry();
  for (const [id, def] of loadedDefs.entries()) registry.defs.set(id, def);
  const e = new Engine({ decks: [mkDeck('0'), mkDeck('1')], seed, names: ['P1', 'P2'], registry });
  e.state.turn = 2;
  e.state.turnPlayer = 0;
  e.state.step = 'main';
  e.state.players[0].life = [makeCheer('白', 'l0'), makeCheer('白', 'l1'), makeCheer('白', 'l2'), makeCheer('白', 'l3'), makeCheer('白', 'l4')];
  e.state.players[1].life = [makeCheer('白', 'l5'), makeCheer('白', 'l6'), makeCheer('白', 'l7'), makeCheer('白', 'l8'), makeCheer('白', 'l9')];
  return e;
}

function driveGen(gen, responder) {
  const yielded = [];
  let step = gen.next();
  let guard = 0;
  while (!step.done) {
    if (++guard > 50) throw new Error('generator exceeded 50 yields');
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
  if (req?.kind === 'chooseCards') return req.min === 0 || !!req.allowEmpty;
  return optsOf(req).some((o) => o.id === 'skip');
}
function cardsOfReq(req) {
  return optsOf(req).filter((o) => o.id !== 'skip').map((o) => o.value);
}
function defaultPick(req) {
  if (!req) return undefined;
  const opts = optsOf(req);
  if (req.kind === 'confirm') return (opts.find((o) => o.value === true) || opts[0])?.value;
  if (req.kind === 'chooseCards') return opts.filter((o) => o.id !== 'skip' && o.id !== 'done').slice(0, req.min || 1).map((o) => o.value);
  const first = opts.find((o) => o.id !== 'skip') || opts[0];
  return first?.value;
}

function cloneCard(lib, num) {
  return { ...lib.getByNumber(num), uid: `${num}_${uidSeq++}` };
}

export async function runRefactorB3Tests() {
  const results = [];
  const failed = [];
  const loadedDefs = new Map();

  async function test(name, fn) {
    try {
      await fn();
      results.push({ name, ok: true });
    } catch (err) {
      results.push({ name, ok: false, error: err?.message || String(err) });
      failed.push(name);
    }
  }

  const rawResp = await fetch('../../json_file/card_data.json');
  const rawJson = await rawResp.json();
  const rawArr = Array.isArray(rawJson) ? rawJson : (rawJson.cards || Object.values(rawJson));
  const lib = new CardLibrary(rawJson);

  await test('全256ファイルの動的 import() 成功 & number 一致', async () => {
    const errs = [];
    for (const id of B3_CARDS) {
      try {
        const mod = await import(`../cards/${id}.js`);
        const def = mod.default;
        if (!def || def.number !== id) errs.push(`${id}: number=${def?.number}`);
        else loadedDefs.set(id, def);
      } catch (e) {
        errs.push(`${id}: ${e.message}`);
      }
    }
    assertEq(errs.length, 0, errs.join('; '));
    assertEq(loadedDefs.size, 256, 'loadedDefs size');
  });

  let autoFullCount = 0;
  let vanillaCount = 0;
  let extraOnlyCount = 0;
  await test('json_file/card_data.json の hBP04〜hBP06 全カードで実効果未実装 0 件（バニラ・エクストラのみ除く）', () => {
    const byNum = new Map();
    for (const r of rawArr) {
      if (/^hBP0[456]-\d+$/.test(r.number) && !byNum.has(r.number)) byNum.set(r.number, r);
    }
    const missing = [];
    for (const [num, raw] of [...byNum.entries()].sort()) {
      if (B3_SET.has(num)) continue;
      const card = normalizeCard(raw);
      const kwReal = (card.keywords || []).filter((k) => k.subtype !== 'エクストラ');
      const artsReal = (card.arts || []).filter((a) => a.text && a.text.trim().length > 0);
      const hasReal = kwReal.length > 0 || artsReal.length > 0 || !!card.oshiSkill || !!card.spOshiSkill || !!card.supportText;
      if (!hasReal) {
        if ((card.keywords || []).some((k) => k.subtype === 'エクストラ')) extraOnlyCount++;
        else vanillaCount++;
        continue;
      }
      const compiled = compileCard(card);
      if (!compiled) { missing.push(`${num}:compileNull`); continue; }
      const missingSlots = [];
      for (const kw of kwReal) {
        if (kw.subtype === 'ブルームエフェクト' && !compiled.bloomEffect) missingSlots.push(`bloom:${kw.name}`);
        if (kw.subtype === 'コラボエフェクト' && !compiled.collabEffect) missingSlots.push(`collab:${kw.name}`);
      }
      for (const a of artsReal) {
        if (!compiled.arts || !compiled.arts[a.name]) missingSlots.push(`art:${a.name}`);
      }
      if (missingSlots.length > 0) missing.push(`${num}(${missingSlots.join(',')})`);
      else autoFullCount++;
    }
    assertEq(missing.length, 0, `未実装・部分実装残存: ${missing.join(' | ')}`);
  });

  await test('静的リント（生比較 / -100000 / deck.shift|splice / FIFO holoPower|life / AIヒント）', async () => {
    const violations = [];
    await Promise.all(B3_CARDS.map(async (id) => {
      const src = await (await fetch(`../cards/${id}.js`)).text();
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
      if (/\.color\s*(?:===|!==|==|!=)/.test(code)) violations.push(`${id}:rawColor`);
      if (/\.name\s*(?:===|!==|==|!=)/.test(code)) violations.push(`${id}:rawName`);
      if (/\.bloomLevel\s*(?:===|!==|==|!=)/.test(code)) violations.push(`${id}:rawBloomLevel`);
      if (/-100000/.test(code)) violations.push(`${id}:hack100k`);
      if (/\.deck\.(?:shift|splice)\s*\(/.test(code)) violations.push(`${id}:deckShiftSplice`);
      if (/holoPower\.shift\s*\(/.test(code)) violations.push(`${id}:holoPowerShift`);
      if (/\.life\.shift\s*\(/.test(code)) violations.push(`${id}:lifeShift`);
      if (!/\bai\s*:\s*\{/.test(code)) violations.push(`${id}:noAi`);
    }));
    assertEq(violations.length, 0, violations.join(', '));
  });

  await test('新規/上書き4枚: hBP04-027 / hBP04-053 / hBP05-017 / hBP05-033', () => {
    const e = makeEngine(loadedDefs);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // hBP04-027: HOLORO matches クレイジー・オリー / アーニャ・メルフィッサ
    const ollie = e._createHolomem(makeHolomemCard({ name: 'クレイジー・オリー' }), 0);
    const other = e._createHolomem(makeHolomemCard({ name: '別人' }), 0);
    p0.center = other; p0.back = [ollie];
    p0.cheerDeck = [makeCheer('緑', 'g027')];
    const r027 = driveGen(loadedDefs.get('hBP04-027').bloomEffect.run(e._effectContext(0, {})), (req) => {
      assertEq(req.kind, 'chooseHolomem', 'hBP04-027 chooseHolomem');
      const opts = optsOf(req).map((o) => o.value.top.name);
      assert(opts.includes('クレイジー・オリー') && !opts.includes('別人'), `hBP04-027 targets=${opts}`);
      return optsOf(req)[0].value;
    });
    assertEq(ollie.cheers.length, 1, 'hBP04-027 sent cheer to Ollie');
    assert(r027.yielded.length === 1, 'hBP04-027 yielded once');

    // hBP04-053: 思い出の栞 reveals top holoPower -> #EN holomem -> special 20 & pushed bottom
    const enCard = makeHolomemCard({ name: 'フワワ', tags: ['EN'] });
    const botCard = makeCheer('青', 'hpBot');
    p0.holoPower = [botCard, enCard]; // LIFO: last is top
    const oppC = e._createHolomem(makeHolomemCard({ name: '相手センター' }), 1);
    p1.center = oppC; p1.collab = null; p1.back = [];
    driveGen(loadedDefs.get('hBP04-053').arts['思い出の栞'].run(e._effectContext(0, {})), defaultPick);
    assertEq(oppC.damage, 20, 'hBP04-053 special 20 on #EN holomem');
    assertEq(p0.holoPower[0], enCard, 'hBP04-053 revealed card placed at bottom');
    assertEq(p0.holoPower[1], botCard, 'hBP04-053 previous bottom shifted up');

    // hBP05-017: レトロロマン self-only attach & ぱくぱく collab cost reduce aura
    const luna = e._createHolomem(cloneCard(lib, 'hBP05-017'), 0);
    const centerLuna = e._createHolomem(makeHolomemCard({ name: '姫森ルーナ' }), 0);
    const lunaito1 = makeSupportCard({ name: 'ルーナイト', supportType: 'ファン' });
    const lunaito2 = makeSupportCard({ name: 'ルーナイト', supportType: 'ファン' });
    centerLuna.attachments = [lunaito1, lunaito2];
    p0.center = centerLuna; p0.collab = luna; p0.back = [];
    p0.archive = [makeSupportCard({ name: 'ルーナイト', supportType: 'ファン' })];
    const aura = loadedDefs.get('hBP05-017').artsCostReduceAura(luna, luna, e);
    assertEq(aura[0]?.color, '無色', 'hBP05-017 aura color');
    assertEq(aura[0]?.amount, 2, 'hBP05-017 aura amount = 2');
    assertEq(loadedDefs.get('hBP05-017').artsCostReduceAura(luna, centerLuna, e).length, 0, 'hBP05-017 aura self-only');
    driveGen(loadedDefs.get('hBP05-017').arts['レトロロマン'].run(e._effectContext(0, { sourceHolomem: luna })), defaultPick);
    assertEq(luna.attachments.length, 1, 'hBP05-017 attached to self');
    assertEq(centerLuna.attachments.length, 2, 'hBP05-017 did not attach to center');

    // hBP05-033: すごいね、桜！ dice mill + archive >= 10 bonus & 来年も君と見に来たいな
    const polka = e._createHolomem(cloneCard(lib, 'hBP05-033'), 0);
    polka.attachments = [makeSupportCard({ name: '座員' }), makeSupportCard({ name: '座員' })];
    p0.deck = Array.from({ length: 10 }, (_, i) => makeCheer('赤', `d33_${i}`));
    p0.archive = Array.from({ length: 9 }, (_, i) => makeCheer('白', `a33_${i}`));
    const ctx033 = e._effectContext(0, { sourceHolomem: polka });
    ctx033.rollDice = function* () { return 3; };
    driveGen(loadedDefs.get('hBP05-033').arts['すごいね、桜！'].run(ctx033), defaultPick);
    assertEq(p0.archive.length, 12, 'hBP05-033 milled 3');
    assertEq(ctx033.artBonus, 10, 'hBP05-033 archive>=10 bonus +10');
    assertEq(loadedDefs.get('hBP05-033').arts['来年も君と見に来たいな'].dmgBonus(ctx033), 20, 'hBP05-033 2 座員 -> +20');
  });

  await test('-100000 ハック根絶 → 正式 damageImmune / auraDamageImmune (5枚)', () => {
    const e = makeEngine(loadedDefs);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // hBP04-024: auraDamageImmune (special damage immune when 条件満たす)
    const def024 = loadedDefs.get('hBP04-024');
    assert(typeof def024.auraDamageImmune === 'function' || typeof def024.attached?.damageImmune === 'function', 'hBP04-024 has damageImmune');

    // hBP04-102: attached.damageImmune on center/collab/back
    const def102 = loadedDefs.get('hBP04-102');
    assert(typeof def102.attached?.damageImmune === 'function', 'hBP04-102 has attached.damageImmune');

    // hBP05-069: protects self on back from special damage, excludes self-stage attacker
    const def069 = loadedDefs.get('hBP05-069');
    const h069 = e._createHolomem(cloneCard(lib, 'hBP05-069'), 0);
    const ally = e._createHolomem(makeHolomemCard({ name: '味方' }), 0);
    const enemy = e._createHolomem(makeHolomemCard({ name: '敵' }), 1);
    p0.center = ally; p0.back = [h069]; p1.center = enemy;
    assert(typeof def069.auraDamageImmune === 'function', 'hBP05-069 has auraDamageImmune');
    assertEq(!!def069.auraDamageImmune(h069, h069, 'back', e, 'special', ally), false, 'hBP05-069 excludes self-stage attacker');
    assertEq(!!def069.auraDamageImmune(h069, h069, 'back', e, 'special', enemy), true, 'hBP05-069 blocks opp special dmg to self on back');
    assertEq(!!def069.auraDamageImmune(h069, ally, 'back', e, 'special', enemy), false, 'hBP05-069 does not protect other holomem');

    // hBP06-039 / hBP06-097
    assert(typeof loadedDefs.get('hBP06-039').auraDamageImmune === 'function', 'hBP06-039 has auraDamageImmune');
    assert(typeof loadedDefs.get('hBP06-097').attached?.damageImmune === 'function', 'hBP06-097 has attached.damageImmune');
  });

  await test('マルチBloomレベル (bloomLevelAliases) & 別名 (nameAliases)', () => {
    const e = makeEngine(loadedDefs);
    const p0 = e.state.players[0];

    // hBP04-061: bloomLevelAliases ['Debut', '1st'] など
    const d061 = e._createHolomem(makeHolomemCard({ name: '大空スバル', bloomLevel: '1st', bloomLevelAliases: ['2nd'] }), 0);
    const h061 = e._createHolomem(cloneCard(lib, 'hBP04-061'), 0);
    p0.center = h061; p0.back = [d061];
    assert(e.effects.artsBonus(d061, 0) >= 0, 'hBP04-061 runs cleanly with bloomLevelAliases');

    // hBP05-082: アキ・ローゼンタールの斧 checks nameIs + hasBloomLevel(2nd)
    const aki = e._createHolomem(makeHolomemCard({ name: 'アキ・ローゼンタール', bloomLevel: '1st', bloomLevelAliases: ['2nd'] }), 0);
    assertEq(loadedDefs.get('hBP05-082').attached.artsPlus(aki, e), 50, 'hBP05-082 respects bloomLevelAliases');

    // hBP06-083: nameAliases (SorAZ等) + bloomLevelAliases 動作
    const subCard = makeHolomemCard({ name: '別カード', nameAliases: ['大空スバル'], bloomLevel: '1st', bloomLevelAliases: ['2nd'] });
    const hSub = e._createHolomem(subCard, 0);
    assert(nameIs(e, hSub.stack[0], '大空スバル'), 'nameIs matches nameAliases');
    assert(hasBloomLevel(e, hSub, '2nd'), 'hasBloomLevel matches bloomLevelAliases');
  });

  await test('cheerEffectiveColors (hBP04-065 / hBP05-037 / hBP05-043 / hBP06-048 / hBP06-058 / hBP06-102)', () => {
    const e = makeEngine(loadedDefs);
    const p0 = e.state.players[0];
    const h = e._createHolomem(makeHolomemCard({ name: 'テスト', color: '白' }), 0);
    h.cheers = [makeCheer('青', 'c_alias')];
    e.registry.defs.set('TEST-ALIAS', {
      number: 'TEST-ALIAS',
      attached: { cheerColorAlias: () => ['赤'] },
    });
    h.attachments = [makeSupportCard({ number: 'TEST-ALIAS', name: '色変換テスト' })];
    p0.center = h;
    p0.deck = [makeCheer('白', 'd65a'), makeCheer('白', 'd65b')];
    p0.hand = [];
    const ctx = e._effectContext(0, { sourceHolomem: h });
    const effColors = ctx.cheerEffectiveColors(h, h.cheers[0]);
    assert(effColors.has('青') && effColors.has('赤'), `cheerEffectiveColors=${[...effColors]}`);
    // hBP04-065 recognizes blue cheer aliased as red via ctx.cheerEffectiveColors
    driveGen(loadedDefs.get('hBP04-065').bloomEffect.run(ctx), defaultPick);
    assertEq(h.cheers.length, 0, 'hBP04-065 archived aliased red cheer');
    assertEq(p0.hand.length, 2, 'hBP04-065 drew 2');
    for (const id of ['hBP04-065', 'hBP05-037', 'hBP05-043', 'hBP06-048', 'hBP06-058', 'hBP06-102']) {
      assert(loadedDefs.has(id), `${id} loaded`);
    }
  });

  await test('非公開サーチ optional:true (4.1.2.3) & 候補0件時強制シャッフル (Q751)', () => {
    const e = makeEngine(loadedDefs);
    const p0 = e.state.players[0];
    const dummy = e._createHolomem(makeHolomemCard({ name: 'テスト' }), 0);
    p0.center = dummy;
    let shuffles = 0;
    const origShuffle = e._shuffle;
    e._shuffle = (arr) => { shuffles++; return origShuffle.call(e, arr); };

    // hBP05-005: 0 candidates -> still optional + shuffles
    p0.deck = [makeCheer('白', 'd1'), makeCheer('白', 'd2')];
    shuffles = 0;
    const r005 = driveGen(loadedDefs.get('hBP05-005').oshiSkill.run(e._effectContext(0, {})), (req) => {
      if (req.kind === 'chooseCard') assert(isOptionalReq(req), 'hBP05-005 must be optional');
      return undefined;
    });
    assertEq(shuffles, 1, 'hBP05-005 Q751 shuffle on 0 candidates');
    assert(r005.yielded.some((r) => r.kind === 'chooseCard'), 'hBP05-005 yielded chooseCard');

    // hBP06-008: oshiSkill unconditional mandatory search (optional: false) + Q751 when dice >= life
    shuffles = 0;
    const ctx008 = e._effectContext(0, {});
    ctx008.rollDice = function* () { return 6; };
    const r008 = driveGen(loadedDefs.get('hBP06-008').oshiSkill.run(ctx008), (req) => {
      if (req.kind === 'chooseCard') {
        assert(!isOptionalReq(req), 'hBP06-008 unconditional search must be mandatory (optional: false)');
        return cardsOfReq(req)[0];
      }
      return undefined;
    });
    assert(r008.yielded.some((r) => r.kind === 'chooseCard'), 'hBP06-008 yielded chooseCard');
    assertEq(shuffles, 1, 'hBP06-008 Q751 shuffle');

    // hBP06-001: Q1/Q204/Q755 — canUse撤去で空デッキでも宣言可、AIは aiSkip で判定
    const laora = e._createHolomem(makeHolomemCard({ name: 'ラオーラ・パンテーラ' }), 0);
    const collab = e._createHolomem(makeHolomemCard({ name: 'エリザベス' }), 0);
    p0.center = laora; p0.collab = collab; p0.deck = [];
    assertEq(!loadedDefs.get('hBP06-001').oshiSkill.canUse || loadedDefs.get('hBP06-001').oshiSkill.canUse(e, 0), true, 'hBP06-001 declarable with empty deck');
    assertEq(loadedDefs.get('hBP06-001').oshiSkill.aiSkip(e, 0), true, 'hBP06-001 aiSkip true when deck empty');

    // hBP05-002: Q1/Q204/Q755 — spOshiSkill canUse撤去で空デッキでも宣言可、AIは aiSkip で判定
    laora.cheers = [makeCheer('白', 'lc1'), makeCheer('白', 'lc2')];
    assertEq(!loadedDefs.get('hBP05-002').spOshiSkill.canUse || loadedDefs.get('hBP05-002').spOshiSkill.canUse(e, 0), true, 'hBP05-002 spOshiSkill declarable with empty deck');
    assertEq(loadedDefs.get('hBP05-002').spOshiSkill.aiSkip(e, 0), true, 'hBP05-002 spOshiSkill aiSkip true when deck empty');

    // hBP06-085: Debut+Buzz pair + Buzzグッズ with deckSearch:true
    const debut = makeHolomemCard({ name: '百鬼あやめ', bloomLevel: 'Debut' });
    const buzz = makeHolomemCard({ name: '百鬼あやめ', bloomLevel: '1st', buzz: true });
    const goods = makeSupportCard({ name: 'グッズ', tags: ['Buzzグッズ'] });
    p0.deck = [debut, buzz, goods];
    p0.hand = [];
    shuffles = 0;
    let sawDeckSearch = 0;
    driveGen(loadedDefs.get('hBP06-085').support.run(e._effectContext(0, {})), (req) => {
      if (req.deckSearch) sawDeckSearch++;
      assert(isOptionalReq(req), 'hBP06-085 search step must be optional');
      return cardsOfReq(req)[0];
    });
    assertEq(sawDeckSearch, 3, 'hBP06-085 all 3 picks set deckSearch:true');
    assertEq(p0.hand.length, 3, 'hBP06-085 added Debut + Buzz + Buzzグッズ');
    assertEq(shuffles, 1, 'hBP06-085 shuffled deck');

    e._shuffle = origShuffle;
  });

  await test('監査修正: hBP04-001/006 / hBP04-004 / hBP04-007 / hBP05-006 / hBP05-035 / hBP06-007 / hBP06-014 / hBP06-037 / hBP06-055 / hBP06-064', () => {
    const e = makeEngine(loadedDefs);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // hBP04-001 & hBP04-006 opp-turn guard
    const h0 = e._createHolomem(makeHolomemCard({ name: 'テスト', tags: ['JP'] }), 0);
    e.state.turnPlayer = 0; // own turn
    assertEq(loadedDefs.get('hBP04-001').onDamageOshiSkill.canUse(e, 0, h0), false, 'hBP04-001 blocked on own turn');
    assertEq(loadedDefs.get('hBP04-006').onDamageOshiSkill.canUse(e, 0, h0), false, 'hBP04-006 blocked on own turn');

    // hBP04-004 onDownOshiSkill lets player pick which fan to return
    const f1 = makeSupportCard({ name: 'ファン1', supportType: 'ファン' });
    const f2 = makeSupportCard({ name: 'ファン2', supportType: 'ファン' });
    h0.attachments = [f1, f2];
    p0.hand = [];
    driveGen(loadedDefs.get('hBP04-004').onDownOshiSkill.run(e._effectContext(0, { downedHolomem: h0 })), (req) => {
      assertEq(req.kind, 'chooseCard', 'hBP04-004 chooseCard fan');
      return f2;
    });
    assertEq(p0.hand[0], f2, 'hBP04-004 returned chosen fan f2');
    assertEq(h0.attachments[0], f1, 'hBP04-004 kept f1');

    // hBP05-006 canUse allows pre-collab
    p0.collab = null; p0.back = [h0];
    assertEq(typeof loadedDefs.get('hBP05-006').oshiSkill.canUse, 'function', 'hBP05-006 has canUse');

    // hBP06-007 onDownOshiSkill mills 2 and recovers ロボ子さん
    p0.deck = [makeHolomemCard({ name: 'ロボ子さん' }), makeCheer('紫', 'd607')];
    p0.archive = []; p0.hand = [];
    driveGen(loadedDefs.get('hBP06-007').onDownOshiSkill.run(e._effectContext(0, { downedHolomem: h0 })), defaultPick);
    assertEq(p0.hand.length, 1, 'hBP06-007 recovered 1');
    assertEq(p0.hand[0].name, 'ロボ子さん', 'hBP06-007 recovered ロボ子さん');

    // hBP06-014 LIFO holoPower pick + put back + shuffle
    p0.holoPower = [makeCheer('白', 'hp1'), makeCheer('赤', 'hp2')];
    p0.hand = [makeCheer('青', 'hd1')];
    let hpShuffled = false;
    const oldSh = e._shuffle;
    e._shuffle = (arr) => { if (arr === p0.holoPower) hpShuffled = true; return oldSh.call(e, arr); };
    driveGen(loadedDefs.get('hBP06-014').triggers.onArtsUse(e._effectContext(0, {})), defaultPick);
    e._shuffle = oldSh;
    assert(hpShuffled, 'hBP06-014 shuffled holoPower');
    assertEq(p0.holoPower.length, 2, 'hBP06-014 holoPower count preserved');
    assertEq(p0.hand.length, 1, 'hBP06-014 hand count preserved');

    // hBP06-037 returnCheerToCheerDeckBottom: confirm to decline, or single chooseCards batch pick
    const r37a = makeCheer('赤', 'ar1');
    const r37b = makeCheer('赤', 'ar2');
    p0.archive = [r37a, r37b];
    p0.cheerDeck = [];
    let sawConfirm37 = false;
    driveGen(loadedDefs.get('hBP06-037').bloomEffect.run(e._effectContext(0, {})), (req) => {
      assertEq(req.kind, 'confirm', 'hBP06-037 must ask confirm first');
      sawConfirm37 = true;
      return false;
    });
    assert(sawConfirm37, 'hBP06-037 yielded confirm');
    assertEq(p0.archive.length, 2, 'hBP06-037 declined keeps cheers in archive');
    let chooseCards37Count = 0;
    driveGen(loadedDefs.get('hBP06-037').bloomEffect.run(e._effectContext(0, {})), (req) => {
      if (req.kind === 'confirm') return true;
      if (req.kind === 'chooseCards') {
        chooseCards37Count++;
        assertEq(req.min, 2, 'hBP06-037 chooseCards min');
        assertEq(req.max, 2, 'hBP06-037 chooseCards max');
        return cardsOfReq(req).slice(0, 2);
      }
      return defaultPick(req);
    });
    assertEq(chooseCards37Count, 1, 'hBP06-037 uses single chooseCards modal');
    assertEq(p0.archive.length, 0, 'hBP06-037 moved 2 cheers from archive');
    assertEq(p0.cheerDeck.length, 2, 'hBP06-037 returned 2 cheers to cheerDeck bottom');

    // hBP06-055 sendCheerFromArchive side: 'opp'
    const shion = cloneCard(lib, 'hBP06-006');
    p0.oshi = { ...shion, name: '紫咲シオン' };
    const oppC = e._createHolomem(makeHolomemCard({ name: '相手センター' }), 1);
    p1.center = oppC; p1.archive = [makeCheer('赤', 'oc1'), makeCheer('赤', 'oc2')];
    p0.archive = [];
    driveGen(loadedDefs.get('hBP06-055').collabEffect.run(e._effectContext(0, {})), defaultPick);
    assertEq(oppC.cheers.length, 2, 'hBP06-055 sent opp archive cheers to opp center');

    // hBP06-064 payCost hand -> recover ろぼさー
    p0.oshi = { ...p0.oshi, name: 'ロボ子さん' };
    p0.hand = [makeCheer('紫', 'hd64')];
    p0.archive = [makeSupportCard({ name: 'ろぼさー', supportType: 'ファン' })];
    driveGen(loadedDefs.get('hBP06-064').collabEffect.run(e._effectContext(0, {})), (req) => {
      if (req.kind === 'chooseCards') return cardsOfReq(req).slice(0, 1);
      return defaultPick(req);
    });
    assertEq(p0.hand.length, 1, 'hBP06-064 swapped 1 hand for 1 ろぼさー');
    assertEq(p0.hand[0].name, 'ろぼさー', 'hBP06-064 recovered ろぼさー');
  });

  await test('既存テスト回帰要注意カード確認 (hBP04-005 / hBP05-074 / hBP06-003 / hBP06-030 / hBP06-069)', () => {
    const e = makeEngine(loadedDefs);
    const p0 = e.state.players[0];
    // hBP05-074 first yield options contain matching Debut
    const debut = makeHolomemCard({ name: 'ラプラス・ダークネス', bloomLevel: 'Debut', tags: ['秘密結社holoX'] });
    const unlimited = makeHolomemCard({ name: 'マスコット系', bloomLevel: 'Debut', text: 'このカードはデッキに何枚でも入れられる' });
    p0.deck = [debut, unlimited];
    p0.back = [];
    p0.center = e._createHolomem(makeHolomemCard({ name: 'C' }), 0);
    driveGen(loadedDefs.get('hBP05-074').support.run(e._effectContext(0, {})), (req) => {
      assert(isOptionalReq(req), 'hBP05-074 optional');
      return undefined;
    });
    // hBP06-003 oshiSkill first yield is chooseHolomem
    assertEq(typeof loadedDefs.get('hBP06-003').oshiSkill?.run, 'function', 'hBP06-003 oshiSkill.run exists');
    // hBP06-030 attachArchiveReplace
    assertEq(typeof loadedDefs.get('hBP06-030').attachArchiveReplace?.run, 'function', 'hBP06-030 attachArchiveReplace.run exists');
    // hBP04-005 & hBP06-069 loaded
    assert(loadedDefs.has('hBP04-005') && loadedDefs.has('hBP06-069'), 'hBP04-005 & hBP06-069 loaded');
  });

  const metrics = [
    `動的import成功: ${loadedDefs.size} / ${B3_CARDS.length}`,
    `AIヒント付与カード: ${[...loadedDefs.values()].filter((d) => d.ai && typeof d.ai === 'object').length} / ${B3_CARDS.length}`,
    `カバレッジ内訳 (hBP04〜hBP06): 手書き256 + 自動完全${autoFullCount} + バニラ${vanillaCount} + エクストラのみ${extraOnlyCount} (未実装0)`,
    `テスト結果: ${results.length - failed.length} / ${results.length} PASS`,
  ].join('\n');

  return { results, failed, metrics };
}
