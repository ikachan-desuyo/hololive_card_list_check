/** 風真いろは (hSD06-006) 緑・1st・HP220・Buzz */
export default {
  number: 'hSD06-006',
  bloomEffect: {
    name: 'サムライ少女',
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: { name: ['ﾁｬｷ丸', 'ぽこべぇ'] }, count: 1, title: 'デッキから〈ﾁｬｷ丸〉か〈ぽこべぇ〉1枚を公開して手札に加える' });
    },
  },
};
