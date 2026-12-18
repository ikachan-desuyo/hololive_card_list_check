/**
 * Thorn (hBP07-104) サポート・ツール
 * 〈エリザベス・ローズ・ブラッドフレイム〉に付いていればアーツ+20、2ndで負傷なら追加+20
 */
export default {
  number: 'hBP07-104',
  attached: {
    artsPlus(holomem, engine) {
      if (!engine._nameIs(holomem.stack[0], 'エリザベス・ローズ・ブラッドフレイム')) return 0;
      return engine._hasBloomLevel(holomem, '2nd') && holomem.damage > 0 ? 40 : 20;
    },
  },
};
