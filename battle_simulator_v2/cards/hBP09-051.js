/**
 * 常闇トワ (hBP09-051) ホロメン・青・Debut (HP: 130)
 * アーツ「こういうのもいいでしょ？」(青無 30):
 *   このホロメンのエール1枚を自分の#歌を持つバックホロメンに付け替えられる。
 */
function towaExtraTargets(h, engine, opp) {
  const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(h));
  if (ownerIdx < 0) return [];
  const p = engine.state.players[ownerIdx];
  if (p.artsUsedCountThisTurn !== 2) return [];
  if (!engine.state.modifiers.some((m) => m.kind === 'hbp09_101_nonDebutBack3rd' && m.ownerIdx === ownerIdx)) return [];
  const out = [];
  opp.back.forEach((b, index) => {
    if (b && !engine._hasBloomLevel(b, 'Debut')) out.push({ zone: 'back', index });
  });
  return out;
}

export default {
  number: 'hBP09-051',
  artTargetExtraTargets: towaExtraTargets,

  arts: {
    'こういうのもいいでしょ？': {
      *run(ctx) {
        yield* ctx.moveCheers({
          from: { self: true },
          to: { zone: 'back', tag: '歌' },
          count: 1,
          optional: true,
          title: '#歌を持つバックホロメンに付け替えるエールを選択（任意）',
        });
      },
    },
  },

  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['常闇トワ'], tags: ['歌'] },
  },
};
