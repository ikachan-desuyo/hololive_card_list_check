/** 風真いろは (hBP06-027) 緑・2nd */
export default {
  number: 'hBP06-027',
  ai: { roleTags: ['comboPiece', 'finisher'], synergyWith: { names: ['風真いろは'] } },
  triggers: {
    *onOpponentDown(ctx) {
      const ai = ctx.attackInfo;
      if (!(ai?.dealtList || []).some((d) => d.zone === 'center' && (ai.downed || []).includes(d.target))) return;
      const matches = (e) => e.holomem.bloomedTurn === ctx.state.turn
        && ctx.nameIs(e.top, '風真いろは')
        && ctx.player.hand.some((c) => ctx.canReBloom(e.holomem, c));
      const valid = ctx.holomems('self', matches);
      if (valid.length === 0) return;
      const entry = valid.length === 1
        ? valid[0]
        : yield ctx.chooseHolomem({ side: 'self', filter: matches, title: 'もう1回Bloomする〈風真いろは〉を選択', optional: true });
      if (entry) yield* ctx.reBloom(entry.holomem, { title: `${entry.top.name} をもう1回Bloomするホロメンを選択`, optional: true });
    },
  },
  arts: {
    '一緒にすてっぷ': {
      dmgBonus: (ctx) => ctx.nameIs(ctx.player.oshi, '風真いろは') && ctx.player.collab ? 40 : 0,
      damageNotReduced: (ctx) => !!ctx.sourceHolomem?.stack?.[1]?.buzz,
    },
  },
};
