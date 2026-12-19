/**
 * こぼ・かなえる (hBP07-058) 青・1st・HP160
 * ブルームエフェクト「Happy For You」: エールデッキから自#ID3期生1人と同色のエール1枚を自ホロメンへ送る
 * アーツ「MANTAP LEE!!」(60): 相手バックの負傷ホロメンが3+なら2ドロー
 */
export default {
  number: 'hBP07-058',
  ai: { bloomValue: ({ player }) => (player.cheerDeck.length > 0 ? 55 : 0), cheerGain: 1 },
  bloomEffect: {
    name: 'Happy For You',
    *run(ctx) {
      const ref = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.hasTag(e.top, 'ID3期生'),
        title: '同色のエールを公開する基準となる #ID3期生 ホロメンを選択',
      });
      if (!ref) return;
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', sameColorAs: ref.holomem },
        target: {},
        count: 1,
        title: '同色のエールを選択（エールデッキ）',
      });
    },
  },
  arts: {
    'MANTAP LEE!!': {
      *run(ctx) {
        if (ctx.findHolomems('opp', { zone: 'back', damaged: true }).length >= 3) {
          ctx.draw(2);
        }
      },
    },
  },
};
