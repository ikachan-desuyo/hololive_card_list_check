/**
 * 博衣こより (hEB01-018) Debut・黄・#サマー
 * ギフト「こよを夏祭りに連れて行って？」:
 *   相手のターンで、このホロメンがダウンした時、
 *   このホロメンに付いている#こよラボを持つサポートカード1枚を手札に戻せる。
 * アーツ「ドキドキしちゃうね♡」20+:
 *   このホロメンに#こよラボを持つサポートカードが付いているなら、このアーツ+20。
 */
export default {
  number: 'hEB01-018',
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const h = ctx.sourceHolomem;
      if (!h) return;
      const laboSupports = (h.attachments || []).filter(
        (a) => a.kind === 'support' && ctx.hasTag(a, 'こよラボ'),
      );
      if (laboSupports.length === 0) return;
      const picked = yield ctx.chooseCard({
        cards: laboSupports,
        title: '手札に戻す#こよラボのサポートカードを選択',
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
    'ドキドキしちゃうね♡': {
      dmgBonus(ctx) {
        return ctx.hasAttachment(ctx.sourceHolomem, { kind: 'support', tag: 'こよラボ' }) ? 20 : 0;
      },
    },
  },
  ai: {
    roleTags: ['recycle'],
    synergyWith: { names: ['博衣こより'], tags: ['こよラボ'] },
  },
};
