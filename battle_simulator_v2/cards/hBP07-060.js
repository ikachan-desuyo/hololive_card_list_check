/**
 * シオリ・ノヴェラ (hBP07-060) 青・1st・HP190
 * アーツ「Don't Let Her Cook!」(50): アーカイブにサポート4+なければ使えない
 */
export default {
  number: 'hBP07-060',
  arts: {
    "Don't Let Her Cook!": {
      canUse: (ctx) => ctx.countCards('archive', { kind: 'support' }) >= 4,
    },
  },
};
