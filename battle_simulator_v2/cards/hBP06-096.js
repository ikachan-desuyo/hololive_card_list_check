/** 2人あわせてラムダック！ (hBP06-096) サポート・イベント・LIMITED */
export default {
  number: 'hBP06-096',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['角巻わため', '大空スバル'] } },
  support: {
    canUse: (ctx) => ctx.findHolomems('self', { name: '角巻わため' }).length > 0
      || ctx.findHolomems('self', { name: '大空スバル' }).length > 0,
    *run(ctx) {
      const watames = ctx.findHolomems('self', { name: '角巻わため' });
      const subarus = ctx.findHolomems('self', { name: '大空スバル' });
      const hasPair = watames.some((w) => subarus.some((s) => s.holomem !== w.holomem));
      const chosen = [];
      for (const name of ['角巻わため', '大空スバル']) {
        const candidates = ctx.findHolomems('self', (e) => ctx.nameIs(e.top, name) && !chosen.includes(e.holomem));
        if (candidates.length === 0) continue;
        // 1.3.2.3: 両方選べる組がある場合は、片方選択で相方を潰さない（例: [ラムダック, 角巻わため]）
        const filtered = (name === '角巻わため' && hasPair)
          ? candidates.filter((w) => subarus.some((s) => s.holomem !== w.holomem))
          : candidates;
        const entry = filtered.length === 1
          ? filtered[0]
          : yield ctx.chooseHolomem({
            side: 'self',
            filter: (e) => filtered.some((c) => c.holomem === e.holomem),
            title: `〈${name}〉を選択`,
          });
        if (!entry) continue;
        chosen.push(entry.holomem);
        yield* ctx.sendCheerFromArchive({
          target: { only: entry.holomem },
          count: 1,
          title: `${name} に送るエールを選択（アーカイブ）`,
        });
      }
      if (chosen.length > 0) {
        yield* ctx.addTurnBuff({ target: { only: chosen }, select: 'all', kind: 'artsPlus', amount: 20 });
      }
    },
  },
};
