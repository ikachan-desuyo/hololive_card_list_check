/** さくらみこ (hBP05-035) 赤・2nd */
export default {
  number: 'hBP05-035',
  ai: { roleTags: ['search', 'removal', 'draw'], synergyWith: { names: ['み俺恥', '35P'] } },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx || !ctx.inSourceZone('center', 'collab')) return;
      if (!(yield ctx.confirm('「今のはちょっとね、練習で…」: デッキから〈み俺恥〉をサーチしますか？'))) return;
      yield* ctx.searchDeckToHand({
        match: { name: 'み俺恥' },
        count: 1,
        title: '手札に加える〈み俺恥〉を選択（任意）',
      });
    },
    *onAnyDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx || !ctx.inSourceZone('center', 'collab')) return;
      if (ctx.downedInfo?.ownerIdx !== ctx.playerIdx || !ctx.nameIs(ctx.downedInfo?.card, 'さくらみこ')) return;
      if (!(yield ctx.confirm('「今のはちょっとね、練習で…」: デッキから〈み俺恥〉をサーチしますか？'))) return;
      yield* ctx.searchDeckToHand({
        match: { name: 'み俺恥' },
        count: 1,
        title: '手札に加える〈み俺恥〉を選択（任意）',
      });
    },
  },
  arts: {
    'あえんびえん': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand',
          count: 2,
          optional: true,
          title: '手札2枚をアーカイブして特殊ダメージ50を与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          side: 'opp',
          amount: 50,
          title: '特殊ダメージ50を与える相手ホロメンを選択（センターかコラボ）',
        });
        if (ctx.findHolomems('self', { hasAttachment: { name: '35P' } }).length > 0) ctx.draw(1);
      },
    },
  },
};
