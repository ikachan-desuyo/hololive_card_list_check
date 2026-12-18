/** 百鬼あやめ (hSD02-008) 赤・Buzz・1st・HP230 */
export default {
  number: 'hSD02-008',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 18 : -5) },
  arts: {
    'プレゼント何かな？': {
      *run(ctx) {
        if (ctx.player.hand.length < 1) return;
        const ok = yield ctx.confirm('手札1枚をアーカイブして特殊ダメージ50を与えますか？');
        if (!ok) return;
        const paid = yield* ctx.payCost({ type: 'hand', count: 1, title: 'コスト: アーカイブする手札を選択' });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: ['center', 'collab'] }, amount: 50, title: '特殊ダメージ50を与える相手ホロメンを選択（センターかコラボ）' });
      },
    },
  },
};
