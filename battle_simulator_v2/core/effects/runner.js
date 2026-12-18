/**
 * 効果ジェネレータランナー (Phase 3-B / 設計書 §3.2)
 *
 * - ジェネレータ駆動 (_runEffect / _stepEffect)
 * - 複数選択 (_applyMultiSelect)
 * - 同時誘発の解決順選択 (_runOrderedTriggers / 10.6.3 / Q257, Q259, Q587)
 * - サーチ確認後シャッフル保証 (5.6.1.1 / Q751)
 * - 任意コスト不能時のロールバック連携 (10.4.2.2)
 * - chooseMode ヘルパー
 */

import { EffectContext } from './context.js';
import { KnowledgeTracker } from '../knowledge.js';

/**
 * 効果（ジェネレータ）を実行する。yield された選択要求は決定ポイントに変換し、
 * 選択後に再開する。完了したら after() を呼ぶ。
 */
export function runEffect(engine, effectDef, ctxOpts, after) {
  let runCtx = ctxOpts.ctx || null;
  const done = () => {
    for (let pi = 0; pi < engine.state.players.length; pi++) {
      const p = engine.state.players[pi];
      if (p._deckViewedNeedsShuffle) {
        p._deckViewedNeedsShuffle = false;
        engine._shuffle(p.deck);
        if (engine.state.knowledge) {
          KnowledgeTracker.notifyShuffleDeck(engine.state.knowledge, {
            ownerIdx: pi,
            deckCards: p.deck,
          });
        }
        engine.log(`${p.name}: デッキをシャッフル（サーチ確認後）`);
      }
    }
    // 10.4.2.2: 効果実行中にコスト支払い不能ロールバックが要求された場合、トランザクションを復元して終了
    if (runCtx?._costRollbackRequested && ctxOpts._costSnapshot) {
      engine._restoreCostSnapshot(ctxOpts._costSnapshot);
      engine.log('コストを支払えないため、プレイを取り消し直前の状態へ戻した (10.4.2.2)');
      after();
      return;
    }
    // 「自分の○○ホロメンの能力でエールをアーカイブした時」枚数ぶんのSP推しスキル（hSD11-001）
    if (runCtx && runCtx._flowGlowArchiveCount > 0 &&
        engine.registry.get(engine.state.players[runCtx.playerIdx]?.oshi?.number)?.onCheerArchivedBatchOshiSkill) {
      stepEffect(engine, engine._cheerArchiveBatchGen(runCtx), undefined, after);
      return;
    }
    after();
  };

  if (!effectDef?.run) {
    done();
    return;
  }
  const ctx = ctxOpts.ctx || new EffectContext(engine, ctxOpts.playerIdx, ctxOpts);
  runCtx = ctx;
  if (ctxOpts._costSnapshot) ctx._costRollbackArmed = true;
  let gen;
  try {
    gen = effectDef.run(ctx);
  } catch (e) {
    if (ctx._costRollbackRequested && ctxOpts._costSnapshot) {
      engine._restoreCostSnapshot(ctxOpts._costSnapshot);
      engine.log('コストを支払えないため、プレイを取り消し直前の状態へ戻した (10.4.2.2)');
      after();
      return;
    }
    engine.log(`⚠️ 効果の開始に失敗: ${e.message}`);
    done();
    return;
  }
  if (!gen || typeof gen.next !== 'function') {
    done();
    return;
  }
  stepEffect(engine, gen, undefined, done, { ctx, costSnapshot: ctxOpts._costSnapshot });
}

/** 複数選択(chooseCards)の決定ポイントへの apply: トグルで選択を出し入れ、confirm で確定して配列で resume。 */
export function applyMultiSelect(engine, pending, action) {
  const ms = pending.multiSelect;
  if (action.confirm || action.id === 'confirm') {
    if (ms.selected.length < ms.min || ms.selected.length > ms.max) {
      engine.state.pending = pending;
      return;
    }
    const byId = new Map(pending.options.map((o) => [o.id, o.value]));
    pending.resume(ms.selected.map((id) => byId.get(id)));
    return;
  }
  const i = ms.selected.indexOf(action.id);
  if (i >= 0) ms.selected.splice(i, 1);
  else if (ms.selected.length < ms.max) ms.selected.push(action.id);
  engine.state.pending = pending;
}

export function stepEffect(engine, gen, input, after, meta = {}) {
  let r;
  try {
    r = gen.next(input);
  } catch (e) {
    if (meta.ctx?._costRollbackRequested && meta.costSnapshot) {
      engine._restoreCostSnapshot(meta.costSnapshot);
      engine.log('コストを支払えないため、プレイを取り消し直前の状態へ戻した (10.4.2.2)');
      after();
      return;
    }
    engine.log(`⚠️ 効果の実行中にエラー: ${e.message}`);
    console.error(e);
    after();
    return;
  }
  if (r.done) {
    after();
    return;
  }
  const request = r.value;
  if (request.kind === 'confirm' && request.activation && engine.confirmOptionalEffects === false) {
    stepEffect(engine, gen, true, after, meta);
    return;
  }
  const options = request.buildOptions();
  if (request.kind === 'chooseCards') {
    const max = Math.min(request.max, options.length);
    const min = Math.min(request.min, options.length);
    if (options.length === 0 || max === 0) { stepEffect(engine, gen, [], after, meta); return; }
    if (min === options.length) { stepEffect(engine, gen, options.map((o) => o.value), after, meta); return; }
    engine.state.pending = {
      type: 'effectChoice',
      player: request.player,
      request,
      options: [...options, { id: 'confirm', label: '✔ 確定', confirm: true }],
      multiSelect: { min, max, selected: [] },
      resume: (cards) => stepEffect(engine, gen, cards, after, meta),
    };
    engine.onChange();
    return;
  }
  const showDeckView = request.deckSearch && (request.displayCards || []).length > 0;
  const onlySkip = options.length === 1 && options[0].id === 'skip';
  if (options.length === 0 || (onlySkip && !showDeckView)) {
    stepEffect(engine, gen, null, after, meta);
    return;
  }
  if (request.kind === 'chooseCard' && options.length === 1 && options[0].card && !showDeckView) {
    stepEffect(engine, gen, options[0].value, after, meta);
    return;
  }
  engine.state.pending = {
    type: 'effectChoice',
    player: request.player,
    request,
    options,
    resume: (value) => stepEffect(engine, gen, value, after, meta),
  };
  engine.onChange();
}

/**
 * 同時に誘発した複数の自動能力（同一プレイヤー所有）を解決する。
 * 2件以上ある時は、所有プレイヤーが解決順を選ぶ (10.6.3 / Q257/Q259/Q587 等)。
 * runners: [{ run, opts, label }]
 */
export function runOrderedTriggers(engine, runners, ownerIdx, after) {
  if (!runners || runners.length <= 1) {
    const run = (i) => {
      if (i >= (runners ? runners.length : 0)) { after(); return; }
      runEffect(engine, { run: runners[i].run }, runners[i].opts, () => run(i + 1));
    };
    run(0);
    return;
  }
  const remaining = runners.slice();
  const step = () => {
    if (remaining.length === 0) { after(); return; }
    if (remaining.length === 1) {
      const r = remaining.shift();
      runEffect(engine, { run: r.run }, r.opts, step);
      return;
    }
    engine.state.pending = {
      type: 'effectChoice',
      player: ownerIdx,
      request: { kind: 'chooseOption', title: '同時に誘発した能力の解決順を選択（先に解決するものを選ぶ）' },
      options: remaining.map((r, i) => ({ id: `order_${i}`, label: r.label || `能力${i + 1}`, value: i })),
      resume: (idx) => {
        const r = remaining.splice(idx, 1)[0];
        runEffect(engine, { run: r.run }, r.opts, step);
      },
    };
    engine.onChange();
  };
  step();
}

/**
 * モード選択ヘルパー（engine / runner 共通利用）
 * modes: [{ label, value?, canUse?(ctx)?, *run?(ctx)? }]
 */
export function* chooseModeRunner(ctx, modes, { title = 'モードを選択', optional = false } = {}) {
  const usable = (modes || []).filter((m) => !m.canUse || m.canUse(ctx));
  if (usable.length === 0) return null;
  const chosen = yield {
    kind: 'chooseOption',
    player: ctx.playerIdx,
    title,
    buildOptions: () => [
      ...usable.map((m, i) => ({ id: `mode_${i}`, label: m.label || `モード${i + 1}`, value: m })),
      ...(optional ? [{ id: 'skip', label: '選ばない', value: null }] : []),
    ],
  };
  if (!chosen) return null;
  if (chosen.run) return yield* chosen.run(ctx);
  return chosen.value !== undefined ? chosen.value : chosen;
}
