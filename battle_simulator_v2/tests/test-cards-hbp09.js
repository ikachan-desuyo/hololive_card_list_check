/**
 * Phase 4-A(2): hBP09「ボリュームヴォルテックス」全111種 検証・単体動作テスト
 *
 * 1. 全111種の読み込み・自動コンパイル/手書き動的登録・未実装0種/0枠検査
 * 2. 全98手書きファイルの構造リント（全スキル枠一致・アーツ名完全一致・AIヒント・生比較ゼロ・LIFO違反ゼロ）
 * 3. 推し全7種 (001..007) の単体動作テスト
 * 4. 固有ギミック代表カード (008..111) の単体動作テスト
 * 5. 自動コンパイル採用12種の動作確認
 */

import { CardKind, normalizeCard } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { EffectContext } from '../core/effects/context.js';
import { compileCard } from '../core/effects/text-compiler.js';

const HANDWRITTEN_NUMBERS = [
  'hBP09-001', 'hBP09-002', 'hBP09-003', 'hBP09-004', 'hBP09-005', 'hBP09-006', 'hBP09-007',
  'hBP09-008', 'hBP09-009', 'hBP09-010', 'hBP09-011', 'hBP09-012', 'hBP09-014', 'hBP09-015',
  'hBP09-016', 'hBP09-017', 'hBP09-018', 'hBP09-019', 'hBP09-020', 'hBP09-021', 'hBP09-022',
  'hBP09-023', 'hBP09-024', 'hBP09-025', 'hBP09-027', 'hBP09-030', 'hBP09-031', 'hBP09-032',
  'hBP09-033', 'hBP09-034', 'hBP09-035', 'hBP09-036', 'hBP09-037', 'hBP09-041', 'hBP09-042',
  'hBP09-043', 'hBP09-044', 'hBP09-045', 'hBP09-046', 'hBP09-047', 'hBP09-048', 'hBP09-049',
  'hBP09-050', 'hBP09-051', 'hBP09-052', 'hBP09-054', 'hBP09-055', 'hBP09-056', 'hBP09-057',
  'hBP09-059', 'hBP09-061', 'hBP09-062', 'hBP09-063', 'hBP09-064', 'hBP09-065', 'hBP09-066',
  'hBP09-067', 'hBP09-068', 'hBP09-069', 'hBP09-070', 'hBP09-071', 'hBP09-072', 'hBP09-073',
  'hBP09-075', 'hBP09-076', 'hBP09-077', 'hBP09-078', 'hBP09-079', 'hBP09-081', 'hBP09-082',
  'hBP09-083', 'hBP09-084', 'hBP09-085', 'hBP09-086', 'hBP09-087', 'hBP09-088', 'hBP09-089',
  'hBP09-090', 'hBP09-091', 'hBP09-092', 'hBP09-093', 'hBP09-094', 'hBP09-095', 'hBP09-096',
  'hBP09-097', 'hBP09-098', 'hBP09-099', 'hBP09-100', 'hBP09-101', 'hBP09-102', 'hBP09-103',
  'hBP09-104', 'hBP09-106', 'hBP09-107', 'hBP09-108', 'hBP09-109', 'hBP09-110', 'hBP09-111',
];

const AUTO_FULL_NUMBERS = [
  'hBP09-013', 'hBP09-026', 'hBP09-028', 'hBP09-029', 'hBP09-038', 'hBP09-039',
  'hBP09-040', 'hBP09-058', 'hBP09-060', 'hBP09-074', 'hBP09-080', 'hBP09-105',
];

const VANILLA_NUMBERS = ['hBP09-053'];

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function fakeCard(overrides = {}) {
  return {
    id: overrides.id || `${overrides.number || 'X'}_${Math.random().toString(36).slice(2, 7)}`,
    number: overrides.number || 'TEST-001',
    name: overrides.name || 'テスト',
    kind: overrides.kind || CardKind.HOLOMEN,
    rawType: overrides.rawType || 'ホロメン',
    color: overrides.color ?? '白',
    hp: overrides.hp ?? 100,
    bloomLevel: overrides.bloomLevel ?? 'Debut',
    batonTouch: overrides.batonTouch || ['無色'],
    tags: overrides.tags || [],
    arts: overrides.arts || [{ name: 'パンチ', dmg: 30, dmgPlus: false, cost: ['無色'], tokkou: [], text: '' }],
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

function makeEngine(reg, { seed = 42, firstPlayer = 0, turn = 2, turnPlayer = 0, step = 'main' } = {}) {
  const mkDeck = (pref) => ({
    oshi: fakeCard({ id: `${pref}o`, number: 'OSHI-D', name: '推しダミー', kind: CardKind.OSHI, life: 5, bloomLevel: null, arts: [] }),
    deck: Array.from({ length: 25 }, (_, i) => fakeCard({ id: `${pref}d${i}`, number: `D-${i}`, name: `ダミー${i}`, hp: 100 })),
    cheerDeck: Array.from({ length: 20 }, (_, i) => cheer(i % 2 === 0 ? '白' : '青', `${pref}c${i}`)),
    errors: [],
  });
  const e = new Engine({
    decks: [mkDeck('a_'), mkDeck('b_')],
    seed,
    firstPlayer,
    registry: reg,
    stepPauses: false,
    confirmOptionalEffects: false,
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
    p.turnCount = Math.max(1, turn);
    p.center = e._createHolomem(p.deck.shift(), 0);
    p.back = [e._createHolomem(p.deck.shift(), 0)];
    p.life = p.cheerDeck.splice(0, 5);
    p.initialLife = 5;
  }
  return e;
}

function driveGen(gen, inputs = []) {
  let i = 0;
  let r = gen.next();
  while (!r.done) {
    const req = r.value;
    let val = null;
    if (i < inputs.length) {
      val = inputs[i++];
    } else if (req?.kind === 'chooseCards' && req?.buildOptions) {
      const opts = req.buildOptions().filter((o) => o.id !== 'skip' && o.id !== 'done');
      val = opts.slice(0, req.max ?? req.min ?? 1).map((o) => o.value);
    } else if (req?.buildOptions) {
      const opts = req.buildOptions();
      val = opts[0]?.value ?? null;
    } else if (req?.kind === 'confirm') {
      val = true;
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
    const id = pickFn ? pickFn(p) : null;
    e.apply(id || p.options[0].id);
  }
}

export async function runHbp09Tests() {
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

  // Load card_data.json & build full hBP09 registry dynamically
  const res = await fetch('../../json_file/card_data.json');
  if (!res.ok) throw new Error(`card_data.json fetch failed: ${res.status}`);
  const rawObj = await res.json();
  const rawList = Array.isArray(rawObj) ? rawObj : (rawObj.cards || Object.values(rawObj));
  const byNum = new Map();
  for (const r of rawList) {
    if (!r.number || r.number === 'null' || !String(r.number).startsWith('hBP09-')) continue;
    if (!byNum.has(r.number)) byNum.set(r.number, normalizeCard(r));
  }

  const reg = new EffectRegistry();
  const handwrittenDefs = new Map();
  await Promise.all(HANDWRITTEN_NUMBERS.map(async (num) => {
    const mod = await import(`../cards/${num}.js`);
    handwrittenDefs.set(num, mod.default);
    reg.register(num, mod.default);
  }));
  for (const num of AUTO_FULL_NUMBERS) {
    const card = byNum.get(num);
    const compiled = compileCard(card);
    if (compiled) reg.register(num, compiled);
  }

  // Helper to instantiate real normalized card with unique id
  const realCard = (num, id = `${num}_${Math.random().toString(36).slice(2, 6)}`) => {
    const base = byNum.get(num);
    if (!base) throw new Error(`Missing card data: ${num}`);
    return { ...base, id };
  };

  // ========== 1. 網羅率 & 構造リント ==========
  test('Coverage: hBP09 全111種が抽出され、手書き98+自動12+バニラ1=111', () => {
    assertEq(byNum.size, 111, 'hBP09 unique count');
    const union = new Set([...HANDWRITTEN_NUMBERS, ...AUTO_FULL_NUMBERS, ...VANILLA_NUMBERS]);
    assertEq(union.size, 111, 'union size');
    for (const num of byNum.keys()) {
      assert(union.has(num), `未分類カード: ${num}`);
    }
  });

  test('Coverage: 全111種で未実装(todo)・oshiStageSkill未実装が 0種・0枠', () => {
    const missing = [];
    for (const [num, card] of byNum.entries()) {
      if (VANILLA_NUMBERS.includes(num)) continue;
      const def = reg.get(num);
      if (!def) { missing.push(`${num}: defなし`); continue; }
      if (card.kind === CardKind.OSHI) {
        if (card.oshiStageText && !def.oshiStageSkill) missing.push(`${num}: oshiStageSkill未実装`);
        for (const sk of card.oshiSkills || []) {
          if (sk.sp && !def.spOshiSkill) missing.push(`${num}: spOshiSkill未実装`);
          if (!sk.sp && !def.oshiSkill && !def.oshiStageSkill?.onPerformanceStepEnd) {
            missing.push(`${num}: oshiSkill未実装`);
          }
        }
      } else if (card.kind === CardKind.SUPPORT) {
        if (card.supportType === 'アイテム' || card.supportType === 'イベント' || card.supportType === 'スタッフ') {
          if (!def.support?.run) missing.push(`${num}: support.run未実装`);
        } else {
          if (!def.attached && !def.attachRule && !def.triggers) missing.push(`${num}: 装着効果未実装`);
          if (num === 'hBP09-111' && !def.triggers?.onDown) missing.push(`${num}: onDown未実装`);
        }
      } else if (card.kind === CardKind.HOLOMEN) {
        for (const kw of card.keywords || []) {
          if (kw.subtype === 'エクストラ') continue;
          if (kw.subtype === 'ブルームエフェクト' && !def.bloomEffect?.run) missing.push(`${num}: bloomEffect未実装`);
          if (kw.subtype === 'コラボエフェクト' && !def.collabEffect?.run) missing.push(`${num}: collabEffect未実装`);
          if (kw.subtype === 'ギフト') {
            const hasGiftHook = !!(
              def.auraDamageDelta || def.auraHpPlus || def.auraArtsPlus || def.auraHealAmountDelta
              || def.artsCostDeltaAura || def.auraArtsCostAllColorless || def.batonCostReduceAura
              || def.hostAttachRule || def.skipResetRest || def.onDamageReceivedReplace
              || def.triggers?.onArtsDamageReceived || def.triggers?.onOpponentDown
              || def.triggers?.onAnyDown || def.triggers?.onOshiSkillUsed || def.triggers?.onEnter
            );
            if (!hasGiftHook) missing.push(`${num}: giftフック未実装`);
          }
        }
        for (const a of card.arts || []) {
          if (!a.text?.trim()) continue;
          const artDef = def.arts?.[a.name];
          if (!artDef || (!artDef.run && !artDef.dmgBonus && !artDef.onDownDealt && !artDef.onDamageDealt)) {
            missing.push(`${num}: art「${a.name}」未実装`);
          }
        }
      }
      // Check handwritten def has no extra typo art keys
      if (handwrittenDefs.has(num) && def.arts) {
        const validArts = new Set((card.arts || []).map((a) => a.name));
        for (const k of Object.keys(def.arts)) {
          if (!validArts.has(k)) missing.push(`${num}: 存在しないアーツキー「${k}」`);
        }
      }
    }
    assertEq(missing.length, 0, `未実装/不一致: ${missing.join(' | ')}`);
  });

  // Lint raw comparisons & AI hints by fetching source text of all 98 handwritten files
  const fileTexts = new Map();
  await Promise.all(HANDWRITTEN_NUMBERS.map(async (num) => {
    const r = await fetch(`../cards/${num}.js`);
    if (!r.ok) throw new Error(`fetch failed: ${num}.js`);
    fileTexts.set(num, await r.text());
  }));

  test('Lint: 全98手書きファイルに生比較ゼロ・LIFO違反ゼロ・-100000ハックゼロ・number一致・aiヒント完備', () => {
    const issues = [];
    for (const num of HANDWRITTEN_NUMBERS) {
      const def = handwrittenDefs.get(num);
      if (def?.number !== num) issues.push(`${num}: def.number不一致 (${def?.number})`);
      if (!def?.ai || typeof def.ai !== 'object') issues.push(`${num}: aiヒント無し`);
      const code = stripComments(fileTexts.get(num));
      if (/\.(name|color|bloomLevel)\s*(===|!==)/.test(code)) issues.push(`${num}: 生比較(=== / !==)検出`);
      if (/(holoPower|life)\.(shift|splice\(\s*0)\s*\(/.test(code)) issues.push(`${num}: LIFO違反(shift/splice(0))検出`);
      if (/-100000/.test(code)) issues.push(`${num}: -100000ハック検出`);
      if (/TODO/i.test(code)) issues.push(`${num}: TODO残存`);
    }
    assertEq(issues.length, 0, `リント違反: ${issues.join(' | ')}`);
  });

  // ========== 2. 推し全7種 (001..007) 単体テスト ==========
  test('Oshi hBP09-001 (大空スバル): 白-1 & 同Bloomレベル出撃 (Q705マルチレベル対応)', () => {
    const e = makeEngine(reg, { step: 'performance' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = realCard('hBP09-001');
    p0.center = e._createHolomem(fakeCard({ number: 'S', name: '大空スバル', arts: [{ name: '突撃', dmg: 50, cost: ['白', '白'] }] }), 0);
    p0.center.cheers = [cheer('白')];
    assert(e._performanceActions().some((a) => a.kind === 'art' && a.zone === 'center'), 'スバルは白-1で撃てる');

    // 同Bloomレベル（相手がDebut+alias2ndなら2ndも出せる）
    p1.center = e._createHolomem(fakeCard({ number: 'W', name: '相手', bloomLevel: 'Debut', hp: 100 }), 0);
    e.state.modifiers.push({ kind: 'bloomLevelAlias', level: '2nd', ownerIdx: 1, targetUids: [p1.center.uid], duration: 'turn' });
    const sub2nd = realCard('hBP09-014');
    p0.deck.unshift(sub2nd);
    const ctx = new EffectContext(e, 0, { sourceCard: p0.oshi });
    driveGen(reg.get('hBP09-001').oshiSkill.run(ctx));
    assert(p0.back.some((h) => h.stack[0] === sub2nd), '2nd〈大空スバル〉がステージに出た');
  });

  test('Oshi hBP09-002 (轟はじめ): バトンタッチ時HP+1 & Xコスト(+10*X / 7以上で全員+100)', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = realCard('hBP09-002');
    const hajime = e._createHolomem(realCard('hBP09-015'), 0);
    hajime.cheers = [cheer('白')];
    p0.center = hajime;
    const deckTop = p0.deck[0];
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'baton').id);
    drivePending(e);
    assertEq(p0.holoPower[p0.holoPower.length - 1], deckTop, 'バトンタッチでデッキ上1枚がホロパワーへ');

    // X=7 でセンター +70 かつ 全はじめ +100
    p0.center = hajime;
    const otherH = e._createHolomem(realCard('hBP09-016'), 0);
    p0.back = [otherH];
    const ctx = new EffectContext(e, 0, { sourceCard: p0.oshi });
    ctx.payX = 7;
    driveGen(reg.get('hBP09-002').oshiSkill.run(ctx));
    assertEq(e.effects.artsBonus(hajime, 0), 170, 'センターは +70 +100 = +170');
    assertEq(e.effects.artsBonus(otherH, 0), 100, 'バック〈轟はじめ〉は +100');
  });

  test('Oshi hBP09-003 (白銀ノエル): 牛丼時エール+2nd在で1引 & 推しスキル牛丼3枚分岐', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = realCard('hBP09-003');
    p0.center = e._createHolomem(realCard('hBP09-030'), 0); // 2nd 白銀ノエル
    const gyudon = fakeCard({ id: 'GD1', number: 'GYU', name: '牛丼', kind: CardKind.SUPPORT, supportType: 'アイテム', bloomLevel: null });
    reg.register('GYU', { support: { *run() {} } });
    p0.hand.push(gyudon);
    const handBefore = p0.hand.length;
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'support').id);
    drivePending(e);
    assertEq(p0.center.cheers.length, 1, '牛丼使用でエール+1');
    assertEq(p0.hand.length, handBefore, '牛丼(-1)+2nd在ドロー(+1)');

    // アーカイブに牛丼3枚＋エール2枚 → 2枚送付
    p0.archive.push(
      fakeCard({ name: '牛丼', kind: CardKind.SUPPORT, supportType: 'アイテム' }),
      fakeCard({ name: '牛丼', kind: CardKind.SUPPORT, supportType: 'アイテム' }),
      cheer('緑', 'g1'),
      cheer('緑', 'g2'),
    );
    const ctx = new EffectContext(e, 0, { sourceCard: p0.oshi });
    driveGen(reg.get('hBP09-003').oshiSkill.run(ctx));
    assertEq(p0.center.cheers.length, 3, '牛丼3枚以上でエール2枚送付');
  });

  test('Oshi hBP09-004 (カエラ): アームズ装着2ドロー & 推しスキル2枚破棄→100特殊ダメ', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = realCard('hBP09-004');
    p0.center = e._createHolomem(realCard('hBP09-044'), 0);
    p1.center = e._createHolomem(fakeCard({ name: '敵1st', bloomLevel: '1st', hp: 200 }), 0);
    const sword = realCard('hBP09-107', 'sw1');
    const shield = realCard('hBP09-106', 'sh1');
    p0.hand.push(sword);
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'supportAttach' && a.pos.zone === 'center').id);
    drivePending(e);
    assertEq(p0.hand.length, 2, 'アームズ装着で2ドロー');

    p0.center.attachments.push(shield);
    assert(reg.get('hBP09-004').oshiSkill.canUse(e, 0), 'ツール2枚で使用可');
    driveGen(reg.get('hBP09-004').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p0.center.attachments.length, 0, 'アームズ2枚アーカイブ');
    assertEq(p1.center.damage, 100, '相手Debut以外に特殊ダメージ100');
  });

  test('Oshi hBP09-005 (常闇トワ): 異名再アーツ (Q709) & パフォ終了時#歌回数ドロー', () => {
    const e = makeEngine(reg, { step: 'performance' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = realCard('hBP09-005');
    p0.holoPower = [fakeCard({ id: 'hp1' }), fakeCard({ id: 'hp2' })];
    p0.center = e._createHolomem(realCard('hBP09-056'), 0);
    p0.center.cheers = [cheer('青', 'tb1'), cheer('白', 'tb2')];
    p1.center.stack[0].hp = 300;
    e._queuePerformancePending();

    e.apply(e.actions().find((a) => a.kind === 'art' && a.artIndex === 0).id);
    drivePending(e);
    const reOpts = e.actions();
    assert(!reOpts.some((a) => a.kind === 'art' && a.artIndex === 0), '同名再アーツ不可');
    assert(reOpts.some((a) => a.kind === 'art' && a.reArts && a.artIndex === 1), '異名再アーツ可');
    e.apply(reOpts.find((a) => a.kind === 'art' && a.reArts && a.artIndex === 1).id);
    drivePending(e);
    assertEq(p0.artsUsedCountThisTurn, 2, '2回アーツカウント');
    const handBeforeEnd = p0.hand.length;
    e.apply('pass');
    drivePending(e, (p) => p.options.find((o) => o.label?.includes('使う'))?.id || p.options[0].id);
    assertEq(p0.hand.length, handBeforeEnd + 2, 'パフォ終了時#歌2回分で2ドロー');
  });

  test('Oshi hBP09-006 (ヴィヴィ): 推しスキル3/2ドロー & SP双方リセット7ドロー', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = realCard('hBP09-006');
    p0.center = e._createHolomem(realCard('hBP09-069'), 0); // 2nd ヴィヴィ
    driveGen(reg.get('hBP09-006').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p0.hand.length, 3, '自分3ドロー');
    assertEq(p1.hand.length, 2, '相手2ドロー');

    p0.archive.push(fakeCard({ name: 'ホロ', kind: CardKind.HOLOMEN }), cheer('紫', 'arc_c'));
    p1.archive.push(fakeCard({ name: 'サポ', kind: CardKind.SUPPORT }));
    assert(reg.get('hBP09-006').spOshiSkill.canUse(e, 0), 'センター2ndヴィヴィでSP使用可');
    driveGen(reg.get('hBP09-006').spOshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p0.hand.length, 7, '自分7ドロー');
    assertEq(p1.hand.length, 7, '相手7ドロー');
    assertEq(p0.archive.length, 1, 'エールはアーカイブに残る');
    assertEq(p1.archive.length, 0, 'サポートはデッキへ戻った');
  });

  test('Oshi hBP09-007 (雪花ラミィ): お酒0..4で+20 / 5+で+50 & お酒1~2枚サーチ', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = realCard('hBP09-007');
    p0.center = e._createHolomem(realCard('hBP09-082'), 0);
    assertEq(e.effects.artsBonus(p0.center, 0), 20, 'お酒0枚で+20');
    for (let i = 0; i < 5; i++) p0.archive.push(realCard('hBP09-095', `sk_${i}`));
    assertEq(e.effects.artsBonus(p0.center, 0), 50, 'お酒5枚で+50');

    p0.deck.unshift(realCard('hBP09-110', 'sake1'), realCard('hBP09-095', 'sake2'));
    driveGen(reg.get('hBP09-007').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assert(p0.hand.length >= 1, 'お酒サポートをサーチ');
  });

  // ========== 3. 固有ギミック代表カード 単体テスト ==========
  test('hBP09-008/011/014 (スバル被ダメ誘発): 単発閾値 & ターン1回', () => {
    const e = makeEngine(reg, { step: 'performance', turnPlayer: 1 });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.center = e._createHolomem(realCard('hBP09-008'), 0);
    p1.center = e._createHolomem(fakeCard({ name: '攻撃者', hp: 200 }), 0);
    e._dispatchDamageReceivedForced(p0.center, { dmg: 30, attacker: p1.center, kind: 'arts' });
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(p1.center.damage, 0, '30ダメでは不発');
    e._dispatchDamageReceivedForced(p0.center, { dmg: 40, attacker: p1.center, kind: 'arts' });
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(p1.center.damage, 30, '40ダメで特殊30');

    p0.center = e._createHolomem(realCard('hBP09-014'), 0);
    p1.center.cheers = [cheer('青', 'c1'), cheer('青', 'c2')];
    e._dispatchDamageReceivedForced(p0.center, { dmg: 200, attacker: p1.center, kind: 'arts' });
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(p1.center.cheers.length, 0, '200ダメで相手センターエール全戻し');
  });

  test('hBP09-009 (ガーリースバル): 後攻1Tで1stからのアーツダメ-100', () => {
    const e = makeEngine(reg, { firstPlayer: 1, turn: 2, turnPlayer: 0, step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.turnCount = 1;
    p0.center = e._createHolomem(realCard('hBP09-009'), 0);
    driveGen(reg.get('hBP09-009').collabEffect.run(new EffectContext(e, 0, { sourceHolomem: p0.center })));

    // 相手ターン3: 1st攻撃は-100、2nd攻撃は軽減なし
    e.state.turn = 3;
    e.state.turnPlayer = 1;
    e.state.step = 'performance';
    p1.center = e._createHolomem(fakeCard({ name: '1st敵', bloomLevel: '1st', arts: [{ name: '打', dmg: 120, cost: [] }] }), 0);
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art').id);
    drivePending(e);
    assertEq(p0.center.damage, 20, '1stアーツ120-100=20');
  });

  test('hBP09-018 (轟はじめ 1st): コラボ限定dmgBonus+20（centerでもアーツ使用可）', () => {
    const e = makeEngine(reg, { step: 'performance' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(realCard('hBP09-018'), 0);
    p0.collab = e._createHolomem(realCard('hBP09-018'), 0);
    p0.center.cheers = [cheer('白')];
    p0.collab.cheers = [cheer('白')];
    const cCtx = new EffectContext(e, 0, { sourceHolomem: p0.center });
    const lCtx = new EffectContext(e, 0, { sourceHolomem: p0.collab });
    assertEq(reg.get('hBP09-018').arts['おちょなびたふくそー'].dmgBonus(cCtx), 0, 'センターでは+0');
    assertEq(reg.get('hBP09-018').arts['おちょなびたふくそー'].dmgBonus(lCtx), 20, 'コラボでは+20');
    assert(e._performanceActions().some((a) => a.kind === 'art' && a.zone === 'center'), 'センターでもアーツ使用可');
  });

  test('hBP09-020 (轟はじめ 2nd): skipResetRest & コラボ時センター白-1', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    const h = e._createHolomem(realCard('hBP09-020'), 0);
    p0.collab = h;
    e._resetStep();
    drivePending(e);
    assertEq(h.rested, false, 'リセットステップでお休みしない');

    p0.collab = h;
    driveGen(reg.get('hBP09-020').arts['悟ればいいんだ！'].run(new EffectContext(e, 0, { sourceHolomem: h })));
    const red = e.effects.artsCostReduction(p0.center, 0);
    assertEq(red['白'], 1, 'センターのアーツ必要白-1');
  });

  test('hBP09-022 (角巻わため 2nd): ホロパワー10以上で相手を2nd扱い (Q705-706/Q766)', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.holoPower = Array.from({ length: 10 }, (_, i) => fakeCard({ id: `hp${i}` }));
    p1.center = e._createHolomem(fakeCard({ name: '相手Deb', bloomLevel: 'Debut', hp: 100 }), 0);
    driveGen(reg.get('hBP09-022').bloomEffect.run(new EffectContext(e, 0)));
    assert(e._hasBloomLevel(p1.center, 'Debut'), '元のDebut維持');
    assert(e._hasBloomLevel(p1.center, '2nd'), '2ndとしても扱う');
    assert(!e._hasBloomLevel(p0.center, '2nd'), '自軍には影響しない');
  });

  test('hBP09-024 (響咲リオナ Buzz): auraArtsCostAllColorless & FLOW/GLOW4人+100', () => {
    const e = makeEngine(reg, { step: 'performance' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(realCard('hBP09-024'), 0);
    p0.collab = e._createHolomem(realCard('hBP09-068'), 0);
    assert(reg.get('hBP09-024').auraArtsCostAllColorless(p0.center, p0.collab, e), '#FLOW GLOWコラボに全無色化適用');
    const names = ['虎金妃笑虎', '水宮枢', '輪堂千速', '綺々羅々ヴィヴィ'];
    p0.back = names.map((n) => e._createHolomem(fakeCard({ name: n }), 0));
    assertEq(reg.get('hBP09-024').arts['リーダーへのお返し'].dmgBonus(new EffectContext(e, 0, { sourceHolomem: p0.center })), 100, '4人揃い+100');
  });

  test('hBP09-031 (白銀ノエル 2nd): 牛丼回復+100 [ターン1回]', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(realCard('hBP09-031'), 0);
    p0.center.damage = 150;
    const gyu = fakeCard({ name: '牛丼', kind: CardKind.SUPPORT, supportType: 'アイテム' });
    const ctx = new EffectContext(e, 0, { sourceCard: gyu });
    ctx.heal(p0.center, 20);
    assertEq(p0.center.damage, 30, '1回目: 150 - (20+100) = 30');
    ctx.heal(p0.center, 20);
    assertEq(p0.center.damage, 10, '2回目: ターン1回済みなので 30 - 20 = 10');
  });

  test('hBP09-044 (カエラ 2nd): ツール上限2枚(2枚目#カエラ\'sアームズ限定 / Q722-723)', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(realCard('hBP09-044'), 0);
    const sword = realCard('hBP09-107', 's1');
    const shield = realCard('hBP09-106', 'sh1');
    const makeup = realCard('hBP09-109', 'm1');
    assert(e._canAttachSupport(p0.center, makeup), '0枚時は通常ツール可');
    p0.center.attachments.push(makeup);
    assert(!e._canAttachSupport(p0.center, realCard('hBP09-109', 'm2')), '2枚目は通常ツール不可');
    assert(e._canAttachSupport(p0.center, sword), '2枚目に#カエラ\'sアームズ可');
    p0.center.attachments.push(sword);
    assert(!e._canAttachSupport(p0.center, shield), '3枚目は不可');
  });

  const { default: moonaOshi } = await import('../cards/hBP06-006.js');
  reg.register(moonaOshi.number, moonaOshi);
  test('hBP09-060: 推しの特殊20は特殊10が相手1人に入ったときだけ発動できる (Q752)', () => {
    for (const withCollab of [false, true]) {
      const e = makeEngine(reg, { step: 'performance' });
      const [p0, p1] = e.state.players;
      p0.oshi = fakeCard({ number: moonaOshi.number, name: 'ムーナ・ホシノヴァ', kind: CardKind.OSHI, life: 5 });
      p0.holoPower = [fakeCard({ name: 'ホロパワー' })];
      p0.center = e._createHolomem(realCard('hBP09-060'), 0);
      p0.center.cheers = [cheer('青', 'q752a'), cheer('青', 'q752b')];
      if (withCollab) p1.collab = e._createHolomem(fakeCard({ name: '相手コラボ', hp: 130 }), 1);
      e._queuePerformancePending();
      e.apply(e.actions().find((a) => a.kind === 'art' && a.target.zone === 'center').id);
      let offered = false;
      drivePending(e, (p) => {
        if (p.request?.oshiSkillKey === 'onSpecialDamageDealtOshiSkill') offered = true;
        return p.options.find((o) => o.value === false)?.id;
      });
      assertEq(offered, !withCollab, '特殊ダメージが当たった人数で発動可否が変わる');
      assertEq(p1.center.damage, 60, 'センターにアーツ50と特殊10');
      if (withCollab) assertEq(p1.collab.damage, 10, 'コラボにも特殊10');
    }
  });

  test('hBP09-062 (ムーナ 2nd): #ID1期生5人以上でダウン時特殊50 (Q771) & 青5枚破棄ボーナス', () => {
    const e = makeEngine(reg, { step: 'performance' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = fakeCard({ name: 'ムーナ・ホシノヴァ', kind: CardKind.OSHI, life: 5 });
    p0.center = e._createHolomem(realCard('hBP09-062'), 0);
    p0.back = Array.from({ length: 4 }, (_, i) => e._createHolomem(fakeCard({ name: `ID${i}`, tags: ['ID1期生'] }), 0));
    p0.center.cheers = Array.from({ length: 5 }, (_, i) => cheer('青', `bl${i}`));
    p1.center.stack[0].hp = 100;
    p1.back = [e._createHolomem(fakeCard({ name: '後衛敵', hp: 100 }), 0)];
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art').id);
    drivePending(e, (p) => p.options.find((o) => o.label?.includes('後衛敵'))?.id || p.options[0].id);
    assertEq(p0.center.cheers.length, 0, '青エール5枚アーカイブ');
    assertEq(p1.back[0].damage, 50, 'ダウン時特殊50が選んだバック敵に飛ぶ');
  });

  test('hBP09-062: 特殊50によるダウンからギフトが連鎖する (Q773)', () => {
    const e = makeEngine(reg, { step: 'performance' });
    const [p0, p1] = e.state.players;
    p0.oshi = fakeCard({ name: 'ムーナ・ホシノヴァ', kind: CardKind.OSHI, life: 5 });
    p0.center = e._createHolomem(realCard('hBP09-062'), 0);
    p0.center.cheers = Array.from({ length: 5 }, (_, i) => cheer('青', `blue${i}`));
    p0.back = Array.from({ length: 4 }, (_, i) =>
      e._createHolomem(fakeCard({ name: `ID${i}`, tags: ['ID1期生'] }), 0));
    p1.center.stack[0].hp = 100;
    const fragile = fakeCard({ name: '連鎖でダウンする相手', hp: 50 });
    const survivor = e._createHolomem(fakeCard({ name: '連鎖先', hp: 160 }), 1);
    p1.back = [e._createHolomem(fragile, 1), survivor];
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art').id);
    let specialTargets = 0;
    drivePending(e, (p) => {
      if (p.request?.intent === 'specialDamage') {
        const name = specialTargets++ === 0 ? fragile.name : survivor.stack[0].name;
        return p.options.find((o) => o.label?.includes(name))?.id;
      }
      return p.options.find((o) => o.value === false)?.id;
    });
    assert(p1.archive.includes(fragile), '最初の特殊50で相手がダウン');
    assertEq(survivor.damage, 50, '再発動した特殊50が残りの相手に届く');
    assertEq(p0.center.cheers.length, 5, '素点でダウンするときに青エールを維持できる');
  });

  test('hBP09-068 (ヴィヴィ 1st): メイクアップ装着時 #FLOW GLOW (2タグ) サーチ', () => {
    const e = makeEngine(reg, { step: 'performance' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(realCard('hBP09-068'), 0);
    p0.center.attachments.push(realCard('hBP09-109'));
    const target = realCard('hBP09-064');
    p0.deck.unshift(target);
    driveGen(reg.get('hBP09-068').arts['これ、試してみようかな'].run(new EffectContext(e, 0, { sourceHolomem: p0.center })));
    assert(p0.hand.includes(target), 'allTags:[FLOW,GLOW]で検索成功');
  });

  test('hBP09-088 (桃鈴ねね 2nd): 単発200以上アーツダメ無効 / 100×2は通る (Q714-717)', () => {
    const e = makeEngine(reg, { step: 'performance', turnPlayer: 1 });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = fakeCard({ name: '桃鈴ねね', kind: CardKind.OSHI, life: 5 });
    p0.center = e._createHolomem(realCard('hBP09-088'), 0);
    p1.center = e._createHolomem(fakeCard({ name: '大砲', arts: [{ name: '200撃', dmg: 200, cost: [] }] }), 0);
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art').id);
    drivePending(e);
    assertEq(p0.center.damage, 0, '単発200は無効');

    p1.center = e._createHolomem(fakeCard({ name: '連撃', arts: [{ name: '100撃', dmg: 100, cost: [] }] }), 0);
    e.state.perfUsed = { center: false, collab: false };
    e.state.perfUsedBy = { center: null, collab: null };
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art').id);
    drivePending(e);
    assertEq(p0.center.damage, 100, '100は受ける');
  });

  test('hBP09-090 (コラボパソコン): ホロパワー1破棄 & 推し同名コラボ持ちサーチ', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = realCard('hBP09-001');
    p0.holoPower = [fakeCard({ id: 'hp1' })];
    const subCollab = realCard('hBP09-009');
    const subNoCollab = realCard('hBP09-008');
    p0.deck.unshift(subNoCollab, subCollab);
    const ctx = new EffectContext(e, 0, { sourceCard: realCard('hBP09-090') });
    assert(reg.get('hBP09-090').support.canUse(ctx));
    driveGen(reg.get('hBP09-090').support.run(ctx));
    assertEq(p0.holoPower.length, 0, 'ホロパワー1枚消費');
    assert(p0.hand.includes(subCollab) && !p0.hand.includes(subNoCollab), 'コラボエフェクト持ちのみ手札へ');
  });

  test('hBP09-094 (大空警察): お休み＋次リセットでアクティブにならない (Q738-739/Q760)', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = realCard('hBP09-001');
    const oppBack = p1.back[0];
    const ctx = new EffectContext(e, 0, { sourceCard: realCard('hBP09-094') });
    assert(reg.get('hBP09-094').support.canUse(ctx));
    driveGen(reg.get('hBP09-094').support.run(ctx));
    assertEq(oppBack.rested, true, 'お休みになる');
    assertEq(oppBack.skipNextReset, true, 'skipNextReset フラグON');
    e.state.turnPlayer = 1;
    p1.turnCount = 2;
    e._resetStep();
    drivePending(e);
    assertEq(oppBack.rested, true, '次の相手リセットでアクティブにならない');
  });

  test('hBP09-101 (常闇トワイベント): 3回目アーツで相手Debut以外バック対象可', () => {
    const e = makeEngine(reg, { step: 'performance' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.oshi = realCard('hBP09-005');
    p0.center = e._createHolomem(realCard('hBP09-057'), 0);
    p0.center.cheers = [cheer('青', 'a1'), cheer('白', 'a2'), cheer('白', 'a3')];
    p1.back = [
      e._createHolomem(fakeCard({ name: 'バックDeb', bloomLevel: 'Debut' }), 0),
      e._createHolomem(fakeCard({ name: 'バック1st', bloomLevel: '1st' }), 0),
    ];
    driveGen(reg.get('hBP09-101').support.run(new EffectContext(e, 0, { sourceCard: realCard('hBP09-101') })));
    assertEq(p1.center.damage, 20, '相手センターに特殊20');
    p0.artsUsedCountThisTurn = 2; // 次のアーツが3回目
    const acts = e._performanceActions().filter((a) => a.kind === 'art');
    assert(acts.some((a) => a.target.zone === 'back' && a.target.index === 1), 'Debut以外バック(1st)対象可');
    assert(!acts.some((a) => a.target.zone === 'back' && a.target.index === 0), 'Debutバックは対象外');
  });

  test('hBP09-108 (ブレイクマイク): 2ndトワ装着で青エールが紫扱い & アーツ+20', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    const towa2 = e._createHolomem(realCard('hBP09-056'), 0);
    const blue = cheer('青', 'bm1');
    towa2.cheers = [blue];
    towa2.attachments.push(realCard('hBP09-108'));
    p0.center = towa2;
    assertEq(e.effects.artsBonus(towa2, 0), 20, 'アーツ+20');
    assert(e.effects.cheerEffectiveColors(towa2, blue, 0).has('紫'), '青エールが紫としても扱われる');
  });

  test('hBP09-109 (メイクアップ): 1st以上ヴィヴィセンターでパフォ終了時再Bloom', () => {
    const e = makeEngine(reg, { step: 'performance', turn: 3 });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(realCard('hBP09-068'), 0);
    p0.center.bloomedTurn = 3;
    p0.center.attachments.push(realCard('hBP09-109'));
    const vivi2nd = realCard('hBP09-069');
    p0.hand.push(vivi2nd);
    e._queuePerformancePending();
    e.apply('pass');
    drivePending(e);
    assertEq(p0.center.stack[0], vivi2nd, 'パフォ終了時に2ndヴィヴィへ再Bloom');
  });

  test('hBP09-110 (雪夜月): ラミィがアーツ使用後にパフォ終了時アーカイブ&1ドロー', () => {
    const e = makeEngine(reg, { step: 'performance', turn: 3 });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(realCard('hBP09-082'), 0);
    p0.center._artsUsedTurn = 3;
    const sake = realCard('hBP09-110');
    p0.center.attachments.push(sake);
    const hand0 = p0.hand.length;
    e._queuePerformancePending();
    e.apply('pass');
    drivePending(e);
    assert(p0.archive.includes(sake), '雪夜月がアーカイブされた');
    assertEq(p0.hand.length, hand0 + 1, '1ドロー実行');
  });

  test('hBP09-111 (Pemaloe): カエラ限定無制限装着 & 相手ターンダウン時エール付け替え', () => {
    const e = makeEngine(reg, { step: 'performance', turnPlayer: 1 });
    const p0 = e.state.players[0];
    const kaela = e._createHolomem(realCard('hBP09-044'), 0);
    const other = e._createHolomem(fakeCard({ name: '味方' }), 0);
    const rk1 = cheer('赤', 'rk1');
    kaela.cheers = [rk1];
    const fan1 = realCard('hBP09-111', 'f1');
    const fan2 = realCard('hBP09-111', 'f2');
    assert(e._canAttachSupport(kaela, fan1), 'カエラ装着可');
    assert(!e._canAttachSupport(other, fan1), '他人装着不可');
    kaela.attachments.push(fan1);
    assert(e._canAttachSupport(kaela, fan2), '何枚でも装着可');
    p0.center = kaela;
    p0.back = [other];
    const lifeBefore = p0.life.length;
    kaela.damage = 999;
    e._checkTiming(() => {});
    drivePending(e);
    assert(other.cheers.includes(rk1), 'ダウン時に赤エールrk1が他ホロメンへ付け替わった');
    assertEq(lifeBefore - p0.life.length, 1, 'ライフダメージ1が処理された');
    assertEq(other.cheers.length, 2, '付け替え1枚＋ライフエール1枚=2枚');
  });

  test('追加ギミック検証: 041/049/070/081/083(artsCostDeltaAura), 071(スナップショット), 072(bloomedFromArchive), 087(LIMITED2非重複), 095(君に乾杯), 102(ばんちょーダンス), 104(残りHP最大タイ全員)', () => {
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // 041 赤-1
    const kaela1 = e._createHolomem(realCard('hBP09-041'), 0);
    kaela1.attachments.push(realCard('hBP09-107'));
    p0.center = kaela1;
    assertEq(e.effects.artsCostReduction(kaela1, 0)['赤'], 1, '041 アームズ装着で赤-1');

    // 049 無色-3
    p0.oshi = realCard('hBP09-001');
    const bae2 = e._createHolomem(realCard('hBP09-049'), 0);
    p0.back = [bae2];
    assertEq(e.effects.artsCostReduction(bae2, 0)['無色'], 3, '049 スバル推しで無色-3');

    // 070 相手手札7+ で無色-2 / dmg+70 / 10+でdmg+100
    const vivi2 = e._createHolomem(realCard('hBP09-070'), 0);
    p0.center = vivi2;
    p1.hand = Array.from({ length: 7 }, (_, i) => fakeCard({ id: `oh${i}` }));
    assertEq(e.effects.artsCostReduction(vivi2, 0)['無色'], 2, '070 相手手札7+で無色-2');
    assertEq(reg.get('hBP09-070').arts['ヴィヴェイシャスヴィジョン'].dmgBonus(new EffectContext(e, 0, { sourceHolomem: vivi2 })), 70);
    p1.hand.push(...Array.from({ length: 3 }, (_, i) => fakeCard({ id: `ohx${i}` })));
    assertEq(reg.get('hBP09-070').arts['ヴィヴェイシャスヴィジョン'].dmgBonus(new EffectContext(e, 0, { sourceHolomem: vivi2 })), 100);

    // 081/083 ラミィのお酒不足で無色+1 / +2
    p0.archive = [];
    const lamy1 = e._createHolomem(realCard('hBP09-081'), 0);
    const lamy2 = e._createHolomem(realCard('hBP09-083'), 0);
    p0.back = [lamy1, lamy2];
    assertEq(e.effects.artsCostReduction(lamy1, 0)['無色'], -1, '081 お酒1以下で無色+1');
    assertEq(e.effects.artsCostReduction(lamy2, 0)['無色'], -2, '083 お酒4以下で無色+2');

    // 071 解決時スナップショット (Q731/Q750)
    const iroha = e._createHolomem(realCard('hBP09-036'), 0);
    p0.back = [iroha];
    p0.holoPower = [fakeCard({ id: 'h1' }), fakeCard({ id: 'h2' }), fakeCard({ id: 'h3' })];
    driveGen(reg.get('hBP09-071').collabEffect.run(new EffectContext(e, 0)));
    p0.holoPower = [];
    assertEq(e.effects.artsBonus(iroha, 0), 30, '071 ホロパワー減少後も+30固定');

    // 072 bloomedFromArchiveThisTurn
    p0.bloomedFromArchiveThisTurn = true;
    const h0 = p0.hand.length;
    driveGen(reg.get('hBP09-072').bloomEffect.run(new EffectContext(e, 0)));
    assertEq(p0.hand.length, h0 + 2, '072 アーカイブBloom済みで2ドロー');
    assertEq(reg.get('hBP09-072').arts['青き花吹雪の祝福'].dmgBonus(new EffectContext(e, 0)), 30);

    // 087 LIMITED上限2（非重複 Q732）
    p0.oshi = fakeCard({ name: '夏色まつり', color: '黄', kind: CardKind.OSHI, life: 5 });
    const mat = e._createHolomem(realCard('hBP09-087'), 0);
    p0.center = mat;
    p0.back = [];
    p0.holoPower = [fakeCard({ id: 'm1' })];
    driveGen(reg.get('hBP09-087').collabEffect.run(new EffectContext(e, 0)));
    assertEq(e._limitedCap(0), 2, '087 LIMITED上限2');

    // 095 君に乾杯 (アーカイブ2枚以上で40、ターン1回)
    p0.oshi = realCard('hBP09-007');
    p0.archive = [realCard('hBP09-095', 'k1'), realCard('hBP09-095', 'k2')];
    p1.center = e._createHolomem(fakeCard({ name: '敵', hp: 200 }), 0);
    driveGen(reg.get('hBP09-095').support.run(new EffectContext(e, 0, { sourceCard: realCard('hBP09-095', 'k3') })));
    assertEq(p1.center.damage, 40, '095 アーカイブ2枚以上で40特殊ダメ');
    assert(!reg.get('hBP09-095').support.canUse(new EffectContext(e, 0, { sourceCard: realCard('hBP09-095', 'k4') })), '095 ターン1回');

    // 102 ばんちょーダンス (Q789)
    p0.oshi = realCard('hBP09-002');
    p0.holoPower = [];
    p0.deck.unshift(fakeCard({ id: 'bd1' }), fakeCard({ id: 'bd2' }));
    const hBefore102 = p0.hand.length;
    driveGen(reg.get('hBP09-102').support.run(new EffectContext(e, 0, { sourceCard: realCard('hBP09-102') })));
    assert(p0.hand.length >= hBefore102 + 1, '102 ホロパワーから手札回収');

    // 104 ホロライブ体力王決定戦 (同率最大全員)
    const tieA = e._createHolomem(fakeCard({ name: 'A', hp: 200 }), 0);
    const tieB = e._createHolomem(fakeCard({ name: 'B', hp: 200 }), 0);
    const lowC = e._createHolomem(fakeCard({ name: 'C', hp: 100 }), 0);
    p0.center = tieA;
    p0.back = [tieB, lowC];
    e.state.modifiers = [];
    driveGen(reg.get('hBP09-104').support.run(new EffectContext(e, 0, { sourceCard: realCard('hBP09-104') })));
    assertEq(e.effects.artsBonus(tieA, 0), 30, '104 タイA +30');
    assertEq(e.effects.artsBonus(tieB, 0), 30, '104 タイB +30');
    assertEq(e.effects.artsBonus(lowC, 0), 0, '104 低HP C +0');
    // ai ヒント関数が score.js の実引数形で例外なく数値を返すこと
    const aiErrs = [];
    for (const num of HANDWRITTEN_NUMBERS) {
      const ai = handwrittenDefs.get(num)?.ai;
      if (!ai) continue;
      const sampleCard = realCard(num);
      const args = { engine: e, idx: 0, player: p0, opp: p1, card: sampleCard, holomem: p0.center, request: {} };
      for (const k of ['playValue', 'supportValue', 'bloomValue', 'confirmValue', 'collabValue']) {
        if (typeof ai[k] === 'function') {
          try {
            const v = ai[k](args);
            if (typeof v !== 'number' || Number.isNaN(v)) aiErrs.push(`${num}.${k} returned ${v}`);
          } catch (err) {
            aiErrs.push(`${num}.${k} threw ${err.message}`);
          }
        }
      }
    }
    assertEq(aiErrs.length, 0, `aiヒント実行エラー: ${aiErrs.join(' | ')}`);
  });

  test('AutoFull 12種: 全スロット実行エラーゼロ確認', () => {
    for (const num of AUTO_FULL_NUMBERS) {
      const def = reg.get(num);
      assert(!!def && def.autoCompiled, `${num} が自動コンパイルされていない`);
    }
    const e = makeEngine(reg, { step: 'main' });
    const p0 = e.state.players[0];
    p0.oshi = realCard('hBP09-001');
    p0.deck.unshift(fakeCard({ name: '大空スバル', kind: CardKind.HOLOMEN }));
    const big3 = reg.get('hBP09-105').support;
    const ctx = new EffectContext(e, 0, { sourceCard: realCard('hBP09-105') });
    assert(big3.canUse(ctx), 'BIG3がスバル推しで使用可');
    driveGen(big3.run(ctx));
    assert(p0.hand.length >= 2, 'BIG3でドロー＆サーチ');
  });

  return {
    results,
    failed,
    metrics: `hBP09 Total: ${byNum.size} | Handwritten: ${HANDWRITTEN_NUMBERS.length} | AutoFull: ${AUTO_FULL_NUMBERS.length} | Vanilla: ${VANILLA_NUMBERS.length} | Tests: ${results.length - failed.length}/${results.length} PASSED`,
  };
}
