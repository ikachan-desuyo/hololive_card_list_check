/** 角巻わため (hBP03-072) 黄・2nd */
export default {
  number: 'hBP03-072',
  ai: { roleTags: ['finisher'], synergyWith: { names: ['角巻わため'] } },
  triggers: {
    *onDown(ctx) {
      yield* ctx.moveCheers({
        from: { self: true },
        to: { excludeSelf: true, name: '角巻わため' },
        count: 1,
        optional: true,
        title: '他の〈角巻わため〉に付け替えるエールを選択（任意）',
      });
    },
  },
  arts: {
    'わためぇ Night Fever!!': {
      *run(ctx) {
        const src = ctx.sourceHolomem;
        if (!src || !ctx.inSourceZone('center') || src.cheers.length < 6) return;
        const collab = ctx.player.collab;
        ctx.addTurnModifier({
          kind: 'artsPlus',
          amount: 100,
          ownerIdx: ctx.playerIdx,
          match: (h) => h === src || (collab && h === collab),
          description: 'このターン、角巻わため(センター)と自分のコラボホロメンのアーツ+100',
        });
      },
    },
  },
};
