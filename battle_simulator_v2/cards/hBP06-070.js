/** 戌神ころね (hBP06-070) 紫・2nd */
export default {
  number: 'hBP06-070',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['ゆび'] } },
  activatedAbilities: [{
    name: 'ワンダーヴァイキング',
    oncePerTurn: true,
    canUse: (ctx) => ctx.inSourceZone('center')
      && ctx.findHolomems('self', { hasAttachment: { name: 'ゆび' } }).length > 0,
    *run(ctx) {
      const yubis = [];
      for (const { holomem } of ctx.holomems('self')) {
        for (const a of holomem.attachments) {
          if (ctx.nameIs(a, 'ゆび')) yubis.push({ holomem, card: a });
        }
      }
      if (yubis.length === 0) return;
      const picked = yield ctx.chooseCard({ cards: yubis.map((y) => y.card), title: 'コスト: デッキの下に戻す〈ゆび〉を選択' });
      const entry = yubis.find((y) => y.card === picked);
      if (!entry) return;
      const i = entry.holomem.attachments.indexOf(picked);
      if (i !== -1) entry.holomem.attachments.splice(i, 1);
      ctx.deckToBottom([picked]);
      yield* ctx.addTurnBuff({
        target: { self: true },
        select: 'all',
        kind: 'artCostReduce',
        amount: 2,
        extra: { color: '無色' },
      });
    },
  }],
  arts: {
    '終焉のウォウウォウアックス': {
      dmgBonus(ctx) {
        const p = ctx.player;
        if (!p.usedOshiSkillThisTurn) return 0;
        return (p.oshi?.oshiSkills || []).some((s) => !s.sp && /無限の体力/.test(s.text || '')) ? 40 : 0;
      },
    },
  },
};
