/** 輪堂千速 (hSD10-006) 緑・2nd・HP200 */
export default {
  number: 'hSD10-006',
  arts: {
    '鼓動の操縦者': {
      dmgBonus: (ctx) => (ctx.findHolomems('self', { bloomedThisTurn: true }).length > 0 ? 50 : 0),
    },
    'アクセラビートブレイズ': {
      *onDownDealt(ctx) {
        const downed = ctx.downedInfo?.holomem || ctx.holomems('opp', { zone: 'center' })[0]?.holomem;
        const zone = ctx.downedInfo?.zone ?? (downed === ctx.opponent.center ? 'center' : null);
        if (zone !== 'center' || !downed || downed.damage < ctx.engine.effectiveHp(downed)) return;
        const times = Math.floor((downed.damage - ctx.engine.effectiveHp(downed)) / 30);
        for (let i = 0; i < times && ctx.player.cheerDeck.length > 0; i++) {
          const backs = ctx.holomems('self', { zone: 'back' });
          if (backs.length === 0) break;
          const target = backs.length === 1
            ? backs[0]
            : yield ctx.chooseHolomem({ side: 'self', filter: { zone: 'back' }, title: `エールデッキの上から1枚を送るバックホロメンを選択（${i + 1}/${times}）` });
          if (!target) break;
          ctx.sendCheerFromCheerDeckTop(target.holomem);
        }
      },
    },
  },
};
