/** 鬼神刀「阿修羅」 (hBP06-098) サポート・ツール */
export default {
  number: 'hBP06-098',
  ai: { roleTags: ['disrupt', 'finisher'], synergyWith: { names: ['百鬼あやめ'] } },
  attached: { artsPlus: () => 10 },
  triggers: {
    *onCollab(ctx) {
      if (!ctx.sourceHolomem || !ctx.nameIs(ctx.sourceHolomem.stack[0], '百鬼あやめ')) return;
      if (ctx.player.life.length !== 1 || ctx.opponent.collab || ctx.opponent.back.length === 0) return;
      const entry = yield ctx.opponentChoosesHolomem({
        filter: (e) => e.pos.zone === 'back',
        title: '阿修羅: バックホロメン1人をコラボに移動（移動はコラボ扱いではない）',
      });
      if (entry) ctx.moveToCollabOwner(entry.holomem);
    },
  },
};
