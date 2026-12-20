/**
 * 夏色まつり (hBP09-085) ホロメン・黄・1st (HP: 140)
 * ブルームエフェクト「授業中にこっそり……」:
 *   自分の推しホロメンが〈夏色まつり〉なら、自分のアーカイブのLIMITEDのサポート1枚を
 *   デッキの下に戻せる：自分のステージの〈夏色まつり〉1人を選ぶ。
 *   このターンの間、選んだホロメンのアーツ+30。
 */
export default {
  number: 'hBP09-085',

  bloomEffect: {
    name: '授業中にこっそり……',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '夏色まつり')) return;
      const returned = yield* ctx.returnCardsToDeck({
        from: 'archive',
        match: { kind: 'support', limited: true },
        count: 1,
        dest: 'bottom',
        order: false,
        optional: true,
        title: 'デッキの下に戻すLIMITEDサポートを選択（任意）',
      });
      if (returned.length === 0) return;
      yield* ctx.addTurnBuff({
        target: { name: '夏色まつり' },
        select: 'choose',
        count: 1,
        kind: 'artsPlus',
        amount: 30,
        description: '授業中にこっそり……（アーツ+30）',
        title: 'このターン、アーツ+30する〈夏色まつり〉を選択',
      });
    },
  },

  ai: {
    roleTags: ['recycle', 'finisher'],
    synergyWith: { names: ['夏色まつり'], tags: ['1期生'] },
    bloomValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '夏色まつり') && player.archive.some((c) => c.kind === 'support' && c.limited) ? 26 : 0),
  },
};
