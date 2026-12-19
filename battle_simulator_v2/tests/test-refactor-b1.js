/**
 * Phase 4-B (Batch 1) 検証テスト
 * 対象260枚（hBD24: 67 / hSD01-19: 187 / hPR: 2 / hYS01: 4）の
 *   1. 全件動的 import() 成功 & 定義構造検証
 *   2. 静的リント検査（生比較・-100000 ハック・非LIFO/生デッキ操作の根絶確認）
 *   3. 主要パターン・修正バグの動作テスト（サーチ/トップ閲覧/別名/多色/全色/マルチBloom/Buzz/エール色エイリアス/damageImmune/強制シャッフル/移動禁止/AIヒント/KnowledgeTracker）
 */

import { IMPLEMENTED } from '../cards/index.js';
import { CardLibrary } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { createKnowledgeState } from '../core/knowledge.js';

const BATCH1_RX = /^(hBD24|hSD(0[1-9]|1[0-9])|hPR|hYS01)-/;
const VALID_KEYS = new Set([
  'number', 'zone', 'bloomEffect', 'collabEffect', 'arts', 'support',
  'attached', 'attachRule', 'cheerArchiveReplace', 'triggers',
  'activatedAbilities', 'specialBloom', 'auraArtsPlus', 'auraHpPlus',
  'auraDamageDelta', 'artsCostReduceAura', 'onDamageReceivedReact',
  'oshiSkill', 'spOshiSkill', 'onDamageOshiSkill', 'onDamageDealtOshiSkills',
  'onCheerArchivedBatchOshiSkill', 'onSpecialDamageDealtOshiSkill', 'ai',
]);

const results = [];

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

function makeFakeEngine(lib, defsMap = {}) {
  const registry = new EffectRegistry();
  for (const [k, v] of Object.entries(defsMap)) registry.register(k, v);
  const deck0 = { oshi: lib.getByNumber('hSD01-001'), main: [], cheer: [], errors: [] };
  const deck1 = { oshi: lib.getByNumber('hSD02-001'), main: [], cheer: [], errors: [] };
  const eng = new Engine({ decks: [deck0, deck1], seed: 42, names: ['P1', 'P2'], registry });
  eng.state.turn = 3;
  eng.state.turnPlayer = 0;
  eng.state.firstPlayer = 0;
  eng.state.phase = 'main';
  eng.state.modifiers = [];
  eng.state.logs = [];
  eng.state.knowledge = createKnowledgeState();
  for (const p of eng.state.players) {
    p.turnCount = 2;
    p.deck = [];
    p.cheerDeck = [];
    p.hand = [];
    p.archive = [];
    p.holoPower = [];
    p.life = [];
    p.revealed = [];
    p.center = null;
    p.collab = null;
    p.back = [];
    p.supportsPlayedThisTurn = [];
    p.deckArchivedThisTurn = 0;
    p.holomemReturnedToDeckThisTurn = false;
  }
  return eng;
}

function fakeCard(overrides = {}) {
  return {
    uid: `c_${Math.random().toString(36).slice(2)}`,
    number: overrides.number || 'FAKE-001',
    name: overrides.name || 'テスト',
    kind: overrides.kind || 'holomen',
    color: overrides.color || '無色',
    bloomLevel: overrides.bloomLevel || 'Debut',
    hp: overrides.hp || 100,
    tags: overrides.tags || [],
    keywords: overrides.keywords || [],
    arts: overrides.arts || [],
    batonTouch: overrides.batonTouch || ['無色'],
    ...overrides,
  };
}

function fakeCheer(color = '青', idx = 1) {
  return { uid: `ch_${color}_${idx}`, number: 'cheer', name: `${color}エール`, kind: 'cheer', color };
}

function driveScript(gen, responder) {
  let r = gen.next();
  let guard = 0;
  while (!r.done && guard++ < 60) {
    const req = r.value;
    const ans = typeof responder === 'function' ? responder(req) : responder;
    r = gen.next(ans);
  }
  if (guard >= 60) throw new Error('generator did not terminate');
  return r.value;
}

export async function runTests() {
  const lib = await CardLibrary.load('../../json_file/card_data.json');

  const batchNums = Object.keys(IMPLEMENTED).filter((n) => BATCH1_RX.test(n)).sort();
  const defs = {};

  // 1. 全260枚 動的 import() & 構造検証
  await testAsync('1. 全260ファイル動的 import() 成功 & 定義構造検証', async () => {
    assertEq(batchNums.length, 260, 'Batch 1 対象件数');
    const counts = { hBD24: 0, hSD: 0, hPR: 0, hYS01: 0 };
    for (const num of batchNums) {
      if (num.startsWith('hBD24-')) counts.hBD24++;
      else if (num.startsWith('hSD')) counts.hSD++;
      else if (num.startsWith('hPR-')) counts.hPR++;
      else if (num.startsWith('hYS01-')) counts.hYS01++;

      const mod = await IMPLEMENTED[num]();
      const def = mod.default;
      assert(def && typeof def === 'object', `${num}: default export missing`);
      assertEq(def.number, num, `${num}: def.number mismatch`);
      for (const k of Object.keys(def)) {
        assert(VALID_KEYS.has(k), `${num}: unknown key '${k}'`);
      }
      if (def.ai) {
        for (const fnKey of ['supportValue', 'confirmValue', 'bloomValue', 'collabValue']) {
          if (def.ai[fnKey] != null) {
            assertEq(typeof def.ai[fnKey], 'function', `${num}: ai.${fnKey} must be function`);
          }
        }
      }
      defs[num] = def;
    }
    assertEq(counts.hBD24, 67, 'hBD24 count');
    assertEq(counts.hSD, 187, 'hSD01-19 count');
    assertEq(counts.hPR, 2, 'hPR count');
    assertEq(counts.hYS01, 4, 'hYS01 count');
    assertEq(defs['hBD24-016'].spOshiSkill.name, 'Anniversary Gift ～Blue～', 'hBD24-016 SP skill name');
  });

  // 2. 静的リント検査
  await testAsync('2. 静的リント検査（生比較・-100000・生デッキ/LIFO操作ゼロ & 汎用API採用確認）', async () => {
    const violations = [];
    const apiUsage = {
      searchDeckToHand: 0, searchDeckToStage: 0, searchDeckToAttach: 0,
      lookTopDeckAndPick: 0, revealTopDeckAndProcess: 0,
      recoverArchiveToHand: 0, recoverArchiveToStage: 0, recoverArchiveToAttach: 0,
      sendCheerFromArchive: 0, searchCheerDeckAndSend: 0,
      moveCheers: 0, payCost: 0, addTurnBuff: 0, dealSpecialDamageTo: 0,
      healTargets: 0, swapStage: 0, returnCardsToDeck: 0, returnCheerToCheerDeckBottom: 0,
    };
    const checks = [
      ['bloomLevel raw', /\bbloomLevel\s*[!=]==?/],
      ['color raw', /\.color\s*[!=]==?\s*['"](白|緑|赤|青|紫|黄)['"]/],
      ['name raw', /\.name\s*[!=]==?/],
      ['-100000 hack', /-100000/],
      ['holoPower FIFO/raw', /holoPower\.(shift|push)\s*\(/],
      ['life FIFO/raw', /life\.(shift|push)\s*\(/],
      ['deck raw shift/splice', /deck\.(shift|splice)\s*\(/],
      ['cheerDeck raw shift/splice', /cheerDeck\.(shift|splice)\s*\(/],
    ];
    for (const num of batchNums) {
      const res = await fetch(`../cards/${num}.js`);
      assert(res.ok, `fetch failed: ${num}.js`);
      const text = await res.text();
      for (const [label, rx] of checks) {
        if (rx.test(text)) violations.push(`${num}: ${label}`);
      }
      for (const k of Object.keys(apiUsage)) {
        if (text.includes(`ctx.${k}(`)) apiUsage[k]++;
      }
    }
    assert(violations.length === 0, `Static lint violations:\n${violations.join('\n')}`);
    assert(apiUsage.searchDeckToHand >= 70, `searchDeckToHand usage low: ${apiUsage.searchDeckToHand}`);
    assert(apiUsage.lookTopDeckAndPick >= 10, `lookTopDeckAndPick usage low: ${apiUsage.lookTopDeckAndPick}`);
    assert(apiUsage.recoverArchiveToHand >= 10, `recoverArchiveToHand usage low: ${apiUsage.recoverArchiveToHand}`);
    assert(apiUsage.sendCheerFromArchive >= 10, `sendCheerFromArchive usage low: ${apiUsage.sendCheerFromArchive}`);
    assert(apiUsage.payCost >= 8, `payCost usage low: ${apiUsage.payCost}`);
    assert(apiUsage.addTurnBuff >= 80, `addTurnBuff usage low: ${apiUsage.addTurnBuff}`);
  });

  // 3. デッキサーチ: 4.1.2.3「見つからなかったことにする」+ Q751 強制シャッフル + 多色/全色
  await testAsync('3. hBD24-001/003: 多色・全色一致 + 4.1.2.3 optional + Q751 強制シャッフル + aiSkip', async () => {
    const e = makeFakeEngine(lib, defs);
    const p0 = e.state.players[0];
    const soraz = e._createHolomem(lib.getByNumber('hSD01-013'), 1); // 白緑
    const colorless = e._createHolomem(fakeCard({ color: '無色' }), 1);
    p0.center = colorless;
    p0.back = [soraz];
    assert(defs['hBD24-001'].oshiSkill.canUse(e, 0), '白緑 SorAZ を緑として認識できていない');
    assert(defs['hBD24-001'].oshiSkill.aiSkip(e, 0), 'バックにしか緑がいない時は aiSkip=true');
    p0.center = soraz;
    p0.back = [];
    assert(!defs['hBD24-001'].oshiSkill.aiSkip(e, 0), 'アクティブ前衛に緑がいれば aiSkip=false');

    // 全色扱い modifier で hBD24-003 (黄) も一致
    e.state.modifiers.push({ duration: 'turn', kind: 'treatedAllColors', ownerIdx: 0, match: (h) => h === colorless });
    p0.center = colorless;
    assert(defs['hBD24-003'].oshiSkill.canUse(e, 0), '全色扱いを黄として認識できていない');

    // SPサーチ: optional:true & skip してもシャッフルされる & KnowledgeTracker 連携
    p0.deck = [lib.getByNumber('hSD01-013'), fakeCard({ color: '赤' })];
    p0._deckViewedNeedsShuffle = true;
    const reqs = [];
    driveScript(defs['hBD24-001'].spOshiSkill.run(e._effectContext(0, {})), (req) => {
      reqs.push(req);
      return null; // 「見つからなかったことにする」
    });
    assert(reqs.length === 1 && reqs[0].kind === 'chooseCard', 'chooseCard expected');
    assert(reqs[0].buildOptions().some((o) => o.id === 'skip'), 'optional skip missing (4.1.2.3)');
    assertEq(p0._deckViewedNeedsShuffle, false, 'Q751 shuffle cleared flag');
    assertEq(p0.deck.length, 2, 'deck preserved on skip');
  });

  // 4. hSD03-010 / hSD14-001 / hSD15-001 / hSD16-004 / hSD10-010 / hSD13-002 / hSD13-009: optional:true 漏れ修正確認
  await testAsync('4. 既存 optional:true 漏れ群の 4.1.2.3 & Q751 保証', async () => {
    const e = makeFakeEngine(lib, defs);
    const p0 = e.state.players[0];
    // hSD03-010: 別名 SorAZ は猫又おかゆではないが、nameAliases=['猫又おかゆ'] なら一致 + optional:true
    p0.center = e._createHolomem(fakeCard({ name: '別名ユニット', nameAliases: ['猫又おかゆ'] }), 1);
    p0.deck = [fakeCard({ kind: 'support', supportType: 'マスコット', name: 'おかにゃん' })];
    let sawSkip = false;
    driveScript(defs['hSD03-010'].collabEffect.run(e._effectContext(0, {})), (req) => {
      if (req.kind === 'chooseCard') sawSkip = req.buildOptions().some((o) => o.id === 'skip');
      return null;
    });
    assert(sawSkip, 'hSD03-010: optional skip missing');
    assertEq(p0._deckViewedNeedsShuffle, false, 'hSD03-010: shuffled');

    // hSD14-001 SP: マスコット1〜2枚サーチでも「見つからなかったことにする」可能
    p0.deck = [fakeCard({ kind: 'support', supportType: 'マスコット', name: 'M1' })];
    sawSkip = false;
    driveScript(defs['hSD14-001'].spOshiSkill.run(e._effectContext(0, {})), (req) => {
      if (req.kind === 'chooseCards') {
        sawSkip = req.min === 0 || !!req.allowEmpty;
        return [];
      }
      if (req.kind === 'chooseCard') sawSkip = req.buildOptions().some((o) => o.id === 'skip');
      return null;
    });
    assert(sawSkip, 'hSD14-001: optional skip missing');

    // hSD15-001 oshiSkill: #きのこイベントサーチで optional:true
    p0.deck = [fakeCard({ kind: 'support', supportType: 'イベント', tags: ['きのこ'], name: 'まつたけ' })];
    sawSkip = false;
    driveScript(defs['hSD15-001'].oshiSkill.run(e._effectContext(0, {})), (req) => {
      if (req.kind === 'chooseCard') sawSkip = req.buildOptions().some((o) => o.id === 'skip');
      return null;
    });
    assert(sawSkip, 'hSD15-001: optional skip missing');
    assertEq(p0._deckViewedNeedsShuffle, false, 'hSD15-001: shuffled');

    // hSD16-004: 後攻1T 〈35P〉サーチも optional:true & シャッフル
    e.state.firstPlayer = 1;
    p0.turnCount = 1;
    p0.deck = [fakeCard({ kind: 'support', supportType: 'ファン', name: '35P' })];
    sawSkip = false;
    driveScript(defs['hSD16-004'].collabEffect.run(e._effectContext(0, { sourceHolomem: p0.center })), (req) => {
      if (req.kind === 'chooseCard') sawSkip = req.buildOptions().some((o) => o.id === 'skip');
      return null;
    });
    assert(sawSkip, 'hSD16-004: optional skip missing');
    assertEq(p0._deckViewedNeedsShuffle, false, 'hSD16-004: shuffled');
  });

  // 5. トップ閲覧 (hSD02-007, hSD08-002, hSD09-002, hSD10-009, hSD12-001, hSD02-012)
  await testAsync('5. トップ閲覧: 4.1.2.3・revealPicked:false・別名SorAZ・領域保存則', async () => {
    const e = makeFakeEngine(lib, defs);
    const p0 = e.state.players[0];

    // hSD09-002: サマーDebutがいても 4.1.2.3 により「加えない」可能 & 全5枚がボトムへ
    const summerDebut = fakeCard({ kind: 'holomen', bloomLevel: 'Debut', tags: ['サマー'], name: 'S1' });
    p0.deck = [summerDebut, fakeCard({ name: 'A' }), fakeCard({ name: 'B' })];
    let sawSkip = false;
    driveScript(defs['hSD09-002'].collabEffect.run(e._effectContext(0, {})), (req) => {
      if (req.kind === 'chooseCard' && req.title.includes('サマー')) {
        sawSkip = req.buildOptions().some((o) => o.id === 'skip');
        return null;
      }
      return null;
    });
    assert(sawSkip, 'hSD09-002: optional skip missing');
    assertEq(p0.revealed.length, 0, 'hSD09-002: revealed leaked');
    assertEq(p0.deck.length, 3, 'hSD09-002: deck cards lost');

    // hSD02-007: DebutからBloom時 1枚手札 + 残りアーカイブ（recordDeckArchive=1）
    const host = e._createHolomem(fakeCard({ bloomLevel: 'Debut' }), 1);
    host.stack.unshift(lib.getByNumber('hSD02-007'));
    p0.deck = [fakeCard({ name: 'Keep' }), fakeCard({ name: 'Mill' })];
    p0.archive = [];
    p0.hand = [];
    p0.deckArchivedThisTurn = 0;
    driveScript(defs['hSD02-007'].bloomEffect.run(e._effectContext(0, { sourceHolomem: host })), (req) => req.buildOptions()[0].value);
    assertEq(p0.hand.length, 1, 'hSD02-007: hand +1');
    assertEq(p0.archive.length, 1, 'hSD02-007: archive +1');
    assertEq(p0.deckArchivedThisTurn, 1, 'hSD02-007: recordDeckArchive');

    // hSD10-009: 公開しないピック (revealPicked=false) + 残りをデッキ戻しシャッフル
    const e2 = makeFakeEngine(lib, defs);
    const q0 = e2.state.players[0];
    const q1 = e2.state.players[1];
    q1.hand = [fakeCard(), fakeCard()];
    q0.deck = [fakeCard({ name: 'X' }), fakeCard({ name: 'Y' }), fakeCard({ name: 'Z' })];
    driveScript(defs['hSD10-009'].collabEffect.run(e2._effectContext(0, {})), (req) => req.buildOptions()[0].value);
    assertEq(q0.hand.length, 1, 'hSD10-009: picked 1');
    assertEq(q0.deck.length, 2, 'hSD10-009: remaining 2 in deck');
    assertEq(e2.state.knowledge.viewers[1].oppHandKnown.length, 0, 'hSD10-009: 非公開ピックが相手知識に漏れてはいけない');

    // hSD02-012 AI hint: 別名 SorAZ を白上フブキとして数えないが、hSD01-021 は SorAZ を ときのそら/AZKi として認識
    const sorazCard = lib.getByNumber('hSD01-013');
    q0.center = e2._createHolomem(sorazCard, 1);
    assertEq(defs['hSD01-021'].ai.supportValue({ engine: e2, player: q0 }), 24, 'hSD01-021 ai recognizes SorAZ alias');
  });

  // 6. マルチBloomレベル (hBP09-022) & Buzz 修正 (hSD13-001)
  await testAsync('6. マルチBloomレベル & Buzz(hSD13-001) バグ修正検証', async () => {
    const e = makeFakeEngine(lib, defs);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];

    // hSD13-001: Buzz(bloomLevel='1st', buzz=true, color='赤') を正しく受け手候補として認識
    const redBuzz = e._createHolomem(fakeCard({ color: '赤', bloomLevel: '1st', buzz: true }), 1);
    p0.back = [redBuzz];
    assert(defs['hSD13-001'].onDamageOshiSkill.canUse(e, 0), 'hSD13-001: red Buzz must be eligible!');
    const redirected = driveScript(
      defs['hSD13-001'].onDamageOshiSkill.redirect(e._effectContext(0, {})),
      (req) => req.buildOptions()[0].value,
    );
    assertEq(redirected, redBuzz, 'hSD13-001: redirected to red Buzz');

    // マルチBloomレベル: bloomLevelAliases:['2nd'] を付けた1stホロメンを「2ndホロメン」として認識
    const aliased1st = e._createHolomem(fakeCard({ bloomLevel: '1st', tags: ['4期生'] }), 1);
    aliased1st.bloomLevelAliases = ['2nd'];
    p1.back = [aliased1st];
    assertEq(defs['hSD19-008'].arts['萌え萌えギュン'].dmgBonus(e._effectContext(0, { sourceHolomem: (() => { p0.collab = e._createHolomem(fakeCard(), 1); return p0.collab; })() })), 20, 'hSD19-008: sees bloomLevelAliases 2nd');
    assertEq(defs['hSD17-010'].ai.supportValue({ engine: e, player: p0 }), 22, 'hSD17-010 AI: sees non-Debut');
    // Q1/Q204/Q755: 推しスキルは対象不在でも宣言可（canUse撤去・AIは aiSkip で判断）
    assert(!defs['hSD12-001'].spOshiSkill.canUse || defs['hSD12-001'].spOshiSkill.canUse(e, 0), 'hSD12-001 SP usable even with empty archive');
    assertEq(defs['hSD12-001'].spOshiSkill.aiSkip(e, 0), true, 'hSD12-001 SP aiSkip when no valid target/support');

    // hSD02-013: 別名〈百鬼あやめ〉+ マルチ1st以上
    const ayameAlias = e._createHolomem(fakeCard({ name: '別名', nameAliases: ['百鬼あやめ'], bloomLevel: 'Debut' }), 1);
    ayameAlias.bloomLevelAliases = ['2nd'];
    assertEq(defs['hSD02-013'].attached.artsPlus(ayameAlias, e), 20, 'hSD02-013: alias + multi-bloom = +20');

    // hSD03-014 & hSD07-015: attachRule alias
    assert(defs['hSD03-014'].attachRule.canAttach(e._createHolomem(fakeCard({ name: 'X', nameAliases: ['猫又おかゆ'] }), 1)), 'hSD03-014 alias attach');
    assert(defs['hSD07-015'].attachRule.canAttach(e._createHolomem(fakeCard({ name: 'X', nameAliases: ['不知火フレア'] }), 1)), 'hSD07-015 alias attach');
  });

  // 7. エール色エイリアス (hSD03-006 / hSD03-009 / hSD03-013 / hSD12-010)
  await testAsync('7. エール色エイリアス(cheerColorAlias) 反映検証', async () => {
    const e = makeFakeEngine(lib, defs);
    const p0 = e.state.players[0];
    // 装着ツールによる 赤エール -> 青 扱いエイリアス
    e.registry.register('FAKE_ALIAS_TOOL', {
      attached: { cheerColorAlias: (_h, ch) => (ch.color === '赤' ? ['青'] : []) },
    });
    const host = e._createHolomem(fakeCard({ name: '別名おかゆ', nameAliases: ['猫又おかゆ'] }), 1);
    host.attachments.push({ number: 'FAKE_ALIAS_TOOL', name: 'エイリアスツール', kind: 'support', supportType: 'ツール' });
    const redCheer = fakeCheer('赤', 1);
    host.cheers.push(redCheer);
    p0.center = host;

    assert(defs['hSD03-013'].cheerArchiveReplace.canReplace(redCheer, host, e), 'hSD03-013: nameAlias + cheerColorAlias');

    // hSD03-006: 赤エールを青エールとしてコストアーカイブ可能（相手バック0人でも安全に完走）
    p0.back = [];
    const oppCenter = e._createHolomem(fakeCard({ hp: 100 }), 1);
    e.state.players[1].center = oppCenter;
    e.state.players[1].back = [];
    driveScript(defs['hSD03-006'].arts['しゃー'].run(e._effectContext(0, { sourceHolomem: host })), (req) => {
      if (req.kind === 'confirm') return true;
      const opts = req.buildOptions();
      return opts.length > 0 ? opts[0].value : null;
    });
    assertEq(host.cheers.length, 0, 'hSD03-006: aliased cheer archived');
    assertEq(oppCenter.damage, 10, 'hSD03-006: dealt 10 special dmg');

    // hSD12-010: 紫として扱う赤エールは「紫以外」コストにならない
    e.registry.register('FAKE_PURPLE_TOOL', {
      attached: { cheerColorAlias: (_h, ch) => (ch.color === '赤' ? ['紫'] : []) },
    });
    const bijou = e._createHolomem(lib.getByNumber('hSD12-010'), 1);
    bijou.attachments.push({ number: 'FAKE_PURPLE_TOOL', name: '紫エイリアス', kind: 'support', supportType: 'ツール' });
    bijou.cheers.push(fakeCheer('赤', 2));
    p0.archive = [fakeCard({ kind: 'holomen' })];
    let prompted = false;
    driveScript(defs['hSD12-010'].arts['Your Princess AWAKENS!'].run(e._effectContext(0, { sourceHolomem: bijou })), () => {
      prompted = true;
      return false;
    });
    assert(!prompted, 'hSD12-010: purple-aliased red cheer must not qualify as non-purple');
  });

  // 8. hSD13-012 damageImmune (-1000000 ハック廃止)
  await testAsync('8. hSD13-012: damageImmune によるバック特殊ダメージ無効', async () => {
    const e = makeFakeEngine(lib, defs);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    e.state.turnPlayer = 1; // 相手ターン
    const gigi = e._createHolomem(lib.getByNumber('hSD13-012'), 1);
    gigi.stack.push(fakeCard({ bloomLevel: 'Debut' }));
    const backTarget = e._createHolomem(fakeCard({ hp: 100 }), 1);
    const centerTarget = e._createHolomem(fakeCard({ hp: 100 }), 1);
    p0.center = centerTarget;
    p0.back = [gigi, backTarget];
    const info = { kind: 'special', defIdx: 0, target: backTarget, reactor: gigi, dmg: 30 };
    assert(defs['hSD13-012'].onDamageReceivedReact.canUse(e, info), 'canUse should be true');
    const newDmg = defs['hSD13-012'].onDamageReceivedReact.apply(e, info);
    assertEq(newDmg, 0, 'initial hit negated');
    assert(e.state.modifiers.some((m) => m.kind === 'damageImmune'), 'uses damageImmune, not -1000000');
    assertEq(e._applyDamageReceived(backTarget, 50, 'special', p1.center), 0, 'subsequent back special dmg negated');
    assertEq(e._applyDamageReceived(centerTarget, 50, 'special', p1.center), 50, 'center special dmg unaffected');
  });

  // 9. デッキ上ミル (hSD18-001 / hSD15-007) + recordDeckArchive + AIヒント
  await testAsync('9. hSD18-001 / hSD15-007 デッキ上アーカイブ & AIヒント動作', async () => {
    const e = makeFakeEngine(lib, defs);
    const p0 = e.state.players[0];
    p0.deck = [fakeCard({ name: 'M1' }), fakeCard({ name: 'M2' }), fakeCard({ name: 'D1' })];
    p0.deckArchivedThisTurn = 0;
    driveScript(defs['hSD18-001'].oshiSkill.run(e._effectContext(0, {})), null);
    assertEq(p0.archive.length, 2, 'hSD18-001: 2 milled');
    assertEq(p0.hand.length, 1, 'hSD18-001: 1 drawn');
    assertEq(p0.deckArchivedThisTurn, 2, 'hSD18-001: recordDeckArchive=2');

    // AI hints
    assertEq(defs['hSD01-019'].ai.supportValue({ engine: e, player: p0 }), 0, 'hSD01-019 AI skips with 0 cheers');
    p0.hand = [fakeCard()];
    assert(defs['hSD02-006'].ai.confirmValue({ engine: e, idx: 0 }) < 0, 'hSD02-006 AI avoids discarding last card');
    p0.hand.push(fakeCard());
    assert(defs['hSD02-006'].ai.confirmValue({ engine: e, idx: 0 }) > 0, 'hSD02-006 AI accepts with 2+ cards');
  });

  // 10. 移動禁止 (5.29 cannotMoveFrontline): hSD01-009 / hSD07-001 / hSD13-002
  await testAsync('10. 前衛移動禁止 (5.29): hSD13-002 swapStage / hSD01-009 moveToBack', async () => {
    const e = makeFakeEngine(lib, defs);
    const p0 = e.state.players[0];
    const p1 = e.state.players[1];
    const c = e._createHolomem(fakeCard({ name: 'C' }), 1);
    const col = e._createHolomem(fakeCard({ name: 'Col' }), 1);
    p1.center = c;
    p1.collab = col;
    e.state.modifiers.push({ duration: 'turn', kind: 'cannotMoveFrontline', ownerIdx: 1, match: (h) => h === c });
    driveScript(defs['hSD13-002'].oshiSkill.run(e._effectContext(0, {})), null);
    assertEq(p1.center, c, 'hSD13-002: cannotMoveFrontline blocks swap');

    p0.collab = c;
    p0.back = [];
    e.state.modifiers = [{ duration: 'turn', kind: 'cannotMoveFrontline', ownerIdx: 0, match: (h) => h === c }];
    const ctx0 = e._effectContext(0, { sourceHolomem: c });
    ctx0.moveToBack(c);
    assertEq(p0.collab, c, 'moveToBack blocked by cannotMoveFrontline');
  });

  // 11. hPR-001 エールデッキサーチ + Q751 強制シャッフル (候補0件でもシャッフル)
  await testAsync('11. hPR-001: 奇数出目・候補0件でもエールデッキ強制シャッフル (Q751)', async () => {
    const e = makeFakeEngine(lib, defs);
    const p0 = e.state.players[0];
    p0.back = [e._createHolomem(fakeCard(), 1)];
    p0.cheerDeck = [fakeCheer('緑', 1), fakeCheer('黄', 2)]; // 赤/青なし
    e.state.modifiers.push({ duration: 'turn', kind: 'diceFixed', once: true, value: 3, ownerIdx: 0 });
    const logsBefore = e.state.logs.length;
    driveScript(defs['hPR-001'].collabEffect.run(e._effectContext(0, {})), (req) => {
      if (req.kind === 'confirm') return true;
      return null;
    });
    assert(e.state.logs.slice(logsBefore).some((l) => l.includes('エールデッキをシャッフル')), 'hPR-001: cheerDeck shuffled even with 0 matches');
  });

  const failed = results.filter((r) => !r.ok);
  return { results, failed };
}
