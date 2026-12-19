/**
 * 雪花ラミィ (hBP09-007) 推しホロメン・黄 (LIFE: 5)
 * 推しステージスキル「至福のひととき」:
 *   自分のステージの〈雪花ラミィ〉全員のアーツ＋20。
 *   自分のアーカイブに#ラミィのお酒を持つサポートが5枚以上あるなら、かわりに、
 *   自分のステージの〈雪花ラミィ〉全員のアーツ＋50。
 * 推しスキル「愛するものに囲まれて」[ホロパワー：-2][ターンに1回]:
 *   自分のデッキから、#ラミィのお酒を持つサポート1～2枚を公開し、手札に加える。
 *   そしてデッキをシャッフルする。
 */
export default {
  number: 'hBP09-007',

  oshiStageSkill: {
    artsPlus(holomem, engine, ownerIdx) {
      if (!engine._nameIs(holomem.stack[0], '雪花ラミィ')) return 0;
      const p = engine.state.players[ownerIdx];
      const sakeCount = (p?.archive || []).filter(
        (c) => c.kind === 'support' && (c.tags || []).includes('ラミィのお酒'),
      ).length;
      return sakeCount >= 5 ? 50 : 20;
    },
  },

  oshiSkill: {
    name: '愛するものに囲まれて',
    aiSkip: (engine, idx) => engine.state.players[idx].deck.length === 0,
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'support', tag: 'ラミィのお酒' },
        min: 1,
        max: 2,
        reveal: true,
        shuffle: true,
        title: '手札に加える#ラミィのお酒を持つサポートを選択',
      });
    },
  },

  ai: {
    roleTags: ['search', 'finisher'],
    synergyWith: { names: ['雪花ラミィ'], tags: ['ラミィのお酒', 'お酒'] },
    confirmValue: 3,
  },
};
