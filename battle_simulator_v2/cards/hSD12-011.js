/** 古石ビジュー (hSD12-011) 紫・2nd・HP200 */
function bothArchiveCheerColorCount(engine) {
  const colors = new Set();
  for (const p of engine.state.players) {
    for (const c of p.archive) {
      if (c.kind === 'cheer' && c.color && c.color !== '無色') colors.add(c.color);
    }
  }
  return colors.size;
}

export default {
  number: 'hSD12-011',
  ai: { confirmValue: ({ engine, idx }) => (engine._stageHolomems(engine.state.players[idx]).reduce((s, h) => s + h.cheers.length, 0) >= 2 ? 12 : -5) },
  bloomEffect: {
    name: 'ビブーと遊んでいかない？',
    *run(ctx) {
      ctx.draw(1);
      const paid = yield* ctx.payCost({ type: 'stageCheer', count: 1, optional: true, title: '自分のステージのエール1枚をアーカイブしますか？（ホロメン1人がアーツ+40）' });
      if (!paid.paid) return;
      yield* ctx.addTurnBuff({ select: 'choose', kind: 'artsPlus', amount: 40, title: 'このターン アーツ+40 するホロメンを選択' });
    },
  },
  artsCostReduceAura(src, target, engine) {
    if (src !== target) return [];
    const n = bothArchiveCheerColorCount(engine);
    return n > 0 ? [{ color: '無色', amount: n }] : [];
  },
};
