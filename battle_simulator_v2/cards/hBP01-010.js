/**
 * 天音かなた (hBP01-010) 白・Debut・HP60（#JP #4期生 #歌）
 * コラボエフェクト「お出かけ天使」:
 *   このターンの間、自分のセンターホロメンのアーツ+10。
 *   自分のセンターホロメンが#4期生を持つ時、さらに、自分のセンターホロメンのアーツ+20。
 * アーツ「行ってきまーす」(20): 効果なし（通常アーツ）。
 *
 * 実装メモ: 「センターホロメン」はターン中に入れ替わり得るため、固定ホロメンではなく
 * センターポジションに対するマッチで継続効果を付与し、加算量も都度センターの#4期生で判定する。
 */
export default {
  number: 'hBP01-010',
  ai: { collabValue: ({ player }) => (player.center ? ((player.center.stack[0].tags || []).includes('4期生') ? 28 : 16) : 0) },
  collabEffect: {
    name: 'お出かけ天使',
    *run(ctx) {
      // 2026-03-13 裁定変更: ポジション指定を含む期限付き効果は解決時のセンター個体に固定する
      const target = ctx.player.center;
      if (!target) return;
      const amount = ctx.hasTag(target.stack[0], '4期生') ? 30 : 10;
      const hasUid = target.uid != null;
      ctx.addTurnModifier({
        kind: 'artsPlus',
        ownerIdx: ctx.playerIdx,
        amount,
        ...(hasUid ? { targetUids: [target.uid] } : {}),
        match: (h) => (hasUid ? h?.uid === target.uid : h === target),
        description: `このターン、解決時のセンターホロメンのアーツ+${amount}`,
      });
    },
  },
};
