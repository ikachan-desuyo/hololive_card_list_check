/** 不知火フレア (hBP03-079) 黄・1st・Buzz */
export default {
  number: 'hBP03-079',
  ai: { roleTags: ['ramp'] },
  bloomEffect: {
    name: '今日はステキな日',
    *run(ctx) {
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', color: '黄' },
        target: { self: true },
        title: '公開する黄エールを選択',
      });
    },
  },
  arts: {
    'サンライズエール': {
      dmgBonus(ctx) {
        return (ctx.sourceHolomem?.cheers?.length || 0) >= 3 ? 30 : 0;
      },
    },
  },
};
