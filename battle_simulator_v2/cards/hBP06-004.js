/** 百鬼あやめ (hBP06-004) 推しホロメン */
export default {
  number: 'hBP06-004',
  ai: { roleTags: ['draw', 'removal'] },
  oshiSkill: {
    name: '鬼閻魔',
    *run(ctx) {
      const [first] = ctx.archiveCheerDeckTop(1);
      if (!first) return;
      ctx.flashReveal(first);
      let archived = 1;
      if (ctx.player.cheerDeck.length > 0 && (yield ctx.confirm('エールデッキの上からもう1枚アーカイブしますか？（合計2枚 → 2ドロー）', 'もう1枚アーカイブする', '1枚だけにする'))) {
        const [second] = ctx.archiveCheerDeckTop(1);
        if (second) {
          ctx.flashReveal(second);
          archived++;
        }
      }
      ctx.draw(archived);
    },
  },
  spOshiSkill: {
    name: '二刀一閃！ 鬼神斬り',
    *run(ctx) {
      const amount = ctx.countCards('archive', { kind: 'cheer', color: '赤' }) * 20;
      if (amount === 0) return;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] },
        side: 'opp',
        amount,
        title: `特殊ダメージ${amount}を与える相手ホロメンを選択（センターかコラボ）`,
      });
    },
  },
};
