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
        const c1 = yield ctx.chooseCard({ cards: [...self.cheers], title: '付け替えるエール（1枚目）' });
        const t1 = c1 && (yield ctx.chooseHolomem({ side: 'self', filter: { zone: 'back' }, title: '1枚目の送り先バックホロメン' }));
        if (!t1) return;
        ctx.moveCheer(c1, self, t1.holomem);
        const c2 = yield ctx.chooseCard({ cards: self.cheers.filter((c) => c !== c1), title: '付け替えるエール（2枚目）' });
        const t2 = c2 && (yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => e.pos.zone === 'back' && e.holomem !== t1.holomem,
          title: '2枚目の送り先バックホロメン（1枚目とは別）',
        }));
        if (!t2) return;
        ctx.moveCheer(c2, self, t2.holomem);
        ctx.addArtBonus(30, '御後がよろしいようで: エール2枚を別々のバックへ付け替え');
      },
    },
  },
};
