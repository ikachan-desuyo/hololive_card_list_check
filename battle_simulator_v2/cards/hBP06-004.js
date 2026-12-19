/** 百鬼あやめ (hBP06-004) 推しホロメン */
export default {
  number: 'hBP06-004',
  ai: { roleTags: ['draw', 'removal'] },
  oshiSkill: {
    name: '鬼閻魔',
    *run(ctx) {
      const max = Math.min(2, ctx.player.cheerDeck.length);
      if (max === 0) return;
      const declared = max === 1
        ? 1
        : yield {
          kind: 'choose',
          player: ctx.playerIdx,
          title: 'エールデッキの上から何枚アーカイブしますか？（アーカイブ1枚につき1ドロー）',
          buildOptions: () => Array.from({ length: max }, (_, i) => ({ id: `n_${i + 1}`, label: `${i + 1}枚`, value: i + 1 })),
        };
      if (!declared) return;
      const archived = ctx.archiveCheerDeckTop(declared);
      for (const c of archived) ctx.flashReveal(c);
      if (archived.length > 0) ctx.draw(archived.length);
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
