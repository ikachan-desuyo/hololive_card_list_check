/**
 * 大空スバル (hBP09-011) ホロメン・白・1st (HP: 180)
 * ギフト「雨中のお日様」[ターンに1回]:
 *   相手のターンで、このホロメンが1回に100以上のアーツダメージを受けた時、自分のデッキを2枚引く。
 * アーツ「雨にも負けず風にも負けず」(白無 40):
 *   自分のデッキを1枚引く。
 */
export default {
  number: 'hBP09-011',

  triggers: {
    *onArtsDamageReceived(ctx, meta) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      if ((meta?.dmg || 0) < 100) return;
      const key = `hBP09-011:${ctx.sourceHolomem?.uid || ''}`;
      yield* ctx.withOncePerTurn(key, () => {
        ctx.draw(2);
      });
    },
  },

  arts: {
    '雨にも負けず風にも負けず': {
      *run(ctx) {
        ctx.draw(1);
      },
    },
  },

  ai: {
    roleTags: ['draw', 'wall'],
    synergyWith: { names: ['大空スバル'], tags: ['2期生'] },
  },
};
