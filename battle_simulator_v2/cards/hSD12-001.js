/** シオリ・ノヴェラ (hSD12-001) 推しホロメン・青 */
export default {
  number: 'hSD12-001',
  ai: { roleTags: ['search', 'removal'] },
  oshiSkill: {
    name: '収集家',
    aiSkip: (eng, idx) => eng.state.players[idx].deck.length === 0,
    ai: {
      value: ({ player }) => (!player.usedSpOshiSkillThisGame && player.holoPower.length < 4 && player.hand.length >= 5 ? -10 : 28),
    },
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3, pick: 1, upTo: true,
        match: { kind: 'support' },
        dest: 'hand', rest: 'bottom', orderRest: true,
        title: '手札に加えるサポートカードを選択',
      });
    },
  },
  spOshiSkill: {
    name: 'リベリオン',
    aiSkip(eng, idx) {
      const opp = eng.state.players[1 - idx];
      return !opp.back.some((h) => h && !eng._hasBloomLevel(h, 'Debut'))
        || !eng.state.players[idx].archive.some((c) => c?.kind === 'support');
    },
    ai: {
      value({ engine, player, opp }) {
        const amt = player.archive.filter((c) => c?.kind === 'support').length * 10;
        const targets = opp.back.filter((h) => h && !engine._hasBloomLevel(h, 'Debut'));
        if (amt <= 0 || targets.length === 0) return -20;
        if (targets.some((t) => engine.effectiveHp(t) - (t.damage || 0) <= amt)) return 85;
        return amt >= 60 ? 50 : Math.max(8, amt * 0.6);
      },
    },
    *run(ctx) {
      const amount = ctx.countCards('archive', { kind: 'support' }) * 10;
      if (amount <= 0) return;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: 'back', not: { level: 'Debut' } },
        amount,
        title: '特殊ダメージを与える相手のバックホロメン（Debut以外）を選択',
      });
    },
  },
};
