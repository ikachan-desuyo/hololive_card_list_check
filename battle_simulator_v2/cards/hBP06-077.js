/** 夏色まつり (hBP06-077) 黄・2nd */
export default {
  number: 'hBP06-077',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['夏色まつり'] }, bloomValue: ({ engine, player, opp }) => (player.life.length <= opp.life.length && player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '夏色まつり')) ? 38 : 0), },
  bloomEffect: {
    name: 'Re:START',
    *run(ctx) {
      if (ctx.player.life.length > ctx.opponent.life.length || ctx.player.cheerDeck.length === 0) return;
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: '夏色まつり' },
        title: 'エールデッキの上から1枚を送る〈夏色まつり〉を選択',
        optional: true,
      });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
  arts: {
    'Never give up!! 夏色魂': {
      dmgBonus: (ctx) => ctx.countSupportThisTurn((c) => c.limited) * 30,
    },
  },
};
