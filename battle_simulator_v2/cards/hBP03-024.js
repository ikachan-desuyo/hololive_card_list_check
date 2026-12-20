/** 風真いろは (hBP03-024) 緑・2nd */
const SEND_TARGETS = ['風真いろは', '星街すいせい'];

export default {
  number: 'hBP03-024',
  ai: { roleTags: ['ramp'], synergyWith: { names: SEND_TARGETS } },
  bloomEffect: {
    name: '風真が護る',
    *run(ctx) {
      const used = new Set();
      for (const targetName of SEND_TARGETS) {
        const cheers = ctx.player.archive.filter((c) => c.kind === 'cheer');
        if (cheers.length === 0) break;
        const eligible = ctx.holomems('self', (e) => ctx.nameIs(e.top, targetName) && !used.has(e.holomem));
        if (eligible.length === 0) continue;
        const picked = yield ctx.chooseCard({
          cards: cheers,
          title: `〈${targetName}〉に送るエールを選択（任意）`,
          optional: true,
          skipLabel: '送らない',
          intent: 'cheerPick',
          ...(eligible.length === 1 ? { cheerDestPos: eligible[0].pos } : {}),
          cheerTargetPositions: eligible.map((e) => e.pos),
        });
        if (!picked) continue;
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.nameIs(e.top, targetName) && !used.has(e.holomem),
          title: `エールを送る〈${targetName}〉を選択`,
        });
        if (!target) continue;
        used.add(target.holomem);
        ctx.removeFromArchive(picked);
        ctx.attachCheer(picked, target.holomem);
      }
    },
  },
  arts: {
    '風真が斬る': {
      dmgBonus(ctx) {
        const nonGreen = (ctx.sourceHolomem?.cheers || []).filter((c) =>
          [...ctx.cheerEffectiveColors(ctx.sourceHolomem, c)].some((col) => col && col !== '緑'));
        return nonGreen.length >= 2 ? 50 : 0;
      },
    },
  },
};
