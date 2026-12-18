/** フワワ・アビスガード (hSD12-014) 青・Debut・HP100 */
export default {
  number: 'hSD12-014',
  ai: { confirmValue: ({ engine, idx }) => (engine.state.players[idx].back.length >= 2 ? 12 : -5) },
  collabEffect: {
    name: 'ハッピー☆パピー -FUWAWA-',
    *run(ctx) {
      const stage = ctx.holomems('self');
      if (stage.length === 0 || !stage.every((e) => ctx.hasTag(e.top, 'Advent'))) return;
      if (ctx.findHolomems('self', { zone: 'back', level: 'Debut' }).length === 0) return;
      const ok = yield ctx.confirm('バックのDebutホロメン1人をデッキの下に戻して、エールデッキの上から1枚を送りますか？');
      if (!ok) return;
      const ret = yield* ctx.returnCardsToDeck({
        from: 'stage',
        match: { zone: 'back', level: 'Debut' },
        count: 1, dest: 'bottom',
        title: 'デッキの下に戻すバックのDebutホロメンを選択',
      });
      if (ret.length === 0 || ctx.player.cheerDeck.length === 0) return;
      const dest = yield ctx.chooseHolomem({ side: 'self', title: 'エールを送る自分のホロメンを選択' });
      if (dest) ctx.sendCheerFromCheerDeckTop(dest.holomem);
    },
  },
};
