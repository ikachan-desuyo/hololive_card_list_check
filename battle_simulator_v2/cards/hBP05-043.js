/** 猫又おかゆ (hBP05-043) 青・1st */
export default {
  number: 'hBP05-043',
  ai: { roleTags: ['wall', 'removal'], synergyWith: { tags: ['ゲーマーズ'] } },
  oppArtsTargetRestrict(src, engine, defender) {
    if (engine._zoneOf(src) !== 'collab') return null;
    return defender.center && (defender.center.stack[0].tags || []).includes('ゲーマーズ') ? ['collab'] : null;
  },
  arts: {
    'まだまだ遊べるよね～？': {
      *run(ctx) {
        const h = ctx.sourceHolomem;
        const blues = (h?.cheers || []).filter((c) => ctx.cheerEffectiveColors(h, c).has('青'));
        if (blues.length === 0 || !(yield ctx.confirm('青エール1枚をアーカイブして特殊ダメージを与えますか？', '発動する', '発動しない', {
          intent: 'optionalCheerCost',
          cheerCostType: 'selfCheer',
          cheerCostCount: 1,
          sourceHolomem: ctx.sourceHolomem,
          bonusSpecialDamage: 10,
        }))) return;
        const cheer = yield ctx.chooseCard({ cards: blues, title: 'アーカイブする青エールを選択' });
        if (!cheer) return;
        yield* ctx.archiveCheer(h, cheer);
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, side: 'opp', amount: 10, select: 'unique' });
        yield* ctx.dealSpecialDamageTo({
          target: { zone: 'back' },
          side: 'opp',
          amount: 10,
          title: '特殊ダメージ10を与える相手のバックホロメンを選択',
        });
      },
    },
  },
};
