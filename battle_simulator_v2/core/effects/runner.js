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

const TRIGGER_KEY_LABELS = {
  onArtsUse: 'アーツ使用時',
  onAllyArtsUse: '味方のアーツ使用時',
  onHostArtsUse: 'アーツ使用時',
  onArtsNth: 'アーツ使用回数時',
  onArtsDamageReceived: 'アーツダメージを受けた時',
  onDamageDealt: 'ダメージを与えた時',
  onCollab: 'コラボ時',
  onHostCollab: 'コラボ時',
  onMoveToCollab: 'コラボポジション移動時',
  onEnter: '登場時',
  onBloom: 'Bloom時',
  onAttach: '装着時',
  onAttached: '装着時',
  onDown: 'ダウン時',
  onHostDown: 'ダウン時',
  onOpponentDown: '相手ダウン時',
  onDownDealt: 'アーツでダウンさせた時',
  onAnyDown: 'ダウン監視',
  onBeforeDownProcess: 'ダウン前割り込み',
  onSpecialDamageDealt: '特殊ダメージ時',
  onReturnedToDeck: 'デッキに戻った時',
  onBatonMove: 'バトンタッチ移動時',
  onBatonTouch: 'バトンタッチ時',
  onSupportPlayed: 'サポート使用時',
  onSupportArchived: 'サポートアーカイブ時',
  onArchivedFromHoloPower: 'ホロパワーからアーカイブ時',
  onOshiSkillUsed: '推しスキル使用時',
  onResetStepStart: 'リセットステップ開始時',
  onResetStepEnd: 'リセットステップ終了時',
  onDrawStepStart: 'ドローステップ開始時',
  onDrawStepEnd: 'ドローステップ終了時',
  onCheerStepStart: 'エールステップ開始時',
  onCheerStepEnd: 'エールステップ終了時',
  onMainStepStart: 'メインステップ開始時',
  onMainStepEnd: 'メインステップ終了時',
  onPerformanceStepStart: 'パフォーマンスステップ開始時',
  onPerformanceStepEnd: 'パフォーマンスステップ終了時',
  onOpponentPerformanceEnd: '相手パフォーマンス終了時',
  onEndStepStart: 'エンドステップ開始時',
  onTurnEnd: 'ターン終了時',
  onGameStart: 'ゲーム開始前',
};

const CATEGORY_LABELS = {
  bloom: 'Bloom時',
  collab: 'コラボ時',
  gift: 'ギフト',
  support: 'サポート',
  oshi: '推しスキル',
  spOshi: 'SP推しスキル',
  oshiStage: '推しステージスキル',
  art: 'アーツ',
  activated: '起動能力',
  attach: '装着時',
  trigger: '自動誘発',
};

/**
 * 誘発能力ラベルの日本語整形＋メタデータ抽出（runner / check-timing 共通）。
 * 例: "角巻わためのハンマー: onArtsUse" -> { label: "角巻わためのハンマー: アーツ使用時", cardNumber, cardName, categoryLabel: "アーツ使用時" }
 */
export function formatTriggerMeta(rawLabel, opts = {}) {
  const srcCard = opts?.sourceCard || opts?.sourceHolomem?.stack?.[0] || null;
  let cardNumber = srcCard?.number ?? null;
  let cardName = srcCard?.name ?? null;
  let categoryLabel = null;
  let label = typeof rawLabel === 'string' ? rawLabel.trim() : '';

  const colonMatch = /^(.+?):\s*(.+)$/.exec(label);
  if (colonMatch) {
    const prefix = colonMatch[1].trim();
    const suffix = colonMatch[2].trim();
    if (!cardName) cardName = prefix;
    if (TRIGGER_KEY_LABELS[suffix]) {
      categoryLabel = TRIGGER_KEY_LABELS[suffix];
      label = `${prefix}: ${categoryLabel}`;
    } else {
      const parenMatch = /（([^）]+)）$/.exec(suffix);
      if (parenMatch) categoryLabel = parenMatch[1];
      else if (suffix.includes('コラボエフェクト')) categoryLabel = 'コラボエフェクト';
      else if (suffix.includes('ブルームエフェクト')) categoryLabel = 'ブルームエフェクト';
      else categoryLabel = suffix;
    }
  } else {
    const parenOnlyMatch = /^(.+?)（([^）]+)）$/.exec(label);
    if (parenOnlyMatch) {
      if (!cardName) cardName = parenOnlyMatch[1].trim();
      categoryLabel = parenOnlyMatch[2].trim();
    } else if (TRIGGER_KEY_LABELS[label]) {
      categoryLabel = TRIGGER_KEY_LABELS[label];
      label = cardName ? `${cardName}: ${categoryLabel}` : categoryLabel;
    } else if (label && opts?.effectTitle && opts.effectTitle !== label && (!cardName || label === cardName)) {
      categoryLabel = opts.effectTitle;
      label = `${label}: ${opts.effectTitle}`;
    } else if (!label && cardName) {
      const title = opts?.effectTitle || CATEGORY_LABELS[opts?.effectCategory] || '';
      label = title ? `${cardName}: ${title}` : cardName;
      categoryLabel = title || null;
    }
  }

  if (!categoryLabel) {
    categoryLabel = CATEGORY_LABELS[opts?.effectCategory] || opts?.effectTitle || '自動誘発';
  }
  if (!cardName && label) cardName = label;
  return {
    label: label || '自動能力',
    cardNumber,
    cardName: cardName || null,
    categoryLabel,
  };
}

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

/** distinctBy 用キー取得（プロパティ名文字列 or 関数） */
export function distinctKeyOf(card, distinctBy) {
  if (!card || !distinctBy) return null;
  if (typeof distinctBy === 'function') return distinctBy(card);
  return card[distinctBy];
}

/** 複数選択(chooseCards)の現在選択配列が枚数・重複・カスタム条件を満たしているか */
export function isMultiSelectionValid(ms, options, selectedIds = ms?.selected || []) {
  if (!ms) return false;
  const byId = new Map((options || []).map((o) => [o.id, o.value]));
  const picked = selectedIds.map((id) => byId.get(id)).filter((v) => v !== undefined);
  if (picked.length !== selectedIds.length) return false;
  if (picked.length === 0 && ms.allowEmpty) return true;
  if (picked.length < ms.min || picked.length > ms.max) return false;
  if (ms.distinctBy) {
    const seen = new Set();
    for (const c of picked) {
      const k = distinctKeyOf(c, ms.distinctBy);
      if (k !== null && k !== undefined && seen.has(k)) return false;
      seen.add(k);
    }
  }
  if (typeof ms.validateSelection === 'function' && !ms.validateSelection(picked)) return false;
  return true;
}

/** 複数選択(chooseCards)の決定ポイントへの apply: トグルで選択を出し入れ、confirm で確定して配列で resume。 */
export function applyMultiSelect(engine, pending, action) {
  const ms = pending.multiSelect;
  if (action.id === 'skip' && (ms.min === 0 || ms.allowEmpty)) {
    pending.resume([]);
    return;
  }
  if (action.confirm || action.id === 'confirm') {
    if (!isMultiSelectionValid(ms, pending.options)) {
      engine.state.pending = pending;
      return;
    }
    const byId = new Map(pending.options.map((o) => [o.id, o.value]));
    pending.resume(ms.selected.map((id) => byId.get(id)));
    return;
  }
  const i = ms.selected.indexOf(action.id);
  if (i >= 0) {
    ms.selected.splice(i, 1);
  } else if (ms.selected.length < ms.max) {
    if (ms.distinctBy) {
      const byId = new Map(pending.options.map((o) => [o.id, o.value]));
      const candKey = distinctKeyOf(byId.get(action.id), ms.distinctBy);
      const dup = candKey !== null && candKey !== undefined && ms.selected.some((sid) => distinctKeyOf(byId.get(sid), ms.distinctBy) === candKey);
      if (dup) {
        engine.state.pending = pending;
        return;
      }
    }
    ms.selected.push(action.id);
  }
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
  if (request && !request.sourceMeta && meta.ctx && typeof meta.ctx._buildSourceMeta === 'function') {
    request.sourceMeta = meta.ctx._buildSourceMeta();
  }
  if (request.kind === 'confirm' && request.activation && engine.confirmOptionalEffects === false) {
    stepEffect(engine, gen, true, after, meta);
    return;
  }
  const options = request.buildOptions();
  if (request.kind === 'chooseCards') {
    const max = Math.min(request.max, options.length);
    const min = Math.min(request.min, options.length);
    const hasConstraint = !!(request.allowEmpty || request.distinctBy || request.validateSelection);
    const showDeckView = request.deckSearch && (request.displayCards || []).length > 0;
    if ((options.length === 0 && !showDeckView) || (max === 0 && !showDeckView)) {
      stepEffect(engine, gen, [], after, meta);
      return;
    }
    if (options.length > 0 && min === options.length && !hasConstraint && !showDeckView) {
      stepEffect(engine, gen, options.map((o) => o.value), after, meta);
      return;
    }
    const extraOpts = [
      ...(min === 0 || request.allowEmpty
        ? [{ id: 'skip', label: request.skipLabel || (request.deckSearch ? '見つからなかったことにする' : '選ばない'), value: null }]
        : []),
      { id: 'confirm', label: '✔ 確定', confirm: true },
    ];
    engine.state.pending = {
      type: 'effectChoice',
      player: request.player,
      request,
      options: [...options, ...extraOpts],
      multiSelect: {
        min,
        max,
        selected: [],
        distinctBy: request.distinctBy || null,
        validateSelection: typeof request.validateSelection === 'function' ? request.validateSelection : null,
        allowEmpty: !!request.allowEmpty,
      },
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
  const emitAbilityIfNeeded = (r) => {
    if (!r || r.skipFxAbility) return;
    const cat = r.opts?.effectCategory;
    if (cat === 'oshi' || cat === 'spOshi' || r.fxType === 'bloomEffect' || r.fxType === 'collabEffect') return;
    const fmt = formatTriggerMeta(r.label, r.opts);
    engine.pushFxEvent?.('ability', {
      ownerIdx: r.opts?.playerIdx ?? ownerIdx,
      cardNumber: fmt.cardNumber,
      cardName: fmt.cardName || '',
      skillName: r.opts?.effectTitle || fmt.categoryLabel || fmt.label || '自動誘発',
      triggerKind: cat || 'trigger',
    });
  };
  if (!runners || runners.length <= 1) {
    const run = (i) => {
      if (i >= (runners ? runners.length : 0)) { after(); return; }
      emitAbilityIfNeeded(runners[i]);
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
      emitAbilityIfNeeded(r);
      runEffect(engine, { run: r.run }, r.opts, step);
      return;
    }
    engine.state.pending = {
      type: 'effectChoice',
      player: ownerIdx,
      request: { kind: 'chooseOption', title: '同時に誘発した能力の解決順を選択（先に解決するものを選ぶ）' },
      options: remaining.map((r, i) => {
        const fmt = formatTriggerMeta(r.label, r.opts);
        return {
          id: `order_${i}`,
          label: fmt.label || `能力${i + 1}`,
          value: i,
          cardNumber: fmt.cardNumber,
          cardName: fmt.cardName,
          categoryLabel: fmt.categoryLabel,
        };
      }),
      resume: (idx) => {
        const r = remaining.splice(idx, 1)[0];
        emitAbilityIfNeeded(r);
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
  const sourceMeta = typeof ctx?._buildSourceMeta === 'function' ? ctx._buildSourceMeta() : null;
  const chosen = yield {
    kind: 'chooseOption',
    player: ctx.playerIdx,
    title,
    sourceMeta,
    buildOptions: () => [
      ...usable.map((m, i) => ({ id: `mode_${i}`, label: m.label || `モード${i + 1}`, value: m })),
      ...(optional ? [{ id: 'skip', label: '選ばない', value: null }] : []),
    ],
  };
  if (!chosen) return null;
  if (chosen.run) return yield* chosen.run(ctx);
  return chosen.value !== undefined ? chosen.value : chosen;
}
