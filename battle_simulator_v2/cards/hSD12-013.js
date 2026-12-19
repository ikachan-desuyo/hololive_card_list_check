/** モココ・アビスガード (hSD12-013) 赤・Debut・HP130 */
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
  number: 'hSD12-013',
  ai: {
    collabValue: ({ engine, idx, player, holomem }) => (
      player.deck.length >= 2 && hasSafeSurplusDebut(engine, idx, holomem) ? 42 : 0
    ),
    confirmValue: ({ engine, idx, player }) => (
      player.deck.length >= 2 && hasSafeSurplusDebut(engine, idx, null) ? 14 : -8
    ),
  },
  collabEffect: {
    name: 'ハッピー☆パピー -MOCOCO-',
    *run(ctx) {
      const stage = ctx.holomems('self');
      if (stage.length === 0 || !stage.every((e) => ctx.hasTag(e.top, 'Advent'))) return;
      const ret = yield* ctx.returnCardsToDeck({
        from: 'stage',
        match: { zone: 'back', level: 'Debut' },
        count: 1, dest: 'bottom', optional: true,
        title: 'デッキの下に戻すバックの Debut ホロメンを選択（戻すと2枚引く）',
      });
      if (ret.length > 0) ctx.draw(2);
    },
  },
};
