/** 百鬼あやめ (hSD02-006) 赤・1st・HP140 */
export default {
  number: 'hSD02-006',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 12 : -5), bloomValue: ({ player, opp }) => (player.hand.length > 0 && (opp.center || opp.collab) ? 22 : 0), },
  bloomEffect: {
    name: 'お誕生日会',
    *run(ctx) {
      if (ctx.player.hand.length === 0) return;
      if (ctx.findHolomems('opp', { zone: ['center', 'collab'] }).length === 0) return;
      const ok = yield ctx.confirm('手札1枚をアーカイブして特殊ダメージ20を与えますか？');
      if (!ok) return;
      const paid = yield* ctx.payCost({ type: 'hand', count: 1, title: 'コスト: アーカイブする手札を選択' });
      if (!paid.paid) return;
      yield* ctx.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, amount: 20, title: '特殊ダメージ20を与える相手ホロメンを選択（センターかコラボ）' });
    },
  },
};
