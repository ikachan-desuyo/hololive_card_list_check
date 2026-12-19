/**
 * 一伊那尓栖 (hBP08-071) 紫・1st・HP150
 * ブルームエフェクト「TOMORROW!?」: 相手推しと異なる色の相手1人に特殊20
 */
export default {
  number: 'hBP08-071',
  ai: { bloomValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); return engine._effectContext(i).findHolomems('opp', { diffColorFrom: 'oppOshi' }).length > 0 ? 40 : 0; } },
  bloomEffect: {
    name: 'TOMORROW!?',
    *run(ctx) {
      if (ctx.findHolomems('opp', { diffColorFrom: 'oppOshi' }).length === 0) return;
      yield* ctx.dealSpecialDamageTo({
        target: { diffColorFrom: 'oppOshi' },
        amount: 20,
        title: '特殊ダメージ20を与える相手ホロメンを選択（推しと異なる色）',
      });
    },
  },
};
