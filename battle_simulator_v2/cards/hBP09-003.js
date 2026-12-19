/**
 * 白銀ノエル (hBP09-003) 推しホロメン・緑 (LIFE: 5)
 * 推しステージスキル「鉄の胃袋大魔神」[ターンに1回]:
 *   自分が〈牛丼〉を使った時、自分のエールデッキの上から1枚を自分の〈白銀ノエル〉に送る。
 *   さらに、自分のステージに2ndホロメンがいるなら、自分のデッキを1枚引く。
 * 推しスキル「あふれる牛丼愛」[ホロパワー：-2][ターンに1回]:
 *   自分のアーカイブのエール1枚を自分の〈白銀ノエル〉に送る。
 *   自分のアーカイブに〈牛丼〉が3枚以上あるなら、かわりに、自分のアーカイブのエール1～2枚を
 *   自分の〈白銀ノエル〉に割り振って送る。
 */
export default {
  number: 'hBP09-003',

  oshiStageSkill: {
    *onSupportPlayed(ctx, card) {
      if (!card || !ctx.nameIs(card, '牛丼')) return;
      yield* ctx.withOncePerTurn('hBP09-003:oshiStage', function* () {
        if (ctx.player.cheerDeck.length > 0 && ctx.findHolomems('self', { name: '白銀ノエル' }).length > 0) {
          const entry = yield ctx.chooseHolomem({
            side: 'self',
            filter: { name: '白銀ノエル' },
            title: 'エールを送る〈白銀ノエル〉を選択',
          });
          if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
        }
        if (ctx.findHolomems('self', { level: '2nd' }).length > 0) {
          ctx.draw(1);
        }
      });
    },
  },

  oshiSkill: {
    name: 'あふれる牛丼愛',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      return !p.archive.some((c) => c.kind === 'cheer') || !engine._stageHolomems(p).some((h) => engine._nameIs(h.stack[0], '白銀ノエル'));
    },
    *run(ctx) {
      const has3 = ctx.countCards('archive', { name: '牛丼' }) >= 3;
      yield* ctx.sendCheerFromArchive({
        target: { name: '白銀ノエル' },
        min: 1,
        max: has3 ? 2 : 1,
        distribute: has3,
        optional: false,
      });
    },
  },

  ai: {
    roleTags: ['ramp', 'recycle', 'draw'],
    synergyWith: { names: ['白銀ノエル', '牛丼'], tags: ['3期生'] },
    confirmValue: 3,
  },
};
