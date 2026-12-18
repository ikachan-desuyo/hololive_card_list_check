/** 博衣こより (hBP06-021) 白・2nd */
export default {
  number: 'hBP06-021',
  ai: { roleTags: ['finisher', 'recycle'], synergyWith: { tags: ['秘密結社holoX', 'こよラボ'] } },
  collabEffect: {
    name: '君に届けっ',
    *run(ctx) {
      const amount = ctx.hasAttachment(ctx.sourceHolomem, { tag: 'こよラボ' }) ? 50 : 30;
      yield* ctx.addTurnBuff({
        target: { tag: '秘密結社holoX' },
        select: 'choose',
        kind: 'artsPlus',
        amount,
        title: `このターン アーツ+${amount}する #秘密結社holoX ホロメンを選択`,
      });
    },
  },
  arts: {
    '青春の１ページ': {
      *run(ctx) {
        if (!ctx.hasCards('archive', { kind: 'support', tag: 'こよラボ' })) return;
        if (!(yield ctx.confirm('アーカイブの#こよラボを1枚デッキの下に戻してこのアーツ+40しますか？'))) return;
        const ret = yield* ctx.returnCardsToDeck({
          from: 'archive',
          match: { kind: 'support', tag: 'こよラボ' },
          count: 1,
          dest: 'bottom',
          order: false,
          title: 'デッキの下に戻す#こよラボサポートを選択',
        });
        if (ret.length > 0) ctx.addArtBonus(40, '#こよラボをデッキ下へ');
      },
    },
  },
};
