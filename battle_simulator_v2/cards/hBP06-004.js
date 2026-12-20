/** 百鬼あやめ (hBP06-004) 推しホロメン */
export default {
  number: 'hBP06-004',
  ai: { roleTags: ['draw', 'removal'] },
  oshiSkill: {
    name: '鬼閻魔',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      return p.cheerDeck.length === 0 || p.deck.length === 0;
    },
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
    aiSkip(engine, idx) {
      const opp = engine.state.players[1 - idx];
      const ctx = engine._effectContext(idx);
      return ctx.countCards('archive', { kind: 'cheer', color: '赤' }) === 0 || (!opp.center && !opp.collab);
    },
    ai: {
      value({ engine, idx, opp }) {
        const ctx = engine._effectContext(idx);
        const amt = ctx.countCards('archive', { kind: 'cheer', color: '赤' }) * 20;
        const targets = [opp.center, opp.collab].filter(Boolean);
        if (amt <= 0 || targets.length === 0) return -20;
        if (targets.some((t) => engine.effectiveHp(t) - (t.damage || 0) <= amt)) return 85;
        return amt >= 80 ? 55 : Math.max(10, amt * 0.5);
      },
    },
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
