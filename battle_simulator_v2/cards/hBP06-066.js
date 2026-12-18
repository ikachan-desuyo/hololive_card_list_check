/** ロボ子さん (hBP06-066) 紫・2nd */
export default {
  number: 'hBP06-066',
  ai: { roleTags: ['removal', 'comboPiece'], synergyWith: { names: ['ろぼさー'], tags: ['0期生'] } },
  triggers: {
    *onAllyArtsUse(ctx) {
      const user = ctx.attackInfo?.sourceHolomem;
      if (!ctx.inSourceZone('center') || !user || ctx.engine._zoneOf(user) !== 'collab') return;
      if (!(user.stack[0].tags || []).includes('0期生')) return;
      yield* ctx.searchDeckToArchive({ count: 1, title: 'デッキから公開してアーカイブするカードを選択' });
    },
  },
  arts: {
    '＜封印＞ ダークブライダル': {
      *run(ctx) {
        if ((ctx.sourceHolomem?.attachments || []).filter((a) => ctx.nameIs(a, 'ろぼさー')).length < 3) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          side: 'opp',
          amount: 70,
          title: '特殊ダメージ70を与える相手ホロメンを選択（センターかコラボ）',
        });
      },
    },
  },
};
