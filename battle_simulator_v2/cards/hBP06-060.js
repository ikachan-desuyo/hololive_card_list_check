/** 森カリオペ (hBP06-060) 青・2nd */
export default {
  number: 'hBP06-060',
  ai: { roleTags: ['ramp', 'finisher', 'draw'], synergyWith: { names: ['森カリオペ'], tags: ['Myth'] } },
  arts: {
    "Bull's-eye!!!!": {
      *run(ctx) {
        if (!ctx.nameIs(ctx.player.oshi, '森カリオペ') || ctx.player.deck.length === 0) return;
        if (!(yield ctx.confirm('デッキの上から2枚をアーカイブしますか？'))) return;
        const { revealed } = yield* ctx.revealTopDeckAndProcess({ count: 2, useRevealBonus: false, match: () => true, dest: 'archive', rest: 'archive' });
        if (revealed.length === 0 || ctx.player.cheerDeck.length === 0) return;
        const target = yield ctx.chooseHolomem({ side: 'self', title: 'エールを送るホロメンを選択' });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
    'Memento Mori.': {
      *run(ctx) {
        yield* ctx.addTurnBuff({
          target: { tag: 'Myth' },
          select: 'choose',
          kind: 'artsPlus',
          amount: 20,
          title: 'このターン アーツ+20する #Myth ホロメンを選択',
        });
        if (!ctx.nameIs(ctx.player.oshi, '森カリオペ') || ctx.countCards('archive', { kind: 'holomen' }) < 8) return;
        if (yield ctx.confirm('デッキを1枚引きますか？')) ctx.draw(1);
      },
    },
  },
};
