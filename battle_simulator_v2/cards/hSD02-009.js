/** 百鬼あやめ (hSD02-009) 赤・2nd・HP180 */
export default {
  number: 'hSD02-009',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 16 : -5) },
  arts: {
    '余ーだ余': {
      *run(ctx) {
        if (ctx.player.hand.length === 0) return;
        const ok = yield ctx.confirm('手札1～3枚をアーカイブして、1枚につき特殊ダメージ40を与えますか？');
        if (!ok) return;
        const paid = yield* ctx.payCost({ type: 'hand', min: 1, max: 3, title: 'コスト: アーカイブする手札を選択（1～3枚）' });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: paid.count * 40 });
      },
    },
  },
};
