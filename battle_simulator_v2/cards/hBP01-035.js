/** アキ・ローゼンタール (hBP01-035) 緑・1st */
export default {
  number: 'hBP01-035',
  ai: { roleTags: ['recycle', 'ramp'] },
  bloomEffect: {
    name: 'ブレーメンの音楽祭',
    *run(ctx) {
      yield* ctx.recoverArchiveToAttach({
        match: { supportType: 'ツール' },
        optional: true,
        title: 'ホロメンに付けるアーカイブのツールを選択（任意）',
      });
    },
  },
  arts: {
    'アキロゼ幻想曲': {
      *run(ctx) {
        if (!ctx.hasAttachment(ctx.sourceHolomem, { supportType: 'ツール' })) return;
        if (ctx.player.cheerDeck.length === 0) return;
        // Q65: エールの色を確認してから送るホロメンを選ぶ
        const [cheer] = ctx.lookTopCheerDeck(1);
        if (!cheer) return;
        ctx.flashReveal(cheer);
        ctx.log(`${ctx.player.name}: エールデッキから ${cheer.name} を公開`);
        const target = yield ctx.chooseHolomem({
          side: 'self',
          title: `公開した ${cheer.name} を送る自分のホロメンを選択`,
        });
        if (target) ctx.sendRevealedCheer(cheer, target.holomem);
        else ctx.cheerDeckToBottom([cheer]);
      },
    },
  },
};
