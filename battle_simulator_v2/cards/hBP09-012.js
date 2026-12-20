/**
 * 大空スバル (hBP09-012) ホロメン・白・1st (HP: 160)
 * ブルームエフェクト「BIG3懇親会 side S」[ターンに1回]:
 *   自分の推しホロメンが〈大空スバル〉で、相手のホロパワーが2枚以上あるなら、
 *   自分のデッキの上から1枚をホロパワーにする。
 * アーツ「もつのおかわりください」(白白無 80+):
 *   前の相手のターンに自分のホロメンがダウンしていたなら、このアーツ+50。
 */
export default {
  number: 'hBP09-012',

  bloomEffect: {
    name: 'BIG3懇親会 side S',
    oncePerTurn: true,
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '大空スバル')) return;
      if (ctx.opponent.holoPower.length < 2) return;
      yield* ctx.withOncePerTurn('hBP09-012:BIG3懇親会 side S', () => {
        ctx.millToHoloPower(1);
      });
    },
  },

  arts: {
    'もつのおかわりください': {
      dmgBonus(ctx) {
        return (ctx.player.downedCardsLastOppTurn || []).length > 0 ? 50 : 0;
      },
    },
  },

  ai: {
    roleTags: ['ramp', 'finisher'],
    synergyWith: { names: ['大空スバル'], tags: ['2期生'] },
    bloomValue: ({ engine, idx, player, opp }) => (player.oshi && engine._nameIs(player.oshi, '大空スバル') && opp.holoPower.length >= 2 && !engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP09-012:BIG3懇親会 side S' && m.ownerIdx === idx) ? 28 : 0),
  },
};
