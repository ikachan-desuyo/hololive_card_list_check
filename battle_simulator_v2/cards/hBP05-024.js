/** AZKi (hBP05-024) 緑・1st・Buzz */
export default {
  number: 'hBP05-024',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['AZKi', '開拓者'] } },
  arts: {
    'あずきんちでゆっくりしよ': {
      *run(ctx) {
        if (ctx.findHolomems('self', { hasAttachment: { name: '開拓者' } }).length === 0 || ctx.player.cheerDeck.length === 0) return;
        const targets = ctx.findHolomems('self', { name: 'AZKi' });
        if (targets.length === 0) return;
        const target = targets.length === 1
          ? targets[0]
          : yield ctx.chooseHolomem({
            side: 'self',
            filter: { name: 'AZKi' },
            title: 'エールデッキの上から1枚を送る〈AZKi〉を選択',
          });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
    '帰っちゃうの？': {
      dmgBonus: (ctx) => ctx.nameIs(ctx.player.oshi, 'AZKi') ? (ctx.sourceHolomem?.cheers.length || 0) * 20 : 0,
    },
  },
};
