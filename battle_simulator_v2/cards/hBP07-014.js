/**
 * 角巻わため (hBP07-014) 白・2nd・HP200
 * ギフト「キュートセクシー」: 下スタック1枚につきHP+10
 * アーツ「脳天直撃わためハンマー！」(160): [センター限定]ダウン時オーバーダメを相手2nd1人に特殊ダメ
 */
export default {
  number: 'hBP07-014',
  auraHpPlus: (src, target) => (src === target ? Math.max(0, (src.stack.length || 1) - 1) * 10 : 0),
  arts: {
    '脳天直撃わためハンマー！': {
      *onDownDealt(ctx) {
        if (!ctx.inSourceZone('center')) return;
        const diHolomem = ctx.downedInfo?.holomem;
        const targets = diHolomem
          ? [diHolomem]
          : ctx.holomems('opp', (e) => e.holomem.damage >= ctx.engine.effectiveHp(e.holomem)).map((e) => e.holomem);
        if (targets.length === 0) return;
        const overflow = Math.max(0, ...targets.map((h) => h.damage - ctx.engine.effectiveHp(h)));
        if (overflow <= 0) return;
        yield* ctx.dealSpecialDamageTo({
          target: { level: '2nd' },
          amount: overflow,
          title: `オーバーしたダメージ${overflow}の特殊ダメージを与える相手の2ndホロメンを選択`,
        });
      },
    },
  },
};
