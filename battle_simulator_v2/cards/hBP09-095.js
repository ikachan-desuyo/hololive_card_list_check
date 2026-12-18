/**
 * 君に乾杯 (hBP09-095) サポート・イベント (#ラミィのお酒)
 * このカードは、自分の推しホロメンが〈雪花ラミィ〉でなければ使えない。
 * 相手のセンターホロメンかコラボホロメンを選ぶ。選んだホロメンに特殊ダメージ10を与える。
 * 自分のアーカイブに〈君に乾杯〉が2枚以上あるなら、かわりに、選んだホロメンに特殊ダメージ40を与える。
 * 自分の〈君に乾杯〉はターンに1回しか使えない。
 */
export default {
  number: 'hBP09-095',

  support: {
    canUse(ctx) {
      return ctx.nameIs(ctx.player.oshi, '雪花ラミィ')
        && !ctx.oncePerTurnUsed('hBP09-095:君に乾杯')
        && ctx.findHolomems('opp', { zone: ['center', 'collab'] }).length > 0;
    },
    *run(ctx) {
      if (ctx.oncePerTurnUsed('hBP09-095:君に乾杯')) return;
      ctx.markOncePerTurn('hBP09-095:君に乾杯');
      const amount = ctx.countCards('archive', { name: '君に乾杯' }) >= 2 ? 40 : 10;
      yield* ctx.dealSpecialDamageTo({
        side: 'opp',
        target: { zone: ['center', 'collab'] },
        amount,
        title: `特殊ダメージ${amount}を与える相手の前衛を選択`,
      });
    },
  },

  ai: {
    roleTags: ['removal'],
    synergyWith: { names: ['雪花ラミィ', '君に乾杯'], tags: ['ラミィのお酒'] },
    playValue: ({ player }) => {
      const cnt = player.archive.filter((c) => [c.name, ...(c.nameAliases || [])].includes('君に乾杯')).length;
      return cnt >= 2 ? 5 : 2;
    },
  },
};
