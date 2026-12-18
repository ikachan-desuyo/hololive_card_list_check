/** 雪花ラミィ 1st（hBP10-079） */
export default {
  number: 'hBP10-079',
  // ギフト: 酒は百薬の長 ([コラボポジション限定][ターンに1回] 自ターンに#ラミィのお酒サポートがアーカイブに置かれた時1ドロー)
  triggers: {
    onSupportArchived: {
      zone: ['collab'],
      run(ctx, card) {
        if (ctx.playerIdx !== ctx.state.turnPlayer) return;
        if (!card || card.kind !== 'support' || !ctx.hasTag(card, 'ラミィのお酒')) return;
        const key = `hBP10-079:gift:${ctx.sourceHolomem?.uid ?? 'x'}`;
        if (ctx.oncePerTurnUsed(key)) return;
        ctx.markOncePerTurn(key);
        ctx.draw(1);
      },
    },
  },
  arts: {
    '酔えば酔うほど強くなる': {
      dmgBonus: (ctx) => (ctx.countCards('archive', { kind: 'support', tag: 'ラミィのお酒' }) >= 5 ? 50 : 0),
    },
  },
  ai: { roleTags: ['draw', 'finisher'], synergyWith: { names: ['雪花ラミィ'], tags: ['ラミィのお酒'] } },
};
