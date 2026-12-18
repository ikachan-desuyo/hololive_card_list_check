/** 風真いろは (hBP01-050) 緑・1st */
export default {
  number: 'hBP01-050',
  ai: { roleTags: ['wall', 'ramp'], synergyWith: { tags: ['秘密結社holoX'] } },
  oppArtsTargetRestrict(src, engine) {
    return engine._zoneOf(src) === 'collab' ? ['collab'] : null;
  },
  arts: {
    '元気を全力でお届けします！': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        const filter = { tag: '秘密結社holoX', excludeName: '風真いろは' };
        if (ctx.holomems('self', filter).length === 0) return;
        // Q76: エールの色を確認してから送るホロメンを選ぶ
        const [cheer] = ctx.lookTopCheerDeck(1);
        if (!cheer) return;
        ctx.flashReveal(cheer);
        ctx.log(`${ctx.player.name}: エールデッキから ${cheer.name} を公開`);
        const chosen = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.hasTag(e.top, '秘密結社holoX') && !ctx.nameIs(e.top, '風真いろは'),
          title: `公開した ${cheer.name} を送る #秘密結社holoX ホロメンを選択`,
        });
        if (chosen) ctx.sendRevealedCheer(cheer, chosen.holomem);
        else ctx.cheerDeckToBottom([cheer]);
      },
    },
  },
};
