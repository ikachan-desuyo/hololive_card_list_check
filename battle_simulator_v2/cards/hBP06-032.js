/** セシリア・イマーグリーン (hBP06-032) 緑・1st */
export default {
  number: 'hBP06-032',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['Justice'] }, collabValue: ({ engine, player, holomem }) => (player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => h !== holomem && (h.stack[0].tags || []).includes('Justice')) ? 32 : 0), },
  collabEffect: {
    name: 'FOR! JUSTICE!',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { excludeSelf: true, tag: 'Justice' },
        title: 'エールデッキの上から1枚を送る #Justice ホロメンを選択（このホロメン以外）',
      });
      if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
};
