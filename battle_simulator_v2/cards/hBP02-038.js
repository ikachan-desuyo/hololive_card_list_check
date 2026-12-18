/** 沙花叉クロヱ (hBP02-038) 青・1st */
export default {
  number: 'hBP02-038',
  ai: { roleTags: ['ramp'] },
  bloomEffect: {
    name: '君の心をばっくばっくばく～んしちゃうぞ♡',
    *run(ctx) {
      yield* ctx.lookTopCheerDeckAndSend({
        count: 3,
        pick: 1,
        rest: 'bottom',
        orderRest: true,
        upTo: false,
      });
    },
  },
};
