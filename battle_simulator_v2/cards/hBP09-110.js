/**
 * 雪夜月 (hBP09-110) サポート・ツール (#ラミィのお酒)
 * ◆〈雪花ラミィ〉に付いていたら能力追加:
 *   自分のパフォーマンスステップが終了する時、このターンにこのホロメンがアーツを使っていたなら、
 *   このホロメンに付いている〈雪夜月〉1枚をアーカイブし、自分のデッキを1枚引く。
 */
export default {
  number: 'hBP09-110',

  attached: {
    *onPerformanceStepEnd(ctx) {
      if (ctx.playerIdx !== ctx.state.turnPlayer) return;
      const host = ctx.sourceHolomem;
      if (!host || !ctx.nameIs(host.stack?.[0], '雪花ラミィ')) return;
      if (host._artsUsedTurn !== ctx.state.turn) return;
      const idx = (host.attachments || []).findIndex((a) => ctx.nameIs(a, '雪夜月'));
      if (idx < 0) return;
      const [removed] = host.attachments.splice(idx, 1);
      ctx.player.archive.push(removed);
      ctx.engine._enqueueSupportArchived?.(ctx.playerIdx, removed);
      ctx.log(`${ctx.player.name}: ${removed.name} をアーカイブし、1枚ドロー`);
      ctx.draw(1);
    },
  },

  ai: {
    roleTags: ['draw', 'comboPiece'],
    synergyWith: { names: ['雪花ラミィ'], tags: ['ラミィのお酒'] },
  },
};
