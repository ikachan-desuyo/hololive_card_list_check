/** 不知火フレア (hBP05-067) 黄・2nd */
export default {
  number: 'hBP05-067',
  ai: { roleTags: ['ramp', 'recycle', 'draw'] },
  triggers: {
    *onArtsUse(ctx) {
      const h = ctx.sourceHolomem;
      if (!h || h.cheers.length < 2 || ctx.findHolomems('self', { zone: 'back' }).length === 0) return;
      if (!(yield ctx.confirm('このホロメンのエール2枚をバックホロメンに送りますか？'))) return;
      const dest = yield ctx.chooseHolomem({
        side: 'self',
        filter: { zone: 'back' },
        title: 'エール2枚を送るバックホロメンを選択',
        intent: 'cheerTarget',
      });
      if (!dest) return;
      const selfPos = ctx.holomems('self').find((e) => e.holomem === h)?.pos;
      const picked = h.cheers.length === 2
        ? [...h.cheers]
        : yield ctx.chooseCards({
          cards: [...h.cheers],
          count: 2,
          title: '送るエール2枚を選択',
          intent: 'cheerSource',
          cheerSourcePos: selfPos ? h.cheers.map(() => selfPos) : undefined,
          side: 'self',
        });
      for (const cheer of picked || []) ctx.moveCheer(cheer, h, dest.holomem);
      const name = dest.holomem.stack[0].name;
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', level: '1st', name },
        count: 1,
        optional: false,
        title: `手札に戻す〈${name}〉の1stホロメンを選択`,
      });
    },
  },
  arts: {
    'みんなに笑っててほしいから': {
      *run(ctx) {
        yield* ctx.rollDiceFlow({
          count: 1,
          optional: true,
          title: 'サイコロを振りますか？',
          branches: [
            { test: (v) => v >= ctx.player.life.length, run: (c) => c.addArtBonus(60, 'サイコロの目がライフ以上') },
            { test: (v) => v <= ctx.player.life.length, run: (c) => c.draw(1) },
          ],
        });
      },
    },
  },
};
