/** フワワ・アビスガード (hSD12-014) 青・Debut・HP100 */
function hasSafeSurplusDebut(engine, idx, excludeHolomem = null) {
  const p = engine.state.players[idx];
  const stage = engine._stageHolomems(p);
  if (stage.length === 0 || !stage.every((e) => (e.stack[0].tags || []).includes('Advent'))) return false;
  const backDebuts = (p.back || []).filter((h) => h && h !== excludeHolomem && engine._hasBloomLevel(h, 'Debut'));
  if (backDebuts.length === 0) return false;
  const needFuwawa = stage.some((x) => engine._nameIs(x.stack[0], 'フワワ・アビスガード'));
  const needMococo = stage.some((x) => engine._nameIs(x.stack[0], 'モココ・アビスガード'));
  return backDebuts.some((h) => {
    if ((h.cheers || []).length > 0) return false;
    const remain = stage.filter((x) => x !== h);
    if (needFuwawa && !remain.some((x) => engine._nameIs(x.stack[0], 'フワワ・アビスガード'))) return false;
    if (needMococo && !remain.some((x) => engine._nameIs(x.stack[0], 'モココ・アビスガード'))) return false;
    return true;
  });
}

export default {
  number: 'hSD12-014',
  ai: {
    collabValue: ({ engine, idx, player, holomem }) => (
      player.cheerDeck.length > 0 && hasSafeSurplusDebut(engine, idx, holomem) ? 38 : 0
    ),
    confirmValue: ({ engine, idx, player }) => (
      player.cheerDeck.length > 0 && hasSafeSurplusDebut(engine, idx, null) ? 14 : -8
    ),
  },
  collabEffect: {
    name: 'ハッピー☆パピー -FUWAWA-',
    *run(ctx) {
      const stage = ctx.holomems('self');
      if (stage.length === 0 || !stage.every((e) => ctx.hasTag(e.top, 'Advent'))) return;
      if (ctx.findHolomems('self', { zone: 'back', level: 'Debut' }).length === 0) return;
      const ok = yield ctx.confirm('バックのDebutホロメン1人をデッキの下に戻して、エールデッキの上から1枚を送りますか？');
      if (!ok) return;
      const ret = yield* ctx.returnCardsToDeck({
        from: 'stage',
        match: { zone: 'back', level: 'Debut' },
        count: 1, dest: 'bottom',
        title: 'デッキの下に戻すバックのDebutホロメンを選択',
      });
      if (ret.length === 0 || ctx.player.cheerDeck.length === 0) return;
      const dest = yield ctx.chooseHolomem({
        side: 'self',
        title: 'エールを送る自分のホロメンを選択',
        intent: 'cheerTarget',
      });
      if (dest) ctx.sendCheerFromCheerDeckTop(dest.holomem);
    },
  },
};
