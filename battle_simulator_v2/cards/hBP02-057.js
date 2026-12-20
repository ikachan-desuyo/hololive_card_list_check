/** 森カリオペ (hBP02-057) 紫・1st */
export default {
  number: 'hBP02-057',
  ai: {
    roleTags: ['draw'],
    confirmValue: ({ engine, idx }) => {
      const p = engine.state.players[idx];
      return p.hand.length >= 3 && p.deck.length >= 2 ? 10 : -10;
    },
    bloomValue: ({ player }) => { const hs = player.hand.filter((c) => c.kind === 'holomen'); return hs.some((a) => hs.some((b) => a !== b && (a.tags || []).some((t) => (b.tags || []).includes(t)))) ? 28 : 0; },
  },
  bloomEffect: {
    name: 'みんなで作る最高のfes',
    *run(ctx) {
      const holomens = ctx.player.hand.filter((c) => c.kind === 'holomen');
      const sharesTag = (a, b) => a !== b && (a.tags || []).some((t) => (b.tags || []).includes(t));
      const eligible = holomens.filter((a) => holomens.some((b) => sharesTag(a, b)));
      if (eligible.length === 0) return;
      const ok = yield ctx.confirm('手札の同じタグを持つホロメン2枚をアーカイブしてデッキを2枚引きますか？');
      if (!ok) return;
      const first = yield ctx.chooseCard({ cards: eligible, title: 'アーカイブするホロメン1枚目を選択（タグ共有ペア）', intent: 'discard' });
      if (!first) return;
      const second = yield ctx.chooseCard({
        cards: holomens.filter((c) => sharesTag(first, c)),
        title: 'アーカイブするホロメン2枚目を選択（1枚目とタグ共有）',
        intent: 'discard',
      });
      if (!second) return;
      yield* ctx.archiveHandCard(first);
      yield* ctx.archiveHandCard(second);
      ctx.draw(2);
    },
  },
};
