/**
 * ネリッサ・レイヴンクロフト (hBP02-068) 紫・2nd・HP210（#EN #Advent #歌 #トリ）
 * コラボエフェクト「音の魔人」:
 *   このターンの間、自分の#歌を持つ[センターホロメンとコラボホロメン]のアーツ+30。
 *   → センター/コラボに居て、かつ #歌 タグを持つホロメンへ artsPlus+30 のターン修正。
 *     対象は固定せず評価時に動的判定する（その時点でセンター/コラボに居る#歌ホロメン全員）。
 * アーツ「歌に宿りし愛情」(dmg80, 特攻 黄+50):
 *   テキスト効果なし（基礎ダメージ・特攻はエンジンがカードデータから処理）のため定義不要。
 */
export default {
  number: 'hBP02-068',
  ai: { collabValue: ({ player }) => ([player.center, player.collab].some((h) => h && (h.stack[0].tags || []).includes('歌')) ? 20 : 0) },
  collabEffect: {
    name: '音の魔人',
    *run(ctx) {
      // 2026-03-13 裁定変更: 解決時にセンター/コラボにいた#歌ホロメン個体に固定
      const targets = [ctx.player.center, ctx.player.collab]
        .filter((h) => h && ctx.hasTag(h.stack[0], '歌'));
      if (targets.length === 0) return;
      const targetUids = targets.map((h) => h.uid).filter((u) => u != null);
      const allHaveUid = targetUids.length === targets.length;
      ctx.addTurnModifier({
        kind: 'artsPlus',
        amount: 30,
        ownerIdx: ctx.playerIdx,
        ...(allHaveUid ? { targetUids } : {}),
        match: (h) => (allHaveUid ? targetUids.includes(h?.uid) : targets.includes(h)),
        description: 'このターン、解決時の#歌を持つセンター/コラボホロメンのアーツ+30',
      });
    },
  },
};
