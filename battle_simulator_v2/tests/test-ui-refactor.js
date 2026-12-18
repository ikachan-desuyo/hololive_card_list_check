/**
 * Phase 3-UI: 分割した ui/ サブモジュールの契約テスト
 */

import { CORE_WATCH_FILES, collectBuildStamps, buildChangedAndStore } from '../ui/build-watch.js';
import { TEST_DECKS_FALLBACK, loadDeckSources, resolveDeckMap } from '../ui/deck-loader.js';
import { createOnlineController, responsibleIdx } from '../ui/online-ui.js';
import { optionDnD, createDnDController } from '../ui/pointer-dnd.js';
import { escapeText, cardDetailHtml, showInspector, showArchive, showChooser, setupModals, setupPreview } from '../ui/inspector.js';
import { restartShowAnim, createFxController } from '../ui/fx-overlay.js';

const results = [];
let failed = 0;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function test(name, fn) {
  try {
    await fn();
    results.push(`PASS: ${name}`);
  } catch (e) {
    failed++;
    results.push(`TEST FAIL: ${name} -> ${e.message}`);
  }
}

async function run() {
  // 1. build-watch.js
  await test('CORE_WATCH_FILES contains all ui modules and returns HTTP stamps', async () => {
    const requiredUi = [
      'ui/app.js', 'ui/board.js', 'ui/replays.js',
      'ui/build-watch.js', 'ui/deck-loader.js', 'ui/online-ui.js',
      'ui/pointer-dnd.js', 'ui/inspector.js', 'ui/fx-overlay.js',
    ];
    for (const f of requiredUi) {
      assert(CORE_WATCH_FILES.includes(f), `missing ${f} in CORE_WATCH_FILES`);
    }
    const stamps = await collectBuildStamps([]);
    for (const f of requiredUi) {
      const key = `battle_simulator_v2/${f}`;
      assert(key in stamps, `HEAD stamp missing for ${key}`);
    }
  });

  await test('buildChangedAndStore detects change and ignores new keys', () => {
    const prevRaw = localStorage.getItem('bsv2_buildStamps');
    try {
      localStorage.removeItem('bsv2_buildStamps');
      assert(buildChangedAndStore({ 'battle_simulator_v2/ui/app.js': 't1' }) === false, 'new key must not trigger change');
      assert(buildChangedAndStore({ 'battle_simulator_v2/ui/app.js': 't1', 'battle_simulator_v2/ui/new.js': 'n1' }) === false, 'adding new key must not trigger change');
      assert(buildChangedAndStore({ 'battle_simulator_v2/ui/app.js': 't2' }) === true, 'modified key must trigger change');
    } finally {
      if (prevRaw == null) localStorage.removeItem('bsv2_buildStamps');
      else localStorage.setItem('bsv2_buildStamps', prevRaw);
    }
  });

  // 2. deck-loader.js
  await test('loadDeckSources loads manifest.json and resolveDeckMap resolves test deck', async () => {
    assert(Array.isArray(TEST_DECKS_FALLBACK) && TEST_DECKS_FALLBACK.length > 0, 'fallback list non-empty');
    const sources = await loadDeckSources();
    const firstTest = sources.find((s) => s.key.startsWith('test:'));
    assert(!!firstTest, 'expected at least one test deck');
    const map = await resolveDeckMap(firstTest.key);
    assert(map && typeof map === 'object' && Object.keys(map).length > 0, 'resolved deck map must be non-empty');
    let threw = false;
    try {
      await resolveDeckMap('test:__nonexistent_deck_xyz__');
    } catch {
      threw = true;
    }
    assert(threw, 'missing test deck must throw');
  });

  // 3. pointer-dnd.js
  await test('optionDnD maps key decision points accurately', () => {
    assert(optionDnD({ type: 'placementCenter', player: 0 }, { handIndex: 2 }).src === '0:hand:2', 'placementCenter src');
    assert(optionDnD({ type: 'placementBack', player: 0 }, { id: 'done' }) === null, 'placementBack done is button');
    assert(optionDnD({ type: 'main', player: 1 }, { kind: 'bloom', handIndex: 0, pos: { zone: 'center', index: 0 } }).dsts[0] === '1:mem:center:0', 'bloom dst');
    assert(optionDnD({ type: 'main', player: 0 }, { kind: 'pass' }) === null, 'main pass is button');
    assert(optionDnD({ type: 'main', player: 0 }, { kind: 'oshiSkill' }) === null, 'main oshiSkill is button');
    assert(optionDnD({ type: 'main', player: 0 }, { kind: 'baton', backIndex: 1 }).dsts.length === 2, 'baton dsts');
    const art = optionDnD({ type: 'performance', player: 0 }, { kind: 'art', zone: 'center', target: { zone: 'center' } });
    assert(art.src === '0:center:0' && art.dsts.includes('1:mem:center:0'), 'performance art');
    assert(optionDnD({ type: 'attachCheer', player: 1 }, { pos: { zone: 'back', index: 2 } }).src === '1:revealed:0', 'attachCheer src');
    assert(optionDnD({ type: 'redraw', player: 0 }, { id: 'no' }) === null, 'redraw is button');
    const ctrl = createDnDController({ getEngine: () => null, onChoose: () => {} });
    assert(typeof ctrl.wire === 'function' && typeof ctrl.setupListeners === 'function', 'dnd controller API');
  });

  // 4. inspector.js
  await test('escapeText, cardDetailHtml, modals and preview work with relative paths', () => {
    assert(escapeText('<img onerror="x">&') === '&lt;img onerror="x"&gt;&amp;', 'escapeText failed');
    const html = cardDetailHtml({
      rawType: 'ホロメン',
      color: '赤',
      hp: 120,
      bloomLevel: '1st',
      tags: ['#テスト'],
      keywords: [{ subtype: 'コラボエフェクト', name: 'テスト', text: '効果テキスト' }],
      arts: [{ name: 'パンチ', dmg: 50, dmgPlus: true, cost: ['赤', '無色'], tokkou: [{ color: '青', value: 50 }], text: '追加' }],
      oshiStageText: '常時テキスト',
      oshiSkills: [{ sp: true, text: 'SPテキスト' }],
      supportText: 'サポテキスト',
    });
    assert(html.includes('images/TCG-ColorArtIcon-Red.png'), 'relative cost icon path');
    assert(html.includes('images/tokkou_50_blue.png'), 'relative tokkou icon path');
    assert(!html.includes('src="/images/'), 'must not use leading slash absolute image path');
    assert(html.indexOf('推しステージスキル') < html.indexOf('SP推しスキル'), 'oshi stage skill above oshi skill');

    setupModals();
    setupPreview();
    showInspector({ title: 'テストカード', sections: [{ label: '手札', cards: [{ name: 'A', rawType: 'ホロメン', imageUrl: '' }] }], note: '注記' });
    assert(document.getElementById('inspector-modal').classList.contains('active'), 'inspector active');
    showArchive({ name: 'P1', archive: [] });
    assert(document.getElementById('inspector-body').textContent.includes('空です'), 'empty archive message');
    let picked = null;
    showChooser(10, 10, [{ id: 'a1', label: 'A1' }], '<b>info</b>', (id) => { picked = id; });
    document.querySelector('#chooser button').click();
    assert(picked === 'a1', 'chooser callback invoked');
  });

  // 5. online-ui.js
  await test('responsibleIdx and createOnlineController guard behavior', () => {
    assert(responsibleIdx({ pending: null, turnPlayer: 0 }) === null, 'no pending');
    assert(responsibleIdx({ pending: { player: 1 }, turnPlayer: 0 }) === 1, 'explicit player');
    assert(responsibleIdx({ pending: { player: null }, turnPlayer: 1 }) === 1, 'fallback turnPlayer');
    const online = createOnlineController({
      resolveDeckMap,
      startGame: async () => {},
      getEngine: () => null,
      render: () => {},
      onBeforeStart: () => {},
    });
    online.setupUI();
    assert(online.isOnline === false, 'initial isOnline false');
    assert(online.hideOpponentChoice({ pending: { player: 1 } }) === false, 'offline does not hide');
    online.setOnline(true);
    assert(online.isOnline === true, 'setOnline(true)');
    assert(online.hideOpponentChoice({ pending: { player: 1 } }) === true, 'online hides non-self pending');
    online.setOnline(false);
    assert(online.isOnline === false, 'setOnline(false)');
  });

  // 6. fx-overlay.js
  await test('fx-overlay renders stepBar, dice, toast queue and syncAfterUndo', () => {
    const fx = createFxController({
      sideElFor: (i) => document.getElementById(i === 0 ? 'side-player' : 'side-opponent'),
      selfPlayerIdx: () => 0,
    });
    fx.renderStepBar({ phase: 'setup', step: null });
    assert(document.getElementById('step-bar').textContent.includes('セットアップ'), 'setup chip');
    fx.renderStepBar({ phase: 'playing', step: 'main' });
    assert(document.querySelector('#step-bar .step-chip.active')?.textContent === 'メイン', 'main active chip');
    fx.showDice(6);
    assert(document.getElementById('dice-label').textContent === 'サイコロ: 6', 'dice label');
    assert(document.querySelectorAll('#dice-face .pip:not(.empty)').length === 6, 'dice 6 pips');
    assert(fx.diceShownAt > 0, 'diceShownAt updated');
    fx.resetForNewGame();
    fx.syncAfterUndo({ lastReveal: { seq: 3 }, lastAttack: { seq: 2 }, logs: ['x'], turn: 2, turnPlayer: 1 });
    assert(typeof restartShowAnim === 'function', 'restartShowAnim exported');
  });

  const out = document.getElementById('out');
  if (failed === 0) {
    results.push(`ALL UI REFACTOR TESTS PASSED (${results.length}/${results.length})`);
    out.textContent = results.join('\n');
    console.log(results.join('\n'));
  } else {
    results.push(`UI REFACTOR TESTS FAILED (${failed} failed)`);
    out.textContent = results.join('\n');
    console.error(results.join('\n'));
  }
}

run();
