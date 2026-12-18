/** 博衣こより (hBP04-013) 白・2nd */
export default {
  number: 'hBP04-013',
  ai: { roleTags: ['search', 'comboPiece'], synergyWith: { tags: ['こよラボ'] } },
  triggers: {
    *onOpponentDown(ctx) {
      ctx.millToHoloPower(1);
      yield* ctx.lookHoloPowerAndPick({
        count: 1,
        min: 1,
        max: 1,
        reveal: true,
        shuffle: true,
        title: 'ホロパワーから手札に加えるカードを選択',
      });
    },
  },
  arts: {
    'かくせいのこより': {
      *run(ctx) {
        if (!ctx.hasAttachment(ctx.sourceHolomem, { tag: 'こよラボ' })) return;
        yield* ctx.searchDeckToHand({
          match: { kind: 'support', tag: 'こよラボ' },
          count: 1,
          title: '手札に加える #こよラボ サポートを選択（任意）',
        });
      },
    },
  },
};
