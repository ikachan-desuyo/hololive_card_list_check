/** シオリ・ノヴェラ (hSD12-007) 青・2nd・HP200 */
export default {
  number: 'hSD12-007',
  triggers: {
    *onOpponentDown(ctx) {
      if (ctx.oncePerTurnUsed('hSD12-007:gift')) return;
      const picked = yield* ctx.recoverArchiveToHand({
        match: { kind: 'support', limited: false },
        count: 1,
        title: 'アーカイブから手札に戻すLIMITED以外のサポートを選択',
      });
      if (picked.length > 0) ctx.markOncePerTurn('hSD12-007:gift');
    },
  },
  arts: {
    '私達を見くびらないで貰える？': {
      *run(ctx) {
        const count = ctx.findHolomems('self', { tag: 'Advent' }).length;
        if (count === 0) return;
        yield* ctx.dealSpecialDamageTo({
          target: { not: { level: 'Debut' } },
          amount: count * 10,
          title: `特殊ダメージ${count * 10}を与える相手ホロメンを選択（Debut以外）`,
        });
      },
    },
  },
};
