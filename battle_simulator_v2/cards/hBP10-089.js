/** 皆勤賞（イベント LIMITED / hBP10-089） */
function hasSameNameDebutFirstSecond(ctx) {
  const holos = ctx.holomems('self');
  const names = new Set();
  for (const e of holos) {
    if (e.top?.name) names.add(e.top.name);
    for (const a of e.top?.nameAliases || []) names.add(a);
  }
  for (const n of names) {
    const group = holos.filter((e) => ctx.nameIs(e.top, n));
    const hasD = group.some((e) => ctx.isBloomLevel(e.holomem, 'Debut'));
    const has1 = group.some((e) => ctx.isBloomLevel(e.holomem, '1st'));
    const has2 = group.some((e) => ctx.isBloomLevel(e.holomem, '2nd'));
    if (hasD && has1 && has2) return true;
  }
  return false;
}

export default {
  number: 'hBP10-089',
  support: {
    canUse: (ctx) => ctx.holomems('self').length > 0,
    *run(ctx) {
      yield* ctx.buffHolomems({
        select: 'choose',
        count: 1,
        kind: 'artsPlus',
        amount: 20,
        description: '皆勤賞（アーツ+20）',
      });
      if (hasSameNameDebutFirstSecond(ctx)) ctx.draw(2);
    },
  },
  ai: { roleTags: ['draw', 'comboPiece'], playValue: 75 },
};
