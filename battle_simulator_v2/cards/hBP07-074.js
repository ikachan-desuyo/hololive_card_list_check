/**
 * ラプラス・ダークネス (hBP07-074) 紫・2nd・HP200
 * ブルームエフェクト「ラッシュ行きます」: デッキ上3枚→ホロメン好きな枚数手札・残り下戻し
 * アーツ「吾輩の歌を聴けえええええええ！！！！」(110+): 自センターが紫なら+40
 */
export default {
  number: 'hBP07-074',
  ai: { bloomValue: ({ player }) => (player.deck.length > 0 ? 65 : 0) },
  bloomEffect: {
    name: 'ラッシュ行きます',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3, min: 0, max: 99, upTo: true,
        match: { kind: 'holomen' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加えるホロメンを選択（好きな枚数）',
      });
    },
  },
  arts: {
    '吾輩の歌を聴けえええええええ！！！！': {
      dmgBonus: (ctx) => (ctx.findHolomems('self', { zone: 'center', color: '紫' }).length > 0 ? 40 : 0),
    },
  },
};
