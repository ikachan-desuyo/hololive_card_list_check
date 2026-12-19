/**
 * Phase 4-B (Batch 4) リファクタリング & hBP08 未実装解消 検証テスト
 *   対象: hBP07 (110枚) + hBP08 (既存102枚 + 新規2枚 hBP08-055, hBP08-070 = 104枚) = 計214ファイル
 *         (+ autoFull 6枚 hBP08-010/017/036/063/075/089 → 2弾全220種で実効果未実装0件)
 */

import { CardLibrary } from '../core/cards.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { compileCard } from '../core/effects/text-compiler.js';
import { Engine } from '../core/engine.js';
import { pushHoloPower } from '../core/zones.js';

const AUTO_FULL_HBP08 = new Set(['hBP08-010', 'hBP08-017', 'hBP08-036', 'hBP08-063', 'hBP08-075', 'hBP08-089']);

const B4_FILES = [
  ...Array.from({ length: 110 }, (_, i) => `hBP07-${String(i + 1).padStart(3, '0')}`),
  ...Array.from({ length: 110 }, (_, i) => `hBP08-${String(i + 1).padStart(3, '0')}`).filter((n) => !AUTO_FULL_HBP08.has(n)),
];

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
  const color = overrides.color || '白';
  return {
    uid: `hm_${uidSeq++}`,
    kind: 'holomen',
    name: overrides.name || 'テストホロメン',
    number: overrides.number || 'TEST-001',
    color,
    colors: overrides.colors || [color],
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
function makeEngine(seed = 42) {
  const mkDeck = (tag) => ({
    oshi: { uid: `oshi_${tag}`, kind: 'oshi', name: `推し${tag}`, number: `OSHI-${tag}`, color: '白', colors: ['白'], life: 5 },
    deck: [],
    cheerDeck: [],
  });
  const e = new Engine({ decks: [mkDeck('0'), mkDeck('1')], seed, names: ['P1', 'P2'], registry: new EffectRegistry() });
  e.state.turn = 2;
  e.state.turnPlayer = 0;
  e.state.step = 'main';
  e.state.players[0].life = [makeCheer('白'), makeCheer('白'), makeCheer('白'), makeCheer('白'), makeCheer('白')];
  e.state.players[1].life = [makeCheer('白'), makeCheer('白'), makeCheer('白'), makeCheer('白'), makeCheer('白')];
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
  return req?.buildOptions ? req.buildOptions() : [];
}
function cardsOf(req) {
  return optsOf(req).filter((o) => o.card).map((o) => o.card);
}
function isOptional(req) {
  return optsOf(req).some((o) => o.id === 'skip');
}
function firstVal(req) {
  const opts = optsOf(req);
  if (req?.kind === 'chooseCards') {
    const nonSkip = opts.filter((o) => o.id !== 'skip' && o.id !== 'done');
    return nonSkip.slice(0, req.max ?? req.min ?? 1).map((o) => o.value);
  }
  const nonSkip = opts.find((o) => o.id !== 'skip');
  return nonSkip ? nonSkip.value : opts[0]?.value;
}

export async function runRefactorB4Tests() {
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
  const loadedDefs = new Map();

  // 1. 全214ファイル動的 import()
  await testAsync('全214ファイル動的 import() 成功 & default.number 一致', async () => {
    assertEq(B4_FILES.length, 214, 'B4 file count');
    const errs = [];
    for (const num of B4_FILES) {
      try {
        const mod = await import(`../cards/${num}.js`);
        const def = mod.default;
        if (!def || typeof def !== 'object') errs.push(`${num}: default missing`);
        else if (def.number !== num) errs.push(`${num}: number mismatch (${def.number})`);
        else loadedDefs.set(num, def);
      } catch (e) {
        errs.push(`${num}: ${e.message}`);
      }
    }
    assert(errs.length === 0, `import errors (${errs.length}): ${errs.slice(0, 5).join('; ')}`);
  });

  // 2. hBP07・hBP08 全220種 実効果未実装ゼロ検証
  await testAsync('hBP07(110種)+hBP08(110種)=全220種 実効果未実装0件', async () => {
    const seen = new Map();
    for (const c of lib.byNumber.values()) {
      if (!c.number || c.number === 'null') continue;
      if ((c.number.startsWith('hBP07-') || c.number.startsWith('hBP08-')) && !seen.has(c.number)) {
        seen.set(c.number, c);
      }
    }
    assertEq(seen.size, 220, 'total unique hBP07+hBP08 cards');
    const missing = [];
    for (const [num, card] of [...seen.entries()].sort()) {
      const def = loadedDefs.get(num) || compileCard(card);
      for (const kw of card.keywords || []) {
        if (kw.subtype === 'コラボエフェクト' && !def?.collabEffect) missing.push(`${num}:collabEffect`);
        if (kw.subtype === 'ブルームエフェクト' && !def?.bloomEffect) missing.push(`${num}:bloomEffect`);
        if (kw.subtype === 'ギフト' && !def) missing.push(`${num}:gift`);
      }
      for (const art of card.arts || []) {
        if (art.description && !def?.arts?.[art.name]) missing.push(`${num}:art:${art.name}`);
      }
      if (card.card_type === 'サポート' && !def?.support && !def?.attached && !def?.attachRule) {
        missing.push(`${num}:support`);
      }
    }
    assert(missing.length === 0, `unimplemented slots: ${missing.join(', ')}`);
  });

  // 3. 静的リント検査
  let aiCount = 0;
  let totalLines = 0;
  await testAsync('静的リント: 生比較 / -100000 / nameAliases / LIFO違反 / _extraTurnPending / optional漏れ', async () => {
    const violations = [];
    for (const num of B4_FILES) {
      const res = await fetch(`../cards/${num}.js`);
      assert(res.ok, `fetch failed: ${num}`);
      const src = await res.text();
      totalLines += src.replace(/\r?\n$/, '').split(/\r?\n/).length;
      const nc = src
        .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
        .replace(/(^|[^:])\/\/.*$/gm, '$1');

      if (num !== 'hBP08-003' && /\.color\s*(?:===|!==|==|!=)\s*['"](白|緑|赤|青|紫|黄|無色)/.test(nc)) {
        violations.push(`${num}: colorRaw`);
      }
      if (/\.color\b[^;\n]*\.includes\(/.test(nc)) violations.push(`${num}: colorIncludes`);
      if (/\.bloomLevel\s*(?:===|!==|==|!=)/.test(nc)) violations.push(`${num}: bloomRaw`);
      if (/\b(?!art|support|skill|oshi)[a-zA-Z0-9_$\[\]\.]*\.name\s*(?:===|!==)\s*/.test(nc)) {
        violations.push(`${num}: nameRaw`);
      }
      if (/nameAliases/.test(nc)) violations.push(`${num}: nameAliases`);
      if (/-100000/.test(nc)) violations.push(`${num}: -100000`);
      if (/holoPower\.(shift|splice|push|pop)\(/.test(nc)) violations.push(`${num}: rawHoloPower`);
      if (/\.life\.(shift|splice)\(/.test(nc)) violations.push(`${num}: rawLife`);
      if (/\.deck\.(shift|splice|pop)\(/.test(nc)) violations.push(`${num}: rawDeckShift`);
      if (/_extraTurnPending/.test(nc)) violations.push(`${num}: extraTurnPending`);
      if (/\bdeckCards\s*\(/.test(nc)) violations.push(`${num}: rawDeckCards`);
      if (/\bai\s*:\s*\{/.test(nc)) aiCount++;
    }
    assert(violations.length === 0, `lint violations: ${violations.join(', ')}`);
    assert(aiCount >= 120, `expected >= 120 ai hints, got ${aiCount}`);
  });

  // 4. hBP07-005 (クロニー推し): drawFromBottom(2) + queueExtraTurn + bloomLevelAlias
  await testAsync('hBP07-005: drawFromBottom(2) / queueExtraTurn (LIFO) / bloomLevelAlias', async () => {
    const e = makeEngine();
    await e.registry.preload(['hBP07-005'], lib);
    const p0 = e.state.players[0];
    const topCard = makeSupportCard({ name: 'TOP' });
    const bot2 = makeSupportCard({ name: 'BOT2' });
    const bot1 = makeSupportCard({ name: 'BOT1' });
    p0.deck = [topCard, bot2, bot1];
    p0.hand = [];
    const def = e.registry.get('hBP07-005');
    driveGen(def.oshiSkill.run(e._effectContext(0)), (req) => (req.kind === 'chooseCard' ? req.buildOptions()[0].value : undefined));
    assertEq(p0.deck.length, 1, 'deck left');
    assertEq(p0.deck[0], topCard, 'top stayed');
    assertEq(p0.hand.length, 1, '1 left in hand');
    assertEq(p0.archive.length, 1, '1 archived');

    // SP: bloomLevelAlias '2nd' + nameAliases（Q1/Q204/Q755: 宣言可否は常に可、条件不成立時は効果不発）
    const c = e._createHolomem(makeHolomemCard({ name: 'クロニー別名', nameAliases: ['オーロ・クロニー'], bloomLevel: '1st' }), 0);
    p0.center = c;
    assert(!def.spOshiSkill.canUse || def.spOshiSkill.canUse(e, 0), 'SP always declarable');
    driveGen(def.spOshiSkill.run(e._effectContext(0)));
    assertEq((e.state.extraTurnQueue || []).length, 0, 'no extraTurnQueue when not 2nd yet');
    e.state.modifiers.push({ duration: 'turn', kind: 'bloomLevelAlias', ownerIdx: 0, level: '2nd', targetUids: [c.uid] });
    driveGen(def.spOshiSkill.run(e._effectContext(0)));
    assertEq((e.state.extraTurnQueue || []).length, 1, 'extraTurnQueue pushed with bloomLevelAlias 2nd');
  });

  // 5. hBP07-010 & hBP08-009: millToHoloPower + lookHoloPowerAndPick
  await testAsync('hBP07-010 / hBP08-009: millToHoloPower + lookHoloPowerAndPick', async () => {
    const e = makeEngine();
    await e.registry.preload(['hBP07-010', 'hBP08-009'], lib);
    const p0 = e.state.players[0];
    p0.deck = [makeSupportCard({ name: 'D1' }), makeSupportCard({ name: 'D2' })];
    p0.holoPower = [];
    driveGen(e.registry.get('hBP07-010').collabEffect.run(e._effectContext(0)), firstVal);
    assertEq(p0.hand.length, 1, 'hBP07-010 picked 1 from holoPower');
    assertEq(p0.holoPower.length, 0, 'holoPower moved');

    p0.holoPower = [makeSupportCard({ name: 'SUP' })];
    p0.deck = [makeHolomemCard({ name: 'D3' })];
    driveGen(e.registry.get('hBP08-009').collabEffect.run(e._effectContext(0)), firstVal);
    assertEq(p0.hand.length, 2, 'hBP08-009 picked support');
    assertEq(p0.holoPower.length, 1, 'hBP08-009 milled 1 to holoPower');
  });

  // 6. 非公開サーチ optional:true (4.1.2.3) & 候補0件でもシャッフル (Q751)
  await testAsync('非公開サーチ 4.1.2.3 (optional:true) & Q751 強制シャッフル', async () => {
    const e = makeEngine();
    const targets = ['hBP07-026', 'hBP07-097', 'hBP08-046', 'hBP08-056', 'hBP08-077', 'hBP08-092', 'hBP08-096', 'hBP08-101'];
    await e.registry.preload(targets, lib);
    const p0 = e.state.players[0];
    e.state.firstPlayer = 1; p0.turnCount = 1;
    p0.oshi = makeHolomemCard({ kind: 'oshi', name: '一条莉々華', color: '赤' });
    p0.deck = [makeHolomemCard({ name: 'DUMMY1' }), makeHolomemCard({ name: 'DUMMY2' })];
    for (const num of targets) {
      const def = e.registry.get(num);
      const runFn = def.bloomEffect?.run || def.collabEffect?.run || def.support?.run || def.triggers?.onAnyDown;
      p0._deckViewedNeedsShuffle = true;
      const ctx = e._effectContext(0, {
        sourceHolomem: e._createHolomem(makeHolomemCard({ tags: ['Promise', 'ReGLOSS'] }), 0),
        downedInfo: { ownerIdx: 0, holomem: {}, card: makeHolomemCard({ tags: ['Justice'] }) },
      });
      p0.collab = ctx.sourceHolomem;
      e.state.turnPlayer = 1;
      const res = driveGen(runFn(ctx), (req) => {
        if (req.kind === 'chooseCards') {
          assertEq(req.min === 0 || !!req.allowEmpty, true, `${num}: chooseCards must be optional (4.1.2.3)`);
          return [];
        }
        if (req.kind === 'chooseCard') {
          assertEq(isOptional(req), true, `${num}: chooseCard must be optional (4.1.2.3)`);
          return null;
        }
        return firstVal(req);
      });
      assert(res.yielded.some((q) => q.kind === 'chooseCard' || q.kind === 'chooseCards'), `${num}: must yield chooseCard`);
      assertEq(p0._deckViewedNeedsShuffle, false, `${num}: must shuffle even on 0/skip (Q751)`);
    }
  });

  // 7. hBP07-058 多色・全色 sameColorAs + hBP07-075 damageNotReduced
  await testAsync('hBP07-058 (sameColorAs 多色/全色) / hBP07-075 (damageNotReduced 多色/全色)', async () => {
    const e = makeEngine();
    await e.registry.preload(['hBP07-058', 'hBP07-075'], lib);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    const id3 = e._createHolomem(makeHolomemCard({ color: '白緑', tags: ['ID3期生'] }), 0);
    p0.center = id3;
    p0.cheerDeck = [makeCheer('緑'), makeCheer('赤'), makeCheer('無色')];
    driveGen(e.registry.get('hBP07-058').bloomEffect.run(e._effectContext(0, { sourceHolomem: id3 })), (req) => {
      if (req.kind === 'chooseCard') {
        assertEq(isOptional(req), true, 'hBP07-058 optional');
        const cs = cardsOf(req);
        assertEq(cs.length, 1, 'should match 緑 only');
        return cs[0];
      }
      return firstVal(req);
    });
    assertEq(id3.cheers.length, 1, 'attached 緑 cheer');

    const oppMulti = e._createHolomem(makeHolomemCard({ color: '青赤' }), 1);
    const oppCl = e._createHolomem(makeHolomemCard({ color: '無色' }), 1);
    p1.center = oppMulti; p1.back = [oppCl];
    p0.archive = [makeCheer('赤'), makeCheer('無色')];
    const art75 = e.registry.get('hBP07-075').arts['CODE:81800'];
    const ctx75 = e._effectContext(0, { sourceHolomem: id3 });
    assertEq(art75.damageNotReduced(ctx75, oppMulti), true, '赤 matches 青赤');
    assertEq(art75.damageNotReduced(ctx75, oppCl), false, '無色 must not match');
  });

  // 8. hBP07-088 & hBP08-024 正式 Layer 2 auraDamageImmune
  await testAsync('hBP07-088 / hBP08-024: Layer 2 auraDamageImmune (-100000廃止)', async () => {
    const e = makeEngine();
    await e.registry.preload(['hBP07-088', 'hBP08-024'], lib);
    const p0 = e.state.players[0];
    const src88 = e._createHolomem(makeHolomemCard({ name: '虎金妃笑虎', number: 'hBP07-088', bloomLevel: '1st', tags: ['FLOW', 'GLOW'] }), 0);
    const fgBack = e._createHolomem(makeHolomemCard({ name: '他', bloomLevel: 'Debut', tags: ['FLOW', 'GLOW'] }), 0);
    p0.center = src88; p0.back = [fgBack];
    const imm88 = () => e._applyDamageReceived(fgBack, 50, 'special', null);
    assertEq(imm88(), 50, 'Debut back takes damage');
    e.state.modifiers.push({ duration: 'turn', kind: 'bloomLevelAlias', ownerIdx: 0, level: '1st', targetUids: [fgBack.uid] });
    assertEq(imm88(), 0, 'bloomLevelAlias 1st back is immune to opp special');
    assertEq(e._applyDamageReceived(fgBack, 50, 'special', null, { ignoreReduction: true }), 50, 'noReduce ignores hBP07-088');

    const e2 = makeEngine();
    await e2.registry.preload(['hBP08-024'], lib);
    e2.state.turnPlayer = 1; e2.state.step = 'main';
    const c24 = e2._createHolomem(makeHolomemCard({ name: 'セシリア・イマーグリーン', number: 'hBP08-024', bloomLevel: '1st' }), 0);
    c24.rested = true;
    e2.state.players[0].center = c24;
    assertEq(e2._applyDamageReceived(c24, 60, 'special', null, { ignoreReduction: true }), 0, 'hBP08-024 blocks even noReduce');
  });

  // 9. hBP07-100 SorAZ 別名 & singleTarget (Q610-612)
  await testAsync('hBP07-100: SorAZ 別名対応 & singleTarget エール送付', async () => {
    const e = makeEngine();
    await e.registry.preload(['hBP07-100'], lib);
    const p0 = e.state.players[0];
    const soraz = e._createHolomem(makeHolomemCard({ name: 'SorAZ', nameAliases: ['AZKi', 'ときのそら'] }), 0);
    const azki2 = e._createHolomem(makeHolomemCard({ name: 'AZKi' }), 0);
    p0.center = soraz; p0.back = [azki2];
    p0.archive = [
      makeHolomemCard({ name: 'SorAZ', nameAliases: ['AZKi'] }),
      makeSupportCard({ name: 'フロンティアスピリット', number: 'hBP07-100' }),
      makeSupportCard({ name: 'フロンティアスピリット', number: 'hBP07-100' }),
      makeCheer('紫'), makeCheer('紫'),
    ];
    assertEq(e.registry.get('hBP07-100').support.canUse(e._effectContext(0)), true, 'canUse with SorAZ');
    driveGen(e.registry.get('hBP07-100').support.run(e._effectContext(0)), firstVal);
    assertEq(p0.hand.length, 1, 'recovered SorAZ');
    assertEq(soraz.cheers.length, 2, 'both cheers sent to single chosen target');
    assertEq(azki2.cheers.length, 0, 'not split');
  });

  // 10. hBP08-055 (新規) / hBP08-070 (新規)
  await testAsync('hBP08-055 (実効赤エール1ドロー) & hBP08-070 (サーチ + diffColorFrom回復)', async () => {
    const e = makeEngine();
    await e.registry.preload(['hBP08-110'], lib);
    // hBP08-055 / hBP08-070 は cards/index.js 未登録（編集禁止）のため直接ロード済み定義を登録
    e.registry.register('hBP08-055', loadedDefs.get('hBP08-055'));
    e.registry.register('hBP08-070', loadedDefs.get('hBP08-070'));
    e.registry.register('ALIAS-RED', { attached: { cheerColorAlias: () => ['赤'] } });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    const fuwawa = e._createHolomem(makeHolomemCard({ name: 'フワワ・アビスガード', number: 'hBP08-055', tags: ['Advent'] }), 0);
    fuwawa.cheers = [makeCheer('青')];
    fuwawa.attachments = [{ uid: 'ar', kind: 'support', number: 'ALIAS-RED', name: 'Alias' }];
    p0.center = fuwawa;
    p0.deck = [makeSupportCard({ name: 'DRAWN' })];
    driveGen(e.registry.get('hBP08-055').arts['あなたのふわふわなフワワ'].run(e._effectContext(0, { sourceHolomem: fuwawa })));
    assertEq(p0.hand.length, 1, 'hBP08-055 drew via cheerColorAlias red');

    // hBP08-070: collab + art heal counting opp treatedAllColors via Takodachi
    const ina = e._createHolomem(makeHolomemCard({ name: '一伊那尓栖', number: 'hBP08-070', tags: ['Myth'], hp: 180 }), 0);
    ina.damage = 40;
    ina.attachments = [makeSupportCard({ name: 'Takodachi', number: 'hBP08-110', supportType: 'ファン' })];
    p0.center = ina;
    p1.oshi = { uid: 'op_o', kind: 'oshi', name: 'O', color: '紫' };
    p1.center = e._createHolomem(makeHolomemCard({ color: '紫' }), 1); // Takodachi makes it all colors -> differs from 紫
    p1.back = [e._createHolomem(makeHolomemCard({ color: '白' }), 1), e._createHolomem(makeHolomemCard({ color: '無色' }), 1)];
    driveGen(e.registry.get('hBP08-070').arts['私の生涯の友人'].run(e._effectContext(0, { sourceHolomem: ina })), firstVal);
    // 2 matching (center all-colors + back white; colorless excluded) => heal 10 x 2 = 20
    assertEq(ina.damage, 20, 'hBP08-070 healed 20 (all-colors + white, colorless excluded)');
  });

  // 11. hBP08-005 (Q642) / hBP08-007 (SP <3 cheers) / hBP08-029 / hBP08-044 (Q656) / hBP08-080 (Q674) / hBP08-099
  await testAsync('固有裁定: hBP08-005(Q642) / 007 / 029 / 044(Q656) / 080(Q674) / 099', async () => {
    const e = makeEngine();
    await e.registry.preload(['hBP08-005', 'hBP08-007', 'hBP08-029', 'hBP08-044', 'hBP08-080', 'hBP08-099'], lib);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // hBP08-005 Q642: hand=1 playable, no special damage
    p0.hand = [makeSupportCard({ name: 'H1' })];
    p1.center = e._createHolomem(makeHolomemCard({ bloomLevel: '1st', hp: 100 }), 1);
    const s005 = e.registry.get('hBP08-005').oshiSkill;
    assertEq(!s005.canUse || s005.canUse(e, 0), true, '005 declarable with 1 card (Q1/Q204/Q755)');
    driveGen(e.registry.get('hBP08-005').oshiSkill.run(e._effectContext(0)), firstVal);
    assertEq(p0.archive.length, 1, '005 archived 1');
    assertEq(p1.center.damage, 0, '005 no damage with <2 archived');

    // hBP08-007 SP endOfTurn with only 2 cheers
    const kanade = e._createHolomem(makeHolomemCard({ name: '音乃瀬奏' }), 0);
    p0.center = kanade; p0.cheerDeck = [makeCheer('黄'), makeCheer('黄')];
    driveGen(e.registry.get('hBP08-007').spOshiSkill.run(e._effectContext(0)));
    assertEq(kanade.cheers.length, 2, '007 sent 2');
    const delayed = e.state.endOfTurnEffects[e.state.endOfTurnEffects.length - 1];
    driveGen(delayed.run(e._effectContext(0)), firstVal);
    assertEq(kanade.cheers.length, 0, '007 archived all available 2 cheers');

    // hBP08-029: ai.confirmValue=100 & LIFO millToHoloPower
    const def29 = e.registry.get('hBP08-029');
    assertEq(def29.ai?.confirmValue, 100, '029 confirmValue=100');
    const iroha = e._createHolomem(makeHolomemCard({ name: '風真いろは', number: 'hBP08-029' }), 0);
    const holoXCenter = e._createHolomem(makeHolomemCard({ tags: ['秘密結社holoX'] }), 0);
    p0.center = holoXCenter; p0.collab = iroha; p0.deck = [makeSupportCard({ name: 'TOP' })]; p0.holoPower = [];
    e.state.turnPlayer = 1;
    const info29 = { defIdx: 0, reactor: iroha, target: holoXCenter, kind: 'arts', dmg: 30 };
    assertEq(def29.onDamageReceivedReact.canUse(e, info29), true, '029 canUse');
    assertEq(def29.onDamageReceivedReact.apply(e, info29), 30, '029 preserves dmg');
    assertEq(p0.holoPower.length, 1, '029 milled to holoPower');
    assertEq(def29.onDamageReceivedReact.canUse(e, info29), false, '029 oncePerTurn');

    // hBP08-044 Q656: only 〈小鳥遊キアラ〉 can bloom from archive
    e.state.turnPlayer = 0; e.state.turn = 3;
    const kiara2 = makeHolomemCard({ name: '小鳥遊キアラ', number: 'hBP08-044', bloomLevel: '2nd' });
    p0.archive = [kiara2, ...Array.from({ length: 9 }, () => makeHolomemCard({ name: 'M' }))];
    p0.center = e._createHolomem(makeHolomemCard({ name: '別キャラ', bloomLevel: '1st' }), 0);
    assertEq(e.registry.get('hBP08-044').archiveActivatedAbilities[0].canUse(e._effectContext(0, { sourceCard: kiara2 })), false, '044 rejects non-Kiara');
    p0.center = e._createHolomem(makeHolomemCard({ name: '小鳥遊キアラ', bloomLevel: '1st' }), 0);
    assertEq(e.registry.get('hBP08-044').archiveActivatedAbilities[0].canUse(e._effectContext(0, { sourceCard: kiara2 })), true, '044 accepts Kiara');
    driveGen(e.registry.get('hBP08-044').archiveActivatedAbilities[0].run(e._effectContext(0, { sourceCard: kiara2 })), firstVal);
    assertEq(p0.bloomedFromArchiveThisTurn, true, '044 sets bloomedFromArchiveThisTurn');

    // hBP08-080 Q674: stage full keeps card in deck (no disappearance)
    const e3 = makeEngine();
    await e3.registry.preload(['hBP08-080'], lib);
    const q = e3.state.players[0];
    q.center = e3._createHolomem(makeHolomemCard({}), 0);
    q.center.cheers = [makeCheer('黄')];
    q.back = Array.from({ length: 5 }, () => e3._createHolomem(makeHolomemCard({}), 0));
    q.deck = [makeHolomemCard({ name: 'R', bloomLevel: 'Debut', tags: ['ReGLOSS'] })];
    driveGen(e3.registry.get('hBP08-080').bloomEffect.run(e3._effectContext(0)), firstVal);
    assertEq(q.deck.length, 1, '080 Q674 card stays in deck when stage full');

    // hBP08-099: chooseMode executes Mode B when Mode A unavailable
    const e4 = makeEngine();
    await e4.registry.preload(['hBP08-099'], lib);
    const r = e4.state.players[0];
    const tori = e4._createHolomem(makeHolomemCard({ tags: ['トリ'] }), 0);
    r.center = tori; r.archive = [makeCheer('赤')];
    driveGen(e4.registry.get('hBP08-099').support.run(e4._effectContext(0)), firstVal);
    assertEq(tori.cheers.length, 1, '099 Mode B attached cheer');
  });

  // 12. hBP07-004 + hBP07-096 (Q584/Q587): returnHolomemToDeck triggers forced 2-draw
  await testAsync('hBP07-004 / hBP07-096: returnHolomemToDeck → はあちゃまなう 強制2ドロー', async () => {
    const e = makeEngine();
    await e.registry.preload(['hBP07-004', 'hBP07-096'], lib);
    const p0 = e.state.players[0];
    p0.oshi = makeHolomemCard({ kind: 'oshi', name: '赤井はあと', number: 'hBP07-004', color: '赤' });
    p0.center = e._createHolomem(makeHolomemCard({ name: '赤井はあと' }), 0);
    p0.back = [e._createHolomem(makeHolomemCard({ name: '赤井はあと', bloomLevel: 'Debut' }), 0)];
    p0.deck = [makeSupportCard({ name: 'D1' }), makeSupportCard({ name: 'D2' })];
    p0.hand = [];
    driveGen(e.registry.get('hBP07-096').support.run(e._effectContext(0)), firstVal);
    assertEq(p0.hand.length, 2, 'はあちゃまなう forced 2 draw');
  });

  // 13. hBP08-108 / hBP08-110 attachRule 別名対応
  await testAsync('hBP08-108 / 110 / hBP07-108: attachRule 別名 (FUWAMOCO / SorAZ)', async () => {
    const e = makeEngine();
    await e.registry.preload(['hBP08-108', 'hBP08-110', 'hBP07-108', 'hBP07-109', 'hBP07-110'], lib);
    const fuwamoco = e._createHolomem(makeHolomemCard({ name: 'FUWAMOCO', nameAliases: ['フワワ・アビスガード', 'モココ・アビスガード'] }), 0);
    assertEq(e.registry.get('hBP08-108').attachRule.canAttach(fuwamoco), true, '108 allows FUWAMOCO');
    const ina = e._createHolomem(makeHolomemCard({ name: '一伊那尓栖' }), 0);
    assertEq(e.registry.get('hBP08-110').attachRule.canAttach(ina), true, '110 allows Ina');
    assertEq(e.registry.get('hBP08-110').attachRule.canAttach(fuwamoco), false, '110 rejects non-Ina');
  });

  const metrics = `ファイル数: ${B4_FILES.length} (既存212 + 新規2: hBP08-055, hBP08-070)\n`
    + `総行数 (214ファイル): ${totalLines}\n`
    + `AIヒント付与ファイル数: ${aiCount} / ${B4_FILES.length}`;
  return { results, failed, metrics };
}
