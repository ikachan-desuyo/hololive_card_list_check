/** 常闇トワ 1st（hBP10-053） */
export default {
  number: 'hBP10-053',
  collabEffect: {
    name: '一緒に歌おう！',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { tag: '歌', level: '2nd' },
        select: 'choose',
        count: 1,
        kind: 'artsPlus',
        amount: 20,
        description: '一緒に歌おう！（アーツ+20）',
      });
    },
  },
  arts: {
    '高め合う歌い手': {
      *run(ctx) {
        if ((ctx.player.artsUsedCountThisTurn || 0) === 3) {
          yield* ctx.searchDeckToHand({
            match: { kind: 'holomen', level: '2nd', name: '常闇トワ' },
            count: 1,
          });
        }
      },
    },
  },
  ai: { roleTags: ['search', 'comboPiece'], synergyWith: { names: ['常闇トワ'], tags: ['歌'] } },
};
