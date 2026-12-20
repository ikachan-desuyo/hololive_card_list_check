/**
 * 常闇トワ (hBP09-054) ホロメン・青・1st (HP: 160)
 * ブルームエフェクト「華麗なバイオレット」:
 *   自分のエールデッキの上から1枚を自分の〈常闇トワ〉に送る。
 * アーツ「情熱のパレット」(無 30):
 *   自分のステージに#歌を持つ2ndホロメンがいるなら、相手のホロメン1人に特殊ダメージ20を与える。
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
  number: 'hBP09-054',
  artTargetExtraTargets: towaExtraTargets,

  bloomEffect: {
    name: '華麗なバイオレット',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: '常闇トワ' },
        title: 'エールを送る〈常闇トワ〉を選択',
      });
      if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
    },
  },

  arts: {
    '情熱のパレット': {
      *run(ctx) {
        if (ctx.findHolomems('self', { tag: '歌', level: '2nd' }).length === 0) return;
        yield* ctx.dealSpecialDamageTo({
          side: 'opp',
          amount: 20,
        });
      },
    },
  },

  ai: {
    roleTags: ['ramp', 'removal'],
    synergyWith: { names: ['常闇トワ'], tags: ['歌'] },
    bloomValue: ({ engine, player }) => (player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '常闇トワ')) ? 40 : 0),
  },
};
