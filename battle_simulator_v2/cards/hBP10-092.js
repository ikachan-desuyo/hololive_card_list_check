/** 獅白杯（イベント LIMITED / hBP10-092 / Q718, Q767, Q771, Q818-819） */
export default {
  number: 'hBP10-092',
  support: {
    canUse: (ctx) => ctx.nameIs(ctx.player.oshi, '獅白ぼたん')
      && ctx.findHolomems('self', { name: '獅白ぼたん' }).length > 0,
    *run(ctx) {
      const selfIdx = ctx.playerIdx;
      const oppIdx = 1 - selfIdx;
      const opp = ctx.opponent;
      const botanTargets = ctx.findHolomems('self', { name: '獅白ぼたん' }).map((e) => e.holomem);
      if (botanTargets.length === 0) return;

      const lastHit = new Map();
      // 解決時の〈獅白ぼたん〉全員へアーツ+20（2026-03-13 裁定: スナップショット固定）
      ctx.addTurnModifier({
        kind: 'artsPlus',
        amount: 20,
        ownerIdx: selfIdx,
        targetUids: botanTargets.map((h) => h.uid).filter((u) => u != null),
        match: (h) => botanTargets.includes(h),
        description: '獅白杯（アーツ+20）',
      });
      // ダメージ種別・攻撃元を記録（processDown で _downMetaList が空になる前に捕捉するため）
      ctx.addTurnModifier({
        kind: 'damageReplaceDealt',
        ownerIdx: selfIdx,
        description: '獅白杯（ダウン元記録）',
        apply(ev) {
          if (!ev?.target?.uid) return ev?.amount;
          // 既に特殊ダメージ等で致命傷を受けている場合は上書きしない（Q806 神エイム）
          if (ev.target.forcedDown || (ev.target.damage || 0) >= ctx.engine.effectiveHp(ev.target)) {
            return ev.amount;
          }
          const isBotanArt = ev.kind === 'arts' && botanTargets.includes(ev.sourceHolomem);
          lastHit.set(ev.target.uid, {
            isBotanArt,
            isCenterAtHit: ev.target === opp.center,
          });
          return ev.amount;
        },
      });
      // ダウン処理前交代割り込み (onBeforeDownProcess: 交代後位置でギフト判定 Q818-819)
      ctx.addTurnModifier({
        kind: 'onBeforeDownProcess',
        ownerIdx: oppIdx,
        description: '獅白杯（ダウン前交代）',
        *run(rCtx) {
          const dh = rCtx.downedHolomem;
          if (!dh || rCtx.player.center !== dh || !rCtx.player.back.some(Boolean)) return;
          const rec = lastHit.get(dh.uid);
          if (!rec || !rec.isBotanArt || !rec.isCenterAtHit) return;
          lastHit.delete(dh.uid);
          yield* rCtx.swapStage('self', { zone: 'center' }, { zone: 'back' }, {
            title: 'センターと交代するバックホロメンを選択（獅白杯）',
          });
        },
      });
    },
  },
  ai: { roleTags: ['disrupt', 'finisher'], playValue: 85, synergyWith: { names: ['獅白ぼたん'] } },
};
