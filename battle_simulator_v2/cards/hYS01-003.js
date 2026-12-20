/** 小鳥遊キアラ (hYS01-003) 推しホロメン・赤 */
export default {
  number: 'hYS01-003',
  ai: { roleTags: ['recycle'] },
  oshiSkill: {
    name: 'レッドバトン',
    canUse: () => true,
    aiSkip: (eng, idx) => { const c = eng.state.players[idx].collab; return !c || c.rested || !eng._hasColor(c, '赤'); },
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'collab', color: '赤' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターンの間、自分の赤コラボホロメンのアーツ+20' });
    },
  },
  spOshiSkill: {
    name: 'さあ！もう一度！',
    canUse: () => true,
    aiSkip: (eng, idx) => !eng.state.players[idx].archive.some((c) => c?.kind === 'holomen' && eng._hasColorCard(c, '赤')),
    ai: {
      value({ engine, player }) {
        const reds = player.archive.filter((c) => c?.kind === 'holomen' && engine._hasColorCard(c, '赤'));
        if (reds.length === 0) return -10;
        return reds.some((c) => engine._hasBloomLevel(c, '2nd')) ? 26 : 16;
      },
    },
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({ match: { kind: 'holomen', color: '赤' }, count: 1, title: '手札に戻す赤ホロメンをアーカイブから選択' });
    },
  },
};
