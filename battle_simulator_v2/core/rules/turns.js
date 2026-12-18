/**
 * ターン進行・ステップ境界・再ループ・追加ターン LIFO (Phase 3-B / 総合ルール 7.2–7.7, 5.26.2, 14.1)
 *
 *   - 全ステップ境界 (reset / draw / cheer / main / performance / end) の開始・終了誘発 + CT
 *   - パフォーマンス終了ループ (7.6.5–7.6.6): ターンプレイヤー側・装着カード含め再ループ
 *   - エンドステップやり直し (7.7.6)
 *   - 追加ターン LIFO スタック (state.extraTurnQueue / 5.26.2)
 *   - extraCheerStep (hBP10-002)
 *   - delayedTriggers (10.8.5 / hBP10-095, hBP10-096)
 *   - 永久循環ガード (14.1)
 *   - stepPause / chooseCenter / endOfTurnOshiSkill の nextSpec 化 (engine.clone() 完全プレーン互換)
 */

import { STEP_NAMES, LOSS_REASONS } from '../constants.js';
import { archiveHoloPower, isFrontlineMoveBlocked, pushRevealed, removeRevealed } from '../zones.js';
import { KnowledgeTracker } from '../knowledge.js';

const MAX_STEP_LOOP_ITERS = 32;

function topCard(holomem) {
  return holomem.stack[0];
}

/** ターン開始 (7.1) */
export function startTurn(engine, playerIdx) {
  const s = engine.state;
  s.turn++;
  s.turnPlayer = playerIdx;
  const p = s.players[playerIdx];
  p.turnCount++;
  p.limitedPlayedThisTurn = 0;
  p.holomemReturnedToDeckThisTurn = false;
  p.usedSupportThisTurn = false;
  p.usedCollabThisTurn = false;
  p.usedBatonTouchThisTurn = false;
  p.cheerArchivedThisTurn = false;
  p.deckArchivedThisTurn = 0;
  p.artsUsedCountThisTurn = 0;
  p.bloomedFromArchiveThisTurn = false;
  p.extraCheerStepQueued = false;
  p.extraCheerStepUsedThisTurn = false;
  p.forcePerformanceStep = false;
  p._oshiReArtsUsedThisTurn = false;
  p.artsUsedNamesThisTurn = [];
  p.centerArtsUsedNamesThisTurn = [];
  p.supportsPlayedThisTurn = [];
  s.players[1 - playerIdx].downedCardsLastOppTurn = [];
  for (const pl of s.players) pl.usedOshiSkillThisTurn = 0;
  engine.log(`―― ターン${s.turn}: ${p.name} のターン ――`);
  engine._detailSnapshot();
  resetStep(engine);
}

/** ステップ境界の「間」（nextSpec 指定時はクロージャを持たず structuredClone 互換） */
export function pause(engine, nextOrSpec, maybeNextSpec = null) {
  const nextFn = typeof nextOrSpec === 'function' ? nextOrSpec : null;
  const nextSpec = typeof nextOrSpec === 'function' ? maybeNextSpec : nextOrSpec;
  if (!engine.stepPauses) {
    if (nextFn) nextFn();
    else resolvePauseSpec(engine, nextSpec);
    return;
  }
  const pending = {
    type: 'stepPause',
    player: engine.state.turnPlayer,
    options: [{ id: 'ok', label: '▶ 次へ' }],
  };
  if (nextSpec) pending.nextSpec = nextSpec;
  else pending.next = nextFn;
  engine.state.pending = pending;
}

export function resolvePauseSpec(engine, spec) {
  if (!spec) return;
  switch (spec.kind) {
    case 'resetBody':
      runResetBody(engine);
      break;
    case 'drawBody':
      runDrawBody(engine);
      break;
    case 'cheerBody':
      runCheerBody(engine);
      break;
    case 'afterResetRefill':
      dispatchStepBoundary(engine, 'onResetStepEnd', () => drawStep(engine));
      break;
    case 'afterEndRefill':
      finishTurnAndAdvance(engine);
      break;
    default:
      break;
  }
}

/**
 * ステップ境界トリガー収集＆CT実行 (7.2–7.7)。
 * 両プレイヤーのステージホロメン・装着カード（triggers[key] および attached[key]）＋推しステージ[key]を
 * state.pendingTriggers に積載して統合チェックタイミングへ渡す。
 */
export function dispatchStepBoundary(engine, key, after, extraCtx = {}) {
  const s = engine.state;
  const beforeLen = (s.pendingTriggers || []).length;
  for (let pi = 0; pi < 2; pi++) {
    const pl = s.players[pi];
    const oshiFn = engine._oshiStage(pi)?.[key];
    if (oshiFn) {
      engine._enqueueTrigger({
        ownerIdx: pi,
        run: oshiFn,
        label: `${pl.oshi?.name || '推し'}: ${key}`,
        opts: { playerIdx: pi, sourceCard: pl.oshi, effectCategory: 'oshiStage', ...extraCtx },
      });
    }
    for (const wh of engine._stageHolomems(pl)) {
      const t = engine.registry.get(topCard(wh).number)?.triggers?.[key];
      if (t) {
        engine._enqueueTrigger({
          ownerIdx: pi,
          run: t,
          label: `${topCard(wh).name}: ${key}`,
          opts: { playerIdx: pi, sourceCard: topCard(wh), sourceHolomem: wh, effectCategory: 'gift', ...extraCtx },
        });
      }
      for (const att of wh.attachments) {
        const adef = engine.registry.get(att.number);
        const at = adef?.triggers?.[key] || adef?.attached?.[key];
        if (at) {
          engine._enqueueTrigger({
            ownerIdx: pi,
            run: at,
            label: `${att.name}: ${key}`,
            opts: { playerIdx: pi, sourceCard: att, sourceHolomem: wh, effectCategory: 'attach', ...extraCtx },
          });
        }
      }
    }
  }
  const added = (s.pendingTriggers || []).length - beforeLen;
  if (added === 0 && beforeLen === 0) {
    after();
    return;
  }
  engine._checkTiming(after);
}

function findHolomemByUid(state, uid) {
  if (uid == null) return null;
  for (const pl of state.players || []) {
    for (const h of [pl.center, pl.collab, ...(pl.back || [])]) {
      if (h && h.uid === uid) return h;
    }
  }
  return null;
}

/**
 * 10.8.5 時限誘発 (state.delayedTriggers) の回収＆キュー投入。
 * timing: 'perfStart' 等
 */
export function consumeDelayedTriggers(engine, timing) {
  const s = engine.state;
  const all = s.delayedTriggers || [];
  if (all.length === 0) return;
  const keep = [];
  for (const dt of all) {
    const match =
      (dt.timing === 'nextSelfPerfStart' && timing === 'perfStart' && s.turnPlayer === dt.ownerIdx)
      || (dt.timing === 'nextOppPerfStart' && timing === 'perfStart' && s.turnPlayer !== dt.ownerIdx)
      || (dt.timing === timing);
    if (match) {
      const targetHolomem = dt.sourceHolomem || findHolomemByUid(s, dt.targetUid ?? dt.capturedData?.targetUid);
      if (dt.run) {
        engine._enqueueTrigger({
          ownerIdx: dt.ownerIdx,
          run: (ctx) => dt.run(ctx, dt.capturedData || null),
          label: dt.label || '時限誘発',
          opts: {
            playerIdx: dt.ownerIdx,
            sourceCard: dt.sourceCard || null,
            sourceHolomem: targetHolomem || null,
            delayedData: dt.capturedData || null,
            effectCategory: 'trigger',
            effectTitle: dt.label || '時限誘発',
          },
        });
      } else if (dt.cardNumber && dt.abilityKey) {
        const def = engine.registry.get(dt.cardNumber);
        const fn = def?.delayedEffects?.[dt.abilityKey] || def?.triggers?.[dt.abilityKey];
        if (fn) {
          engine._enqueueTrigger({
            ownerIdx: dt.ownerIdx,
            run: (ctx) => fn(ctx, dt.capturedData || null),
            label: dt.label || dt.cardNumber,
            opts: {
              playerIdx: dt.ownerIdx,
              sourceCard: engine.state.players[dt.ownerIdx]?.oshi || null,
              sourceHolomem: targetHolomem || null,
              delayedData: dt.capturedData || null,
              effectCategory: 'trigger',
              effectTitle: dt.label || dt.cardNumber,
            },
          });
        }
      }
    } else {
      keep.push(dt);
    }
  }
  s.delayedTriggers = keep;
}

export function resetStep(engine) {
  const s = engine.state;
  const p = s.players[s.turnPlayer];
  // 7.2.1: そのプレイヤーの最初のターンはリセットステップ自体を行わない
  if (p.turnCount === 1) {
    drawStep(engine);
    return;
  }
  s.step = 'reset';
  engine.log(`【${STEP_NAMES.reset}】`);
  pause(engine, { kind: 'resetBody' });
}

function runResetBody(engine) {
  const s = engine.state;
  const p = s.players[s.turnPlayer];
  dispatchStepBoundary(engine, 'onResetStepStart', () => {
    const oshiStage = engine._oshiStage(s.turnPlayer);
    for (const h of engine._stageHolomems(p)) {
      if (h.skipNextReset) { h.skipNextReset = false; continue; }
      if (oshiStage?.blocksReset?.(h, engine, s.turnPlayer)) continue;
      h.rested = false;
    }
    // 7.2.3: コラボ → バックへ移動してお休み（前衛移動禁止時は移動せずお休みにもならない / Q36, Q220）
    if (p.collab) {
      if (isFrontlineMoveBlocked(s, p.collab, s.turnPlayer)) {
        engine.log(`${p.name}: コラボのホロメンは移動できないためコラボポジションに残る（お休みしない）`);
      } else {
        const noRest = engine._holomemSkipsRestOnReset(p.collab, s.turnPlayer);
        if (!noRest) p.collab.rested = true;
        p.back.push(p.collab);
        p.collab = null;
        engine.log(`${p.name}: コラボのホロメンをバックに移動${noRest ? '（お休みしない）' : '（お休み）'}`);
      }
    }
    queueCenterRefill(engine, p, { kind: 'afterResetRefill' });
  });
}

/** センター補充の選択（7.2.6 / 7.7.5） */
export function queueCenterRefill(engine, p, nextOrSpec) {
  const nextFn = typeof nextOrSpec === 'function' ? nextOrSpec : null;
  const nextSpec = typeof nextOrSpec === 'function' ? null : nextOrSpec;
  if (p.center || p.back.length === 0) {
    if (nextFn) nextFn();
    else resolvePauseSpec(engine, nextSpec);
    return;
  }
  const active = p.back.map((h, i) => ({ h, i })).filter(({ h }) => !h.rested);
  const candidates = active.length > 0 ? active : p.back.map((h, i) => ({ h, i }));
  const pending = {
    type: 'chooseCenter',
    player: engine.state.players.indexOf(p),
    auto: true,
    options: candidates.map(({ h, i }) => ({
      id: `center_${i}`,
      label: `${topCard(h).name} をセンターへ`,
      backIndex: i,
    })),
  };
  if (nextSpec) pending.nextSpec = nextSpec;
  else pending.next = nextFn;
  engine.state.pending = pending;
}

export function drawStep(engine) {
  const s = engine.state;
  s.step = 'draw';
  engine.log(`【${STEP_NAMES.draw}】`);
  pause(engine, { kind: 'drawBody' });
}

function runDrawBody(engine) {
  const s = engine.state;
  const p = s.players[s.turnPlayer];
  const afterStart = () => {
    const drawOne = () => {
      if (p.deck.length === 0) {
        engine._setWinner(1 - s.turnPlayer, LOSS_REASONS.DECK_OUT, s.turnPlayer);
        return;
      }
      engine._drawCards(p, 1);
      const drawn = p.hand[p.hand.length - 1];
      engine.log(`${p.name}: 1枚ドロー（${drawn.name}）`);
      dispatchStepBoundary(engine, 'onDrawStepEnd', () => cheerStep(engine));
    };
    const queued = s.pendingGameStartTriggers || [];
    if (queued.length === 0) {
      drawOne();
      return;
    }
    s.pendingGameStartTriggers = [];
    for (const t of queued) {
      engine._enqueueTrigger({
        ownerIdx: t.ownerIdx,
        run: t.run,
        label: t.label || t.sourceCard?.name || 'ゲーム開始前誘発',
        opts: { playerIdx: t.ownerIdx, sourceCard: t.sourceCard || s.players[t.ownerIdx].oshi },
      });
    }
    engine._checkTiming(drawOne);
  };
  dispatchStepBoundary(engine, 'onDrawStepStart', afterStart);
}

export function cheerStep(engine) {
  const s = engine.state;
  s.step = 'cheer';
  engine.log(`【${STEP_NAMES.cheer}】`);
  pause(engine, { kind: 'cheerBody' });
}

function runCheerBody(engine) {
  const s = engine.state;
  const p = s.players[s.turnPlayer];
  dispatchStepBoundary(engine, 'onCheerStepStart', () => {
    if (p.cheerDeck.length === 0) {
      engine.log(`${p.name}: エールデッキが空のためスキップ`);
      afterCheerAttach(engine);
      return;
    }
    const cheer = p.cheerDeck.shift();
    if (s.knowledge) {
      KnowledgeTracker.notifyCheerReveal(s.knowledge, { ownerIdx: s.turnPlayer, card: cheer });
    }
    engine.log(`${p.name}: エール公開 → ${cheer.name}`);
    const targets = engine._stagePositions(p);
    if (targets.length === 0) {
      p.archive.push(cheer);
      afterCheerAttach(engine);
      return;
    }
    pushRevealed(s, p, cheer);
    s.pending = {
      type: 'attachCheer',
      player: s.turnPlayer,
      auto: true,
      cheer,
      options: targets.map((pos) => ({
        id: `attach_${pos.zone}_${pos.index}`,
        label: `${topCard(engine._holomemAt(p, pos)).name} に ${cheer.name} を送る`,
        pos,
      })),
    };
  });
}

/** エールステップ配置後の終了処理 + 追加エールステップ (hBP10-002) */
export function afterCheerAttach(engine) {
  const s = engine.state;
  const p = s.players[s.turnPlayer];
  dispatchStepBoundary(engine, 'onCheerStepEnd', () => {
    const oshiExtra = engine._oshiStage(s.turnPlayer)?.extraCheerStep;
    const shouldExtra = !p.extraCheerStepUsedThisTurn
      && (p.extraCheerStepQueued || (oshiExtra?.canTrigger?.(engine, s.turnPlayer)));
    if (shouldExtra) {
      p.extraCheerStepQueued = false;
      p.extraCheerStepUsedThisTurn = true;
      engine.log(`${p.name}: 追加のエールステップを実行`);
      cheerStep(engine);
      return;
    }
    engine._mainStep();
  });
}

/**
 * パフォーマンスステップ終了ループ (7.6.5–7.6.6):
 *   - oppPerformance 期限の継続効果を消滅 (hBP10-037)
 *   - ターンプレイヤー側＋防御側（装着ツール hBP09-109/110, hEB01-034 含む）の
 *     onPerformanceStepEnd / onOpponentPerformanceEnd を未発火分だけCT経由で解決し、
 *     新規誘発・ルール処理が起きれば 7.6.5 へ再ループ（14.1 上限ガード付き）。
 */
export function runPerformanceStepEndLoop(engine, after) {
  const s = engine.state;
  const tpIdx = s.turnPlayer;
  const defIdx = 1 - tpIdx;
  const def = s.players[defIdx];
  const lifeDecreased = (s.lifeAtPerfStart?.[defIdx] ?? def.life.length) > def.life.length;

  const firedKeys = new Set();
  let iters = 0;
  const loop = () => {
    if (s.phase === 'ended') return;
    if (++iters > MAX_STEP_LOOP_ITERS) {
      engine.log('⚠️ パフォーマンス終了ループ上限に達したため打ち切り (14.1)');
      engine.effects.expirePerformanceModifiers(defIdx);
      after();
      return;
    }
    let added = 0;
    const tryEnqueue = (ownerIdx, wh, card, fn, label, extraOpts = {}) => {
      const key = `${ownerIdx}:${wh?.uid ?? 'x'}:${card?.uid || card?.number}:${label}`;
      if (firedKeys.has(key)) return;
      firedKeys.add(key);
      added++;
      engine._enqueueTrigger({
        ownerIdx,
        run: fn,
        label,
        opts: { playerIdx: ownerIdx, sourceCard: card, sourceHolomem: wh, effectCategory: 'trigger', ...extraOpts },
      });
    };

    // 両プレイヤーの onPerformanceStepEnd（ターンプレイヤー＋装着カード hBP09-109/110/hEB01-034 含む）
    for (const pi of [tpIdx, defIdx]) {
      const pl = s.players[pi];
      const oshiEnd = engine._oshiStage(pi)?.onPerformanceStepEnd;
      if (oshiEnd) {
        tryEnqueue(pi, null, pl.oshi, oshiEnd, `${pl.oshi?.name}: onPerformanceStepEnd`);
      }
      for (const pos of engine._stagePositions(pl)) {
        const wh = engine._holomemAt(pl, pos);
        const top = topCard(wh);
        const topTrig = engine.registry.get(top.number)?.triggers?.onPerformanceStepEnd;
        if (topTrig) tryEnqueue(pi, wh, top, topTrig, `${top.name}: onPerformanceStepEnd`);
        for (const att of wh.attachments) {
          const adef = engine.registry.get(att.number);
          const at = adef?.triggers?.onPerformanceStepEnd || adef?.attached?.onPerformanceStepEnd;
          if (at) tryEnqueue(pi, wh, att, at, `${att.name}: onPerformanceStepEnd`);
        }
      }
    }

    // 防御側の既存フック onOpponentPerformanceEnd
    for (const pos of engine._stagePositions(def)) {
      const wh = engine._holomemAt(def, pos);
      const top = topCard(wh);
      const trig = engine.registry.get(top.number)?.triggers?.onOpponentPerformanceEnd;
      if (trig) {
        tryEnqueue(defIdx, wh, top, trig, `${top.name}: onOpponentPerformanceEnd`, {
          lifeDecreasedThisPerf: lifeDecreased,
        });
      }
      for (const att of wh.attachments) {
        const at = engine.registry.get(att.number)?.triggers?.onOpponentPerformanceEnd;
        if (at) {
          tryEnqueue(defIdx, wh, att, at, `${att.name}: onOpponentPerformanceEnd`, {
            lifeDecreasedThisPerf: lifeDecreased,
          });
        }
      }
    }

    if (added > 0) {
      engine._checkTiming(() => loop());
      return;
    }
    engine._checkTiming(() => {
      engine.effects.expirePerformanceModifiers(defIdx);
      after();
    });
  };
  loop();
}

export function endStep(engine) {
  const s = engine.state;
  const p = s.players[s.turnPlayer];
  s.step = 'end';
  s._endStepState = { iters: 0, oshiEndRan: false, oshiOfferRan: false };
  engine.log(`【${STEP_NAMES.end}】`);
  dispatchStepBoundary(engine, 'onEndStepStart', () => endStepAfterStart(engine, p));
}

export function endStepAfterStart(engine, p) {
  const s = engine.state;
  const st = (s._endStepState ||= { iters: 0, oshiEndRan: false, oshiOfferRan: false });
  if (++st.iters > MAX_STEP_LOOP_ITERS) {
    engine.log('⚠️ エンドステップやり直し上限に達したため打ち切り (14.1)');
    queueCenterRefill(engine, p, { kind: 'afterEndRefill' });
    return;
  }

  let didWork = false;
  const runOshiEnd = (cb) => {
    if (st.oshiEndRan) { cb(); return; }
    const def = engine._oshiStage(s.turnPlayer);
    if (!def?.onTurnEnd) { cb(); return; }
    st.oshiEndRan = true;
    didWork = true;
    engine._runEffect({ run: def.onTurnEnd }, {
      playerIdx: s.turnPlayer,
      sourceCard: p.oshi,
      effectCategory: 'oshiStage',
      effectTitle: '推しステージスキル（ターン終了時）',
    }, cb);
  };

  runOshiEnd(() => {
    // Q649: ターン終了時推しスキル（hBP08-007「奏でるメロディー」等）を終了時遅延効果（エールアーカイブ等）より先に提示する
    const afterOffer = () => {
      const hadDelayed = (s.endOfTurnEffects || []).some((e) => e.ownerIdx === s.turnPlayer);
      if (hadDelayed) didWork = true;
      runEndOfTurnEffects(engine, () => {
        // 7.7.4: ターン修正消滅 → CT
        const expired = engine.effects.expireTurnModifiers();
        if (expired > 0) didWork = true;
        engine._checkTiming(() => {
          const ctDidWork = !!s._lastCtDidResolve;
          const hasMoreDelayed = (s.endOfTurnEffects || []).some((e) => e.ownerIdx === s.turnPlayer);
          // 7.7.6: 新規のターン終了誘発が積まれた、または CT で何か解決されて未処理誘発が残る場合はやり直し
          if (hasMoreDelayed || (didWork && ctDidWork && (s.pendingTriggers || []).length > 0)) {
            endStepAfterStart(engine, p);
            return;
          }
          if (hasMoreDelayed || (ctDidWork && !st.oshiOfferRan)) {
            endStepAfterStart(engine, p);
            return;
          }
          // 7.7.5: センター補充 → 次ターン/追加ターン
          queueCenterRefill(engine, p, { kind: 'afterEndRefill' });
        });
      });
    };
    if (st.oshiOfferRan) { afterOffer(); return; }
    offerEndOfTurnOshiSkill(engine, afterOffer, () => { st.oshiOfferRan = true; didWork = true; });
  });
}

function finishTurnAndAdvance(engine) {
  const s = engine.state;
  const p = s.players[s.turnPlayer];
  // 5.26.2: 追加ターン LIFO スタック（legacy _extraTurnPending も後方互換統合）
  if (p._extraTurnPending) {
    p._extraTurnPending = false;
    queueExtraTurn(engine, s.turnPlayer);
  }
  if (s.extraTurnQueue && s.extraTurnQueue.length > 0) {
    const nextPlayer = s.extraTurnQueue.pop();
    engine.log(`${s.players[nextPlayer].name}: 追加ターンを得た (5.26.2)`);
    startTurn(engine, nextPlayer);
  } else {
    startTurn(engine, 1 - s.turnPlayer);
  }
}

/** 5.26.2: 追加ターンを LIFO スタックに積む */
export function queueExtraTurn(engine, playerIdx) {
  const s = engine.state;
  (s.extraTurnQueue ||= []).push(playerIdx);
}

/** ターン終了時遅延効果 (7.7.3) */
export function runEndOfTurnEffects(engine, done) {
  const s = engine.state;
  const all = s.endOfTurnEffects || [];
  const queue = all.filter((e) => e.ownerIdx === s.turnPlayer);
  s.endOfTurnEffects = all.filter((e) => e.ownerIdx !== s.turnPlayer);
  const runNext = (i) => {
    if (i >= queue.length) { done(); return; }
    const e = queue[i];
    engine.log(`《ターン終了時》${e.label || ''}`);
    engine._runEffect({ run: e.run }, { playerIdx: e.ownerIdx, effectCategory: 'trigger', effectTitle: e.label || 'ターン終了時' }, () => runNext(i + 1));
  };
  runNext(0);
}

/** ターン終了時に使える起動型推しスキル (7.7.3) */
export function offerEndOfTurnOshiSkill(engine, done, onOffered = null) {
  const s = engine.state;
  const idx = s.turnPlayer;
  const p = s.players[idx];
  const def = engine.registry.get(p.oshi?.number)?.onEndOfTurnOshiSkill;
  if (!def) { done(); return; }
  const cost = def.cost || 0;
  if (p.usedOshiSkillThisTurn >= engine._oshiSkillCap(idx)) { done(); return; }
  if (p.holoPower.length < cost) { done(); return; }
  if (def.canUse && !def.canUse(engine, idx)) { done(); return; }
  if (onOffered) onOffered();
  s.pending = {
    type: 'endOfTurnOshiSkill',
    player: idx,
    options: [
      { id: 'yes', label: `推しスキルを使う（${def.name} / ホロパワー-${cost}）`, value: true },
      { id: 'no', label: '使わない', value: false },
    ],
    next: (use) => {
      if (!use) { done(); return; }
      const popped = archiveHoloPower(p, cost);
      if (s.knowledge && popped.length) {
        KnowledgeTracker.notifyHoloPowerPop(s.knowledge, {
          ownerIdx: idx, cards: popped, dest: 'archive', reveal: true,
        });
      }
      if (popped.length) engine._enqueueOnArchivedFromHoloPower?.(idx, popped);
      p.usedOshiSkillThisTurn += 1;
      engine.log(`${p.name}: 推しスキル発動（${def.name} / ホロパワー-${cost}）`);
      engine.pushFxEvent?.('oshiSkill', {
        ownerIdx: idx,
        cardNumber: p.oshi?.number ?? null,
        cardName: p.oshi?.name ?? '',
        skillName: def.name || '推しスキル',
        cost,
      });
      engine._runEffect(def, {
        playerIdx: idx,
        sourceCard: p.oshi,
        effectCategory: 'oshi',
        effectTitle: def.name || '推しスキル',
      }, done);
    },
  };
}
