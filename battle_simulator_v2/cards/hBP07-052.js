/**
 * オーロ・クロニー (hBP07-052) 青・1st・HP160
 * コラボエフェクト「お時間ですわ！」: アーカイブのマスコット1枚を自身に付けられる
 * アーツ「私の新キャッチフレーズ。どうだい？」(30+): 〈オーロ・クロニー〉以外の#Promiseがいれば+10
 */
export default {
  number: 'hBP07-052',
  ai: { collabValue: ({ player }) => (player.archive.some((c) => c.supportType === 'マスコット') ? 45 : 0) },
  collabEffect: {
    name: 'お時間ですわ！',
    *run(ctx) {
      yield* ctx.recoverArchiveToAttach({
        match: { supportType: 'マスコット' },
        target: { self: true },
        count: 1,
        optional: true,
        triggerAttach: false,
        title: 'このホロメンに付けるマスコットを選ぶ（任意）',
      });
    },
  },
  arts: {
    '私の新キャッチフレーズ。どうだい？': {
      dmgBonus: (ctx) => (ctx.findHolomems('self', { excludeName: 'オーロ・クロニー', tag: 'Promise' }).length > 0 ? 10 : 0),
    },
  },
};
