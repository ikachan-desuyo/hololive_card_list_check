/** 儒烏風亭らでん (hBP04-025) 緑・2nd */
export default {
  number: 'hBP04-025',
  ai: { roleTags: ['search', 'ramp', 'finisher'], synergyWith: { names: ['儒烏風亭らでん'], tags: ['きのこ'] } },
  collabEffect: {
    name: '伝統と革新',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { supportType: 'イベント', tag: 'きのこ' },
        count: 1,
        title: 'デッキから#きのこを持つイベント1枚を選択（公開して手札へ）',
      });
    },
  },
  arts: {
    '御後がよろしいようで': {
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, '儒烏風亭らでん')) return;
        const self = ctx.sourceHolomem;
        const backs = ctx.findHolomems('self', { zone: 'back' });
        if (!self || self.cheers.length < 2 || backs.length < 2) return;
        if (!(yield ctx.confirm('エール2枚をバックホロメン2人に1枚ずつ付け替えて、このアーツ+30しますか？'))) return;
        const selfPos = ctx.holomems('self').find((e) => e.holomem === self)?.pos;
        const picked = self.cheers.length === 2
          ? [...self.cheers]
          : yield ctx.chooseCards({
            cards: [...self.cheers],
            count: 2,
            title: 'バック2人に1枚ずつ付け替えるエール2枚を選択',
            intent: 'cheerSource',
            cheerSourcePos: selfPos ? self.cheers.map(() => selfPos) : undefined,
            side: 'self',
          });
        if (!picked || picked.length < 2) return;
        const [c1, c2] = picked;
        const t1 = yield ctx.chooseHolomem({
          side: 'self',
          filter: { zone: 'back' },
          title: `${c1.name}（1枚目）の送り先バックホロメンを選択`,
          intent: 'cheerTarget',
        });
        if (!t1) return;
        const t2 = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => e.pos.zone === 'back' && e.holomem !== t1.holomem,
          title: `${c2.name}（2枚目）の送り先バックホロメンを選択（1枚目とは別）`,
          intent: 'cheerTarget',
        });
        if (!t2) return;
        ctx.moveCheer(c1, self, t1.holomem);
        ctx.moveCheer(c2, self, t2.holomem);
        ctx.addArtBonus(30, '御後がよろしいようで: エール2枚を別々のバックへ付け替え');
      },
    },
  },
};
