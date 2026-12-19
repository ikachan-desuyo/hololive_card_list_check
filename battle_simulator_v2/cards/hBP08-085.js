/**
 * 不知火フレア (hBP08-085) 黄・Debut・HP120
 * コラボエフェクト「手、繋いでいると温かいね」: 手札1枚アーカイブ可→アーカイブDebut/1st/Spot 1枚手札へ
 */
const RETURNABLE = { kind: 'holomen', level: ['Debut', '1st', 'Spot'] };

export default {
  number: 'hBP08-085',
  ai: { collabValue: ({ engine, player }) => (player.hand.length >= 1 && player.archive.some((c) => c.kind === 'holomen' && (engine._hasBloomLevel(c, 'Debut') || engine._hasBloomLevel(c, '1st') || engine._hasBloomLevel(c, 'Spot'))) ? 50 : 0) },
  collabEffect: {
    name: '手、繋いでいると温かいね',
    *run(ctx) {
      if (!ctx.hasCards('archive', RETURNABLE)) return;
      const paid = yield* ctx.payCost({
        type: 'hand', count: 1, optional: true,
        title: '手札1枚をアーカイブして、アーカイブのDebut/1st/Spotホロメン1枚を手札に戻しますか？',
      });
      if (!paid.paid) return;
      yield* ctx.recoverArchiveToHand({
        match: RETURNABLE, count: 1,
        title: '手札に戻すホロメン（Debut/1st/Spot）を選択',
      });
    },
  },
};
