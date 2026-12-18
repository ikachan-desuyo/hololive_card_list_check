/** ジジ・ムリン (hSD13-013) 黄・2nd・HP210 */
export default {
  number: 'hSD13-013',
  activatedAbilities: [{
    name: '再起のストレングス',
    oncePerTurn: true,
    canUse: (ctx) => ctx.findHolomems('self', { name: 'ジジ・ムリン', minStackedLower: 1 }).length > 0,
    *run(ctx) {
      const entries = [];
      for (const e of ctx.findHolomems('self', { name: 'ジジ・ムリン' })) {
        for (const c of e.holomem.stack.slice(1)) entries.push({ card: c, host: e.holomem });
      }
      if (entries.length === 0) return;
      const card = yield ctx.chooseCard({ cards: entries.map((x) => x.card), title: 'コスト: アーカイブする〈ジジ・ムリン〉に重なっているホロメンを選択', intent: 'discard' });
      if (!card) return;
      const host = entries.find((x) => x.card === card).host;
      const idx = host.stack.indexOf(card);
      if (idx === -1) return;
      host.stack.splice(idx, 1);
      ctx.player.archive.push(card);
      ctx.log(`${card.name} をアーカイブした（再起のストレングス コスト）`);
      ctx.sendCheerFromCheerDeckTop(ctx.sourceHolomem);
    },
  }],
  arts: {
    '殻破りのライオット': {
      dmgBonus: (ctx) => (((ctx.sourceHolomem?.stack?.length ?? 1) - 1) === 0 ? 90 : 0),
    },
  },
};
