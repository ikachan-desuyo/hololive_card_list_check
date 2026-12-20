/** カスタムパソコン (hBP02-076) サポート・アイテム */
export default {
  number: 'hBP02-076',
  ai: {
    roleTags: ['search'],
    supportValue({ engine, player }) {
      if (player.deck.length === 0) return 0;
      const debuts = player.hand.filter((c) => c.kind === 'holomen' && engine._hasBloomLevel(c, 'Debut'));
      if (debuts.length === 0) return 0;
      const stage = engine._stageHolomems(player);
      const stageCount = stage.length;
      // 公開情報＋手札のみで評価:
      // ①ステージに同名土台があり、かつ手札にその名前の非Buzz 1st がまだ無い → 余剰Debutを本命1stへ交換する最良局面
      const hasMissing1stSwap = debuts.some((d) => {
        const hasBase = stage.some((h) => engine._nameIs(h.stack[0], d.name));
        if (!hasBase) return false;
        const has1stInHand = player.hand.some((c) => c.kind === 'holomen'
          && engine._hasBloomLevel(c, '1st') && !c.buzz && engine._nameIs(c, d.name));
        return !has1stInHand;
      });
      if (hasMissing1stSwap) return 56;
      const hasBase = debuts.some((d) => stage.some((h) => engine._nameIs(h.stack[0], d.name)));
      if (hasBase) return 38;
      if (stageCount >= 5 || debuts.some((d) => (d.hp || 0) <= 70 && stageCount >= 2)) return 22;
      return stageCount < 3 && debuts.length <= 1 ? 10 : 20;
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
