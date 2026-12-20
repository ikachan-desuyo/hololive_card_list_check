/**
 * 綺々羅々ヴィヴィ (hBP09-006) 推しホロメン・紫 (LIFE: 5)
 * 推しスキル「伝説の美（ヴィ）」[ホロパワー：-2][ターンに1回]:
 *   自分のデッキを3枚引き、相手は、自身のデッキを2枚引く。
 * SP推しスキル「ナイヴィヴィ！イケヴィヴィ！カッコヴィヴィ！」[ホロパワー：-3][ゲームに1回]:
 *   自分のセンターが2nd〈綺々羅々ヴィヴィ〉なら、お互いの[手札すべてとアーカイブのホロメンとサポートすべて]を
 *   デッキに戻してシャッフルする。そしてそれぞれのデッキを7枚引く。
 */
export default {
  number: 'hBP09-006',

  oshiSkill: {
    name: '伝説の美（ヴィ）',
    aiSkip: (engine, idx) => engine.state.players[idx].deck.length === 0,
    ai: {
      value: ({ player }) => (!player.usedSpOshiSkillThisGame && player.holoPower.length < 5 && player.hand.length >= 3 ? -10 : 28),
    },
    *run(ctx) {
      ctx.draw(3);
      ctx.draw(2, { side: 'opp' });
    },
  },

  spOshiSkill: {
    name: 'ナイヴィヴィ！イケヴィヴィ！カッコヴィヴィ！',
    canUse: () => true,
    aiSkip(engine, idx) {
      const c = engine.state.players[idx].center;
      return !c || !engine._hasBloomLevel(c, '2nd') || !engine._nameIs(c.stack[0], '綺々羅々ヴィヴィ');
    },
    ai: {
      value({ engine, player, opp }) {
        const c = player.center;
        if (!c || !engine._hasBloomLevel(c, '2nd') || !engine._nameIs(c.stack[0], '綺々羅々ヴィヴィ')) return -10;
        if (player.hand.length <= 2 && opp.hand.length >= 5) return 36;
        return player.hand.length <= 3 ? 16 : -10;
      },
    },
    *run(ctx) {
      const c = ctx.player.center;
      if (!c || !ctx.isBloomLevel(c, '2nd') || !ctx.nameIs(c.stack[0], '綺々羅々ヴィヴィ')) return;
      for (const side of ['self', 'opp']) {
        yield* ctx.returnCardsToDeck({ from: 'hand', side, all: true, dest: 'bottom', order: false });
        yield* ctx.returnCardsToDeck({
          from: 'archive',
          side,
          match: { kind: ['holomen', 'support'] },
          all: true,
          dest: 'bottom',
          order: false,
        });
      }
      ctx.shuffleDeck();
      ctx.engine._shuffle(ctx.opponent.deck);
      ctx.log(`${ctx.opponent.name}: デッキをシャッフル`);
      ctx.draw(7);
      ctx.draw(7, { side: 'opp' });
    },
  },

  ai: {
    roleTags: ['draw', 'recycle', 'disrupt'],
    synergyWith: { names: ['綺々羅々ヴィヴィ'], tags: ['FLOW', 'GLOW'] },
    confirmValue: 2,
  },
};
