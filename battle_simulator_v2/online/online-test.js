/**
 * オンライン同期モデルの検証（ヘッドレス）。
 * Loopback Net 上に host/guest 2セッションを作り、両者が同じ手ログを購読してフルエンジンを回す。
 * 「責任者が手を書く→全員が同じ順で適用」で、両エンジンの appliedIds が完全一致し、対局が決着するかを確認する。
 */
import { CardLibrary } from '../core/cards.js';
import { Engine } from '../core/engine.js';
import { EffectRegistry } from '../core/effects/registry.js';
import { HeuristicAI } from '../core/ai/heuristic.js';
import { createLoopbackNet } from './net.js';
import { OnlineSession } from './online.js';

async function loadDeck(name) {
  const r = await fetch('../test_deck/' + encodeURIComponent(name) + '.json');
  return r.json();
}

/** 手の責任者（app.js と同じ規則）。 */
function responsibleIdx(state) {
  const pd = state.pending;
  if (!pd) return null;
  if (pd.player != null) return pd.player;
  return state.turnPlayer != null ? state.turnPlayer : 0; // stepPause等は手番側、未確定はホスト
}
function autoId(pd) { return pd.type === 'stepPause' ? 'ok' : (pd.options[0]?.id); }

let pass = 0; let fail = 0;
function check(cond, msg) { if (cond) { pass++; console.log('✅ ' + msg); } else { fail++; console.log('❌ ' + msg); } }

export async function runOnlineSyncTest() {
  const lib = await CardLibrary.load('../../json_file/card_data.json');
  const deckA = await loadDeck('FUWAMOCO');
  const deckB = await loadDeck('ござる');
  const registry = new EffectRegistry();
  const ids = [...new Set([...Object.keys(deckA), ...Object.keys(deckB)])];
  await registry.preload(ids.map((id) => lib.get(id)?.number).filter(Boolean), lib);

  // 2クライアント（同一world＝共有DB）
  const netHost = createLoopbackNet('room-sync');
  const netGuest = createLoopbackNet('room-sync');

  const engines = {}; // role -> engine
  const ais = {};
  const buildEngine = (cfg, who) => {
    const e = new Engine({
      decks: [lib.buildGameDeck(cfg.deckA), lib.buildGameDeck(cfg.deckB)],
      seed: cfg.seed, firstPlayer: cfg.first, names: ['P1', 'P2'], registry,
    });
    e.start();
    engines[who] = e;
    ais[who] = [new HeuristicAI(0), new HeuristicAI(1)];
    return e;
  };

  const sHost = new OnlineSession(netHost, {
    onStart: (cfg) => buildEngine(cfg, 'host'),
    onMove: (seq, id) => applyMove('host', id),
    onError: (m) => console.log('host err:', m),
  });
  const sGuest = new OnlineSession(netGuest, {
    onStart: (cfg) => buildEngine(cfg, 'guest'),
    onMove: (seq, id) => applyMove('guest', id),
    onError: (m) => console.log('guest err:', m),
  });

  function applyMove(who, id) {
    const e = engines[who];
    if (!e) return;
    if (typeof id === 'string' && id.startsWith('__concede:')) { e.concede(Number(id.split(':')[1])); return; }
    try { e.apply(id); } catch (err) { console.log(`${who} apply失敗 ${id}: ${err.message}`); }
  }

  // ルーム作成→参加（両デッキ揃うとホストが status=playing にし、両者 onStart）
  const code = await sHost.host({ name: 'ホスト', deckKey: 'FUWAMOCO', deckMap: deckA });
  await sGuest.join(code, { name: 'ゲスト', deckKey: 'ござる', deckMap: deckB });

  check(!!engines.host && !!engines.guest, '両クライアントでエンジンが構築された（status=playing で同期開始）');
  if (!engines.host || !engines.guest) { console.log(`ONLINE-TEST: ${pass} passed / ${fail} failed`); return; }

  // 新仕様検証: オンライン開始時も seed のみ共有し、両者とも chooseFirstPlayer の選択権勝者が完全一致する
  {
    const hPd = engines.host.state.pending;
    const gPd = engines.guest.state.pending;
    check(engines.host.state.firstPlayer === null && engines.guest.state.firstPlayer === null, 'オンライン開始時は両者とも firstPlayer=null（事前固定なし）');
    check(hPd?.type === 'chooseFirstPlayer' && gPd?.type === 'chooseFirstPlayer', 'オンライン開始時の最初の決定ポイントが chooseFirstPlayer');
    check((hPd?.player === 0 || hPd?.player === 1) && hPd?.player === gPd?.player, `両クライアントで同じ選択権勝者(P${(hPd?.player ?? -1) + 1})が算出された`);
    check(hPd?.options?.length === 2 && !hPd.options.some((o) => o.id === 'random'), '選択肢は先攻/後攻の2択');
  }

  // 保護検証: app.js と同じ「責任者だけが書ける」ガード。相手の番に対戦相手が操作しても無視される。
  const sessByIdxG = { 0: sHost, 1: sGuest };
  const guardedApply = async (myIdx, id) => { // app.js の差し替えapplyと同じ規則
    if (responsibleIdx(engines.host.state) === myIdx) await sessByIdxG[myIdx].writeMove(id);
  };
  {
    const before = engines.host.state.appliedIds.length;
    const owner = responsibleIdx(engines.host.state); // この決定の責任者
    const other = 1 - owner;                          // 相手（操作してはいけない側）
    const pd = engines.host.state.pending;
    const id = pd.type === 'stepPause' ? 'ok' : (pd.options[0]?.id);
    await guardedApply(other, id);   // 相手が操作 → ガードで無視されるべき
    check(engines.host.state.appliedIds.length === before, `相手の番に対戦相手(P${other + 1})が操作しても無視される（手が進まない）`);
    await guardedApply(owner, id);   // 責任者が操作 → 進む
    check(engines.host.state.appliedIds.length === before + 1 && engines.guest.state.appliedIds.length === before + 1, `責任者(P${owner + 1})の操作は両者に反映される`);
  }

  // 対局を進める: ホストのエンジンを基準に、責任者セッションが手を書く（Loopbackは同期発火で両者適用）
  const sessByIdx = { 0: sHost, 1: sGuest };
  let applies = 0;
  while (engines.host.state.phase !== 'ended' && applies < 8000) {
    const st = engines.host.state;
    if (!st.pending) break;
    const ridx = responsibleIdx(st);
    const sess = sessByIdx[ridx];
    const pd = st.pending;
    // app.js と同じ分岐: stepPause/手番非依存は自動('ok'/options[0])、対話的決定はAIが判断。
    let id;
    if (pd.type === 'stepPause' || pd.player == null) {
      id = autoId(pd); // 責任者(turnPlayer)が自動送り
    } else {
      const e = ridx === 0 ? engines.host : engines.guest;
      try { id = ais[ridx === 0 ? 'host' : 'guest'][ridx].choose(e); } catch { id = autoId(pd); }
    }
    if (id == null) break;
    await sess.writeMove(id);
    applies++;
  }

  // 検証: 両エンジンの appliedIds が完全一致 / 決着 / 保存則
  const ha = engines.host.state.appliedIds.join(',');
  const ga = engines.guest.state.appliedIds.join(',');
  check(ha === ga, `両エンジンの手列が完全一致（host ${engines.host.state.appliedIds.length}手 / guest ${engines.guest.state.appliedIds.length}手）`);
  check(engines.host.state.phase === 'ended', `対局が決着した（${applies}手・winner=${engines.host.state.winner}）`);
  check(engines.host.state.winner === engines.guest.state.winner, '勝者が両エンジンで一致');
  const total = (p) => p.deck.length + p.cheerDeck.length + p.hand.length + p.archive.length + p.holoPower.length + p.life.length + p.revealed.length
    + [p.center, p.collab, ...p.back].filter(Boolean).reduce((s, h) => s + h.stack.length + h.cheers.length + h.attachments.length, 0);
  check(engines.host.state.players.every((p) => total(p) === 70), '保存則維持（各70枚）');

  // 観戦者（途中入室）が手ログ再適用で追いつけるか
  const netSpec = createLoopbackNet('room-sync');
  let specEngine = null;
  const sSpec = new OnlineSession(netSpec, {
    onStart: (cfg) => { specEngine = new Engine({ decks: [lib.buildGameDeck(cfg.deckA), lib.buildGameDeck(cfg.deckB)], seed: cfg.seed, firstPlayer: cfg.first, names: ['P1', 'P2'], registry }); specEngine.start(); },
    onMove: (seq, id) => { if (specEngine) { if (id.startsWith && id.startsWith('__concede:')) specEngine.concede(Number(id.split(':')[1])); else { try { specEngine.apply(id); } catch { /* noop */ } } } },
  });
  await sSpec.spectate(code, { name: '観戦' });
  check(specEngine && specEngine.state.appliedIds.join(',') === ha, '途中入室の観戦者が手ログ再適用で同一状態に追いついた');

  await runMidGameSpectatorTest({ lib, registry, deckA, deckB });

  console.log(`\nONLINE-TEST: ${pass} passed / ${fail} failed`);
  if (fail > 0) throw new Error(`${fail} 件失敗`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeoutMs = 3000) {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > timeoutMs) return false; await sleep(5); }
  return true;
}

/**
 * 対局「進行中」に観戦者が途中入室するケース。
 * 実UI（online-ui.js）と同じく onStart は非同期（startGame 内の registry.preload 等を待つ）で、
 * エンジン構築前に届いた手は applyOnlineMove 同様に適用できない（engine=null）条件で検証する。
 *   ①過去の手ログを再適用して追いつくこと ②その後の新しい手も同期し続けて決着まで一致すること
 */
async function runMidGameSpectatorTest({ lib, registry, deckA, deckB }) {
  const world = 'room-midjoin';
  const engines = {};
  const ais = {};
  const build = (cfg) => {
    const e = new Engine({ decks: [lib.buildGameDeck(cfg.deckA), lib.buildGameDeck(cfg.deckB)], seed: cfg.seed, firstPlayer: cfg.first, names: ['P1', 'P2'], registry });
    e.start();
    return e;
  };
  const applyTo = (e, id) => {
    if (!e) return false; // 実UIの applyOnlineMove と同じ: エンジン未構築なら適用できない
    if (typeof id === 'string' && id.startsWith('__concede:')) { e.concede(Number(id.split(':')[1])); return true; }
    try { e.apply(id); } catch (err) { console.log(`apply失敗 ${id}: ${err.message}`); }
    return true;
  };
  const mk = (who) => new OnlineSession(createLoopbackNet(world), {
    onStart: (cfg) => { engines[who] = build(cfg); ais[who] = [new HeuristicAI(0), new HeuristicAI(1)]; },
    onMove: (seq, id) => applyTo(engines[who], id),
  });
  const sHost = mk('host');
  const sGuest = mk('guest');
  const code = await sHost.host({ name: 'ホスト', deckKey: 'FUWAMOCO', deckMap: deckA });
  await sGuest.join(code, { name: 'ゲスト', deckKey: 'ござる', deckMap: deckB });
  const sessByIdx = { 0: sHost, 1: sGuest };

  const step = async () => {
    const st = engines.host.state;
    if (st.phase === 'ended' || !st.pending) return false;
    const ridx = responsibleIdx(st);
    const pd = st.pending;
    let id;
    if (pd.type === 'stepPause' || pd.player == null) id = autoId(pd);
    else {
      const e = ridx === 0 ? engines.host : engines.guest;
      try { id = ais[ridx === 0 ? 'host' : 'guest'][ridx].choose(e); } catch { id = autoId(pd); }
    }
    if (id == null) return false;
    await sessByIdx[ridx].writeMove(id);
    return true;
  };

  // 対局を途中（60手）まで進める
  let n = 0;
  while (n < 60 && await step()) n++;
  check(engines.host.state.phase !== 'ended' && n === 60, `対局進行中（${n}手適用済み・未決着）で観戦者を入室させる`);

  // 観戦者: onStart は非同期（実UIの startGame と同じく await 後にエンジンが出来る）
  let spec = null;
  let dropped = 0;
  const sSpec = new OnlineSession(createLoopbackNet(world), {
    onStart: async (cfg) => { await sleep(30); spec = build(cfg); },
    onMove: (seq, id) => { if (!applyTo(spec, id)) dropped++; },
  });
  const specJoin = sSpec.spectate(code, { name: '観戦' });
  // エンジン構築待ちの最中にも対戦者が手を進める（追いつき中の新着手）
  for (let i = 0; i < 5 && await step(); i++) n++;
  await specJoin;
  await waitFor(() => spec && spec.state.appliedIds.length === engines.host.state.appliedIds.length);
  check(dropped === 0, `エンジン構築前に届いた手を取りこぼさない（取りこぼし ${dropped}手）`);
  check(!!spec && spec.state.appliedIds.join(',') === engines.host.state.appliedIds.join(','),
    `進行中の途中入室で過去の手ログに追いついた（観戦 ${spec?.state.appliedIds.length ?? 0}手 / host ${engines.host.state.appliedIds.length}手）`);

  // 以後の新しい手も同期し続け、決着まで一致する
  let applies = 0;
  while (applies < 8000 && await step()) applies++;
  check(engines.host.state.phase === 'ended', `観戦者入室後も対局が決着まで進んだ（追加 ${applies}手）`);
  check(!!spec && spec.state.appliedIds.join(',') === engines.host.state.appliedIds.join(',')
    && spec.state.winner === engines.host.state.winner, '観戦者が入室後の新しい手も同期し続け、最終状態・勝者が一致');
  await sSpec.leave();
}
