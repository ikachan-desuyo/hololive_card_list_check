/** 雪花ラミィ (hBP04-048) 青・2nd */
export default {
  number: 'hBP04-048',
  ai: { roleTags: ['ramp', 'removal'], synergyWith: { names: ['雪民', '雪花ラミィ'] } },
  bloomEffect: {
    name: 'ユニーリアの令嬢',
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: { name: '雪花ラミィ', hasAttachment: { name: '雪民' } },
        title: 'エールを送る〈雪民〉付きの〈雪花ラミィ〉を選択',
      });
      if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
    },
  },
  arts: {
    '今日も祝福がありますように': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          count: 1,
          optional: true,
          title: 'エール1枚をアーカイブして特殊ダメージ30を与えますか？',
        });
        if (!paid.paid) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'back'] },
          side: 'opp',
          amount: 30,
          title: '特殊ダメージ30を与える相手ホロメンを選択（センターかバック）',
        });
      },
    },
  },
};
