/**
 * 癒月ちょこ (hBP08-076) 紫・2nd・HP200
 * コラボエフェクト「おいしいごはんの夢」: デッキ上3枚→#料理ホロメンと#食べ物イベント1枚ずつ手札・残り下戻し
 * アーツ「ごはんをいっぱい食べたあとには……」(120): アーカイブ#食べ物イベント3+なら自身HP100回復
 */
const FOOD_EVENT = { supportType: 'イベント', tag: '食べ物' };

export default {
  number: 'hBP08-076',
  ai: { collabValue: ({ player }) => (player.deck.length > 0 ? 60 : 0) },
  collabEffect: {
    name: 'おいしいごはんの夢',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3, upTo: true, dest: 'hand', rest: 'bottom', orderRest: true,
        specs: [
          { match: { kind: 'holomen', tag: '料理' }, title: '手札に加える #料理を持つホロメン を選択' },
          { match: FOOD_EVENT, title: '手札に加える #食べ物を持つイベント を選択' },
        ],
      });
    },
  },
  arts: {
    'ごはんをいっぱい食べたあとには……': {
      *run(ctx) {
        if (ctx.countCards('archive', FOOD_EVENT) >= 3 && ctx.sourceHolomem) {
          ctx.heal(ctx.sourceHolomem, 100);
        }
      },
    },
  },
};
