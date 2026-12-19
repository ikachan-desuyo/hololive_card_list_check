/**
 * 赤井はあと (hBP07-040) 赤・1st・HP170
 * コラボエフェクト「Haachama ♥ Restaurant」: バックDebut〈赤井はあと〉1人デッキ下→Buzz以外1st/2nd 1枚サーチ
 */
export default {
  number: 'hBP07-040',
  ai: { collabValue: ({ engine, player }) => (player.deck.length > 0 && (player.back || []).some((h) => h && engine._nameIs(h.stack[0], '赤井はあと') && engine._hasBloomLevel(h, 'Debut')) ? 60 : 0) },
  collabEffect: {
    name: 'Haachama ♥ Restaurant',
    *run(ctx) {
      const back = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => e.pos.zone === 'back' && ctx.nameIs(e.top, '赤井はあと') && ctx.isBloomLevel(e.holomem, 'Debut'),
        title: 'デッキの下に戻すバックの Debut〈赤井はあと〉を選択（戻すと効果発動）',
        optional: true,
        intent: 'returnToDeck',
      });
      if (!back) return;
      yield* ctx.returnHolomemToDeck(back.holomem, { bottom: true });
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', buzz: false, level: ['1st', '2nd'] },
        title: '手札に加える Buzz以外の[1st/2nd]ホロメンを選択',
      });
    },
  },
};
