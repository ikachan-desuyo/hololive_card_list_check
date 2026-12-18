/** 虎金妃笑虎 (hSD11-001) 推しホロメン・黄 */
const isFG = (top) => !!top && (top.tags || []).includes('FLOW') && (top.tags || []).includes('GLOW');

export default {
  number: 'hSD11-001',
  ai: { roleTags: ['ramp', 'removal'] },
  oshiSkill: {
    name: '虎視眈々',
    aiSkip(eng, idx) {
      const p = eng.state.players[idx];
      if (!p.archive.some((c) => c.kind === 'cheer')) return true;
      return !eng._stageHolomems(p).some((h) => isFG(h.stack[0]) && h.cheers.length === 0);
    },
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { allTags: ['FLOW', 'GLOW'], cheerCount: { eq: 0 } },
        min: 1, max: 2, singleTarget: true,
        title: '送るエールをアーカイブから選択（1～2枚）',
      });
    },
  },
  onCheerArchivedBatchOshiSkill: {
    cost: 2,
    sp: true,
    title: 'SP推しスキル「ニコたんの名を呼ぶがいいさ！」を使いますか？',
    canUse(eng, idx, info) {
      const src = info.source;
      if (!src?.stack || !isFG(src.stack[0])) return false;
      return eng._stageHolomems(eng.state.players[idx]).includes(src);
    },
    *run(ctx) {
      const count = ctx.cheerArchivedInfo?.count || 0;
      if (count <= 0) return;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] },
        amount: 30 * count,
        title: `特殊ダメージ${30 * count}を与える相手のセンターorコラボを選択（エール${count}枚×30）`,
      });
    },
  },
};
