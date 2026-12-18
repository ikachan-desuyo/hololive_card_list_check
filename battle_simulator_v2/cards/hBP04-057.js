/** ラプラス・ダークネス (hBP04-057) 紫・1st */
export default {
  number: 'hBP04-057',
  ai: { roleTags: ['recycle'], synergyWith: { tags: ['秘密結社holoX'] } },
  bloomEffect: {
    name: 'holoX集合',
    *run(ctx) {
      const holoX = { kind: 'holomen', tag: '秘密結社holoX' };
      yield* ctx.rollDiceFlow({
        count: 1,
        optional: true,
        title: 'サイコロを振りますか？',
        branches: [
          { test: (v) => v % 2 === 1, *run(c) { yield* c.recoverArchiveToHand({ match: holoX, count: 1 }); } },
          { test: (v) => v % 2 === 0, *run(c) { yield* c.returnCardsToDeck({ from: 'archive', match: holoX, count: 1, dest: 'top', order: false }); } },
        ],
      });
    },
  },
};
