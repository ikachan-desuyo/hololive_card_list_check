/** 常闇トワ (hBP03-052) 紫・Debut */
export default {
  number: 'hBP03-052',
  ai: { roleTags: ['removal', 'disrupt'], synergyWith: { names: ['常闇トワ'] } },
  arts: {
    'そういう感じなんだ': {
      *run(ctx) {
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'center' }, select: 'unique', amount: 10 });
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '常闇トワ')) return;
        const targets = ctx.holomems('opp', { zone: ['center', 'collab'] });
        const tools = [];
        for (const e of targets) {
          for (const a of e.holomem.attachments) {
            if (a.supportType === 'ツール') tools.push({ holomem: e.holomem, card: a });
          }
        }
        if (tools.length === 0) return;
        const picked = yield ctx.chooseCard({
          cards: tools.map((t) => t.card),
          title: '相手のセンター/コラボに付いているツール1枚をアーカイブ（任意）',
          optional: true,
        });
        if (!picked) return;
        const entry = tools.find((t) => t.card === picked);
        const idx = entry.holomem.attachments.indexOf(picked);
        if (idx !== -1) {
          entry.holomem.attachments.splice(idx, 1);
          ctx.opponent.archive.push(picked);
          ctx.log(`${entry.holomem.stack[0].name} の ${picked.name} をアーカイブ`);
        }
      },
    },
  },
};
