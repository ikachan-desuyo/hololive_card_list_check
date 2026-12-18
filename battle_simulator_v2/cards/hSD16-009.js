/** さくらみこ (hSD16-009) 赤・2nd・HP170 */
export default {
  number: 'hSD16-009',
  bloomEffect: {
    name: '35P、ありがとうだよー！',
    *run(ctx) {
      const self = ctx.sourceHolomem;
      const ownerIdx = ctx.playerIdx;
      ctx.addTurnModifier({
        kind: 'artsPlus', ownerIdx, targetUids: self?.uid != null ? [self.uid] : undefined,
        match: (h) => h === self,
        amount: (_h, engine) => engine._stageHolomems(engine.state.players[ownerIdx])
          .reduce((sum, m) => sum + m.attachments.filter((a) => engine._nameIs(a, '35P')).length, 0) * 10,
        description: 'このターン、自分のステージの〈35P〉1枚につきこのホロメンのアーツ+10',
      });
    },
  },
};
