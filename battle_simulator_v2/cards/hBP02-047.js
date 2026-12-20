/** 紫咲シオン (hBP02-047) 紫・2nd */
export default {
  number: 'hBP02-047',
  ai: { roleTags: ['disrupt', 'removal'], bloomValue: ({ engine, opp }) => { const ms = engine._stageHolomems(opp); return ms.length >= 2 && ms.some((h) => (h.cheers || []).length > 0) ? 24 : 0; }, },
  bloomEffect: {
    name: 'いたずらの魔法',
    *run(ctx) {
      const oppMembers = ctx.holomems('opp');
      if (oppMembers.length < 2 || !oppMembers.some((e) => e.holomem.cheers.length > 0)) return;
      const ok = yield ctx.confirm('サイコロを振りますか？（4以上で相手のエール1枚を付け替える）');
      if (!ok || (yield* ctx.rollDice()) < 4) return;
      const cheerChoices = oppMembers.flatMap(({ holomem, pos }) => holomem.cheers.map((cheer) => ({ cheer, from: holomem, pos })));
      if (cheerChoices.length === 0) return;
      const pickedCheer = yield ctx.chooseCard({
        cards: cheerChoices.map((c) => c.cheer),
        title: '付け替える相手のエールを選択',
        intent: 'cheerSource',
        cheerSourcePos: cheerChoices.map((c) => c.pos),
        side: 'opp',
      });
      if (!pickedCheer) return;
      const src = cheerChoices.find((c) => c.cheer === pickedCheer);
      const dest = yield ctx.chooseHolomem({
        side: 'opp',
        filter: (e) => e.holomem !== src.from,
        title: 'エールの付け替え先（相手のホロメン）を選択',
        intent: 'cheerTarget',
      });
      if (dest) ctx.moveCheer(pickedCheer, src.from, dest.holomem);
    },
  },
  arts: {
    'ヴァイオレットマジック': {
      *run(ctx) {
        const center = ctx.holomems('opp', { zone: 'center' })[0];
        const amount = (center ? center.holomem.cheers.length : 0) * 20;
        if (amount <= 0) return;
        const collab = ctx.holomems('opp', { zone: 'collab' })[0];
        if (center) yield* ctx.dealSpecialDamage(center, amount);
        if (collab) yield* ctx.dealSpecialDamage(collab, amount);
      },
    },
  },
};
