/** 桃鈴ねね (hBP04-085) 黄・1st */
export default {
  number: 'hBP04-085',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['5期生'] } },
  bloomEffect: {
    name: '最高の気分!!!!!!!!!!!!!!',
    *run(ctx) {
      const colorRef = ctx.findHolomems('self', { tag: '5期生' }).length > 0
        ? yield ctx.chooseHolomem({
          side: 'self',
          filter: { tag: '5期生' },
          title: '同色エールの基準にする#5期生ホロメン1人を選択',
        })
        : null;
      if (!colorRef) {
        ctx.shuffleCheerDeck();
        return;
      }
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', sameColorAs: colorRef },
        target: { tag: '5期生' },
        count: 1,
        title: `${colorRef.top.name}と同色のエールを選択（エールデッキ）`,
      });
    },
  },
};
