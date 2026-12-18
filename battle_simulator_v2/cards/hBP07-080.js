/**
 * 桃鈴ねね (hBP07-080) 黄・1st・HP140
 * ギフト「オレンジアイドル！」[T1]: 推し〈桃鈴ねね〉ならメインにアーカイブの〈ねっ子〉1枚を自身に付ける
 */
export default {
  number: 'hBP07-080',
  activatedAbilities: [{
    name: 'オレンジアイドル！',
    oncePerTurn: true,
    canUse: (ctx) =>
      !!ctx.player.oshi && ctx.nameIs(ctx.player.oshi, '桃鈴ねね')
      && ctx.hasCards('archive', { kind: 'support', name: 'ねっ子' }),
    *run(ctx) {
      yield* ctx.recoverArchiveToAttach({
        match: { kind: 'support', name: 'ねっ子' },
        target: { self: true },
        count: 1,
        optional: false,
        title: 'このホロメンに付ける〈ねっ子〉をアーカイブから選択',
      });
    },
  }],
};
