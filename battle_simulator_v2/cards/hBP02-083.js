/** 魔法のタンス (hBP02-083) サポート・イベント（#魔法） */
export default {
  number: 'hBP02-083',
  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['紫咲シオン'], tags: ['魔法'] },
    supportValue({ engine, player }) {
      if (player.holoPower.length < 1) return 0;
      const hasPurple = player.archive.some((c) => c.kind === 'cheer' && engine._hasColorCard(c, '紫'));
      const hasShion = engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '紫咲シオン'));
      return hasPurple && hasShion ? 18 : 0;
    },
  },
  support: {
    canUse(ctx) {
      if (ctx.player.holoPower.length < 1) return false;
      return ctx.countSupportThisTurn((c) => (c.tags || []).includes('魔法') && c.supportType === 'イベント') === 0;
    },
    *run(ctx) {
      const paid = yield* ctx.payCost({ type: 'holoPower', count: 1 });
      if (!paid.paid) return;
      yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer', color: '紫' },
        target: { name: '紫咲シオン' },
        title: '〈紫咲シオン〉に送る紫エールを選択',
      });
    },
  },
};
