/** 猫又おかゆ (hSD03-003) 青・Debut・HP70 */
export default {
  number: 'hSD03-003',
  ai: { collabValue: ({ player, opp }) => (player.center && (player.center.stack[0].tags || []).includes('ゲーマーズ') && (opp.center || opp.back.length > 0) ? 24 : 0) },
  collabEffect: {
    name: 'お家にお邪魔します…！',
    *run(ctx) {
      if (ctx.findHolomems('self', { zone: 'center', tag: 'ゲーマーズ' }).length === 0) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 10, noLifeOnDown: true });
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'back' }, amount: 10, noLifeOnDown: true, title: '特殊ダメージ10を与える相手バックホロメンを選択' });
    },
  },
};
