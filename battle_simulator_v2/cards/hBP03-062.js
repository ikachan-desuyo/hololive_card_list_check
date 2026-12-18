/** 戌神ころね (hBP03-062) 黄・Debut */
export default {
  number: 'hBP03-062',
  ai: {
    roleTags: ['search'],
    synergyWith: { tags: ['ゲーマーズ'] },
    confirmValue: ({ engine, idx }) => (
      engine.state.players[idx].deck.some((c) => c.kind === 'holomen' && engine._hasBloomLevel(c, 'Debut') && (c.tags || []).includes('ゲーマーズ'))
        ? 4 : -10
    ),
  },
  collabEffect: {
    name: 'ころねダイナー',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'selfCheer',
        count: 1,
        optional: true,
        title: 'このホロメンのエール1枚をアーカイブして #ゲーマーズ Debutホロメンを手札に加えますか？',
      });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: 'Debut', tag: 'ゲーマーズ' },
        title: '手札に加える #ゲーマーズ Debutホロメンを選択',
      });
    },
  },
};
