/**
 * 小鳥遊キアラ (hBP08-042) 赤・1st・HP170
 * ブルームエフェクト「グーテンモルゲン -穏やかな朝-」: 手札1〜3枚アーカイブ可→枚数×10を自1人アーツ+
 */
export default {
  number: 'hBP08-042',
  ai: { bloomValue: ({ player }) => (player.hand.length >= 2 ? 35 : 0) },
  bloomEffect: {
    name: 'グーテンモルゲン -穏やかな朝-',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'hand', min: 1, max: 3, optional: true,
        title: '手札1～3枚をアーカイブして、選んだホロメンのアーツを強化しますか？',
      });
      if (!paid.paid) return;
      yield* ctx.buffHolomems({
        target: {}, select: 'choose', kind: 'artsPlus', amount: paid.count * 10,
        title: 'アーツを強化するホロメンを選択',
        description: `このターンの間、アーツ+${paid.count * 10}（手札${paid.count}枚アーカイブ）`,
      });
    },
  },
};
