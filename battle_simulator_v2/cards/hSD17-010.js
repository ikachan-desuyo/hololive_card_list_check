/** ステラ (hSD17-010) サポート・イベント */
const ONCE_KEY = 'ステラ:ターン1回';

export default {
  number: 'hSD17-010',
  ai: {
    roleTags: ['removal'],
    supportValue({ engine, player }) {
      const opp = engine.state.players.find((p) => p !== player);
      if (!opp) return 0;
      return (opp.back || []).some((h) => h && !engine._hasBloomLevel(h, 'Debut')) ? 22 : 0;
    },
  },
  support: {
    canUse: (ctx) => !ctx.oncePerTurnUsed(ONCE_KEY) && ctx.findHolomems('opp', { zone: 'back', not: { level: 'Debut' } }).length > 0,
    *run(ctx) {
      ctx.markOncePerTurn(ONCE_KEY);
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'back', not: { level: 'Debut' } }, amount: 20, title: '特殊ダメージ20を与える相手のDebut以外のバックホロメンを選択' });
    },
  },
};
