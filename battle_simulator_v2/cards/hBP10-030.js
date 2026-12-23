/** 姫森ルーナ 2nd（hBP10-030） */
export default {
  number: 'hBP10-030',
  collabEffect: {
    name: 'ルーナイトに捧ぐ演奏',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '姫森ルーナ')) return;
      yield* ctx.recoverArchiveToAttach({
        match: { name: 'ルーナイト' },
        target: { name: '姫森ルーナ' },
        min: 1,
        max: 2,
        distribute: true,
        optional: true,
      });
    },
  },
  arts: {
    '姫は強きパソコンを所望する': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand',
          match: { supportType: 'アイテム', nameIncludes: 'パソコン' },
          min: 1,
          max: 2,
          optional: true,
          costReward: { bonusArtDmgPerCard: 50 },
          title: 'アーカイブする「パソコン」アイテムを選択（最大2枚）',
        });
        if (paid.paid) ctx.addArtBonus(50 * paid.count, '姫は強きパソコンを所望する');
      },
    },
  },
  ai: { roleTags: ['recycle', 'finisher'], synergyWith: { names: ['姫森ルーナ', 'ルーナイト'] }, collabValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '姫森ルーナ') && player.archive.some((c) => engine._nameIs(c, 'ルーナイト')) && engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '姫森ルーナ')) ? 26 : 0), },
};
