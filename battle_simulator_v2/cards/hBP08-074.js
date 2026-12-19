/**
 * 一伊那尓栖 (hBP08-074) 紫・2nd・HP210
 * ブルームエフェクト「目覚めよ、赤き眼の黒龍」: [センター限定]相手推しと異なる色の相手数ドロー
 * アーツ「ネクロ・エリミネーション!!」(110): 手札1〜3枚アーカイブ可→枚数分の相手を全色扱い
 */
export default {
  number: 'hBP08-074',
  ai: { bloomValue: ({ engine, player, holomem }) => { const i = engine.state.players.indexOf(player); return holomem && engine._zoneOf(holomem) === 'center' && player.deck.length > 0 && engine._effectContext(i).findHolomems('opp', { diffColorFrom: 'oppOshi' }).length > 0 ? 60 : 0; } },
  bloomEffect: {
    name: '目覚めよ、赤き眼の黒龍',
    zone: ['center'],
    *run(ctx) {
      if (!ctx.inSourceZone('center')) return;
      const n = ctx.findHolomems('opp', { diffColorFrom: 'oppOshi' }).length;
      if (n > 0) ctx.draw(n);
    },
  },
  arts: {
    'ネクロ・エリミネーション!!': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand', min: 1, max: 3, optional: true,
          title: 'ネクロ・エリミネーション!!: アーカイブする手札を選択（1〜3枚）',
        });
        if (!paid.paid || paid.count === 0) return;
        yield* ctx.buffHolomems({
          side: 'opp', target: {}, select: 'choose', count: paid.count,
          kind: 'colorOverrideAll', amount: 0,
          title: 'すべての色を持つホロメンとして扱う相手ホロメンを選択',
          description: 'このターン、すべての色を持つホロメンとして扱う',
        });
      },
    },
  },
};
