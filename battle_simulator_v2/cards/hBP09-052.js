/**
 * 常闇トワ (hBP09-052) ホロメン・青・Debut (HP: 130)
 * コラボエフェクト「配信終わりのひととき」:
 *   自分が後攻で最初のターンなら、自分のエールデッキの上から1枚を自分の〈常闇トワ〉に送る。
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
  number: 'hBP09-052',
  artTargetExtraTargets: towaExtraTargets,

  collabEffect: {
    name: '配信終わりのひととき',
    canUse: (ctx) => ctx.isFirstTurnGoingSecond(),
    *run(ctx) {
      if (!ctx.isFirstTurnGoingSecond()) return;
      if (ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: '常闇トワ' },
        title: 'エールを送る〈常闇トワ〉を選択',
      });
      if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
    },
  },

  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['常闇トワ'], tags: ['歌'] },
  },
};
