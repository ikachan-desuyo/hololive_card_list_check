/**
 * Phase 5-UI: CPU AI 難易度4段階UI結線・オンライン保護・context.nameIs null安全ガード 検証テスト
 */

import { EffectContext } from '../core/effects/context.js';
import { AI_DIFFICULTIES, LookaheadAI, createAIForDifficulty } from '../core/ai/lookahead.js';
import { HeuristicAI } from '../core/ai/heuristic.js';
import { createOnlineController, responsibleIdx } from '../ui/online-ui.js';
import { resolveDeckMap } from '../ui/deck-loader.js';

const SETTINGS_KEY = 'bsv2_settings';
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(pred, timeoutMs = 15000, label = 'condition') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (pred()) return;
    await sleep(80);
  }
  throw new Error(`timeout waiting for ${label} (${timeoutMs}ms)`);
}

function createIframe(url) {
  const stage = document.getElementById('stage');
  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:1280px;height:800px;border:0;position:fixed;left:-2000px;top:0;';
  const errors = [];
  const logs = [];
  let hooked = false;
  const hookWin = () => {
    if (hooked) return;
    try {
      const w = frame.contentWindow;
      if (!w) return;
      hooked = true;
      const origErr = w.console.error.bind(w.console);
      w.console.error = (...args) => {
        errors.push(`console.error: ${args.map(String).join(' ')}`);
        origErr(...args);
      };
      const origLog = w.console.log.bind(w.console);
      w.console.log = (...args) => {
        logs.push(args.map(String).join(' '));
        origLog(...args);
      };
      w.addEventListener('error', (ev) => {
        errors.push(`error: ${ev.message || ev.error}`);
      });
      w.addEventListener('unhandledrejection', (ev) => {
        errors.push(`unhandledrejection: ${ev.reason?.message || ev.reason}`);
      });
    } catch { /* ignore */ }
  };
  frame.addEventListener('load', hookWin);
  frame.src = url;
  stage.appendChild(frame);
  // ロード直後からフック試行（初期化中エラーの捕捉確率を高める）
  const hookTimer = setInterval(hookWin, 10);
  return {
    frame,
    errors,
    logs,
    doc: () => frame.contentDocument,
    win: () => frame.contentWindow,
    cleanup: () => {
      clearInterval(hookTimer);
      frame.remove();
    },
  };
}

function activeDifficulty(doc, selector) {
  const actives = [...doc.querySelectorAll(`${selector} button.active`)];
  return actives.map((b) => b.dataset.difficulty);
}

function activeTurns(doc) {
  return [...doc.querySelectorAll('#lookahead-turns-buttons button.active')]
    .map((b) => Number(b.dataset.lookaheadTurns));
}

async function run() {
  const origSettings = localStorage.getItem(SETTINGS_KEY);
  try {
    // 1. context.js nameIs null 安全ガード
    await test('context.nameIs null safety guard', () => {
      const ctx = new EffectContext({}, 0);
      assert(ctx.nameIs(null, 'テスト') === false, 'null card must return false');
      assert(ctx.nameIs(undefined, 'テスト') === false, 'undefined card must return false');
      assert(ctx.nameIs({ name: 'テスト' }, 'テスト') === true, 'exact name match');
      assert(ctx.nameIs({ name: '別名元', nameAliases: ['テスト'] }, 'テスト') === true, 'alias match');
      assert(ctx.nameIs({ name: '別カード' }, 'テスト') === false, 'mismatch returns false');
    });

    // 2. AI_DIFFICULTIES / createAIForDifficulty 契約確認
    await test('AI_DIFFICULTIES and createAIForDifficulty contract', () => {
      for (const k of ['easy', 'normal', 'hard', 'master']) {
        assert(!!AI_DIFFICULTIES[k], `preset missing: ${k}`);
      }
      const easy = createAIForDifficulty(0, 'easy', { seed: 1 });
      assert(easy instanceof HeuristicAI && easy.noiseTemperature > 0, 'easy must be HeuristicAI with noise');
      for (const k of ['normal', 'hard', 'master']) {
        const ai = createAIForDifficulty(0, k, { seed: 1 });
        assert(ai instanceof LookaheadAI, `${k} must be LookaheadAI`);
        assert(ai.determinize === true && ai.useKnowledge === true && ai.useBelief === true, `${k} must be fair determinized AI`);
        assert(ai.difficulty === k, `${k} difficulty id mismatch`);
      }
      const hard = createAIForDifficulty(0, 'hard');
      const master = createAIForDifficulty(0, 'master');
      assert(hard.turns === 2 && hard.samples === 10, `hard preset mismatch: turns=${hard.turns}, samples=${hard.samples}`);
      assert(master.turns === 3 && master.samples === 20 && master.sequentialHalving === true, 'master preset mismatch');
    });

    // 3. セットアップ画面・設定パネルの難易度セレクタ描画と localStorage 保存・復元
    await test('difficulty selectors render, sync, save and restore from localStorage', async () => {
      localStorage.removeItem(SETTINGS_KEY);
      let h = createIframe('battle_simulator_v2.html');
      try {
        await waitFor(
          () => h.logs.some((l) => l.includes('初期化完了')),
          15000,
          'setup init',
        );
        const doc = h.doc();
        const setupBtns = [...doc.querySelectorAll('#setup-difficulty-buttons button[data-difficulty]')];
        const panelBtns = [...doc.querySelectorAll('#difficulty-buttons button[data-difficulty]')];
        assert(setupBtns.length === 4, `setup difficulty buttons count=${setupBtns.length}`);
        assert(panelBtns.length === 4, `panel difficulty buttons count=${panelBtns.length}`);
        assert(
          setupBtns.map((b) => b.dataset.difficulty).join(',') === 'easy,normal,hard,master',
          'setup button order mismatch',
        );
        assert(
          panelBtns.map((b) => b.dataset.difficulty).join(',') === 'easy,normal,hard,master',
          'panel button order mismatch',
        );

        // 既定は hard（2手）
        assert(activeDifficulty(doc, '#setup-difficulty-buttons').join(',') === 'hard', 'default setup must be hard');
        assert(activeDifficulty(doc, '#difficulty-buttons').join(',') === 'hard', 'default panel must be hard');
        assert(activeTurns(doc).join(',') === '2', `default turns for hard should be 2, got ${activeTurns(doc)}`);
        assert(doc.getElementById('setup-difficulty-note').textContent.includes('上級（Hard'), 'setup note missing Hard');
        assert(doc.getElementById('difficulty-note').textContent.includes('上級（Hard'), 'panel note missing Hard');

        // セットアップ画面の master ボタン（内部 span.diff-sub をクリック）
        doc.querySelector('#setup-difficulty-buttons button[data-difficulty="master"] .diff-sub').click();
        assert(activeDifficulty(doc, '#setup-difficulty-buttons').join(',') === 'master', 'setup master active');
        assert(activeDifficulty(doc, '#difficulty-buttons').join(',') === 'master', 'panel master synced');
        assert(activeTurns(doc).join(',') === '3', `master turns should be 3, got ${activeTurns(doc)}`);
        let saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
        assert(saved.aiDifficulty === 'master', `saved master expected, got ${saved.aiDifficulty}`);
        assert(h.errors.length === 0, `errors: ${h.errors.join('; ')}`);
      } finally {
        h.cleanup();
      }

      // リロード相当で localStorage 復元確認
      h = createIframe('battle_simulator_v2.html');
      try {
        await waitFor(() => h.logs.some((l) => l.includes('初期化完了')), 15000, 'reload init');
        const doc = h.doc();
        assert(activeDifficulty(doc, '#setup-difficulty-buttons').join(',') === 'master', 'restored master on setup');
        assert(activeDifficulty(doc, '#difficulty-buttons').join(',') === 'master', 'restored master on panel');
        assert(activeTurns(doc).join(',') === '3', 'restored turns 3');

        // 設定パネルから easy に変更
        doc.querySelector('#difficulty-buttons button[data-difficulty="easy"]').click();
        assert(activeDifficulty(doc, '#setup-difficulty-buttons').join(',') === 'easy', 'setup synced easy');
        assert(activeDifficulty(doc, '#difficulty-buttons').join(',') === 'easy', 'panel easy active');
        assert(activeTurns(doc).length === 0, `easy should have no active lookahead turns, got ${activeTurns(doc)}`);
        let saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
        assert(saved.aiDifficulty === 'easy', 'saved easy');

        // normal → 5手上書き → hard で上書き解除
        doc.querySelector('#setup-difficulty-buttons button[data-difficulty="normal"]').click();
        assert(activeTurns(doc).join(',') === '2', 'normal turns 2');
        doc.querySelector('#lookahead-turns-buttons button[data-lookahead-turns="5"]').click();
        assert(activeTurns(doc).join(',') === '5', 'override turns 5');
        assert(doc.getElementById('difficulty-note').textContent.includes('5手'), 'override note shown');
        saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
        assert(saved.lookaheadTurnsOverride === 5, 'saved turns override 5');
        doc.querySelector('#difficulty-buttons button[data-difficulty="hard"]').click();
        assert(activeTurns(doc).join(',') === '2', 'hard resets override to 2');
        saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
        assert(saved.aiDifficulty === 'hard' && saved.lookaheadTurnsOverride == null, 'override cleared on difficulty change');
        assert(h.errors.length === 0, `errors: ${h.errors.join('; ')}`);
      } finally {
        h.cleanup();
      }
    });

    // 4. URLパラメータ ?difficulty= 反映（localStorage 非破壊）＆後方互換
    await test('?difficulty= overrides UI without mutating localStorage and preserves ?ai/?lookahead', async () => {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ stepSpeed: 'fast', aiDifficulty: 'normal' }));
      for (const diff of ['easy', 'normal', 'hard', 'master']) {
        const h = createIframe(`battle_simulator_v2.html?difficulty=${diff}`);
        try {
          await waitFor(() => h.logs.some((l) => l.includes('初期化完了')), 15000, `diff=${diff}`);
          const doc = h.doc();
          assert(activeDifficulty(doc, '#setup-difficulty-buttons').join(',') === diff, `URL diff=${diff} setup`);
          assert(activeDifficulty(doc, '#difficulty-buttons').join(',') === diff, `URL diff=${diff} panel`);
          const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
          assert(stored.aiDifficulty === 'normal', `localStorage must not be overwritten by ?difficulty=${diff}`);
          assert(h.errors.length === 0, `errors on ?difficulty=${diff}: ${h.errors.join('; ')}`);
        } finally {
          h.cleanup();
        }
      }

      // 後方互換: ?ai=1&lookahead=2 / ?ai=both&lookahead=0 / ?ai=both&lookahead=3
      let h = createIframe('battle_simulator_v2.html?ai=1&lookahead=2');
      try {
        await waitFor(() => h.logs.some((l) => l.includes('初期化完了')), 15000, 'compat ai=1');
        const doc = h.doc();
        assert(doc.querySelector('#setup-ai-buttons button[data-ai="0"]').classList.contains('active'), 'ai=1 activates P1');
        assert(!doc.querySelector('#setup-ai-buttons button[data-ai="1"]').classList.contains('active'), 'ai=1 keeps P2 manual');
        assert(h.errors.length === 0, `errors: ${h.errors.join('; ')}`);
      } finally {
        h.cleanup();
      }

      h = createIframe('battle_simulator_v2.html?ai=both&lookahead=3');
      try {
        await waitFor(() => h.logs.some((l) => l.includes('初期化完了')), 15000, 'compat lookahead=3');
        const doc = h.doc();
        assert(doc.querySelector('#setup-ai-buttons button[data-ai="0"]').classList.contains('active'), 'ai=both P1');
        assert(doc.querySelector('#setup-ai-buttons button[data-ai="1"]').classList.contains('active'), 'ai=both P2');
        assert(activeTurns(doc).join(',') === '3', `lookahead=3 should show 3 turns, got ${activeTurns(doc)}`);
        assert(h.errors.length === 0, `errors: ${h.errors.join('; ')}`);
      } finally {
        h.cleanup();
      }

      h = createIframe('battle_simulator_v2.html?autostart=1&ai=both&lookahead=0&autoplay=8&seed=42');
      try {
        await waitFor(() => h.logs.some((l) => l.includes('autostart 完了')), 20000, 'compat lookahead=0');
        assert(h.doc().getElementById('game-screen').classList.contains('active'), 'game screen active');
        assert(h.errors.length === 0, `errors: ${h.errors.join('; ')}`);
      } finally {
        h.cleanup();
      }
    });

    // 5. 全4難易度で ?autostart=1&ai=both&difficulty=<d>&autoplay=16 がエラー0＆CPU自動進行
    for (const diff of ['easy', 'normal', 'hard', 'master']) {
      await test(`autostart + autoplay=16 + live CPU progress (${diff})`, async () => {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ stepSpeed: 'fast', aiDifficulty: 'hard' }));
        const h = createIframe(`battle_simulator_v2.html?autostart=1&ai=both&difficulty=${diff}&autoplay=16&seed=42`);
        try {
          await waitFor(() => h.logs.some((l) => l.includes('autostart 完了')), 25000, `autostart ${diff}`);
          const doc = h.doc();
          assert(doc.getElementById('game-screen').classList.contains('active'), `${diff} game-screen active`);
          assert(activeDifficulty(doc, '#difficulty-buttons').join(',') === diff, `${diff} active in settings panel`);

          // ソロ時は AI / 難易度 / 先読み / 評価値 セクションが表示状態（display !== 'none'）
          for (const id of ['ai-buttons', 'difficulty-buttons', 'lookahead-turns-buttons', 'show-eval-buttons']) {
            const sec = doc.getElementById(id)?.closest('.settings-section');
            assert(sec && sec.style.display !== 'none', `${diff} solo section ${id} should be visible`);
          }

          // CPU自動進行でログ行が進むことを確認
          const initialLogCount = doc.querySelectorAll('#log div').length;
          const initialStatus = doc.getElementById('status')?.textContent || '';
          await waitFor(
            () => doc.querySelectorAll('#log div').length > initialLogCount
              || (doc.getElementById('status')?.textContent || '') !== initialStatus,
            diff === 'master' ? 12000 : 8000,
            `CPU progress (${diff})`,
          );
          assert(h.errors.length === 0, `console/page errors for ${diff}: ${h.errors.join(' | ')}`);
        } finally {
          h.cleanup();
        }
      });
    }

    // 6. オンラインモード時の AI / 難易度 / 評価値 / 1手戻す 強制無効ガード検証
    await test('online mode guard disables AI, difficulty UI, eval overlay and undo', async () => {
      // 6a. online-ui.js 実行時テスト
      assert(responsibleIdx({ pending: { player: 1 }, turnPlayer: 0 }) === 1, 'responsibleIdx');
      const online = createOnlineController({
        resolveDeckMap,
        startGame: async () => {},
        getEngine: () => null,
        render: () => {},
        onBeforeStart: () => {},
      });
      assert(online.isOnline === false, 'initial offline');
      online.setOnline(true);
      assert(online.isOnline === true, 'setOnline(true)');
      assert(online.hideOpponentChoice({ pending: { player: 0 } }) === true, 'hides opponent choice when online');

      // 6b. app.js ソース契約検証（全ガードが online.isOnline を参照して強制遮断）
      const appSrc = await (await fetch('battle_simulator_v2/ui/app.js')).text();
      assert(appSrc.includes("setSec('ai-buttons', mode === 'solo');"), 'ai-buttons solo-only');
      assert(appSrc.includes("setSec('difficulty-buttons', mode === 'solo');"), 'difficulty-buttons solo-only');
      assert(appSrc.includes("setSec('lookahead-turns-buttons', mode === 'solo');"), 'lookahead-turns-buttons solo-only');
      assert(appSrc.includes("setSec('show-eval-buttons', mode === 'solo');"), 'show-eval-buttons solo-only');
      assert(/function showEvalOn\(\)\s*\{\s*return !online\.isOnline &&/.test(appSrc), 'showEvalOn guards online.isOnline');
      assert(/function aiEnabled\(idx\)\s*\{\s*if \(online\.isOnline\) return false;/.test(appSrc), 'aiEnabled guards online.isOnline');
      assert(/function handleAI\(s\)\s*\{\s*if \(isReplaying \|\| online\.isOnline\) return;/.test(appSrc), 'handleAI guards online.isOnline');
      assert(/function selectDifficulty\(rawDiff\)\s*\{\s*if \(online\.isOnline\) return;/.test(appSrc), 'selectDifficulty guards online.isOnline');
      assert(appSrc.includes('!isReplaying && !online.isOnline && anyHuman && s.phase === \'playing\''), 'undo button hidden when online');
      assert(appSrc.includes('onBeforeStart: () => {\n    aiOverride = [false, false];') || appSrc.includes('aiOverride = [false, false]; // オンラインはAIを動かさない'), 'onBeforeStart disables AI');
      assert(appSrc.includes('createAIForDifficulty(idx, diff, opts)'), 'getAgent wired to createAIForDifficulty');

      // 6c. オンラインでは ?showeval=1 を経由した設定保存があっても showEvalOn がブロックされる前提を確認
      const h = createIframe('battle_simulator_v2.html?showeval=1');
      try {
        await waitFor(() => h.logs.some((l) => l.includes('初期化完了')), 15000, 'showeval init');
        const stored = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
        assert(stored.showEval === true, 'showeval=1 sets localStorage showEval');
        assert(h.errors.length === 0, `errors: ${h.errors.join('; ')}`);
      } finally {
        h.cleanup();
      }
    });
  } finally {
    if (origSettings == null) localStorage.removeItem(SETTINGS_KEY);
    else localStorage.setItem(SETTINGS_KEY, origSettings);
  }

  const out = document.getElementById('out');
  if (failed === 0) {
    results.push(`ALL UI DIFFICULTY TESTS PASSED (${results.length}/${results.length})`);
    out.textContent = results.join('\n');
    console.log(results.join('\n'));
  } else {
    results.push(`UI DIFFICULTY TESTS FAILED (${failed} failed)`);
    out.textContent = results.join('\n');
    console.error(results.join('\n'));
  }
}

run();
