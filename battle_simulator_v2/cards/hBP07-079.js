/**
 * 桃鈴ねね (hBP07-079) 黄・1st・HP150
 * ブルームエフェクト「ねねちライブスタート！」: アーカイブのエール1枚を自身に送れる
 * アーツ「ご自由にお使いください！」(30): デッキから〈やめなー〉1枚を自ホロメンに付ける
 */
export default {
  number: 'hBP07-079',
  ai: { bloomValue: ({ player }) => (player.archive.some((c) => c.kind === 'cheer') ? 50 : 0), cheerGain: 1 },
  bloomEffect: {
    name: 'ねねちライブスタート！',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { self: true }, count: 1, optional: true,
        title: 'このホロメンに送るエールを選択（アーカイブ・任意）',
      });
    },
  },
  arts: {
    'ご自由にお使いください！': {
      *run(ctx) {
        yield* ctx.searchDeckToAttach({
          match: { name: 'やめなー' },
          target: {},
          count: 1,
          title: 'デッキから公開して付ける〈やめなー〉を選択',
        });
      },
    },
  },
};
