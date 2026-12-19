/**
 * Phase 4-A(3): hBP10（グローリー・エコー 全102種）網羅・リント・単体動作テスト
 *
 * 注意: cards/index.js は最終統合タスクが一括更新するため、
 * 本テスト内で作成した hBP10-*.js を動的 import して EffectRegistry へ登録する。
 */

import { CardKind, CardLibrary } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { EffectContext } from '../core/effects/context.js';
import { compileCard } from '../core/effects/text-compiler.js';

const AUTO_FULL = new Set([
  'hBP10-015', 'hBP10-024', 'hBP10-034', 'hBP10-041', 'hBP10-043',
  'hBP10-046', 'hBP10-048', 'hBP10-054', 'hBP10-060', 'hBP10-062',
  'hBP10-063', 'hBP10-072', 'hBP10-090', 'hBP10-094',
]);
const VANILLA = new Set(['hBP10-059']);

const ALL_HBP10 = Array.from({ length: 102 }, (_, i) => `hBP10-${String(i + 1).padStart(3, '0')}`);
const HANDWRITTEN = ALL_HBP10.filter((n) => !AUTO_FULL.has(n) && !VANILLA.has(n));

function cloneCard(c, id) {
  return { ...c, id: id || `${c.number}_${Math.random().toString(36).slice(2, 7)}` };
}

function fakeCard(overrides = {}) {
  return {
    id: overrides.id || overrides.number || `F_${Math.random().toString(36).slice(2, 6)}`,
    number: overrides.number || 'F-001',
    name: overrides.name || 'テストホロメン',
    kind: overrides.kind || CardKind.HOLOMEN,
    rawType: overrides.rawType || 'ホロメン',
    color: overrides.color ?? '白',
    hp: overrides.hp ?? 200,
    bloomLevel: overrides.bloomLevel ?? 'Debut',
    batonTouch: overrides.batonTouch || ['無色'],
    tags: overrides.tags || [],
    arts: overrides.arts || [{ name: 'パンチ', dmg: 50, dmgPlus: false, cost: [], tokkou: [], text: '' }],
    keywords: overrides.keywords || [],
    oshiSkills: overrides.oshiSkills || [],
    supportType: overrides.supportType || null,
    limited: !!overrides.limited,
    life: overrides.life ?? null,
    buzz: !!overrides.buzz,
    ...overrides,
  };
}

function makeCheer(color = '黄', id = `CH_${color}_${Math.random().toString(36).slice(2, 7)}`) {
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

function makeDeck(oshiCard, prefix = '', { deck = null, cheerDeck = null, life = null } = {}) {
  const oshi = cloneCard(oshiCard, `${prefix}OSHI`);
  if (life != null) oshi.life = life;
  return {
    oshi,
    deck: deck || Array.from({ length: 30 }, (_, i) => fakeCard({ id: `${prefix}D_${i}`, number: `DM-${i}`, name: `ダミー${i}` })),
    cheerDeck: cheerDeck || Array.from({ length: 20 }, (_, i) => makeCheer(i % 2 === 0 ? '黄' : '青', `${prefix}C_${i}`)),
    errors: [],
  };
}

function makeEngine(reg, { deck0 = null, deck1 = null, oshi0 = null, oshi1 = null, firstPlayer = 0, seed = 42 } = {}) {
  const d0 = deck0 || makeDeck(oshi0 || fakeCard({ number: 'O0', kind: CardKind.OSHI, life: 5 }), 'a_');
  const d1 = deck1 || makeDeck(oshi1 || fakeCard({ number: 'O1', kind: CardKind.OSHI, life: 5 }), 'b_');
  return new Engine({
    decks: [d0, d1],
    seed,
    firstPlayer,
    registry: reg,
    stepPauses: false,
    confirmOptionalEffects: false,
    onChange: () => {},
  });
}

function setupPlaying(e, { turn = 2, turnPlayer = 0, step = 'main', firstPlayer = 0 } = {}) {
  const s = e.state;
  s.phase = 'playing';
  s.firstPlayer = firstPlayer;
  s.turn = turn;
  s.turnPlayer = turnPlayer;
  s.step = step;
  for (let i = 0; i < 2; i++) {
    const p = s.players[i];
    p.turnCount = Math.max(1, turn);
    p.center = e._createHolomem(p.deck.shift(), 0);
    p.back = [e._createHolomem(p.deck.shift(), 0)];
    p.life = p.cheerDeck.splice(0, p.oshi.life || 5);
    p.initialLife = p.life.length;
  }
  return e;
}

function drivePending(e, pickFn = null, max = 40) {
  let g = 0;
  while (e.state.pending && g++ < max) {
    const p = e.state.pending;
    if (p.type === 'main' || p.type === 'performance') break;
    const id = pickFn ? pickFn(p) : null;
    if (!id && p.multiSelect) {
      const ms = p.multiSelect;
      const target = Math.min(ms.max, Math.max(ms.min, ms.max));
      if (ms.selected.length < target) {
        const nextOpt = p.options.find((o) => !o.confirm && o.id !== 'skip' && o.id !== 'done' && !ms.selected.includes(o.id));
        if (nextOpt) { e.apply(nextOpt.id); continue; }
      }
      e.apply('confirm');
      continue;
    }
    e.apply(id || p.options[0].id);
  }
}

function driveGen(gen, pickFn = null) {
  let r = gen.next();
  let guard = 0;
  while (!r.done && guard++ < 80) {
    const req = r.value;
    let val = null;
    if (pickFn) {
      val = pickFn(req);
    } else if (req?.kind === 'confirm') {
      val = true;
    } else if (req?.kind === 'chooseCards' && req?.buildOptions) {
      const opts = req.buildOptions().filter((o) => o.value != null && o.id !== 'skip' && o.id !== 'done');
      val = opts.slice(0, req.max ?? req.min ?? 1).map((o) => o.value);
    } else if (req?.buildOptions) {
      const opts = req.buildOptions();
      const nonSkip = opts.find((o) => o.value != null && o.id !== 'skip' && o.id !== 'done');
      val = (nonSkip || opts[0])?.value ?? null;
    }
    r = gen.next(val);
  }
  return r.value;
}

export async function runHbp10Tests() {
  const results = [];
  const failed = [];
  const test = (name, fn) => {
    try {
      fn();
      results.push({ name, ok: true });
    } catch (err) {
      results.push({ name, ok: false, error: err?.stack || err?.message || String(err) });
      failed.push(name);
    }
  };
  const assert = (cond, msg = 'assertion failed') => { if (!cond) throw new Error(msg); };
  const assertEq = (a, b, msg = '') => {
    if (a !== b) throw new Error(`${msg ? msg + ': ' : ''}expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
  };

  // card_data.json & 全 hBP10-*.js 動的登録
  const raw = await fetch('../../json_file/card_data.json').then((r) => r.json());
  const lib = new CardLibrary(raw);
  const reg = new EffectRegistry();
  const loadedMods = new Map();

  for (const num of HANDWRITTEN) {
    const mod = await import(`../cards/${num}.js`);
    loadedMods.set(num, mod.default);
    reg.register(num, mod.default);
  }
  for (const num of AUTO_FULL) {
    const card = lib.getByNumber(num);
    const comp = compileCard(card);
    if (comp) reg.register(num, comp);
  }

  const cardOf = (num, id) => cloneCard(lib.getByNumber(num), id);
  const rawEntries = Object.values(raw).filter((r) => r?.number?.startsWith('hBP10-'));
  const rawByNum = new Map();
  for (const r of rawEntries) {
    if (!rawByNum.has(r.number)) rawByNum.set(r.number, r);
  }

  // 1. 全102種 網羅・スロット完全一致・未実装/todo 0件
  test('1. hBP10 全102種 登録・スロット網羅・oshiStageSkill・todo 0件', () => {
    assertEq(HANDWRITTEN.length, 87, '手書きファイル数');
    assertEq(AUTO_FULL.size, 14, 'autoFull数');
    assertEq(VANILLA.size, 1, 'バニラ数');
    for (const num of ALL_HBP10) {
      const card = lib.getByNumber(num);
      assert(!!card, `${num} が CardLibrary に存在`);
      if (VANILLA.has(num)) continue;
      const def = reg.get(num);
      assert(!!def, `${num} の効果定義が未登録`);
      assertEq(def.number, num, `${num} def.number 一致`);
      assert(!def.todo, `${num} todo が残存`);
      if (HANDWRITTEN.includes(num)) {
        assert(!!def.ai && typeof def.ai === 'object', `${num} ai ヒントが存在`);
      }

      const r = rawByNum.get(num);
      if (card.kind === 'oshi') {
        for (const sk of r.skills || []) {
          if (sk.type === '推しステージスキル') assert(!!def.oshiStageSkill, `${num} oshiStageSkill 未実装`);
          else if (sk.type === '推しスキル') {
            const isTiming = /時に使える/.test(sk.text || '');
            if (isTiming) assert(!!(def.onDamageDealtOshiSkills || def.onArtsUseOshiSkills || def.onDownOshiSkill), `${num} タイミング推しスキル未実装`);
            else assert(!!def.oshiSkill, `${num} oshiSkill 未実装`);
          } else if (sk.type === 'SP推しスキル') assert(!!def.spOshiSkill, `${num} spOshiSkill 未実装`);
        }
      } else if (card.kind === 'support') {
        if (['ツール', 'マスコット', 'ファン'].includes(card.supportType)) {
          assert(!!def.attached || !!def.support, `${num} attached/support 未実装`);
        } else {
          assert(!!def.support, `${num} support 未実装`);
        }
      } else {
        for (const kw of card.keywords || []) {
          if (kw.subtype === 'ブルームエフェクト') assert(!!def.bloomEffect?.run, `${num} bloomEffect 未実装`);
          if (kw.subtype === 'コラボエフェクト') assert(!!def.collabEffect?.run, `${num} collabEffect 未実装`);
          if (kw.subtype === 'ギフト') {
            const hasGiftHook = !!(
              def.onDamageReceivedReplace || def.auraDamageDelta || def.auraDamageImmune || def.auraHpPlus
              || def.noReduce || def.downLifeDelta || def.oppArtsTargetRestrict || def.oppArtsCostDelta
              || def.specialBloom || def.artTargetExtraTargets || def.cheerCountMultiplier
              || def.activatedAbilities || def.triggers
            );
            assert(hasGiftHook, `${num} ギフト未実装`);
          }
        }
        for (const art of card.arts || []) {
          if (art.text && art.text.trim()) {
            const a = def.arts?.[art.name];
            assert(!!a && (a.run || a.dmgBonus || a.onDownDealt || a.onDamageDealt), `${num} アーツ「${art.name}」未実装`);
          }
        }
      }
    }
  });

  // 2. 静的リント & 生比較ゼロ検査（全87手書きファイル）
  const lintErrors = [];
  for (const num of HANDWRITTEN) {
    const src = await fetch(`../cards/${num}.js`).then((r) => r.text());
    const codeLines = src.split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*'));
    const code = codeLines.join('\n');
    if (/\.color\s*===\s*['"](白|緑|赤|青|紫|黄)['"]/.test(code)) lintErrors.push(`${num}: .color ===`);
    if (/\.bloomLevel\s*===/.test(code)) lintErrors.push(`${num}: .bloomLevel ===`);
    if (/\.name\s*===\s*['"][^'"]+['"]/.test(code) && !/skill\?\.name === '幸運兎'/.test(code)) lintErrors.push(`${num}: .name ===`);
    if (/\.holoPower\.(shift|splice\(0)/.test(code)) lintErrors.push(`${num}: holoPower FIFO`);
    if (/\.life\.(shift|splice\(0)/.test(code)) lintErrors.push(`${num}: life FIFO`);
    if (/-100000/.test(code)) lintErrors.push(`${num}: -100000 hack`);
    if (/todo/i.test(code)) lintErrors.push(`${num}: todo`);
  }
  test('2. 全87手書きファイル 静的リント・生比較ゼロ検査', () => {
    assertEq(lintErrors.length, 0, lintErrors.join('; '));
  });

  // 3. 推し hBP10-001 獅白ぼたん
  test('3. hBP10-001 獅白ぼたん（3回目1引・4回目+30・ダウンボーナス）', () => {
    const e = makeEngine(reg, { oshi0: cardOf('hBP10-001') });
    setupPlaying(e, { step: 'performance' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(cardOf('hBP10-013'), 0);
    p0.collab = e._createHolomem(cardOf('hBP10-012'), 0);
    p0.center.cheers = [makeCheer('白'), makeCheer('無色')];
    p0.collab.cheers = [makeCheer('白')];
    p0.holoPower = [fakeCard({ id: 'hp1' }), fakeCard({ id: 'hp2' }), fakeCard({ id: 'hp3' })];
    e.state.players[1].center = e._createHolomem(fakeCard({ hp: 500 }), 0);
    e.state.players[1].back = [e._createHolomem(fakeCard({ hp: 100 }), 0)];
    const hand0 = p0.hand.length;
    e._queuePerformancePending();

    // 1: どんどん行こうか(20) -> 2: ずっと、ぼターン！(100) -> 3: ラッシュ！(20, +1draw) -> 4: ラッシュ！(20+30=50)
    e.apply(e.actions().find((a) => a.kind === 'art' && a.zone === 'center' && a.artIndex === 0).id);
    drivePending(e);
    e.apply(e.actions().find((a) => a.kind === 'art' && a.reArts && a.zone === 'center' && a.artIndex === 1).id);
    drivePending(e);
    e.state.players[1].center.damage = 0;
    e.apply(e.actions().find((a) => a.kind === 'art' && a.zone === 'collab').id);
    drivePending(e);
    assertEq(p0.hand.length, hand0 + 1, '3回目アーツで1ドロー');
    e.apply(e.actions().find((a) => a.kind === 'art' && a.reArts && a.zone === 'collab').id);
    drivePending(e);
    assertEq(p0.artsUsedCountThisTurn, 4, '4回目アーツ完了');
    assertEq(e.state.players[1].center.damage, 70, '3回目20 + 4回目(20+30)=70');

    // ダウンボーナス canUse (life >= 2 -> draw 3, life === 1 -> opp life -1)
    const sk = reg.get('hBP10-001').onDamageDealtOshiSkills[0];
    assert(sk.canUse(e, 0, { sourceHolomem: p0.center, downed: [e.state.players[1].center] }), '4回目ダウン時使用可');
    const hBefore = p0.hand.length;
    driveGen(sk.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p0.hand.length, hBefore + 3, 'ライフ2以上で3ドロー');
    p0.life = [makeCheer('白')];
    const oppLD = e.state.players[1].lifeDamage;
    driveGen(sk.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(e.state.players[1].lifeDamage, oppLD + 1, 'ライフ1で相手ライフ-1');
  });

  // 4. 推し hBP10-002 アユンダ・リス
  test('4. hBP10-002 アユンダ・リス（追加エールステップ・アーカイブ[緑青黄]全送付＆+50）', () => {
    const e = makeEngine(reg, { oshi0: cardOf('hBP10-002') });
    setupPlaying(e, { step: 'cheer' });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(cardOf('hBP10-020'), 0);
    const cd0 = p0.cheerDeck.length;
    e._cheerStep();
    drivePending(e);
    assertEq(cd0 - p0.cheerDeck.length, 2, '追加エールステップで2枚送付');

    p0.archive = [makeCheer('緑'), makeCheer('青'), makeCheer('黄'), makeCheer('赤')];
    p0.center.cheers = Array.from({ length: 7 }, () => makeCheer('緑'));
    p0.holoPower = Array.from({ length: 5 }, (_, i) => fakeCard({ id: `hp_${i}` }));
    driveGen(reg.get('hBP10-002').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p0.center.cheers.length, 10, '緑青黄3枚のみセンターへ(7+3=10)');
    assertEq(p0.archive.length, 1, '赤エールはアーカイブに残る');
    assertEq(e.effects.artsBonus(p0.center, 0), 50, 'ステージエール10枚以上で〈アユンダ・リス〉+50');
  });

  // 5. 推し hBP10-003 アキ・ローゼンタール
  test('5. hBP10-003 アキ・ローゼンタール（恐竜ツール2種サーチ・SP 100ライフ減なし）', () => {
    const e = makeEngine(reg, { oshi0: cardOf('hBP10-003') });
    setupPlaying(e, { step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.deck.push(cardOf('hBP10-100', 't1'), cardOf('hBP10-100', 't2'), cardOf('hBP10-101', 't3'));
    const picks = [];
    driveGen(reg.get('hBP10-003').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })), (req) => {
      const opts = req.buildOptions().filter((o) => o.value && o.id !== 'skip' && o.id !== 'done');
      picks.push(opts.length);
      if (req.kind === 'chooseCards') {
        const seen = new Set();
        const chosen = [];
        for (const o of opts) {
          const key = req.distinctBy === 'name' ? o.value.name : o.value;
          if (req.distinctBy && seen.has(key)) continue;
          seen.add(key);
          chosen.push(o.value);
          if (chosen.length >= (req.max ?? 2)) break;
        }
        return chosen;
      }
      return opts[0]?.value ?? null;
    });
    assertEq(p0.hand.length, 2, '異なるカード名の恐竜ツール2枚を手札へ');
    assert(p0.hand[0].name !== p0.hand[1].name, '同名重複なし');

    p0.center = e._createHolomem(cardOf('hBP10-039'), 0);
    p0.center.attachments = [cardOf('hBP10-100')];
    p0.collab = e._createHolomem(fakeCard({ name: '裸コラボ', hp: 100 }), 0);
    p1.center = e._createHolomem(fakeCard({ name: '敵センター', hp: 100 }), 0);
    p1.collab = e._createHolomem(cardOf('hBP10-038'), 0);
    p1.collab.attachments = [cardOf('hBP10-101')];
    assert(reg.get('hBP10-003').spOshiSkill.canUse(e, 0), 'センター2ndアキでSP使用可');
    driveGen(reg.get('hBP10-003').spOshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p0.center.damage, 0, '恐竜ツール付き自センターは無傷');
    assertEq(p0.collab.damage, 100, '裸自コラボに100');
    assertEq(p1.center.damage, 100, '裸敵センターに100');
    assertEq(p1.collab.damage, 0, '恐竜ツール付き敵コラボは無傷');
    assert(p0.collab.noLifeOnDown && p1.center.noLifeOnDown, 'ダウンしてもライフ減らない');
  });

  // 6. 推し hBP10-004 儒烏風亭らでん + hBP10-052
  test('6. hBP10-004 らでん（6.2.1.12 ホロパワー10枚・回収）& hBP10-052 被アーカイブ誘発', () => {
    const d0 = makeDeck(cardOf('hBP10-004'), 'r0_');
    const d1 = makeDeck(cardOf('hBP10-005'), 'r1_');
    const e = makeEngine(reg, { deck0: d0, deck1: d1, firstPlayer: 0, seed: 7 });
    e.start();
    drivePending(e, (p) => {
      if (p.type === 'redraw') return 'no';
      if (p.type === 'placementBack') return 'done';
      return p.options[0].id;
    }, 60);
    assertEq(e.state.players[0].holoPower.length, 10, 'ゲーム開始前にホロパワー10枚');
    assertEq(e.state.players[1].life.length, 10, 'hBP10-005 ライフ10');
    assertEq(e.state.players[1].initialLife, 10, 'initialLife=10');

    // oshiSkill で3枚アーカイブ（うち1枚 hBP10-052）
    const p0 = e.state.players[0];
    p0.collab = e._createHolomem(cardOf('hBP10-047'), 0);
    const r52 = cardOf('hBP10-052', 'raden52');
    const other1 = fakeCard({ id: 'o1', name: '札1' });
    const other2 = fakeCard({ id: 'o2', name: '札2' });
    p0.holoPower = [r52, other1, other2];
    const h0 = p0.hand.length;
    e.state.turn = 2; e.state.turnPlayer = 0; e.state.step = 'main';
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'oshiSkill').id);
    // other2（アーカイブ先頭候補）を選ぶと、残った r52 は onArchivedFromHoloPower で自動回収される！
    drivePending(e, (p) => {
      const opt = p.options.find((o) => o.label.includes('札2'));
      return opt?.id || p.options[0].id;
    });
    assertEq(p0.hand.length, h0 + 2, '選択札2＋onArchivedFromHoloPowerでr52回収 = +2');
    assert(p0.hand.includes(r52), 'r52 が手札に戻っている');
  });

  // 7. 推し hBP10-005 一条莉々華（終了時LIFO・免除・スペシャリテ）
  test('7. hBP10-005 一条莉々華（終了時ライフ下送り＆免除・推しスキル）', () => {
    const e = makeEngine(reg, { oshi0: cardOf('hBP10-005') });
    setupPlaying(e, { step: 'main' });
    const p0 = e.state.players[0];
    const topLife = p0.life[p0.life.length - 1];
    reg.get('hBP10-005').oshiStageSkill.onTurnEnd(new EffectContext(e, 0, { sourceCard: p0.oshi }));
    assertEq(p0.life.length, 9, 'ライフ10→9');
    assertEq(p0.cheerDeck[p0.cheerDeck.length - 1], topLife, 'LIFOで上のライフがエールデッキ下へ');

    p0.life = [makeCheer('紫'), makeCheer('紫'), makeCheer('紫')];
    p0.collab = e._createHolomem(cardOf('hBP10-059'), 0);
    reg.get('hBP10-005').oshiStageSkill.onTurnEnd(new EffectContext(e, 0, { sourceCard: p0.oshi }));
    assertEq(p0.life.length, 3, 'ライフ3以下＆コラボ莉々華で免除');

    p0.hand = [];
    driveGen(reg.get('hBP10-005').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p0.hand.length, 1, '限界飯未使用: 3引いて2捨 = 1');
    p0.supportsPlayedThisTurn = [{ name: '限界飯' }];
    driveGen(reg.get('hBP10-005').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p0.hand.length, 4, '限界飯使用済み: 3引いて0捨 = 4');
  });

  // 8. 推し hBP10-006 鈴鳴つづり
  test('8. hBP10-006 鈴鳴つづり（相手エール2枚送付＋2引・SP エール数×30）', () => {
    const e = makeEngine(reg, { oshi0: cardOf('hBP10-006') });
    setupPlaying(e, { step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    const h0 = p0.hand.length;
    driveGen(reg.get('hBP10-006').oshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p1.center.cheers.length, 2, '相手ホロメンに2枚送付');
    assertEq(p0.hand.length, h0 + 2, '送った2枚分ドロー');
    driveGen(reg.get('hBP10-006').spOshiSkill.run(new EffectContext(e, 0, { sourceCard: p0.oshi })));
    assertEq(p1.center.damage, 60, 'エール2枚×30 = 60');
  });

  // 9. hBP10-010 獅白ぼたん（単発30-50無効・スタンコンボ）
  test('9. hBP10-010 獅白ぼたん（30-50アーツ無効・noReduce貫通・スタンコンボ）', () => {
    const e = makeEngine(reg);
    setupPlaying(e, { step: 'performance' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p1.center = e._createHolomem(cardOf('hBP10-010'), 0);
    const hitWith = (dmg, opts = {}) => {
      p1.center.damage = 0;
      p0.center = e._createHolomem(fakeCard({ arts: [{ name: '打', dmg, cost: [] }] }), 0);
      if (opts.noReduce) e.state.modifiers = [{ kind: 'noReduce', ownerIdx: 0, duration: 'turn' }];
      else e.state.modifiers = [];
      e.state.perfUsed = { center: false, collab: false };
      e.state.perfUsedBy = { center: null, collab: null };
      e._queuePerformancePending();
      e.apply(e.actions().find((a) => a.kind === 'art' && a.target.zone === 'center').id);
      drivePending(e);
      return p1.center.damage;
    };
    assertEq(hitWith(20), 20, '20は通る');
    assertEq(hitWith(30), 0, '30は無効');
    assertEq(hitWith(40), 0, '40は無効');
    assertEq(hitWith(50), 0, '50は無効');
    assertEq(hitWith(60), 60, '60は通る');
    assertEq(hitWith(40, { noReduce: true }), 40, 'noReduceは貫通');

    // スタンコンボ！
    e.state.modifiers = [];
    p0.center = e._createHolomem(cardOf('hBP10-010'), 0);
    p0.center.cheers = [makeCheer('白'), makeCheer('白')];
    p0.downedCardsLastOppTurn = [fakeCard()];
    const oldOppCenter = p1.center;
    oldOppCenter.stack[0] = fakeCard({ hp: 100 });
    e.state.perfUsed = { center: false, collab: false };
    e.state.perfUsedBy = { center: null, collab: null };
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art' && a.target.zone === 'center').id);
    drivePending(e);
    assert(p1.back.includes(oldOppCenter) && oldOppCenter.rested && oldOppCenter.skipNextReset, 'お休み＋バック移動＋次リセット非アクティブ');
  });

  // 10. hBP10-018 ホロパワー閲覧＆シャッフル (Q789)
  test('10. hBP10-018 IRyS（ホロパワー閲覧2枚回収＆シャッフル Q789）', () => {
    const e = makeEngine(reg, { oshi0: fakeCard({ number: 'IRY', name: 'IRyS', kind: CardKind.OSHI, life: 5 }) });
    setupPlaying(e, { step: 'main' });
    const p0 = e.state.players[0];
    p0.holoPower = [fakeCard({ id: 'h1' }), fakeCard({ id: 'h2' })];
    const h0 = p0.hand.length;
    driveGen(reg.get('hBP10-018').collabEffect.run(new EffectContext(e, 0, { sourceCard: cardOf('hBP10-018') })));
    assertEq(p0.hand.length, h0 + 2, '2枚手札へ');
    assertEq(p0.holoPower.length, 2, '2積んで2取る=2');
  });

  // 11. hBP10-037 アキ Buzz (oppPerformance ライフ免疫)
  test('11. hBP10-037 アキ Buzz（oppPerformance ライフ免疫 & 期限消滅）', () => {
    const e = makeEngine(reg);
    setupPlaying(e, { step: 'main', turnPlayer: 1 });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(cardOf('hBP10-038'), 0);
    p0.back = [e._createHolomem(cardOf('hBP10-037'), 0), e._createHolomem(cardOf('hBP10-033'), 0)];
    e._performanceStep();
    drivePending(e);
    assert(e.state.modifiers.some((m) => m.kind === 'lifeImmuneOpponentAbility' && m.duration === 'oppPerformance'), 'oppPerformance 免疫付与');
    new EffectContext(e, 1).reduceOpponentLife(1);
    assertEq(p0.lifeDamage, 0, '相手能力によるライフ減がブロックされる');
    e.apply('pass');
    drivePending(e);
    assert(!e.state.modifiers.some((m) => m.duration === 'oppPerformance'), '相手パフォ終了時に消滅');
  });

  // 12. hBP10-071 熱千めら (2026-12-11 エラッタ & Q815 20枚ちょうど)
  test('12. hBP10-071 熱千めら（エラッタ: 19枚不可 / 20枚ちょうど戻し→相手ライフ-1）', () => {
    const e = makeEngine(reg);
    setupPlaying(e, { step: 'performance' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.archive = Array.from({ length: 19 }, (_, i) => cardOf('hBP10-069', `g_${i}`));
    driveGen(reg.get('hBP10-071').arts['わしは負けんのじゃー！'].run(new EffectContext(e, 0)));
    assertEq(p1.lifeDamage, 0, '19枚では不発');
    assertEq(p0.archive.length, 19, 'アーカイブ不変');

    p0.archive.push(cardOf('hBP10-069', 'g_19'));
    const deck0 = p0.deck.length;
    driveGen(reg.get('hBP10-071').arts['わしは負けんのじゃー！'].run(new EffectContext(e, 0)));
    assertEq(p0.archive.length, 0, '20枚すべてデッキ戻り');
    assertEq(p0.deck.length, deck0 + 20, 'デッキ+20');
    assertEq(p1.lifeDamage, 1, '相手ライフ-1');
  });

  // 13. hBP10-084 虎金妃笑虎 (cheerCountMultiplier Q799-802 非重複・バック対応)
  test('13. hBP10-084 虎金妃笑虎（黄エール2倍・非重複・バックからも適用）', () => {
    const e = makeEngine(reg);
    setupPlaying(e, { step: 'performance', turnPlayer: 0 });
    const p0 = e.state.players[0];
    p0.center = e._createHolomem(cardOf('hBP10-084'), 0);
    p0.back = [e._createHolomem(cardOf('hBP10-084'), 0)];
    const y = makeCheer('黄', 'y1');
    const b = makeCheer('青', 'b1');
    p0.center.cheers = [y, b];
    e._dispatchStepBoundary('onPerformanceStepStart', () => {});
    drivePending(e);
    assertEq(e.effects.cheerCountMultiplier(p0.center, 0, y), 2, '2人いても非重複で最大2倍');
    assertEq(e.effects.cheerCountMultiplier(p0.center, 0, b), 1, '青エールは1倍');
    assertEq(e._cheerCountValue(p0.center, 0), 3, '黄(2)+青(1)=3');
    // センターを別笑虎に差し替えてもバックの hBP10-084 経由で2倍
    p0.center = e._createHolomem(cardOf('hBP10-083'), 0);
    p0.center.cheers = [y];
    assertEq(e.effects.cheerCountMultiplier(p0.center, 0, y), 2, 'バック hBP10-084 からセンター笑虎に適用');
  });

  // 14. hBP10-092 獅白杯 (ダウン前交代割り込み Q818-819)
  test('14. hBP10-092 獅白杯（+20スナップショット & ダウン前交代 Q818-819）', () => {
    let seenZone = null;
    reg.register('TEST_POS_DOWN', {
      triggers: { onDown(_ctx, info) { seenZone = info.zone; } },
    });
    const e = makeEngine(reg, { oshi0: cardOf('hBP10-001') });
    setupPlaying(e, { step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.center = e._createHolomem(cardOf('hBP10-012'), 0);
    p0.center.cheers = [makeCheer('白')];
    p1.center = e._createHolomem(fakeCard({ number: 'TEST_POS_DOWN', name: '被撃破', hp: 30 }), 0);
    const oppBack = p1.back[0];
    driveGen(reg.get('hBP10-092').support.run(new EffectContext(e, 0, { sourceCard: cardOf('hBP10-092') })));
    assertEq(e.effects.artsBonus(p0.center, 0), 20, 'ぼたん+20');

    e.state.step = 'performance';
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art' && a.zone === 'center' && a.target.zone === 'center').id);
    drivePending(e);
    assertEq(seenZone, 'back', '交代後のバック位置で onDown 判定 (Q818-819)');
    assertEq(p1.center, oppBack, '元のバックがセンターに交代済み');
    assertEq(p1.back.length, 0, 'ダウンした元センターはバックから除去');
  });

  // 15. hBP10-095 チキン温め会場 & hBP10-096 貯金箱籠城ASMR (Q807-811)
  test('15. hBP10-095（nextOppPerfStart後退）& hBP10-096（4引・強制パフォ・手札2捨）', () => {
    const e = makeEngine(reg, { oshi0: cardOf('hBP10-002'), firstPlayer: 0 });
    setupPlaying(e, { turn: 1, turnPlayer: 0, step: 'main', firstPlayer: 0 });
    const p0 = e.state.players[0];
    p0.downedCardsLastOppTurn = [fakeCard()];
    const capCenter = p0.center;
    driveGen(reg.get('hBP10-095').support.run(new EffectContext(e, 0, { sourceCard: cardOf('hBP10-095') })));
    driveGen(reg.get('hBP10-096').support.run(new EffectContext(e, 0, { sourceCard: cardOf('hBP10-096') })));
    assertEq(p0.hand.length, 4, 'hBP10-096 で4ドロー');
    assertEq(p0.forcePerformanceStep, true, 'forcePerformanceStep フラグON');
    e._performanceStep();
    drivePending(e);
    assertEq(e.state.step, 'performance', '先攻1Tでも強制パフォーマンス突入 (Q811)');
    assertEq(p0.hand.length, 2, 'nextSelfPerfStart で手札2枚アーカイブ');

    p0.collab = e._createHolomem(fakeCard({ name: 'コラボ要員' }), 0);
    e.state.turn = 2; e.state.turnPlayer = 1;
    e._performanceStep();
    drivePending(e);
    assert(p0.back.includes(capCenter) && capCenter.rested && capCenter.skipNextReset, 'nextOppPerfStart でセンターがお休み後退');
  });

  // 16. hBP10-100 ティラノサウルス / 101 プテラノドン / 102 つづりのライフル
  test('16. hBP10-100/101/102 能力追加ツール（HP+300/制約/ライフ+2 Q812-813・コラボ&ダウン戻り・Q776ホスト発生源）', () => {
    const e = makeEngine(reg);
    setupPlaying(e, { step: 'performance' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    p0.center = e._createHolomem(cardOf('hBP10-039'), 0);
    p0.center.cheers = [makeCheer('赤'), makeCheer('赤'), makeCheer('白')];
    p0.center.attachments = [cardOf('hBP10-100')];
    assertEq(e.effectiveHp(p0.center), 500, '2ndアキ HP 200+300=500');
    assert(!e._performanceActions().some((a) => a.kind === 'art' && a.zone === 'center'), 'コラボ不在時はアーツ不可');
    p0.collab = e._createHolomem(fakeCard(), 0);
    assert(e._performanceActions().some((a) => a.kind === 'art' && a.zone === 'center'), 'コラボ在ならアーツ可');
    p0.center.damage = 500;
    const life0 = p0.life.length;
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(life0 - p0.life.length, 3, '通常(1)+ティラノ(2)=3');

    // Q812-813: ティラノ撤去後なら追加ライフ減なし
    p0.life = Array.from({ length: 5 }, () => makeCheer('赤'));
    p0.center = e._createHolomem(cardOf('hBP10-039'), 0);
    p0.center.attachments = [cardOf('hBP10-100')];
    p0.center.attachments = [];
    p0.center.damage = 200;
    const lifeAfter = p0.life.length;
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(lifeAfter - p0.life.length, 1, '撤去後のダウンは通常(1)のみ (Q812-813)');

    // 101 プテラノドン
    p0.back = [e._createHolomem(cardOf('hBP10-033'), 0)];
    const ptera = cardOf('hBP10-101', 'pt1');
    p0.back[0].attachments = [ptera];
    p0.collab = null;
    // コラボ時にデッキ上1枚がホロパワーへ置かれるため(8.4.3)、2枚目にアキを仕込む
    p0.deck.splice(1, 0, cardOf('hBP10-038', 'akiTop'));
    e.state.step = 'main';
    const hBefore = p0.hand.length;
    e._queueMainPending();
    e.apply(e.actions().find((a) => a.kind === 'collab').id);
    drivePending(e, (p) => {
      const akiOpt = p.options.find((o) => o.label.includes('アキ・ローゼンタール'));
      return akiOpt?.id || p.options[0].id;
    });
    assertEq(p0.hand.length, hBefore + 1, 'コラボ時アキサーチ');
    // ステージ0枚敗北を防ぐためバック要員を配置してからダウンさせる
    p0.back.push(e._createHolomem(fakeCard({ name: '控え' }), 0));
    p0.collab.damage = 999;
    e._checkTiming(() => {});
    drivePending(e);
    assert(p0.deck.includes(ptera) && !p0.archive.includes(ptera), 'ダウン時プテラノドンがデッキ下へ');

    // 102 ライフル（Q776 ホスト発生源）
    let seenSource = null;
    reg.register('TSU_HOST', {
      triggers: { *onSpecialDamageDealt(ctx) { seenSource = ctx.specialDealt.source; } },
    });
    p0.center = e._createHolomem({ ...cardOf('hBP10-075'), number: 'TSU_HOST', arts: [{ name: '撃', dmg: 10, cost: [] }] }, 0);
    p0.center.attachments = [cardOf('hBP10-102')];
    p1.center = e._createHolomem(fakeCard({ hp: 200 }), 0);
    p1.center.cheers = [makeCheer('黄'), makeCheer('黄'), makeCheer('黄')];
    e.state.step = 'performance';
    e.state.perfUsed = { center: false, collab: false };
    e.state.perfUsedBy = { center: null, collab: null };
    e._queuePerformancePending();
    e.apply(e.actions().find((a) => a.kind === 'art' && a.zone === 'center').id);
    drivePending(e);
    assertEq(seenSource, p0.center, 'ライフルの特殊ダメ発生源がホスト (Q776)');
    assertEq(p1.center.damage, 40, 'アーツ(10+ライフル10)+特殊20=40');
  });

  // 17. hBP10-086 / 088 / 089 / 099 / 026 / 033 / 036 / 039 / 066 / 067 代表チェック
  test('17. 代表ギミック一括（020/022/023/025 [緑青黄]・026・032 FLOW GLOW・033・036・039・066・067・086・088・089・099）', () => {
    const e = makeEngine(reg, { oshi0: cardOf('hBP10-002') });
    setupPlaying(e, { step: 'main' });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // 088 (#アソビ★まわり隊！ 全角！タグ一致)
    p0.center = e._createHolomem(cardOf('hBP10-043'), 0);
    p0.back = [e._createHolomem(cardOf('hBP10-072'), 0)];
    assert(reg.get('hBP10-088').support.canUse(new EffectContext(e, 0)), 'hBP10-088 #アソビ★まわり隊！ 一致');

    // 023 ([緑青黄]合計10枚)
    p0.center = e._createHolomem(cardOf('hBP10-023'), 0);
    p0.center.cheers = [...Array.from({ length: 4 }, () => makeCheer('緑')), ...Array.from({ length: 3 }, () => makeCheer('青')), ...Array.from({ length: 3 }, () => makeCheer('黄'))];
    assertEq(reg.get('hBP10-023').arts['United AREA 15'].dmgBonus(new EffectContext(e, 0, { sourceHolomem: p0.center })), 200, '緑青黄合計10枚で+200');

    // 026 noReduce
    p0.cheerDeck = [];
    assert(reg.get('hBP10-026').noReduce(p0.center, e, 'arts'), 'エール山0枚でnoReduce=true');

    // 033 downLifeDelta
    p0.collab = e._createHolomem(cardOf('hBP10-033'), 0);
    p0.center.attachments = [cardOf('hBP10-100')];
    e.state.turnPlayer = 1;
    assertEq(reg.get('hBP10-033').downLifeDelta(p0.collab, e, 0), -1, 'コラボ&恐竜ツール&相手ターンでライフ-1');

    // 036 oppArtsTargetRestrict
    assertEq(reg.get('hBP10-036').oppArtsTargetRestrict(p0.collab, e, p0)[0], 'center', 'センター限定制限');

    // 039 Buzz免疫
    const buzzAtk = e._createHolomem(cardOf('hBP10-016'), 0);
    assert(reg.get('hBP10-039').auraDamageImmune(p0.center, p0.center, 'center', e, 'arts', buzzAtk), 'Buzzからのアーツ無効');

    // 066 specialBloom
    p0.oshi = fakeCard({ number: 'LUI', name: '鷹嶺ルイ', kind: CardKind.OSHI, life: 5 });
    p0.downedCardsLastOppTurn = [fakeCard()];
    assert(reg.get('hBP10-066').specialBloom(p0.collab, cardOf('hBP10-066'), e, 0), '条件充足でDebutから直接Bloom可');

    // 067 artTargetExtraTargets
    p1.oshi = fakeCard({ number: 'OO', name: '敵推し', kind: CardKind.OSHI, color: '白', life: 5 });
    p1.center = e._createHolomem(fakeCard({ color: '青' }), 0);
    p1.back = [e._createHolomem(fakeCard({ color: '赤', bloomLevel: '2nd' }), 0)];
    assertEq(reg.get('hBP10-067').artTargetExtraTargets(p0.center, e, p1).length, 1, 'バック2nd追加対象');

    // 086 アユンダモード
    p0.oshi = cardOf('hBP10-002');
    p1.archive = [fakeCard({ id: 'arc1', kind: CardKind.SUPPORT, supportType: 'イベント' })];
    driveGen(reg.get('hBP10-086').support.run(new EffectContext(e, 0)));
    assertEq(p1.archive.length, 0, '相手アーカイブの非エールをデッキ下へ');

    // 089 皆勤賞
    p0.center = e._createHolomem(cardOf('hBP10-007'), 0);
    p0.collab = e._createHolomem(cardOf('hBP10-009'), 0);
    p0.back = [e._createHolomem(cardOf('hBP10-012'), 0)];
    const hb = p0.hand.length;
    driveGen(reg.get('hBP10-089').support.run(new EffectContext(e, 0)));
    assertEq(p0.hand.length, hb + 2, 'Debut/1st/2nd同名揃いで2ドロー');
  });

  // 20. 追加検証（079 / 065 / 080 / 017 / 057 / 098）
  test('20. 追加検証（079・065・080・017・057・098）', () => {
    const e = makeEngine(reg, { oshi0: cardOf('hBP10-005') });
    setupPlaying(e, { step: 'main', turnPlayer: 0 });
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // 079: #ラミィのお酒サポートアーカイブ時1ドロー（コラボ限定）
    p0.collab = e._createHolomem(cardOf('hBP10-079'), 0);
    const sake = fakeCard({ id: 'sake1', kind: CardKind.SUPPORT, supportType: 'アイテム', tags: ['ラミィのお酒'] });
    p0.hand = [sake];
    driveGen(new EffectContext(e, 0).archiveHandCard(sake));
    e._checkTiming(() => {});
    drivePending(e);
    assertEq(p0.hand.length, 1, '079 コラボで#ラミィのお酒アーカイブ時1ドロー');

    // 065: initialLife(10) - 6 = 4 -> +60 / -4 -> +100
    p0.life = Array.from({ length: 6 }, () => makeCheer('紫'));
    assertEq(reg.get('hBP10-065').arts['ろんとうにすみせまんでした。'].dmgBonus(new EffectContext(e, 0)), 60, '065 ライフ4減=+60');
    p0.life = Array.from({ length: 4 }, () => makeCheer('紫'));
    assertEq(reg.get('hBP10-065').arts['ろんとうにすみせまんでした。'].dmgBonus(new EffectContext(e, 0)), 100, '065 ライフ6減=+100');
    p0.life = Array.from({ length: 3 }, () => makeCheer('紫'));
    assert(reg.get('hBP10-098').support.canUse(new EffectContext(e, 0)), '098 ライフ7減で使用可');

    // 017: 幸運兎 SPコスト -3 → -1
    driveGen(reg.get('hBP10-017').collabEffect.run(new EffectContext(e, 0)));
    assertEq(e.effects.spOshiCostOverride({ sp: true, text: '幸運兎' }, 0, 3), 1, '017 幸運兎コスト1へ');

    // 057: 相手センターのバトン無色3以上で相手センターのアーツ必要無色+1 (amount:-1)
    p0.center = e._createHolomem(cardOf('hBP10-057'), 0);
    p1.center = e._createHolomem(fakeCard({ batonTouch: ['無色', '無色', '無色'] }), 0);
    assertEq(reg.get('hBP10-057').oppArtsCostDelta(p0.center, p1.center, e)[0].amount, -1, '057 必要無色+1(amount:-1)');

    // 080: パズルゴッド（重なりアーカイブ＆ジジ・ムリンアクティブ化）
    const gigi = e._createHolomem(cardOf('hBP10-080'), 0);
    gigi.stack.push(fakeCard({ id: 'gigiLower', name: 'ジジ・ムリン', bloomLevel: '1st' }));
    gigi.rested = true;
    p0.center = gigi;
    const arch0 = p0.archive.length;
    driveGen(reg.get('hBP10-080').activatedAbilities[0].run(new EffectContext(e, 0, { sourceHolomem: gigi })));
    assertEq(p0.archive.length, arch0 + 1, '080 下スタック1枚アーカイブ');
    assertEq(gigi.rested, false, '080 アクティブ化');
  });

  // 18. hBP10-027 / 051 ホロパワー1〜2枚任意選択（1枚止め可） & 099 アケコン
  test('18. hBP10-027/051 ホロパワー1枚止め可能 & hBP10-099 アケコン', () => {
    const e = makeEngine(reg);
    setupPlaying(e, { step: 'main' });
    const p0 = e.state.players[0];
    p0.holoPower = [fakeCard({ id: 'hp1' }), fakeCard({ id: 'hp2' })];
    let confirms = 0;
    const ctx51 = new EffectContext(e, 0, { sourceCard: cardOf('hBP10-051') });
    driveGen(reg.get('hBP10-051').arts['これを言うためにホロライブに入った！'].run(ctx51), (req) => {
      if (req?.kind === 'confirm') return ++confirms === 1; // 1枚目YES、2枚目NO
      return null;
    });
    assertEq(p0.holoPower.length, 1, '1枚だけアーカイブ可能');
    assertEq(ctx51.artBonus, 50, '+50のみ');

    // 099 アケコン
    p0.center = e._createHolomem(cardOf('hBP10-007'), 0);
    const akekon = cardOf('hBP10-099', 'ak1');
    p0.center.attachments = [akekon];
    assertEq(e.effects.artsBonus(p0.center, 0), 20, 'アケコン+20');
    p0.hand = [fakeCard({ id: 'disc1' })];
    e.state.turnPlayer = 1;
    p0.center.damage = 999;
    e._checkTiming(() => {});
    drivePending(e);
    assert(p0.hand.includes(akekon) && !p0.archive.includes(akekon), '相手ターンダウン時手札1枚コストで回収');
  });

  // 19. 全87手書き + 14 autoFull + 1 vanilla = 102件
  test('19. hBP10 件数一致 (87 + 14 + 1 = 102)', () => {
    assertEq(HANDWRITTEN.length + AUTO_FULL.size + VANILLA.size, 102);
  });

  return {
    results,
    failed,
    metrics: `hBP10 Tests: ${results.length - failed.length}/${results.length} PASSED | handwritten=${HANDWRITTEN.length}, autoFull=${AUTO_FULL.size}, vanilla=${VANILLA.size}`,
  };
}
