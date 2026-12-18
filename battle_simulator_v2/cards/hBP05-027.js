/** アキ・ローゼンタール (hBP05-027) 緑・2nd */
export default {
  number: 'hBP05-027',
  ai: { roleTags: ['search', 'draw', 'wall'], synergyWith: { names: ['アキ・ローゼンタール'] } },
  bloomEffect: {
    name: 'ゲーム？ スポーティー？ キャンプ？！',
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'attachment',
        from: { self: true },
        match: { supportType: 'ツール' },
        count: 1,
        optional: true,
        title: 'コスト: アーカイブするツールを選択（任意）',
      });
      if (!paid.paid) return;
      yield* ctx.searchDeckToHand({
        match: { anyOf: [{ kind: 'holomen' }, { supportType: 'ツール' }] },
        count: 1,
        title: '手札に加える[ホロメンかツール]を選択（任意）',
      });
    },
  },
  arts: {
    'ワンフォーオール': {
      *onDownDealt(ctx) {
        ctx.draw(1);
        if (ctx.nameIs(ctx.player.oshi, 'アキ・ローゼンタール')) {
          yield* ctx.healHolomems({ select: 'all', amount: 20 });
        }
      },
    },
  },
};
