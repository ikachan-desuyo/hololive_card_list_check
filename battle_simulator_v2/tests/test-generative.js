/**
 * 生成AI連携（対戦検証用）の検証テスト。
 * 実際のAPIは使わず、fetch を差し替えた模擬API（Chat Completions 互換の応答）で確認する。
 *   1. URL検証・応答の検証・送信内容（非公開情報と認証情報の扱い）
 *   2. エンジン直結で生成AI同士が最後まで対戦できること
 *   3. 実画面（iframe）: 通常対戦の入口、両側生成AIの完走と結果・リプレイ、失敗時のCPU切り替え、
 *      応答待ち中の投了で通信を取り消すこと、不正URLで開始しないこと
 * 任意: ?mockApi=http://localhost:PORT/v1/chat/completions で、実際のHTTP模擬サーバーとの対戦も確認する。
 */

import { CardLibrary } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { GenerativeAI, validateGenerativeEndpoint } from '../core/ai/generative.js';

const SETTINGS_KEY = 'bsv2_settings';
const REPLAYS_KEY = 'bsv2_replays';
const TEST_KEY = 'test-secret-key-0123';
const TEST_ENDPOINT = 'http://localhost:9/v1/chat/completions';
const results = [];
let failed = 0;

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push(`PASS: ${name} (${Date.now() - t0}ms)`);
  } catch (e) {
    failed++;
    results.push(`TEST FAIL: ${name} -> ${e.message}`);
  }
  console.log(results[results.length - 1]);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(pred, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (pred()) return;
    await sleep(100);
  }
  throw new Error(`timeout waiting for ${label} (${timeoutMs}ms)`);
}

/** 模擬APIの応答: 候補から決定的に選ぶ（複数選択は枚数・重複条件を満たす組を返す） */
function mockChoices(turn, counter) {
  const n = turn.choices.length;
  const sel = turn.selection;
  if (sel.max === 1 && sel.min === 1) return [(counter * 7) % n + 1];
  if (sel.allowEmpty || sel.min === 0) return [];
  const picked = [];
  const seen = new Set();
  for (const c of turn.choices) {
    if (picked.length >= sel.min) break;
    const key = sel.distinctBy ? (c.card?.[sel.distinctBy] ?? c.card?.name ?? c.label) : c.number;
    if (sel.distinctBy && seen.has(key)) continue;
    seen.add(key);
    picked.push(c.number);
  }
  return picked;
}

/**
 * fetch の代わりに使う模擬API。model ごとに挙動を変える。
 *   'broken' → HTTP 500 / 'garbage' → JSONでない本文 / 'hang' → 取り消されるまで応答しない / その他 → 正常
 */
function createMockFetch(log) {
  let counter = 0;
  return async (url, init) => {
    const body = JSON.parse(init.body);
    const turn = JSON.parse(body.messages[1].content);
    log.push({ url: String(url), init, body, turn });
    if (body.model === 'broken') return new Response('error', { status: 500 });
    if (body.model === 'garbage') return jsonResponse('次はこの手です');
    if (body.model === 'hang') {
      return new Promise((_, reject) => {
        const onAbort = () => { log.aborted = (log.aborted || 0) + 1; reject(init.signal.reason); };
        if (init.signal.aborted) onAbort();
        else init.signal.addEventListener('abort', onAbort, { once: true });
      });
    }
    return jsonResponse(JSON.stringify({ choices: mockChoices(turn, counter++) }));
  };
}

function jsonResponse(content) {
  return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  });
}

async function loadDeck(name) {
  const r = await fetch('battle_simulator_v2/test_deck/' + encodeURIComponent(name) + '.json');
  if (!r.ok) throw new Error('デッキ読込不可: ' + name);
  return r.json();
}

async function runEngineGame(lib, registry, dmA, dmB, agents, seed) {
  const engine = new Engine({
    decks: [lib.buildGameDeck(dmA), lib.buildGameDeck(dmB)],
    seed, names: ['A', 'B'], registry, cardLibrary: lib,
  });
  engine.start();
  const signal = new AbortController().signal;
  let steps = 0;
  while (engine.state.pending && engine.state.phase !== 'ended' && steps++ < 5000) {
    const agent = agents[engine.state.pending.player];
    const choice = await agent.choose(engine, signal);
    engine.apply(choice.id);
    if (choice.generated) agent.decisions++;
  }
  return { engine, steps };
}

// ---------------------------------------------------------------- 1. 単体
async function unitTests() {
  await test('URL検証: HTTPS とローカルHTTPのみ、認証情報・クエリ・フラグメントは拒否', () => {
    assert(validateGenerativeEndpoint('https://api.example.com/v1/chat/completions').startsWith('https://'), 'https');
    for (const ok of ['http://localhost:11434/v1/chat/completions', 'http://127.0.0.1:8000/v1/chat/completions', 'http://[::1]:8000/x']) {
      validateGenerativeEndpoint(ok);
    }
    for (const ng of ['', 'localhost:8000', 'http://example.com/v1', 'ftp://localhost/x',
      'https://user:pass@example.com/v1', 'https://example.com/v1?key=abc', 'https://example.com/v1#x']) {
      let threw = false;
      try { validateGenerativeEndpoint(ng); } catch { threw = true; }
      assert(threw, `拒否されるべきURL: ${ng}`);
    }
  });
}

// ---------------------------------------------------------------- 2. エンジン直結
async function engineTests(lib, registry, dmA, dmB) {
  const origFetch = globalThis.fetch;
  try {
    await test('エンジン直結: 生成AI同士が最後まで対戦でき、送信内容に非公開情報と認証情報が無い', async () => {
      const log = [];
      globalThis.fetch = createMockFetch(log);
      const agents = [
        new GenerativeAI({ endpoint: TEST_ENDPOINT, key: TEST_KEY, model: 'mock-a' }),
        new GenerativeAI({ endpoint: TEST_ENDPOINT, key: '', model: 'mock-b' }),
      ];
      const { engine, steps } = await runEngineGame(lib, registry, dmA, dmB, agents, 42);
      assert(engine.state.phase === 'ended', `対戦が終わらない（${steps}手, phase=${engine.state.phase}）`);
      assert(engine.state.winner != null || engine.state.phase === 'ended', '勝敗が無い');
      for (const [i, a] of agents.entries()) {
        assert(!a.failure, `P${i + 1} が失敗扱い: ${a.failure}`);
        assert(a.decisions > 0 && a.requests >= a.decisions, `P${i + 1} 判断回数 ${a.decisions}/${a.requests}`);
      }
      const opponentHandLeaks = log.filter((r) => typeof r.turn.opponent.hand !== 'number');
      assert(opponentHandLeaks.length === 0, '相手の手札の中身を送っている');
      assert(log.every((r) => Array.isArray(r.turn.self.hand)), '自分の手札を送っていない');
      const faceDownLeak = log.some((r) => [r.turn.opponent.center, r.turn.opponent.collab, ...r.turn.opponent.back]
        .some((h) => h?.faceDown && Object.keys(h).length > 1));
      assert(!faceDownLeak, '裏向きのホロメンの中身を送っている');
      for (const r of log) {
        assert(!r.init.body.includes(TEST_KEY), '本文にAPIキーが入っている');
        assert(r.init.credentials === 'omit' && r.init.redirect === 'error', 'credentials/redirect の指定');
      }
      const withKey = log.filter((r) => r.body.model === 'mock-a');
      const noKey = log.filter((r) => r.body.model === 'mock-b');
      assert(withKey.every((r) => r.init.headers.Authorization === `Bearer ${TEST_KEY}`), 'キーのある側に Authorization が無い');
      assert(noKey.every((r) => !('Authorization' in r.init.headers)), 'キーの無い側に Authorization がある');
      console.log(`  engine game: ${steps}手 / 要求 ${log.length}回 / P1 ${agents[0].decisions}判断 P2 ${agents[1].decisions}判断 / winner=${engine.state.winner}`);
    });

    await test('応答の検証: HTTPエラー・JSON以外・候補外の番号は失敗として扱う', async () => {
      const engine = new Engine({
        decks: [lib.buildGameDeck(dmA), lib.buildGameDeck(dmB)],
        seed: 7, names: ['A', 'B'], registry, cardLibrary: lib,
      });
      engine.start();
      // 選択肢が2つ以上ある局面まで進める
      while (engine.state.pending && engine.actions().length < 2 && !engine.state.pending.multiSelect) engine.apply(engine.actions()[0].id);
      const signal = new AbortController().signal;
      const cases = [
        ['broken', /HTTP 500/],
        ['garbage', /JSON/],
      ];
      globalThis.fetch = createMockFetch([]);
      for (const [model, re] of cases) {
        const agent = new GenerativeAI({ endpoint: TEST_ENDPOINT, key: '', model });
        let err = null;
        try { await agent.choose(engine, signal); } catch (e) { err = e; }
        assert(err && re.test(err.message), `${model}: ${err?.message}`);
      }
      globalThis.fetch = async () => jsonResponse('{"choices":[999]}');
      let err = null;
      try { await new GenerativeAI({ endpoint: TEST_ENDPOINT, model: 'x' }).choose(engine, signal); } catch (e) { err = e; }
      assert(err && /無効な候補番号/.test(err.message), `候補外: ${err?.message}`);
      globalThis.fetch = async () => jsonResponse('```json\n{"choices":[1]}\n```');
      const ok = await new GenerativeAI({ endpoint: TEST_ENDPOINT, model: 'x' }).choose(engine, signal);
      assert(ok.generated && ok.id != null, 'コードブロック付きJSONを読めない');
      globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
      err = null;
      try { await new GenerativeAI({ endpoint: TEST_ENDPOINT, model: 'x' }).choose(engine, signal); } catch (e) { err = e; }
      assert(err && /通信に失敗/.test(err.message), `通信失敗: ${err?.message}`);
      // 取り消しは失敗理由ではなく取り消しとして伝わる
      const log = [];
      globalThis.fetch = createMockFetch(log);
      const job = new AbortController();
      const p = new GenerativeAI({ endpoint: TEST_ENDPOINT, model: 'hang' }).choose(engine, job.signal);
      await sleep(20);
      job.abort();
      err = null;
      try { await p; } catch (e) { err = e; }
      assert(err && err.name === 'AbortError' && log.aborted === 1, `取り消し: ${err?.name} ${err?.message}`);
    });
  } finally {
    globalThis.fetch = origFetch;
  }

  const mockApi = new URLSearchParams(location.search).get('mockApi');
  if (mockApi) {
    await test(`HTTP模擬サーバー（${mockApi}）: 生成AI同士が最後まで対戦できる`, async () => {
      const agents = [
        new GenerativeAI({ endpoint: validateGenerativeEndpoint(mockApi), key: TEST_KEY, model: 'mock-a' }),
        new GenerativeAI({ endpoint: validateGenerativeEndpoint(mockApi), key: '', model: 'mock-b' }),
      ];
      const { engine, steps } = await runEngineGame(lib, registry, dmA, dmB, agents, 3);
      assert(engine.state.phase === 'ended', `対戦が終わらない（${steps}手）`);
      assert(agents.every((a) => !a.failure && a.decisions > 0), `失敗: ${agents.map((a) => a.failure).join(' / ')}`);
      console.log(`  http game: ${steps}手 / P1 ${agents[0].requests}回 P2 ${agents[1].requests}回 / winner=${engine.state.winner}`);
    });
  }
}

// ---------------------------------------------------------------- 3. 実画面
function openApp(settings) {
  if (settings) localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  else localStorage.removeItem(SETTINGS_KEY);
  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:1280px;height:800px;border:0;position:fixed;left:-2000px;top:0;';
  const errors = [];
  const fetchLog = [];
  frame.addEventListener('load', () => {
    const w = frame.contentWindow;
    w.addEventListener('error', (ev) => errors.push(`error: ${ev.message}`));
    w.addEventListener('unhandledrejection', (ev) => errors.push(`unhandledrejection: ${ev.reason?.message || ev.reason}`));
    const origErr = w.console.error.bind(w.console);
    w.console.error = (...a) => { errors.push(`console.error: ${a.map(String).join(' ')}`); origErr(...a); };
  });
  frame.src = 'battle_simulator_v2.html';
  document.getElementById('stage').appendChild(frame);
  const h = {
    frame, errors, fetchLog,
    get doc() { return frame.contentDocument; },
    $(sel) { return frame.contentDocument?.querySelector(sel); },
    text(sel) { return h.$(sel)?.textContent || ''; },
    // 生成AIの通信だけ模擬APIへ回す（カードデータ等の読み込みは本物の fetch のまま）
    installMock() {
      const w = frame.contentWindow;
      const real = w.fetch.bind(w);
      const mock = createMockFetch(fetchLog);
      w.fetch = (url, init) => (String(url) === TEST_ENDPOINT ? mock(url, init) : real(url, init));
    },
    async ready() {
      await waitFor(() => h.doc?.readyState === 'complete' && h.$('#deck-p1')?.options.length > 1, 30000, 'setup screen');
      h.installMock();
      h.selectDecks('FUWAMOCO', 'ござる');
    },
    async waitStarted() {
      try {
        await waitFor(() => h.started(), 20000, 'start');
      } catch (e) {
        throw new Error(`${e.message} / setup-error: ${h.text('#setup-error')}`);
      }
    },
    fill(models, endpoint = TEST_ENDPOINT, key = TEST_KEY) {
      h.$('#setup-generative').open = true;
      h.$('#generative-endpoint').value = endpoint;
      h.$('#generative-key').value = key;
      h.$('#generative-model-0').value = models[0] || '';
      h.$('#generative-model-1').value = models[1] || '';
    },
    selectDecks(a, b) {
      for (const [id, name] of [['#deck-p1', a], ['#deck-p2', b]]) {
        const sel = h.$(id);
        const opt = [...sel.options].find((o) => o.textContent.includes(name) || o.value.includes(name));
        if (opt) { sel.value = opt.value; sel.dispatchEvent(new Event('change')); }
      }
    },
    start() { h.$('#start-button').click(); },
    started() { return h.$('#setup-screen')?.style.display === 'none'; },
    ended() { return h.$('#result-overlay')?.classList.contains('active'); },
    async concede(idx) {
      h.$(`#concede-p${idx + 1}-button`).click();
      await waitFor(() => h.$('#app-confirm-modal')?.classList.contains('active'), 3000, 'confirm modal');
      h.$('#app-confirm-ok').click();
    },
    close() { frame.remove(); },
  };
  return h;
}

async function uiTests() {
  const savedSettings = localStorage.getItem(SETTINGS_KEY);
  const savedReplays = localStorage.getItem(REPLAYS_KEY);
  try {
    await test('画面: 設定が無い初回は従来どおり両者手動、モデル未入力の通常対戦は生成AIなしで始まる', async () => {
      const h = openApp(null);
      try {
        await h.ready();
        const active = [...h.doc.querySelectorAll('#setup-ai-buttons button')].map((b) => b.classList.contains('active'));
        assert(active.length === 2 && !active[0] && !active[1], `CPU既定 ${JSON.stringify(active)}`);
        assert(!h.$('#setup-generative').open, '生成AI欄が最初から開いている');
        h.start();
        await h.waitStarted();
        await sleep(1500);
        assert(h.$('#generative-ai-status').hidden, '生成AIの状態表示が出ている');
        assert(h.fetchLog.length === 0, '生成AIのAPIを呼んでいる');
        assert(!h.$('#ai-buttons button[data-ai="1"]').disabled, 'CPUボタンが無効');
        assert(h.errors.length === 0, h.errors.join(' | '));
      } finally { h.close(); }
    });

    await test('画面: 不正なURLでは開始せずエラーを出す', async () => {
      const h = openApp({ aiPlayers: [false, false], stepSpeed: 'fast' });
      try {
        await h.ready();
        h.fill(['mock-a', ''], 'http://example.com/v1/chat/completions');
        h.start();
        await waitFor(() => h.text('#setup-error').length > 0, 5000, 'setup error');
        assert(/HTTPS/.test(h.text('#setup-error')), h.text('#setup-error'));
        assert(!h.started(), '開始してしまった');
        assert(!h.$('#start-button').disabled, '開始ボタンが無効のまま');
      } finally { h.close(); }
    });

    await test('画面: 両側生成AIで最後まで対戦し、結果とリプレイにモデルと判断回数が残り、キーとURLは残らない', async () => {
      localStorage.removeItem(REPLAYS_KEY);
      const h = openApp({ aiPlayers: [false, false], stepSpeed: 'fast' });
      try {
        await h.ready();
        h.fill(['mock-a', 'mock-b']);
        h.start();
        await h.waitStarted();
        await waitFor(() => h.fetchLog.length > 0, 20000, 'first request');
        assert(h.$('#ai-buttons button[data-ai="0"]').disabled && h.$('#ai-buttons button[data-ai="1"]').disabled,
          '生成AI側のCPUボタンが無効になっていない');
        assert(/P1 生成AI（mock-a）/.test(h.text('#generative-ai-status')), `状態表示: ${h.text('#generative-ai-status')}`);
        await waitFor(() => h.ended(), 420000, 'game end');
        const res = h.text('#result-generative-ai');
        assert(!h.$('#result-generative-ai').hidden && /P1 生成AI（mock-a）: \d+判断/.test(res) && /P2 生成AI（mock-b）/.test(res), `結果表示: ${res}`);
        assert(!/CPUに切替/.test(res), `切り替えが起きた: ${res}`);
        assert(!/CPUに切替|既存CPUに切り替え/.test(h.text('#log')), 'ログに切り替え');
        h.$('#save-replay-button').click();
        const replays = JSON.parse(localStorage.getItem(REPLAYS_KEY) || '[]');
        const rep = replays[replays.length - 1];
        assert(rep?.generativeAI?.[0]?.model === 'mock-a' && rep.generativeAI[1].model === 'mock-b', 'リプレイにモデルが無い');
        assert(rep.generativeAI[0].decisions > 0 && rep.generativeAI[0].fallback == null, `リプレイの判断回数 ${JSON.stringify(rep.generativeAI)}`);
        const raw = localStorage.getItem(REPLAYS_KEY) + localStorage.getItem(SETTINGS_KEY);
        assert(!raw.includes(TEST_KEY) && !raw.includes('localhost:9'), 'localStorage にキーかURLが残った');
        assert(!h.doc.body.innerText.includes(TEST_KEY), '画面にキーが出ている');
        assert(h.errors.length === 0, h.errors.join(' | '));
        console.log(`  ui game: 要求 ${h.fetchLog.length}回 / ${res.replace(/\n/g, ' ; ')}`);
      } finally { h.close(); }
    });

    await test('画面: 応答失敗した側は既存CPUへ切り替わって対戦が続き、結果に理由が出る', async () => {
      const h = openApp({ aiPlayers: [false, true], stepSpeed: 'fast', aiDifficulty: 'easy' });
      try {
        await h.ready();
        h.fill(['broken', '']);
        h.start();
        await h.waitStarted();
        await waitFor(() => /既存CPUに切り替えました/.test(h.text('#log')), 30000, 'fallback log');
        assert(/CPUに切替（APIから HTTP 500/.test(h.text('#generative-ai-status')), `状態表示: ${h.text('#generative-ai-status')}`);
        const n = h.fetchLog.length;
        assert(n === 1, `切り替え後も呼んでいる/呼び出し回数 ${n}`);
        await waitFor(() => h.ended(), 420000, 'game end (CPU vs CPU)');
        assert(h.fetchLog.length === 1, '切り替え後にAPIを呼んだ');
        assert(/P1 生成AI（broken）: 0判断 \/ 1回呼び出し \/ CPUに切替/.test(h.text('#result-generative-ai')), h.text('#result-generative-ai'));
        assert(h.errors.length === 0, h.errors.join(' | '));
      } finally { h.close(); }
    });

    await test('画面: 応答待ちの間に投了すると通信を取り消し、その後は手を適用しない', async () => {
      const h = openApp({ aiPlayers: [false, false], stepSpeed: 'fast' });
      try {
        await h.ready();
        h.fill(['', 'hang']);
        h.start();
        await h.waitStarted();
        // P2 に2択以上の決定が来るまで、P1（人間）側の決定は画面の選択肢から先頭を押して進める
        await waitFor(() => {
          if (h.fetchLog.length > 0) return true;
          const btn = h.$('#actions button:not([disabled])');
          btn?.click();
          return false;
        }, 60000, 'request to hang model');
        await waitFor(() => /応答待ち/.test(h.text('#generative-ai-status')), 5000, 'waiting status');
        const applied = h.fetchLog.length;
        await h.concede(0);
        await waitFor(() => h.ended(), 10000, 'result after concede');
        await sleep(800);
        assert(h.fetchLog.aborted === 1, `取り消し回数 ${h.fetchLog.aborted}`);
        assert(h.fetchLog.length === applied, '投了後にAPIを呼んだ');
        assert(!/応答待ち|CPUに切替/.test(h.text('#result-generative-ai')), h.text('#result-generative-ai'));
        assert(!/既存CPUに切り替え/.test(h.text('#log')), '取り消しを失敗として記録した');
        assert(h.errors.length === 0, h.errors.join(' | '));
      } finally { h.close(); }
    });
  } finally {
    if (savedSettings == null) localStorage.removeItem(SETTINGS_KEY); else localStorage.setItem(SETTINGS_KEY, savedSettings);
    if (savedReplays == null) localStorage.removeItem(REPLAYS_KEY); else localStorage.setItem(REPLAYS_KEY, savedReplays);
  }
}

async function main() {
  try {
    const lib = await CardLibrary.load('json_file/card_data.json');
    const dmA = await loadDeck('FUWAMOCO');
    const dmB = await loadDeck('ござる');
    const registry = new EffectRegistry();
    const ids = [...new Set([...Object.keys(dmA), ...Object.keys(dmB)])];
    await registry.preload(ids.map((id) => lib.get(id)?.number).filter(Boolean), lib);
    await unitTests();
    await engineTests(lib, registry, dmA, dmB);
    if (new URLSearchParams(location.search).get('ui') !== '0') await uiTests();
  } catch (e) {
    failed++;
    results.push(`TEST FAIL: 初期化 -> ${e.stack || e.message}`);
  }
  const summary = failed ? `TESTS FAILED: ${failed}` : `ALL TESTS PASSED (${results.length})`;
  results.push(summary);
  console.log(summary);
  document.getElementById('out').textContent = results.join('\n');
}

main();
