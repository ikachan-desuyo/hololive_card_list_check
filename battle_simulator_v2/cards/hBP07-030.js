/**
 * 風真いろは (hBP07-030) 緑・2nd・HP210
 * ブルームエフェクト「holoRêve -いろは-」: BuzzからBloom時、自1人HP100回復
 * アーツ「たくさんの宝物」(100): 自エール2枚アーカイブ可→2ドロー
 */
export default {
  number: 'hBP07-030',
  ai: { bloomValue: ({ engine, player, holomem }) => (holomem?.stack?.[0]?.buzz && engine._stageHolomems(player).some((h) => h.damage > 0) ? 35 : 0) },
  bloomEffect: {
    name: 'holoRêve -いろは-',
    *run(ctx) {
      if (!ctx.sourceHolomem?.stack?.[1]?.buzz) return;
      yield* ctx.healTargets({ target: {}, amount: 100, title: 'HP100回復する自分のホロメンを選択' });
    },
  },
  arts: {
    'たくさんの宝物': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'selfCheer', count: 2, optional: true,
          title: 'このホロメンのエール2枚をアーカイブしてデッキを2枚引きますか？',
        });
        if (paid.paid) ctx.draw(2);
      },
    },
  },
};
