/** カスタムパソコン (hBP02-076) サポート・アイテム */
export default {
  number: 'hBP02-076',
  ai: {
    roleTags: ['search'],
    supportValue({ engine, player }) {
      if (player.deck.length === 0) return 0;
      const debuts = player.hand.filter((c) => c.kind === 'holomen' && engine._hasBloomLevel(c, 'Debut'));
      if (debuts.length === 0) return 0;
      // 公開情報（ステージに同名Debutがいて手札に余剰Debutがある場合）のみ優先評価
      const hasBase = debuts.some((d) => engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], d.name)));
      return hasBase ? 30 : 12;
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
