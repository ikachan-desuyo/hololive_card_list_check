/**
 * ときのそら (hBP08-018) 白・2nd・HP210
 * ブルームエフェクト「アイドルになりたいわたし」: [センター/コラボ限定]2ドロー
 * アーツ「盛り上がってくれたらうれしいな！」(150): 推し〈ときのそら〉なら他の〈ときのそら〉1人は相手2ndバックも対象にできる
 */
export default {
  number: 'hBP08-018',
  ai: { bloomValue: ({ engine, player, holomem }) => (player.deck.length > 0 && holomem && ['center', 'collab'].includes(engine._zoneOf(holomem)) ? 55 : 0) },
  bloomEffect: {
    name: 'アイドルになりたいわたし',
    zone: ['center', 'collab'],
    *run(ctx) {
      if (!ctx.inSourceZone('center', 'collab')) return;
      ctx.draw(2);
    },
  },
  arts: {
    '盛り上がってくれたらうれしいな！': {
      *run(ctx) {
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, 'ときのそら')) return;
        yield* ctx.buffHolomems({
          target: { name: 'ときのそら', excludeSelf: true },
          select: 'choose', kind: 'artTargetSecondBack', amount: 0,
          title: 'アーツの対象を拡張する他の〈ときのそら〉を選択',
          description: 'アーツは相手の2ndバックも対象にできる',
        });
      },
    },
  },
};
