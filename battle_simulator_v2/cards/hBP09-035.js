/**
 * 大神ミオ (hBP09-035) ホロメン・緑・2nd (HP: 210)
 * ブルームエフェクト「癒しの空間」:
 *   自分の推しホロメンが〈大神ミオ〉なら、自分のデッキを3枚引き、手札2枚を好きな順でデッキの上に戻す。
 * アーツ「料理は愛情」(緑無無無 180+):
 *   自分のデッキの上から2枚をアーカイブできる：自分のステージのホロメン1人を選ぶ。
 *   この能力でアーカイブしたサポート1枚につき、このターンの間、選んだホロメンのアーツ+30。
 */
export default {
  number: 'hBP09-035',

  bloomEffect: {
    name: '癒しの空間',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '大神ミオ')) return;
      ctx.draw(3);
      yield* ctx.returnCardsToDeck({
        from: 'hand',
        count: 2,
        dest: 'top',
        order: true,
        title: 'デッキの上に戻す手札を選択',
      });
    },
  },

  arts: {
    '料理は愛情': {
      *run(ctx) {
        if (ctx.player.deck.length < 2) return;
        const ok = yield ctx.confirm('デッキの上から2枚をアーカイブしますか？（サポート1枚につき味方アーツ+30）', 'アーカイブする', 'しない');
        if (!ok) return;
        const archived = [];
        for (let i = 0; i < 2 && ctx.player.deck.length > 0; i++) {
          const card = ctx.player.deck.shift();
          ctx.player.archive.push(card);
          if (card.kind === 'support') ctx.engine._enqueueSupportArchived?.(ctx.playerIdx, card);
          ctx.flashReveal(card);
          archived.push(card);
        }
        ctx.recordDeckArchive(archived.length);
        ctx.log(`${ctx.player.name}: デッキの上から ${archived.map((c) => c.name).join(' / ')} をアーカイブ`);
        const bonus = archived.filter((c) => c.kind === 'support').length * 30;
        if (bonus <= 0) return;
        yield* ctx.addTurnBuff({
          target: null,
          select: 'choose',
          count: 1,
          kind: 'artsPlus',
          amount: bonus,
          description: `料理は愛情（アーツ+${bonus}）`,
          title: `このターン、アーツ+${bonus}するホロメンを選択`,
        });
      },
    },
  },

  ai: {
    roleTags: ['draw', 'finisher'],
    synergyWith: { names: ['大神ミオ'], tags: ['ゲーマーズ'] },
    confirmValue: ({ player }) => (player.deck.length >= 6 ? 2 : -1),
    bloomValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '大神ミオ') && player.deck.length > 0 ? 34 : 0),
  },
};
