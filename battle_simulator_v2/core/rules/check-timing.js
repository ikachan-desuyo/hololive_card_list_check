/**
 * 統合チェックタイミング・ダウン処理・不正カード・ライフ・勝敗 (Phase 3-B / 総合ルール 10.6.3 / 11章 / 14.1)
 *
 *   - 10.6.3: ルール処理（空き枠→ダウン→敗北→不正→ライフ）を反復し、
 *             待機キュー state.pendingTriggers の自動能力を
 *             ターンプレイヤー側任意順1件 → ルール処理再入 → 非ターンプレイヤー側 → 双方空で終了
 *   - 11.3.1.1: ダウン処理内で onBeforeDownProcess → ターンプレイヤー側の onDown/onOpponentDown/
 *               onDownOshiSkill/onSourceDown/onDownDealt/onAnyDown/attached.onHostDown →
 *               非ターンプレイヤー側 → 11.3.1.2 アーカイブ＆ライフダメージ加算
 *   - 14.1: CT 反復上限および同一状態ハッシュ連続検出による強制ループ引き分けガード
 */

import { LOSS_REASONS } from '../constants.js';
import { CardKind } from '../cards.js';
import { archiveHoloPower, popLife, pushRevealed } from '../zones.js';
import { KnowledgeTracker } from '../knowledge.js';
import { formatTriggerMeta } from '../effects/runner.js';

const MAX_CT_ITERATIONS = 200;
const MAX_SAME_STATE_REPEATS = 6;

function topCard(holomem) {
  return holomem.stack[0];
}

function findPosOf(p, h) {
  if (p.center === h) return { zone: 'center', index: 0 };
  if (p.collab === h) return { zone: 'collab', index: 0 };
  const bi = p.back.indexOf(h);
  return bi >= 0 ? { zone: 'back', index: bi } : null;
}

/** 14.1 永久循環検知用の軽量状態ハッシュ */
function quickStateHash(s) {
  const pStr = s.players.map((p) => {
    const stage = [p.center, p.collab, ...p.back]
      .filter(Boolean)
      .map((h) => `${h.uid}:${h.stack[0]?.number}:${h.damage}:${h.cheers.length}:${h.attachments.length}:${h.rested ? 1 : 0}:${h.forcedDown ? 1 : 0}`)
      .join(',');
    return `${p.life.length}/${p.lifeDamage}/${p.deck.length}/${p.hand.length}/${p.archive.length}/${p.holoPower.length}/[${stage}]`;
  }).join('|');
  return `${s.turn}:${s.step}:${s.turnPlayer}:${s.modifiers.length}:${(s.pendingTriggers || []).length}:${pStr}`;
}

/** 自動能力待機キューに積載する (10.6.3) */
export function enqueueTrigger(engine, { ownerIdx, run, opts = {}, label = '', fxType = null }) {
  const s = engine.state;
  const list = (s.pendingTriggers ||= []);
  const id = (s._nextTriggerId || 1);
  s._nextTriggerId = id + 1;
  const mergedOpts = { playerIdx: ownerIdx, ...opts };
  const fmt = formatTriggerMeta(label || mergedOpts?.sourceCard?.name || '自動能力', mergedOpts);
  list.push({
    id,
    ownerIdx,
    run,
    opts: mergedOpts,
    label: fmt.label,
    cardNumber: fmt.cardNumber,
    cardName: fmt.cardName,
    categoryLabel: fmt.categoryLabel,
    fxType: fxType || null,
  });
  return id;
}

/** 10.8.4.1: ホロパワーからアーカイブされた際の自動能力誘発（アーカイブされたカード自身 hBP10-052 + ステージ・装着） */
export function enqueueOnArchivedFromHoloPower(engine, ownerIdx, cards) {
  if (!cards || cards.length === 0) return;
  const p = engine.state.players[ownerIdx];
  if (!p) return;
  for (const card of cards) {
    const selfTrig = engine.registry.get(card?.number)?.triggers?.onArchivedFromHoloPower;
    if (selfTrig) {
      enqueueTrigger(engine, {
        ownerIdx,
        run: (ctx) => selfTrig(ctx, card),
        label: `${card.name}: onArchivedFromHoloPower`,
        opts: { playerIdx: ownerIdx, sourceCard: card, effectCategory: 'trigger', effectTitle: 'ホロパワーからアーカイブ時' },
      });
    }
    for (const sh of engine._stageHolomems(p)) {
      const top = topCard(sh);
      const topTrig = engine.registry.get(top?.number)?.triggers?.onArchivedFromHoloPower;
      if (topTrig) {
        enqueueTrigger(engine, {
          ownerIdx,
          run: (ctx) => topTrig(ctx, card),
          label: `${top.name}: onArchivedFromHoloPower`,
          opts: { playerIdx: ownerIdx, sourceCard: top, sourceHolomem: sh, effectCategory: 'gift', effectTitle: 'ホロパワーからアーカイブ時' },
        });
      }
      for (const att of sh.attachments || []) {
        const at = engine.registry.get(att.number)?.triggers?.onArchivedFromHoloPower;
        if (at) {
          enqueueTrigger(engine, {
            ownerIdx,
            run: (ctx) => at(ctx, card),
            label: `${att.name}: onArchivedFromHoloPower`,
            opts: { playerIdx: ownerIdx, sourceCard: att, sourceHolomem: sh, effectCategory: 'attach', effectTitle: 'ホロパワーからアーカイブ時' },
          });
        }
      }
    }
  }
}

/** 10.8.4.1: サポートカードがアーカイブされた際の自動能力誘発（hBP09-079, hBP10-079） */
export function enqueueSupportArchived(engine, ownerIdx, card) {
  if (!card || card.kind !== CardKind.SUPPORT) return;
  const p = engine.state.players[ownerIdx];
  if (!p) return;
  for (const pos of engine._stagePositions(p)) {
    const wh = engine._holomemAt(p, pos);
    const top = topCard(wh);
    const st = engine.registry.get(top?.number)?.triggers?.onSupportArchived;
    if (st) {
      const zoneOk = !st.zone || !Array.isArray(st.zone) || st.zone.length === 0 || st.zone.includes(pos.zone);
      if (zoneOk) {
        const fn = typeof st === 'function' ? st : st.run;
        if (fn) {
          enqueueTrigger(engine, {
            ownerIdx,
            run: (ctx) => fn(ctx, card),
            label: `${top.name}: onSupportArchived`,
            opts: { playerIdx: ownerIdx, sourceCard: top, sourceHolomem: wh, effectCategory: 'gift', effectTitle: 'サポートアーカイブ時' },
          });
        }
      }
    }
    for (const att of wh.attachments || []) {
      const ast = engine.registry.get(att.number)?.triggers?.onSupportArchived;
      if (ast) {
        const fn = typeof ast === 'function' ? ast : ast.run;
        if (fn) {
          enqueueTrigger(engine, {
            ownerIdx,
            run: (ctx) => fn(ctx, card),
            label: `${att.name}: onSupportArchived`,
            opts: { playerIdx: ownerIdx, sourceCard: att, sourceHolomem: wh, effectCategory: 'attach', effectTitle: 'サポートアーカイブ時' },
          });
        }
      }
    }
  }
}

/**
 * 10.6.3 統合チェックタイミングループ
 */
export function checkTiming(engine, resume) {
  const s = engine.state;
  let iters = 0;
  let lastHash = null;
  let sameHashStreak = 0;
  let didResolve = false;

  const finish = () => {
    s._lastCtDidResolve = didResolve;
    resume();
  };

  const step = (fromChoice = false) => {
    if (s.phase === 'ended') return;
    if (++iters > MAX_CT_ITERATIONS) {
      s.phase = 'ended';
      s.winner = 'draw';
      s.lossReason = LOSS_REASONS.LOOP_DRAW;
      s.pending = null;
      engine.log('永久循環を検知したため引き分け (14.1.1.3)');
      return;
    }
    if (!fromChoice) {
      const h = quickStateHash(s);
      if (h === lastHash) {
        sameHashStreak++;
        if (sameHashStreak >= MAX_SAME_STATE_REPEATS) {
          s.phase = 'ended';
          s.winner = 'draw';
          s.lossReason = LOSS_REASONS.LOOP_DRAW;
          s.pending = null;
          engine.log('同一状態の連続反復を検知したため引き分け (14.1.1.3)');
          return;
        }
      } else {
        lastHash = h;
        sameHashStreak = 0;
      }
    } else {
      lastHash = null;
      sameHashStreak = 0;
    }

    // 0) 11.4.1 事前安全化: スタックが空の枠
    for (const idx of [s.turnPlayer, 1 - s.turnPlayer]) {
      const p = s.players[idx];
      for (const pos of [...engine._stagePositions(p)].reverse()) {
        const h = engine._holomemAt(p, pos);
        if (h && (!h.stack || h.stack.length === 0)) {
          const orphans = [...(h.cheers || []), ...(h.attachments || [])];
          if (orphans.length > 0) p.archive.push(...orphans);
          engine._removeHolomem(p, pos);
          engine.log(`${p.name}: ホロメン不在の枠に残ったカード${orphans.length}枚をアーカイブ (11.4.1)`);
          didResolve = true;
        }
      }
    }

    // 1) ダウン処理 (11.3): ターンプレイヤー側から1体ずつ
    for (const idx of [s.turnPlayer, 1 - s.turnPlayer]) {
      const p = s.players[idx];
      const downedList = engine._stagePositions(p).filter((pos) => {
        const h = engine._holomemAt(p, pos);
        return h.damage >= engine.effectiveHp(h) || h.forcedDown;
      });
      if (downedList.length === 1) {
        didResolve = true;
        processDown(engine, p, downedList[0], () => step(false));
        return;
      }
      if (downedList.length >= 2) {
        didResolve = true;
        s.pending = {
          type: 'effectChoice',
          player: idx,
          request: { kind: 'chooseOption', title: '同時にダウンしたホロメンの処理順を選択（先に処理する1人）' },
          options: downedList.map((pos, i) => ({
            id: `downorder_${i}`,
            label: `${topCard(engine._holomemAt(p, pos)).name}（${pos.zone === 'center' ? 'センター' : pos.zone === 'collab' ? 'コラボ' : `バック${pos.index + 1}`}）`,
            value: i,
          })),
          resume: (i) => processDown(engine, p, downedList[i], () => step(true)),
        };
        engine.onChange();
        return;
      }
    }

    // 2) 敗北判定 (11.2): 同時成立は引き分け
    const losses = [];
    for (let i = 0; i < 2; i++) {
      const p = s.players[i];
      if (p.life.length === 0) losses.push({ player: i, reason: LOSS_REASONS.LIFE_ZERO });
      else if (engine._stageCount(p) === 0) losses.push({ player: i, reason: LOSS_REASONS.NO_STAGE });
    }
    if (losses.length === 2) {
      s.phase = 'ended';
      s.winner = 'draw';
      s.lossReason = '両者同時敗北';
      s.pending = null;
      engine.log('両者同時敗北 — 引き分け');
      return;
    }
    if (losses.length === 1) {
      setWinner(engine, 1 - losses[0].player, losses[0].reason, losses[0].player);
      return;
    }

    // 2.5) 不正カード処理 (11.4.1〜11.4.3)
    if (cleanInvalidCards(engine, () => step(true))) {
      didResolve = true;
      return;
    }

    // 3) ライフダメージ処理 (11.5): ターンプレイヤー優先・LIFO
    for (const idx of [s.turnPlayer, 1 - s.turnPlayer]) {
      const p = s.players[idx];
      if (p.lifeDamage > 0) {
        didResolve = true;
        const cheer = popLife(p);
        if (s.knowledge) KnowledgeTracker.notifyLifePop(s.knowledge, { ownerIdx: idx, card: cheer });
        if (cheer) {
          engine.pushFxEvent?.('lifeLost', {
            ownerIdx: idx,
            remainingLife: p.life.length,
            cheerColor: cheer.color ?? null,
            cheerNumber: cheer.number ?? null,
          });
        }
        pushRevealed(s, p, cheer);
        const targets = engine._stagePositions(p);
        engine.log(`${p.name}: ライフ公開 → ${cheer.name}`);
        s.pending = {
          type: 'attachLifeCheer',
          player: idx,
          auto: true,
          cheer,
          resume,
          options: targets.map((pos) => ({
            id: `life_${pos.zone}_${pos.index}`,
            label: `${topCard(engine._holomemAt(p, pos)).name} に送る`,
            pos,
          })),
        };
        return;
      }
    }

    // 4) 10.6.3.2–3: 待機中自動能力 (state.pendingTriggers) — TP優先、1件ずつ解決してルール処理へ再入
    const queue = s.pendingTriggers || [];
    for (const sideIdx of [s.turnPlayer, 1 - s.turnPlayer]) {
      const indices = [];
      for (let i = 0; i < queue.length; i++) {
        if (queue[i].ownerIdx === sideIdx) indices.push(i);
      }
      if (indices.length === 0) continue;
      didResolve = true;
      const emitTriggerAbility = (trig) => {
        if (!trig || trig.fxType === 'bloomEffect' || trig.fxType === 'collabEffect') return;
        engine.pushFxEvent?.('ability', {
          ownerIdx: trig.ownerIdx,
          cardNumber: trig.cardNumber ?? trig.opts?.sourceCard?.number ?? null,
          cardName: trig.cardName ?? trig.opts?.sourceCard?.name ?? '',
          skillName: trig.opts?.effectTitle || trig.categoryLabel || trig.label || '自動誘発',
          triggerKind: trig.opts?.effectCategory || 'trigger',
        });
      };
      if (indices.length === 1) {
        const [trig] = queue.splice(indices[0], 1);
        emitTriggerAbility(trig);
        engine._runEffect({ run: trig.run }, trig.opts, () => step(false));
        return;
      }
      s.pending = {
        type: 'effectChoice',
        player: sideIdx,
        request: { kind: 'chooseOption', title: '同時に誘発した能力の解決順を選択（先に解決するものを選ぶ）' },
        options: indices.map((qi, k) => {
          const tr = queue[qi];
          const fmt = formatTriggerMeta(tr.label, tr.opts);
          return {
            id: `order_${k}`,
            label: fmt.label || `能力${k + 1}`,
            value: qi,
            cardNumber: tr.cardNumber ?? fmt.cardNumber,
            cardName: tr.cardName ?? fmt.cardName,
            categoryLabel: tr.categoryLabel ?? fmt.categoryLabel,
          };
        }),
        resume: (qi) => {
          const [trig] = queue.splice(qi, 1);
          if (!trig) { step(true); return; }
          emitTriggerAbility(trig);
          engine._runEffect({ run: trig.run }, trig.opts, () => step(true));
        },
      };
      engine.onChange();
      return;
    }

    // 5) 10.6.3.4: 双方空で終了
    finish();
  };

  if (s.phase === 'ended') return;
  step(false);
}

/**
 * 11.4.1〜11.4.3 不正カード処理。
 * 同期修正した場合は呼び出し側が再入できるよう true を返さず再帰呼び出し。
 * 決定ポイント(pending)を出して止まった場合のみ true を返す。
 */
function cleanInvalidCards(engine, reenter) {
  const s = engine.state;
  let cleanedSync = false;

  // 11.4.1
  for (const idx of [s.turnPlayer, 1 - s.turnPlayer]) {
    const p = s.players[idx];
    if (p.orphanAttachments?.length) {
      const moved = p.orphanAttachments.splice(0);
      p.archive.push(...moved);
      engine.log(`${p.name}: 孤立した非ホロメンカード${moved.length}枚をアーカイブ (11.4.1)`);
      cleanedSync = true;
    }
    for (const pos of [...engine._stagePositions(p)].reverse()) {
      const h = engine._holomemAt(p, pos);
      if (!h) continue;
      for (let ai = h.attachments.length - 1; ai >= 0; ai--) {
        const att = h.attachments[ai];
        if (att.kind !== CardKind.SUPPORT || !['ツール', 'マスコット', 'ファン'].includes(att.supportType)) {
          h.attachments.splice(ai, 1);
          p.archive.push(att);
          engine.log(`${p.name}: ${att.name} はホロメンに付けられないためアーカイブ (11.4.1)`);
          cleanedSync = true;
        }
      }
    }
  }
  if (cleanedSync) { reenter(); return true; }

  // 11.4.3
  for (const idx of [s.turnPlayer, 1 - s.turnPlayer]) {
    const p = s.players[idx];
    for (const pos of engine._stagePositions(p)) {
      const h = engine._holomemAt(p, pos);
      for (let ai = h.attachments.length - 1; ai >= 0; ai--) {
        const att = h.attachments[ai];
        const rule = engine.registry.get(att.number)?.attachRule;
        if (rule?.canAttach && !rule.canAttach(h, engine)) {
          h.attachments.splice(ai, 1);
          p.archive.push(att);
          engine.log(`${p.name}: ${att.name} は付け条件を満たさないためアーカイブ (11.4.3)`);
          cleanedSync = true;
        }
      }
    }
  }
  if (cleanedSync) { reenter(); return true; }

  // 11.4.2
  for (const idx of [s.turnPlayer, 1 - s.turnPlayer]) {
    const p = s.players[idx];
    for (const pos of engine._stagePositions(p)) {
      const h = engine._holomemAt(p, pos);
      const hostRule = engine.registry.get(topCard(h).number)?.hostAttachRule;
      for (const type of ['ツール', 'マスコット']) {
        const list = h.attachments.filter((a) => a.supportType === type
          && !engine.registry.get(a.number)?.attachRule?.unlimited);
        if (list.length <= 1) continue;
        const ruleKey = type === 'ツール' ? 'tool' : 'mascot';
        const limitKey = type === 'ツール' ? 'toolLimit' : 'mascotLimit';
        let maxKeep = 1;
        if (hostRule?.[limitKey] != null) {
          maxKeep = typeof hostRule[limitKey] === 'function' ? hostRule[limitKey](h, engine) : hostRule[limitKey];
        }
        let violatesHostRule = false;
        if (hostRule?.[ruleKey]) {
          const saved = h.attachments;
          try {
            const temp = saved.filter((a) => !list.includes(a));
            h.attachments = temp;
            for (const item of list) {
              if (!hostRule[ruleKey](h, item, engine)) { violatesHostRule = true; break; }
              temp.push(item);
            }
          } finally {
            h.attachments = saved;
          }
          if (!violatesHostRule) continue;
          if (hostRule[limitKey] == null) maxKeep = 1;
        } else if (list.length <= maxKeep) {
          continue;
        }
        const effectiveKeep = Math.max(1, Math.min(maxKeep, list.length - 1));
        if (effectiveKeep === 1) {
          s.pending = {
            type: 'effectChoice',
            player: idx,
            request: { kind: 'chooseOption', title: `${type}の付け上限超過（${topCard(h).name}）: 残す1枚を選択（他はアーカイブ 11.4.2）` },
            options: list.map((a, i) => ({ id: `keepattach_${i}`, label: `${a.name} を残す`, value: i, card: a })),
            resume: (keep) => {
              for (let i = list.length - 1; i >= 0; i--) {
                if (i === keep) continue;
                const ai = h.attachments.indexOf(list[i]);
                if (ai !== -1) {
                  h.attachments.splice(ai, 1);
                  p.archive.push(list[i]);
                  engine.log(`${list[i].name} を付け上限超過のためアーカイブ (11.4.2)`);
                }
              }
              reenter();
            },
          };
        } else {
          s.pending = {
            type: 'effectChoice',
            player: idx,
            request: { kind: 'chooseCards', min: effectiveKeep, max: effectiveKeep, title: `${type}の付け上限超過（${topCard(h).name}）: 残す${effectiveKeep}枚を選択（他はアーカイブ 11.4.2）` },
            options: [
              ...list.map((a, i) => ({ id: `keepattach_${i}`, label: `${a.name} を残す`, value: a, card: a })),
              { id: 'confirm', label: '✔ 確定', confirm: true },
            ],
            multiSelect: { min: effectiveKeep, max: effectiveKeep, selected: [] },
            resume: (keptCards) => {
              const keptSet = new Set(keptCards || []);
              for (let i = list.length - 1; i >= 0; i--) {
                if (keptSet.has(list[i])) continue;
                const ai = h.attachments.indexOf(list[i]);
                if (ai !== -1) {
                  h.attachments.splice(ai, 1);
                  p.archive.push(list[i]);
                  engine.log(`${list[i].name} を付け上限超過のためアーカイブ (11.4.2)`);
                }
              }
              reenter();
            },
          };
        }
        engine.onChange();
        return true;
      }
    }
  }
  return false;
}

/**
 * ダウン処理 (11.3.1.1 / Q818–819 / Q797):
 *   1. onBeforeDownProcess 割り込み（hBP10-092 交代割り込み等）
 *   2. ターンプレイヤー側の onDown / onOpponentDown / onDownOshiSkill /
 *      onSourceDown / onDownDealt / onAnyDown / attached.onHostDown（任意順）
 *   3. 非ターンプレイヤー側の同能力（任意順）
 *   4. 11.3.1.2 アーカイブ＆ライフダメージ加算（downLifeDelta / downLifeAdd 反映）
 */
export function processDown(engine, p, pos, next) {
  const s = engine.state;
  const h = engine._holomemAt(p, pos);
  if (!h) { next(); return; }
  const card = topCard(h);
  const ownerIdx = s.players.indexOf(p);
  const tp = s.turnPlayer;
  const ntp = 1 - tp;
  engine.log(`${card.name} がダウン！`);
  if (tp !== ownerIdx) {
    (p.downedCardsLastOppTurn ||= []).push(card);
  }
  const downMetas = h._downMetaList || [];
  h._downMetaList = [];

  const finish = () => {
    const curPos = findPosOf(p, h) || pos;
    engine._stepEffect(replaceAttachArchiveGen(engine, p, h, curPos), undefined, () => {
      engine.pushFxEvent?.('down', {
        ownerIdx,
        zone: curPos.zone,
        index: curPos.index ?? 0,
        cardNumber: card.number ?? null,
        cardName: card.name ?? '',
      });
      p.archive.push(...h.stack, ...h.cheers, ...h.attachments);
      engine._removeHolomem(p, curPos);
      if (h.noLifeOnDown) {
        engine.log(`${p.name} のライフは減らない（効果による）`);
      } else {
        const baseLifeLoss = card.extraLifeLossOnDown ?? (card.buzz ? 2 : 1);
        const adj = engine.effects?.downLifeAdjustment ? engine.effects.downLifeAdjustment(h, ownerIdx) : 0;
        const lifeDmg = Math.max(0, baseLifeLoss - (h.lifeReductionOnDown || 0) + adj);
        p.lifeDamage += lifeDmg;
        engine.log(`${p.name} はライフダメージ${lifeDmg}を受けた`);
      }
      next();
    });
  };

  const runDownAbilities = () => {
    const curPos = findPosOf(p, h);
    if (!curPos) { next(); return; } // onBeforeDownProcess 等で既に場を離れていた場合
    const downedInfo = { holomem: h, card, ownerIdx, zone: curPos.zone };
    const runnersBySide = { 0: [], 1: [] };

    // A) ダウンしたホロメン所有者側の onDownOshiSkill（配列は定義順に順次提示して既存互換を保つ）
    const rawDownSkill = engine.registry.get(p.oshi.number)?.onDownOshiSkill;
    const downSkills = (Array.isArray(rawDownSkill) ? rawDownSkill : (rawDownSkill ? [rawDownSkill] : []))
      .filter((sd) => sd?.canUse?.(engine, ownerIdx, h));
    if (downSkills.length > 0) {
      runnersBySide[ownerIdx].push({
        label: downSkills[0].title || `${p.oshi.name}: ダウン時推しスキル`,
        opts: {
          playerIdx: ownerIdx,
          sourceCard: p.oshi,
          downedHolomem: h,
          effectCategory: downSkills[0].sp ? 'spOshi' : 'oshi',
          effectTitle: downSkills[0].title || 'ダウン時推しスキル',
        },
        *run() {
          for (const sd of downSkills) {
            if (!sd.canUse?.(engine, ownerIdx, h)) continue;
            const use = yield {
              kind: 'confirm',
              player: ownerIdx,
              sourceNumber: p.oshi?.number ?? null,
              intent: 'oshiSkillConfirm',
              oshiSkillKey: 'onDownOshiSkill',
              oshiSkillCost: sd.cost ?? 0,
              isSpOshiSkill: !!sd.sp,
              title: sd.title || '推しスキルを使いますか？',
              sourceMeta: {
                cardNumber: p.oshi?.number ?? null,
                cardName: p.oshi?.name ?? null,
                ownerIdx,
                category: sd.sp ? 'spOshi' : 'oshi',
                skillName: sd.title || 'ダウン時推しスキル',
              },
              buildOptions: () => [
                { id: 'yes', label: `推しスキルを使う（ホロパワー-${sd.cost}）`, value: true },
                { id: 'no', label: '使わない', value: false },
              ],
            };
            if (!use) continue;
            engine.pushFxEvent?.(sd.sp ? 'spOshiSkill' : 'oshiSkill', {
              ownerIdx,
              cardNumber: p.oshi?.number ?? null,
              cardName: p.oshi?.name ?? '',
              skillName: sd.title || (sd.sp ? 'SP推しスキル' : '推しスキル'),
              cost: sd.cost ?? 0,
            });
            if (sd.run) {
              const popped = archiveHoloPower(p, sd.cost || 0);
              if (s.knowledge && popped.length) {
                KnowledgeTracker.notifyHoloPowerPop(s.knowledge, {
                  ownerIdx, cards: popped, dest: 'archive', reveal: true,
                });
              }
              if (popped.length) enqueueOnArchivedFromHoloPower(engine, ownerIdx, popped);
              if (sd.sp) engine._markSpOshiSkillUsed(p, sd.title || '');
              else p.usedOshiSkillThisTurn += 1;
              yield* sd.run(engine._effectContext(ownerIdx, {
                sourceCard: p.oshi,
                downedHolomem: h,
                effectCategory: sd.sp ? 'spOshi' : 'oshi',
                effectTitle: sd.title || 'ダウン時推しスキル',
              }));
            } else if (sd.apply) {
              sd.apply(engine, ownerIdx, h);
            }
          }
        },
      });
    }

    // B) ダウンしたホロメン自身＋装着カードの onDown / attached.onHostDown
    for (const c of [card, ...h.attachments]) {
      const def = engine.registry.get(c.number);
      const trig = def?.triggers?.onDown || (c !== card ? def?.attached?.onHostDown : null);
      if (trig) {
        runnersBySide[ownerIdx].push({
          run: (ctx) => trig(ctx, downedInfo),
          label: `${c.name}: ダウン時`,
          opts: {
            playerIdx: ownerIdx,
            sourceCard: c,
            sourceHolomem: h,
            downedInfo,
            effectCategory: c === card ? 'gift' : 'attach',
            effectTitle: 'ダウン時',
          },
        });
      }
    }

    // C) 攻撃者・発生源側の onSourceDown / onOpponentDown / onDownDealt (11.3.1.1)
    for (const m of downMetas) {
      const kIdx = m.ownerIdx;
      const srcH = m.sourceHolomem;
      if (kIdx == null || !srcH) continue;
      const matchingMods = s.modifiers.filter(
        (mod) => mod.kind === 'onSourceDown' && mod.ownerIdx === kIdx
          && (mod.fromTurn == null || s.turn >= mod.fromTurn)
          && (!mod.targetUids || (srcH.uid != null && mod.targetUids.includes(srcH.uid)))
          && (!mod.match || mod.match(srcH)),
      );
      if (matchingMods.length > 0) {
        runnersBySide[kIdx].push({
          label: matchingMods[0].description || 'ダウン時継続効果',
          opts: {
            playerIdx: kIdx,
            sourceCard: m.sourceCard || topCard(srcH),
            sourceHolomem: srcH,
            effectCategory: 'trigger',
            effectTitle: matchingMods[0].description || 'ダウン時継続効果',
          },
          *run() {
            for (const mod of matchingMods) mod.onDown?.(engine, [h], m);
          },
        });
      }
      if (kIdx !== ownerIdx) {
        const selfCard = topCard(srcH);
        const trigOpts = {
          playerIdx: kIdx,
          sourceCard: selfCard,
          sourceHolomem: srcH,
          attackInfo: m.attackInfo || null,
          downedInfo: { holomem: h, card, ownerIdx, zone: curPos.zone, downedBySpecial: m.type === 'special' },
          effectCategory: 'gift',
          effectTitle: 'ダウンさせた時',
        };
        const selfTrig = engine.registry.get(selfCard.number)?.triggers?.onOpponentDown;
        if (selfTrig) {
          runnersBySide[kIdx].push({
            run: (ctx) => selfTrig(ctx, trigOpts.downedInfo),
            label: `${selfCard.name}: ダウンさせた時`,
            opts: trigOpts,
          });
        }
        if (m.artDef?.onDownDealt) {
          runnersBySide[kIdx].push({
            run: m.artDef.onDownDealt,
            label: `${selfCard.name}: アーツでダウンさせた時`,
            opts: { ...trigOpts, effectCategory: 'art', effectTitle: 'アーツでダウンさせた時' },
          });
        }
        for (const att of srcH.attachments || []) {
          const adef = engine.registry.get(att.number);
          const at = adef?.triggers?.onOpponentDown || adef?.attached?.onOpponentDown;
          if (at) {
            runnersBySide[kIdx].push({
              run: (ctx) => at(ctx, trigOpts.downedInfo),
              label: `${att.name}: ダウンさせた時`,
              opts: { ...trigOpts, sourceCard: att, effectCategory: 'attach', effectTitle: 'ダウンさせた時' },
            });
          }
        }
        // Q430: 特殊ダメージ等の非アーツ能力で相手ホロメンをダウンさせた場合も onDamageDealtOshiSkills を提示
        if (m.type === 'special') {
          const kp = s.players[kIdx];
          const specialAttackInfo = {
            sourceHolomem: srcH,
            art: null,
            artName: '',
            dealtList: [],
            downed: [h],
            downedBySpecial: true,
          };
          const rawDmgSkills = engine.registry.get(kp.oshi?.number)?.onDamageDealtOshiSkills || [];
          const dmgSkills = (Array.isArray(rawDmgSkills) ? rawDmgSkills : [rawDmgSkills]).filter((sd) => {
            const used = sd.sp ? kp.usedSpOshiSkillThisGame : (kp.usedOshiSkillThisTurn >= engine._oshiSkillCap(kIdx));
            return !used && kp.holoPower.length >= (sd.cost || 0) && (!sd.canUse || sd.canUse(engine, kIdx, specialAttackInfo));
          });
          if (dmgSkills.length > 0) {
            runnersBySide[kIdx].push({
              label: dmgSkills[0].title || `${kp.oshi.name}: ダウン時推しスキル`,
              opts: {
                playerIdx: kIdx,
                sourceCard: kp.oshi,
                attackInfo: specialAttackInfo,
                effectCategory: dmgSkills[0].sp ? 'spOshi' : 'oshi',
                effectTitle: dmgSkills[0].title || 'ダウン時推しスキル',
              },
              *run() {
                for (const sd of dmgSkills) {
                  const used = sd.sp ? kp.usedSpOshiSkillThisGame : (kp.usedOshiSkillThisTurn >= engine._oshiSkillCap(kIdx));
                  if (used || kp.holoPower.length < (sd.cost || 0) || (sd.canUse && !sd.canUse(engine, kIdx, specialAttackInfo))) continue;
                  const use = yield {
                    kind: 'confirm',
                    player: kIdx,
                    sourceNumber: kp.oshi?.number ?? null,
                    intent: 'oshiSkillConfirm',
                    oshiSkillKey: 'onDamageDealtOshiSkills',
                    oshiSkillCost: sd.cost ?? 0,
                    isSpOshiSkill: !!sd.sp,
                    title: sd.title || '推しスキルを使いますか？',
                    sourceMeta: {
                      cardNumber: kp.oshi?.number ?? null,
                      cardName: kp.oshi?.name ?? null,
                      ownerIdx: kIdx,
                      category: sd.sp ? 'spOshi' : 'oshi',
                      skillName: sd.title || 'ダウン時推しスキル',
                    },
                    buildOptions: () => [
                      { id: 'yes', label: `${sd.sp ? 'SP' : ''}推しスキルを使う（ホロパワー-${sd.cost}）`, value: true },
                      { id: 'no', label: '使わない', value: false },
                    ],
                  };
                  if (!use) continue;
                  const popped = archiveHoloPower(kp, sd.cost || 0);
                  if (s.knowledge && popped.length) {
                    KnowledgeTracker.notifyHoloPowerPop(s.knowledge, {
                      ownerIdx: kIdx, cards: popped, dest: 'archive', reveal: true,
                    });
                  }
                  if (popped.length) enqueueOnArchivedFromHoloPower(engine, kIdx, popped);
                  if (sd.sp) engine._markSpOshiSkillUsed(kp, sd.title || '');
                  else kp.usedOshiSkillThisTurn += 1;
                  engine.pushFxEvent?.(sd.sp ? 'spOshiSkill' : 'oshiSkill', {
                    ownerIdx: kIdx,
                    cardNumber: kp.oshi?.number ?? null,
                    cardName: kp.oshi?.name ?? '',
                    skillName: sd.title || (sd.sp ? 'SP推しスキル' : '推しスキル'),
                    cost: sd.cost ?? 0,
                  });
                  yield* sd.run(engine._effectContext(kIdx, {
                    sourceCard: kp.oshi,
                    attackInfo: specialAttackInfo,
                    effectCategory: sd.sp ? 'spOshi' : 'oshi',
                    effectTitle: sd.title || 'ダウン時推しスキル',
                  }));
                }
              },
            });
          }
        }
      }
    }

    // D) 場の全ホロメン（両者）＋装着カードの onAnyDown
    for (let pi = 0; pi < 2; pi++) {
      const pl = s.players[pi];
      for (const wpos of engine._stagePositions(pl)) {
        const wh = engine._holomemAt(pl, wpos);
        if (wh === h) continue;
        for (const c of [topCard(wh), ...wh.attachments]) {
          const atrig = engine.registry.get(c.number)?.triggers?.onAnyDown;
          if (atrig) {
            runnersBySide[pi].push({
              run: atrig,
              label: `${c.name}: ダウン監視`,
              opts: { playerIdx: pi, sourceCard: c, sourceHolomem: wh, downedInfo, effectCategory: 'trigger', effectTitle: 'ダウン監視' },
            });
          }
        }
      }
    }

    // 11.3.1.1: TP 側 → NTP 側（同一プレイヤー側で2件以上なら所有者が解決順選択）
    engine._runOrderedTriggers(runnersBySide[tp], tp, () => {
      engine._runOrderedTriggers(runnersBySide[ntp], ntp, finish);
    });
  };

  // ダウン前交代割り込みフック (onBeforeDownProcess / hBP10-092 / Q718, Q767, Q771)
  const beforeRunners = [];
  for (const mod of s.modifiers.filter((m) => m.kind === 'onBeforeDownProcess' && (m.fromTurn == null || s.turn >= m.fromTurn))) {
    if (mod.ownerIdx != null && mod.ownerIdx !== ownerIdx) continue;
    if (mod.targetUids && (h.uid == null || !mod.targetUids.includes(h.uid))) continue;
    if (mod.match && !mod.match(h)) continue;
    if (mod.run) {
      beforeRunners.push({
        run: mod.run,
        label: mod.description || 'ダウン前割り込み',
        opts: { playerIdx: mod.ownerIdx ?? ownerIdx, sourceHolomem: h, downedHolomem: h, effectCategory: 'trigger', effectTitle: mod.description || 'ダウン前割り込み' },
      });
    }
  }
  for (const c of [card, ...h.attachments]) {
    const bt = engine.registry.get(c.number)?.triggers?.onBeforeDownProcess;
    if (bt) {
      beforeRunners.push({
        run: bt,
        label: `${c.name}: ダウン前割り込み`,
        opts: { playerIdx: ownerIdx, sourceCard: c, sourceHolomem: h, downedHolomem: h, effectCategory: 'trigger', effectTitle: 'ダウン前割り込み' },
      });
    }
  }
  if (beforeRunners.length > 0) {
    engine._runOrderedTriggers(beforeRunners, ownerIdx, runDownAbilities);
  } else {
    runDownAbilities();
  }
}

/** 「自分が推しスキルを使った時」の味方ホロメンギフト誘発 */
export function dispatchOshiSkillUsed(engine, ownerIdx, skill, after) {
  const p = engine.state.players[ownerIdx];
  const info = { text: skill.text || '', sp: !!skill.sp };
  let added = 0;
  for (const h of engine._stageHolomems(p)) {
    const trig = engine.registry.get(h.stack[0].number)?.triggers?.onOshiSkillUsed;
    if (trig) {
      added++;
      enqueueTrigger(engine, {
        ownerIdx,
        run: trig,
        label: `${h.stack[0].name}: onOshiSkillUsed`,
        opts: { playerIdx: ownerIdx, sourceCard: h.stack[0], sourceHolomem: h, oshiSkillInfo: info, effectCategory: 'gift', effectTitle: '推しスキル使用時' },
      });
    }
  }
  if (added === 0) { after(); return; }
  engine._checkTiming(after);
}

/** 攻撃側のタイミング誘発推しスキル */
export function offerTimingOshiSkills(engine, skillKey, ownerIdx, attackInfo, after) {
  const p = engine.state.players[ownerIdx];
  const skills = engine.registry.get(p.oshi.number)?.[skillKey] || [];
  const list = Array.isArray(skills) ? skills : [skills];
  const run = (i) => {
    if (i >= list.length) { after(); return; }
    const skill = list[i];
    const used = skill.sp ? p.usedSpOshiSkillThisGame : (p.usedOshiSkillThisTurn >= engine._oshiSkillCap(ownerIdx));
    if (used || p.holoPower.length < skill.cost || (skill.canUse && !skill.canUse(engine, ownerIdx, attackInfo))) {
      run(i + 1);
      return;
    }
    engine.state.pending = {
      type: 'effectChoice',
      player: ownerIdx,
      request: {
        kind: 'confirm',
        sourceNumber: p.oshi?.number ?? null,
        intent: 'oshiSkillConfirm',
        oshiSkillKey: skillKey,
        oshiSkillCost: skill.cost ?? 0,
        isSpOshiSkill: !!skill.sp,
        title: skill.title || '推しスキルを使いますか？',
        sourceMeta: {
          cardNumber: p.oshi?.number ?? null,
          cardName: p.oshi?.name ?? null,
          ownerIdx,
          category: skill.sp ? 'spOshi' : 'oshi',
          skillName: skill.title || (skill.sp ? 'SP推しスキル' : '推しスキル'),
        },
      },
      options: [
        { id: 'yes', label: `${skill.sp ? 'SP' : ''}推しスキルを使う（ホロパワー-${skill.cost}）`, value: true },
        { id: 'no', label: '使わない', value: false },
      ],
      resume: (use) => {
        if (!use) { run(i + 1); return; }
        const popped = archiveHoloPower(p, skill.cost);
        if (engine.state.knowledge && popped.length) {
          KnowledgeTracker.notifyHoloPowerPop(engine.state.knowledge, {
            ownerIdx, cards: popped, dest: 'archive', reveal: true,
          });
        }
        if (popped.length) enqueueOnArchivedFromHoloPower(engine, ownerIdx, popped);
        if (skill.sp) engine._markSpOshiSkillUsed(p, skill.title || '');
        else p.usedOshiSkillThisTurn += 1;
        engine.pushFxEvent?.(skill.sp ? 'spOshiSkill' : 'oshiSkill', {
          ownerIdx,
          cardNumber: p.oshi?.number ?? null,
          cardName: p.oshi?.name ?? '',
          skillName: skill.title || (skill.sp ? 'SP推しスキル' : '推しスキル'),
          cost: skill.cost ?? 0,
        });
        engine._runEffect(skill, {
          playerIdx: ownerIdx,
          sourceCard: p.oshi,
          attackInfo,
          effectCategory: skill.sp ? 'spOshi' : 'oshi',
          effectTitle: skill.title || (skill.sp ? 'SP推しスキル' : '推しスキル'),
        }, () => run(i + 1));
      },
    };
    engine.onChange();
  };
  run(0);
}

/** 防御側の「ダメージを受ける時に使える」割り込み収集 */
export function collectDamageResponders(engine, target, kind, defIdx) {
  const defender = engine.state.players[defIdx];
  const out = [];

  const skill = engine.registry.get(defender.oshi.number)?.onDamageOshiSkill;
  if (skill) {
    out.push({ build: (curDmg) => {
      const used = skill.sp ? defender.usedSpOshiSkillThisGame : (defender.usedOshiSkillThisTurn >= engine._oshiSkillCap(defIdx));
      if (used || defender.holoPower.length < skill.cost) return null;
      if (skill.redirect && kind !== 'arts') return null;
      if (skill.canUse && !skill.canUse(engine, defIdx, target, curDmg, kind)) return null;
      const payAndMark = () => {
        const popped = archiveHoloPower(defender, skill.cost);
        if (engine.state.knowledge && popped.length) {
          KnowledgeTracker.notifyHoloPowerPop(engine.state.knowledge, {
            ownerIdx: defIdx, cards: popped, dest: 'archive', reveal: true,
          });
        }
        if (popped.length) enqueueOnArchivedFromHoloPower(engine, defIdx, popped);
        if (skill.sp) engine._markSpOshiSkillUsed(defender, skill.title || '');
        else defender.usedOshiSkillThisTurn += 1;
        engine.pushFxEvent?.(skill.sp ? 'spOshiSkill' : 'oshiSkill', {
          ownerIdx: defIdx,
          cardNumber: defender.oshi?.number ?? null,
          cardName: defender.oshi?.name ?? '',
          skillName: skill.title || (skill.sp ? 'SP推しスキル' : '推しスキル'),
          cost: skill.cost ?? 0,
        });
      };
      const desc = {
        title: skill.title || '推しスキルを使いますか？',
        yesLabel: `${skill.sp ? 'SP' : ''}推しスキルを使う（ホロパワー-${skill.cost}）`,
        sourceCard: defender.oshi || null,
        effectCategory: skill.sp ? 'spOshi' : 'oshi',
        effectTitle: skill.title || (skill.sp ? 'SP推しスキル' : '推しスキル'),
      };
      if (skill.redirect) {
        desc.redirect = function* (ctx) {
          payAndMark();
          engine.log(`${defender.name}: ${skill.sp ? 'SP' : ''}推しスキル発動（ホロパワー-${skill.cost}）`);
          return yield* skill.redirect(ctx, { target, dmg: curDmg });
        };
      } else if (skill.run) {
        desc.run = function* (ctx) {
          payAndMark();
          engine.log(`${defender.name}: ${skill.sp ? 'SP' : ''}推しスキル発動（ホロパワー-${skill.cost}）`);
          yield* skill.run(ctx, { target, dmg: curDmg });
        };
      } else {
        desc.apply = (d) => {
          payAndMark();
          const red = skill.reduce ? (skill.reduce(engine, defIdx, target, d) || 0) : 0;
          const fin = Math.max(0, d - red);
          engine.log(`${defender.name}: 推しスキルで受けるダメージ ${d} → ${fin}（-${red}）`);
          return fin;
        };
      }
      return desc;
    } });
  }

  for (const att of target.attachments) {
    const r = engine.registry.get(att.number)?.onDamageReceivedReact;
    if (!r) continue;
    out.push({ build: (curDmg) => {
      const info = { defIdx, target, dmg: curDmg, kind, attachedCard: att, reactor: target };
      if (r.canUse && !r.canUse(engine, info)) return null;
      if (r.run) {
        return {
          title: r.title || '装着カードの効果を使いますか？',
          yesLabel: r.yesLabel || '使う',
          reducesDamage: !!r.reducesDamage,
          run: (ctx) => r.run(ctx, { ...info, dmg: curDmg }),
        };
      }
      return {
        title: r.title || '装着カードの効果を使いますか？',
        yesLabel: r.yesLabel || '使う',
        apply: (d) => (r.apply(engine, { ...info, dmg: d }) ?? d),
      };
    } });
  }

  for (const reactor of engine._stageHolomems(defender)) {
    const r = engine.registry.get(reactor.stack[0].number)?.onDamageReceivedReact;
    if (!r) continue;
    out.push({ build: (curDmg) => {
      const info = { defIdx, target, dmg: curDmg, kind, reactor };
      if (r.canUse && !r.canUse(engine, info)) return null;
      return {
        title: r.title || 'ギフトを使いますか？',
        yesLabel: r.yesLabel || '使う',
        apply: (d) => (r.apply(engine, { ...info, dmg: d }) ?? d),
      };
    } });
  }

  return out;
}

/** 防御側の被ダメージ割り込み実行（コールバック版） */
export function offerDamageOshiSkill(engine, targetHolomem, dmg, after, kind = 'arts', opts = {}) {
  const s = engine.state;
  const defIdx = s.players.findIndex((p) => engine._stageHolomems(p).includes(targetHolomem));
  if (defIdx < 0 || defIdx === s.turnPlayer) { after(dmg); return; }
  const responders = collectDamageResponders(engine, targetHolomem, kind, defIdx);
  if (responders.length === 0) { after(dmg); return; }

  const run = (i, curDmg) => {
    if (i >= responders.length) { after(curDmg); return; }
    const r = responders[i].build(curDmg);
    if (!r) { run(i + 1, curDmg); return; }
    if (opts.noReduce && ((r.apply && !r.run && !r.redirect) || r.reducesDamage)) { run(i + 1, curDmg); return; }
    s.pending = {
      type: 'effectChoice',
      player: defIdx,
      request: {
        kind: 'confirm',
        title: r.title,
        sourceMeta: r.sourceCard ? {
          cardNumber: r.sourceCard.number ?? null,
          cardName: r.sourceCard.name ?? null,
          ownerIdx: defIdx,
          category: r.effectCategory || 'trigger',
          skillName: r.effectTitle || r.title || null,
        } : null,
      },
      options: [
        { id: 'yes', label: r.yesLabel, value: true },
        { id: 'no', label: '使わない', value: false },
      ],
      resume: (use) => {
        if (!use) { run(i + 1, curDmg); return; }
        const rCtxOpts = {
          playerIdx: defIdx,
          sourceCard: r.sourceCard || null,
          effectCategory: r.effectCategory || 'trigger',
          effectTitle: r.effectTitle || r.title || null,
        };
        if (r.redirect) {
          let chosen = null;
          const captureRun = function* (ctx) { chosen = yield* r.redirect(ctx); };
          engine._runEffect({ run: captureRun }, rCtxOpts, () => after(curDmg, chosen || null));
        } else if (r.run) {
          let nextDmg = curDmg;
          const captureRun = function* (ctx) {
            const res = yield* r.run(ctx);
            if (typeof res === 'number') nextDmg = Math.max(0, res);
          };
          engine._runEffect({ run: captureRun }, rCtxOpts, () => run(i + 1, nextDmg));
        } else {
          run(i + 1, r.apply ? r.apply(curDmg) : curDmg);
        }
      },
    };
    engine.onChange();
  };
  run(0, dmg);
}

/** 枚数集計型のSP推しスキル (hSD11-001) */
export function* cheerArchiveBatchGen(engine, runCtx) {
  const ownerIdx = runCtx.playerIdx;
  const count = runCtx._flowGlowArchiveCount || 0;
  runCtx._flowGlowArchiveCount = 0;
  const p = engine.state.players[ownerIdx];
  const od = engine.registry.get(p.oshi.number)?.onCheerArchivedBatchOshiSkill;
  if (!od || count <= 0) return;
  const used = od.sp ? p.usedSpOshiSkillThisGame : (p.usedOshiSkillThisTurn >= engine._oshiSkillCap(ownerIdx));
  const info = { count, source: runCtx.sourceHolomem };
  if (used || p.holoPower.length < (od.cost || 0)) return;
  if (od.canUse && !od.canUse(engine, ownerIdx, info)) return;
  const use = yield {
    kind: 'confirm',
    player: ownerIdx,
    sourceNumber: p.oshi?.number ?? null,
    intent: 'oshiSkillConfirm',
    oshiSkillKey: 'onCheerArchivedBatchOshiSkill',
    oshiSkillCost: od.cost ?? 0,
    isSpOshiSkill: !!od.sp,
    title: od.title || `${od.sp ? 'SP' : ''}推しスキルを使いますか？（アーカイブしたエール${count}枚）`,
    sourceMeta: {
      cardNumber: p.oshi?.number ?? null,
      cardName: p.oshi?.name ?? null,
      ownerIdx,
      category: od.sp ? 'spOshi' : 'oshi',
      skillName: od.title || (od.sp ? 'SP推しスキル' : '推しスキル'),
    },
    buildOptions: () => [
      { id: 'yes', label: `${od.sp ? 'SP' : ''}推しスキルを使う（ホロパワー-${od.cost}）`, value: true },
      { id: 'no', label: '使わない', value: false },
    ],
  };
  if (!use) return;
  const popped = archiveHoloPower(p, od.cost || 0);
  if (engine.state.knowledge && popped.length) {
    KnowledgeTracker.notifyHoloPowerPop(engine.state.knowledge, {
      ownerIdx, cards: popped, dest: 'archive', reveal: true,
    });
  }
  if (popped.length) enqueueOnArchivedFromHoloPower(engine, ownerIdx, popped);
  if (od.sp) engine._markSpOshiSkillUsed(p, od.title || '');
  else p.usedOshiSkillThisTurn += 1;
  engine.log(`${p.name}: ${od.sp ? 'SP' : ''}推しスキル発動（アーカイブしたエール${count}枚ぶん）`);
  engine.pushFxEvent?.(od.sp ? 'spOshiSkill' : 'oshiSkill', {
    ownerIdx,
    cardNumber: p.oshi?.number ?? null,
    cardName: p.oshi?.name ?? '',
    skillName: od.title || (od.sp ? 'SP推しスキル' : '推しスキル'),
    cost: od.cost ?? 0,
  });
  yield* od.run(engine._effectContext(ownerIdx, {
    sourceCard: p.oshi,
    cheerArchivedInfo: info,
    effectCategory: od.sp ? 'spOshi' : 'oshi',
    effectTitle: od.title || (od.sp ? 'SP推しスキル' : '推しスキル'),
  }));
}

/** 単一装着カードのアーカイブ差し替え割り込み (hBP06-030 / Q520) */
export function* replaceSingleAttachArchiveGen(engine, p, h, pos, att) {
  const ownerIdx = engine.state.players.indexOf(p);
  for (const giftH of engine._stageHolomems(p)) {
    const rep = engine.registry.get(giftH.stack[0].number)?.attachArchiveReplace;
    if (!rep) continue;
    if (!h.attachments.includes(att)) return false;
    const info = { downedHolomem: h, downedPos: pos, attachment: att, giftHolomem: giftH };
    if (rep.canUse && !rep.canUse(engine, ownerIdx, info)) continue;
    const use = yield {
      kind: 'confirm',
      player: ownerIdx,
      title: rep.title || `${att.name}をアーカイブするかわりに付け替えますか？`,
      sourceMeta: {
        cardNumber: giftH.stack[0]?.number ?? null,
        cardName: giftH.stack[0]?.name ?? null,
        ownerIdx,
        category: 'gift',
        skillName: rep.title || '装着アーカイブ置換',
      },
      buildOptions: () => [
        { id: 'yes', label: rep.yesLabel || '付け替える', value: true },
        { id: 'no', label: `${att.name}をアーカイブ`, value: false },
      ],
    };
    if (!use) continue;
    const dest = yield* rep.run(engine._effectContext(ownerIdx, {}), info);
    if (!dest) continue;
    const ai = h.attachments.indexOf(att);
    if (ai !== -1) h.attachments.splice(ai, 1);
    dest.attachments.push(att);
    engine.log(`${att.name} をアーカイブするかわりに ${dest.stack[0].name} に付け替えた`);
    return true;
  }
  return false;
}

/** 装着カードのアーカイブ差し替え割り込み (hBP06-030) */
export function* replaceAttachArchiveGen(engine, p, h, pos) {
  for (const att of [...h.attachments]) {
    if (!h.attachments.includes(att)) continue;
    yield* replaceSingleAttachArchiveGen(engine, p, h, pos, att);
  }
}

/** onSourceDown 同期通知（互換APIとしても維持） */
export function notifySourceDown(engine, sourceHolomem, ownerIdx, downedList = []) {
  if (!sourceHolomem) return;
  for (const mod of engine.state.modifiers) {
    if (mod.fromTurn != null && engine.state.turn < mod.fromTurn) continue;
    if (mod.kind !== 'onSourceDown') continue;
    if (mod.ownerIdx !== ownerIdx) continue;
    if (mod.targetUids && (sourceHolomem.uid == null || !mod.targetUids.includes(sourceHolomem.uid))) continue;
    if (mod.match && !mod.match(sourceHolomem)) continue;
    mod.onDown?.(engine, downedList);
  }
}

export function setWinner(engine, winnerIdx, reason, loserIdx) {
  const s = engine.state;
  s.phase = 'ended';
  s.winner = winnerIdx;
  s.lossReason = reason;
  s.pending = null;
  engine.log(`${s.players[loserIdx].name} の敗北（${reason}） — 勝者: ${s.players[winnerIdx].name}`);
}
