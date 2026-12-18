/**
 * ときのそら (hEB01-006) 1st・赤・#サマー
 * ギフト「私、浴衣……どうかな？」:
 *   相手のターンで、このホロメンがダウンした時、
 *   このホロメンに付いているサポートカード1枚を手札に戻せる。
 * アーツ「はぐれないように、ね？」50+:
 *   このアーツの対象が1st以上のホロメンなら、このアーツ+30。
 */
export default {
  number: 'hEB01-006',
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const h = ctx.sourceHolomem;
      if (!h) return;
      const supports = (h.attachments || []).filter((a) => a.kind === 'support');
      if (supports.length === 0) return;
      const picked = yield ctx.chooseCard({
        cards: supports,
        title: '手札に戻すサポートカードを選択',
        optional: true,
        skipLabel: '戻さない',
        intent: 'gain',
      });
      if (!picked) return;
      const i = h.attachments.indexOf(picked);
      if (i !== -1) {
        h.attachments.splice(i, 1);
        ctx.player.hand.push(picked);
        ctx.log(`${h.stack[0].name}: ${picked.name} を手札に戻した`);
      }
    },
  },
  arts: {
    'はぐれないように、ね？': {
      dmgBonus(ctx) {
        const target = ctx.artTarget;
        if (!target) return 0;
        return ctx.isBloomLevel(target, '1st') || ctx.isBloomLevel(target, '2nd') ? 30 : 0;
      },
    },
  },
  ai: {
    roleTags: ['recycle'],
    synergyWith: { names: ['ときのそら'] },
  },
};
