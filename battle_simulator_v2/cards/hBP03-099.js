/** マグチ (hBP03-099) サポート・マスコット */
export default {
  number: 'hBP03-099',
  ai: { synergyWith: { names: ['さくらみこ'] } },
  attached: { artsPlus() { return 10; } },
  triggers: {
    *onCollab(ctx) {
      if (!ctx.sourceHolomem?.stack?.[0] || !ctx.nameIs(ctx.sourceHolomem.stack[0], 'さくらみこ')) return;
      // 2026-03-13 裁定: 解決時点でセンターにいた〈さくらみこ〉個体に固定
      const center = ctx.player.center;
      if (!center || !ctx.nameIs(center.stack[0], 'さくらみこ')) return;
      ctx.addTurnModifier({
        kind: 'artsPlus',
        amount: 10,
        ownerIdx: ctx.playerIdx,
        ...(center.uid != null ? { targetUids: [center.uid] } : {}),
        match: (hm) => hm === center,
        description: 'マグチ: このターン センターの〈さくらみこ〉のアーツ+10',
      });
    },
  },
};
