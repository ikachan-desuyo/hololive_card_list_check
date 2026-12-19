/** 紫咲シオン (hBP02-046) 紫・1st */
export default {
  number: 'hBP02-046',
  ai: {
    roleTags: ['recycle', 'disrupt'],
    synergyWith: { tags: ['魔法'] },
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 8 : -5),
  },
  bloomEffect: {
    name: '入れ替えの魔法',
    *run(ctx) {
      // Q271: 手札からアーカイブした #魔法 カード自身を戻せるためアーカイブ事前確認で弾かない
      const paid = yield* ctx.payCost({
        type: 'hand',
        count: 1,
        optional: true,
        title: '手札1枚をアーカイブして、アーカイブの#魔法カード1枚を手札に戻しますか？',
      });
      if (!paid.paid) return;
      yield* ctx.recoverArchiveToHand({
        match: { tag: '魔法' },
        title: '手札に戻す#魔法カードを選択',
      });
    },
  },
  arts: {
    'チェンジ・ザ・エール': {
      *run(ctx) {
        const oppMems = ctx.holomems('opp');
        if (oppMems.length < 2 || !oppMems.some((e) => e.holomem.cheers.length > 0)) return;
        const ok = yield ctx.confirm('サイコロを1回振りますか？（5以上で相手のエール1枚を付け替える）');
        if (!ok || (yield* ctx.rollDice()) < 5) return;
        const cheerEntries = oppMems.flatMap((e) => e.holomem.cheers.map((cheer) => ({ cheer, owner: e.holomem, pos: e.pos })));
        if (cheerEntries.length === 0) return;
        const cheer = yield ctx.chooseCard({
          cards: cheerEntries.map((x) => x.cheer),
          title: '付け替える相手のエールを選択',
          intent: 'cheerSource',
          cheerSourcePos: cheerEntries.map((x) => x.pos),
          side: 'opp',
        });
        if (!cheer) return;
        const from = cheerEntries.find((x) => x.cheer === cheer).owner;
        const dest = yield ctx.chooseHolomem({
          side: 'opp',
          filter: (e) => e.holomem !== from,
          title: 'エールの付け替え先（相手ホロメン）を選択',
          intent: 'cheerTarget',
        });
        if (dest) ctx.moveCheer(cheer, from, dest.holomem);
      },
    },
  },
};
