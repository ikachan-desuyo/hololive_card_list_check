/** 輪堂千速 (hSD10-005) 緑・1st・HP160 */
export default {
  number: 'hSD10-005',
  ai: { collabValue: ({ player }) => (player.archive.some((c) => c.kind === 'holomen' && (c.tags || []).includes('FLOW') && (c.tags || []).includes('GLOW')) ? 18 : 0) },
  collabEffect: {
    name: 'FLOW GLOWのDJ兼運転手担当',
    *run(ctx) {
      if (!ctx.hasCards('archive', { kind: 'holomen', allTags: ['FLOW', 'GLOW'] })) return;
      const ok = yield ctx.confirm('アーカイブの#FLOW GLOWホロメン1～3枚をデッキの下に戻しますか？');
      if (!ok) return;
      const returned = yield* ctx.returnCardsToDeck({
        from: 'archive',
        match: { kind: 'holomen', allTags: ['FLOW', 'GLOW'] },
        min: 1, max: 3, dest: 'bottom', order: true,
        title: 'デッキの下に戻す#FLOW GLOWホロメンを選択（1～3枚）',
      });
      if (returned.length === 3 && ctx.player.cheerDeck.length > 0) {
        const target = yield ctx.chooseHolomem({ side: 'self', title: 'エールデッキの上から1枚を送る自分のホロメンを選択（任意）', optional: true });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      }
    },
  },
  arts: {
    '行きます！！！！': {
      *run(ctx) {
        if (ctx.findHolomems('self', { bloomedThisTurn: true }).length === 0) return;
        yield* ctx.addTurnBuff({ target: { name: '輪堂千速' }, select: 'choose', kind: 'artsPlus', amount: 20, title: 'このターン アーツ+20する〈輪堂千速〉を選択' });
      },
    },
  },
};
