/** 百鬼あやめ (hBP06-036) 赤・1st */
const SEARCH_NAMES = ['阿修羅＆羅刹', '鬼神刀「阿修羅」', 'ぽよ余'];

export default {
  number: 'hBP06-036',
  ai: { roleTags: ['search', 'draw'], synergyWith: { names: SEARCH_NAMES } },
  collabEffect: {
    name: 'まったり夜桜温泉デート',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { name: SEARCH_NAMES },
        count: 1,
        title: '〈阿修羅＆羅刹〉か〈鬼神刀「阿修羅」〉か〈ぽよ余〉を選択',
      });
    },
  },
  arts: {
    'お風呂上がりの幸せな時間': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        if (!(yield ctx.confirm('エールデッキの上から1枚をアーカイブしてデッキを1枚引きますか？'))) return;
        const paid = yield* ctx.payCost({
          type: 'cheerDeckTop',
          count: 1,
          optional: false,
          title: 'エールデッキの上から1枚をアーカイブしてデッキを1枚引きますか？',
        });
        if (paid.paid) {
          for (const c of paid.items) ctx.flashReveal(c);
          ctx.draw(1);
        }
      },
    },
  },
};
