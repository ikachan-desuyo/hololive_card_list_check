/** JUSTICE, JUST LIKE THAT!!!! (hSD13-017) サポート・イベント・LIMITED */
export default {
  number: 'hSD13-017',
  ai: {
    roleTags: ['recycle'],
    supportValue({ engine, player }) {
      const fronts = [player.center, player.collab].filter(Boolean);
      return fronts.some((h) => h.stack.length > 1) ? 24 : 10;
    },
  },
  support: {
    canUse(ctx) {
      const stage = ctx.holomems('self');
      return stage.length > 0 && stage.every((e) => ctx.hasTag(e.top, 'Justice')) && stage.some((e) => e.holomem.stack.length > 1);
    },
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self', filter: { minStackedLower: 1 },
        title: '重なっているホロメンを手札に戻すホロメンを選択',
      });
      if (!target) return;
      const chosen = target.holomem;
      const picked = yield ctx.chooseCards({
        cards: chosen.stack.slice(1), min: 1, max: 2,
        title: '手札に戻す重なっているホロメンを選択（1～2枚）',
        intent: 'gain',
      });
      for (const c of picked) {
        const i = chosen.stack.indexOf(c);
        if (i !== -1) {
          chosen.stack.splice(i, 1);
          ctx.addToHand(c, { reveal: false });
        }
      }
      if (picked.length > 0) {
        yield* ctx.addTurnBuff({
          target: { only: chosen }, select: 'all', kind: 'artsPlus', amount: picked.length * 20,
          description: `このターン、${chosen.stack[0].name} のアーツ+${picked.length * 20}（戻したホロメン${picked.length}枚）`,
        });
      }
    },
  },
};
