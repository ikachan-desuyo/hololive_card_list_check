/** カスタムパソコン (hBP02-076) サポート・アイテム */
export default {
  number: 'hBP02-076',
  ai: {
    roleTags: ['search'],
    supportValue({ engine, player }) {
      const debuts = player.hand.filter((c) => c.kind === 'holomen' && engine._hasBloomLevel(c, 'Debut'));
      const hasTarget = debuts.some((d) => player.deck.some((c) =>
        c.kind === 'holomen' && engine._hasBloomLevel(c, '1st') && !c.buzz && engine._nameIs(c, d.name)));
      return hasTarget ? 34 : 0;
    },
  },
  support: {
    canUse(ctx) { return ctx.hasCards('hand', { kind: 'holomen', level: 'Debut' }); },
    *run(ctx) {
      const [returned] = yield* ctx.returnCardsToDeck({
        from: 'hand',
        match: { kind: 'holomen', level: 'Debut' },
        count: 1,
        dest: 'bottom',
        reveal: true,
        order: false,
        title: 'デッキの下に戻すDebutホロメンを選択',
      });
      if (!returned) return;
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', level: '1st', buzz: false, sameNameAs: returned },
        title: `手札に加える〈${returned.name}〉の1stホロメンを選択`,
      });
    },
  },
};
