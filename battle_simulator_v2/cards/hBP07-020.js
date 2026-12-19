/**
 * ベスティア・ゼータ (hBP07-020) 白・2nd・HP200
 * コラボエフェクト「Ya ya ya ya ya～!」: サイコロ奇数なら相手センター2ndの残りHPを100にする
 */
export default {
  number: 'hBP07-020',
  ai: { collabValue: ({ engine, player }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return opp?.center && engine._hasBloomLevel(opp.center, '2nd') ? 45 : 0; } },
  collabEffect: {
    name: 'Ya ya ya ya ya～!',
    *run(ctx) {
      const value = yield* ctx.rollDice();
      if (value % 2 === 0) return;
      const center = ctx.findHolomems('opp', { zone: 'center', level: '2nd' })[0];
      if (!center) return;
      const maxHp = ctx.engine.effectiveHp(center.holomem);
      center.holomem.damage = Math.max(0, maxHp - 100);
      ctx.log(`${center.top.name} の残りHPを100にする（累計ダメージ${center.holomem.damage}/${maxHp}）`);
    },
  },
};
