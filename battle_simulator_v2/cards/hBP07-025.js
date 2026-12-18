/**
 * 大神ミオ (hBP07-025) 緑・1st・HP170
 * コラボエフェクト「抹茶パフェ～！きゅんです」: サポート付き自#ゲーマーズ1人アーツ+20
 * アーツ「ゲーマーズカフェへようこそ」(20): アーカイブのエール1枚を自#ゲーマーズへ送る
 */
export default {
  number: 'hBP07-025',
  ai: { collabValue: () => 40, cheerGain: 1 },
  collabEffect: {
    name: '抹茶パフェ～！きゅんです',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { tag: 'ゲーマーズ', attachmentCount: { gte: 1 } },
        select: 'choose',
        kind: 'artsPlus',
        amount: 20,
        title: 'このターン アーツ+20する #ゲーマーズ ホロメンを選択（サポートカードが付いている）',
      });
    },
  },
  arts: {
    'ゲーマーズカフェへようこそ': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({
          target: { tag: 'ゲーマーズ' },
          count: 1,
          title: 'アーカイブから送るエール1枚を選択',
        });
      },
    },
  },
};
