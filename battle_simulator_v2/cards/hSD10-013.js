/** ふぐ太郎 (hSD10-013) サポート・ツール */
const isFG = (c) => (c?.tags || []).includes('FLOW') && (c?.tags || []).includes('GLOW');

export default {
  number: 'hSD10-013',
  attached: {
    artsPlus: (holomem) => (isFG(holomem.stack[0]) ? 10 : 0),
  },
  triggers: {
    *onEndStepStart(ctx) {
      if (ctx.state.turnPlayer !== ctx.playerIdx) return;
      const host = ctx.sourceHolomem;
      if (!isFG(host?.stack[0]) || host._artsUsedTurn !== ctx.state.turn) return;
      const match = { kind: 'holomen', allTags: ['FLOW', 'GLOW'], level: ['Debut', 'Spot'] };
      const ok = yield ctx.confirm('ふぐ太郎: デッキから#FLOW GLOWのDebut/Spotを1枚ステージに出す？（ふぐ太郎はデッキの下に戻る）');
      if (!ok) return;
      yield* ctx.searchDeckToStage({ match, count: 1, triggerEnter: true, title: 'ステージに出す#FLOW GLOWのDebut/Spotホロメンを選択' });
      const i = host.attachments.indexOf(ctx.sourceCard);
      if (i !== -1) {
        host.attachments.splice(i, 1);
        ctx.player.deck.push(ctx.sourceCard);
        ctx.log('ふぐ太郎をデッキの下に戻した');
      }
    },
  },
  attachRule: {
    canAttach: () => true,
  },
};
