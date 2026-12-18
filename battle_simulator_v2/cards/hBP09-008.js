/**
 * 大空スバル (hBP09-008) ホロメン・白・Debut (HP: 110)
 * ギフト「カジュアルスバル」[ターンに1回]:
 *   相手のターンで、このホロメンが1回に40以上のアーツダメージを受けた時、
 *   相手のセンターホロメンに特殊ダメージ30を与える。
 */
export default {
  number: 'hBP09-008',

  triggers: {
    *onArtsDamageReceived(ctx, meta) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if ((meta?.dmg || 0) < 40) return;
      const key = `hBP09-008:${ctx.sourceHolomem?.uid || ''}`;
      yield* ctx.withOncePerTurn(key, function* () {
        yield* ctx.dealSpecialDamageTo({
          side: 'opp',
          target: { zone: 'center' },
          select: 'unique',
          amount: 30,
        });
      });
    },
  },

  ai: {
    roleTags: ['wall', 'removal'],
    synergyWith: { names: ['大空スバル'], tags: ['2期生'] },
  },
};
