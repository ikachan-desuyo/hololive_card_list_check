/** 常闇トワ (hBP05-062) 紫・2nd */
export default {
  number: 'hBP05-062',
  ai: { roleTags: ['search', 'removal'], synergyWith: { tags: ['歌'] } },
  bloomEffect: {
    name: '友達がいっぱい増えたよ',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '1st', buzz: false, tag: '歌' },
        count: 2,
        title: '手札に加える #歌 のBuzz以外1stホロメンを選択',
      });
    },
  },
  arts: {
    'ありがとうみんな': {
      *run(ctx) {
        const count = ctx.findHolomems('self', { level: '1st', tag: '歌' }).length;
        if (count > 0) {
          yield* ctx.dealSpecialDamageTo({
            target: { zone: ['center', 'collab'] },
            side: 'opp',
            amount: count * 20,
            title: `特殊ダメージ${count * 20}を与える相手ホロメンを選択（センターかコラボ）`,
          });
        }
      },
    },
  },
};
