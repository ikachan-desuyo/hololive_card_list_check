/**
 * クレイジー・オリー (hBP09-072) ホロメン・紫・1st (HP: 160)
 * ブルームエフェクト「ダンス・マカブル」[ターンに1回]:
 *   このターンに自分のホロメンがアーカイブからBloomしていたなら、自分のデッキを2枚引く。
 * アーツ「青き花吹雪の祝福」(紫 30+):
 *   このターンに自分のホロメンがアーカイブからBloomしていたなら、このアーツ+30。
 */
export default {
  number: 'hBP09-072',

  bloomEffect: {
    name: 'ダンス・マカブル',
    oncePerTurn: true,
    *run(ctx) {
      if (!ctx.player.bloomedFromArchiveThisTurn) return;
      yield* ctx.withOncePerTurn('hBP09-072:ダンス・マカブル', () => {
        ctx.draw(2);
      });
    },
  },

  arts: {
    '青き花吹雪の祝福': {
      dmgBonus(ctx) {
        return ctx.player.bloomedFromArchiveThisTurn ? 30 : 0;
      },
    },
  },

  ai: {
    roleTags: ['draw', 'finisher'],
    synergyWith: { names: ['クレイジー・オリー'], tags: ['ID2期生'] },
    bloomValue: ({ engine, idx, player }) => (player.bloomedFromArchiveThisTurn && !engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP09-072:ダンス・マカブル' && m.ownerIdx === idx) ? 40 : 0),
  },
};
