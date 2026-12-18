/** 獅白ぼたん 1st（hBP10-010） */
export default {
  number: 'hBP10-010',
  // ギフト: ガードもなんとかする獅白ぼたん ([センターポジション限定] アーツダメージ30〜50を受けない)
  onDamageReceivedReplace: {
    label: 'ガードもなんとかする獅白ぼたん（30～50ダメージ無効）',
    isReduction: true,
    canApply: (ev, engine, src, target) =>
      src === target
      && ev.kind === 'arts'
      && engine._zoneOf(src) === 'center'
      && ev.amount >= 30 && ev.amount <= 50,
    apply: () => 0,
  },
  arts: {
    'スタンコンボ！': {
      *onDamageDealt(ctx) {
        if ((ctx.player.downedCardsLastOppTurn || []).length === 0) return;
        const targets = (ctx.attackInfo?.dealtList || []).map((d) => d.target).filter(Boolean);
        for (const t of targets) {
          ctx.moveToBackRestedSkipReset(t);
        }
      },
    },
  },
  ai: { roleTags: ['wall', 'disrupt'], synergyWith: { names: ['獅白ぼたん'] } },
};
