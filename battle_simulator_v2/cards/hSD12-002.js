/** 古石ビジュー (hSD12-002) 推しホロメン・紫 */
const isAdventOrCheer = (c) => !!c && (c.kind === 'cheer' || (c.kind === 'holomen' && (c.tags || []).includes('Advent')));

export default {
  number: 'hSD12-002',
  ai: { roleTags: ['draw', 'removal'] },
  oshiSkill: {
    name: 'Biboo Tax',
    aiSkip: (eng, idx) => eng.state.players[idx].cheerDeck.length === 0 && eng.state.players[1 - idx].cheerDeck.length === 0,
    *run(ctx) {
      const archived = [
        ...ctx.archiveCheerDeckTop(1, { side: 'self' }),
        ...ctx.archiveCheerDeckTop(1, { side: 'opp' }),
      ];
      const colors = new Set(archived.map((c) => c.color).filter((c) => c && c !== '無色'));
      if (colors.size > 0) ctx.draw(colors.size);
    },
  },
  spOshiSkill: {
    name: '古代魔石の輝き',
    aiSkip: (eng, idx) => !eng.state.players[1 - idx].center || !eng.state.players[idx].archive.some(isAdventOrCheer),
    ai: {
      value({ engine, player, opp }) {
        const amt = player.archive.filter(isAdventOrCheer).length * 10;
        if (!opp.center || amt <= 0) return -20;
        if (engine.effectiveHp(opp.center) - (opp.center.damage || 0) <= amt) return 85;
        return amt >= 80 ? 52 : Math.max(8, amt * 0.55);
      },
    },
    *run(ctx) {
      const count = ctx.countCards('archive', isAdventOrCheer);
      if (count > 0) yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: count * 10 });
    },
  },
};
