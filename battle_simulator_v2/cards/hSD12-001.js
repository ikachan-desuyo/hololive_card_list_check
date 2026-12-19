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
