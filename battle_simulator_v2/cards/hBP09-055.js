/**
 * 常闇トワ (hBP09-055) ホロメン・青・1st (HP: 170)
 * アーツ「今、寝てたでしょ～？」(青無 50):
 *   このアーツがこのターンに使う2回目のアーツなら、このホロメンのエール1枚を
 *   自分の他の#歌を持つホロメンに付け替えられる。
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
  number: 'hBP09-055',
  artTargetExtraTargets: towaExtraTargets,

  arts: {
    '今、寝てたでしょ～？': {
      *run(ctx) {
        if (ctx.player.artsUsedCountThisTurn !== 2) return;
        yield* ctx.moveCheers({
          from: { self: true },
          to: { excludeSelf: true, tag: '歌' },
          count: 1,
          optional: true,
          title: '自分の他の#歌を持つホロメンに付け替えるエールを選択（任意）',
        });
      },
    },
  },

  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['常闇トワ'], tags: ['歌'] },
  },
};
