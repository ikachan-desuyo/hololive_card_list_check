/**
 * 常闇トワ (hBP09-056) ホロメン・青・2nd (HP: 210)
 * アーツ「闘志あふれるファイター」(無 40):
 *   自分のアーカイブのエール1枚を自分の#歌を持つホロメンに送る。
 * アーツ「研鑽の果ての一撃」(青無 50):
 *   このアーツがこのターンに使う2回目のアーツなら、自分のデッキの上から1枚をホロパワーにする。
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
  number: 'hBP09-056',
  artTargetExtraTargets: towaExtraTargets,

  arts: {
    '闘志あふれるファイター': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({
          target: { tag: '歌' },
          count: 1,
          optional: false,
        });
      },
    },
    '研鑽の果ての一撃': {
      *run(ctx) {
        if (ctx.player.artsUsedCountThisTurn !== 2) return;
        ctx.millToHoloPower(1);
      },
    },
  },

  ai: {
    roleTags: ['ramp', 'recycle'],
    synergyWith: { names: ['常闇トワ'], tags: ['歌'] },
  },
};
