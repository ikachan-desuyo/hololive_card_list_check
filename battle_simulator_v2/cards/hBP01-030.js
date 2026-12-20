/**
 * IRyS (hBP01-030) 白・1st・HP110（#EN #Promise #歌）
 * ブルームエフェクト「ステージを希望で包もう！」:
 *   このターンの間、自分の#Promiseを持つ[センターホロメンとコラボホロメン]のアーツ+30。
 * アーツ「一生懸命歌うから見ててね！」(40): 効果なし（素のアーツ）。
 */
export default {
  number: 'hBP01-030',
  ai: { bloomValue: ({ player }) => ([player.center, player.collab].some((h) => h && (h.stack[0].tags || []).includes('Promise')) ? 36 : 0) },
  bloomEffect: {
    name: 'ステージを希望で包もう！',
    *run(ctx) {
      // 2026-03-05 告知 / 2026-03-13 施行の裁定変更:
      // ポジション指定を含む期限付き効果は動的ポジション追従ではなく、
      // 効果解決時にセンター/コラボにいたホロメン個体に固定される。
      const targets = [ctx.player.center, ctx.player.collab]
        .filter((h) => h && ctx.hasTag(h.stack[0], 'Promise'));
      if (targets.length === 0) return;
      ctx.addTurnModifier({
        kind: 'artsPlus',
        amount: 30,
        ownerIdx: ctx.playerIdx,
        match: (h) => targets.includes(h),
        description: 'このターン、効果解決時の#Promiseセンター/コラボホロメンのアーツ+30',
      });
    },
  },
};
