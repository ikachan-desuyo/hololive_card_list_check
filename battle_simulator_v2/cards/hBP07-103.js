/**
 * ギラファノコギリクワガタ (hBP07-103) サポート・ツール
 * 〈桃鈴ねね〉に付いていればアーツ+20、1st以上ならアーツダメージ軽減されない
 */
export default {
  number: 'hBP07-103',
  attached: {
    artsPlus: (holomem, engine) => (engine._nameIs(holomem.stack[0], '桃鈴ねね') ? 20 : 0),
    artsDamageNotReduced: (holomem, engine) =>
      engine._nameIs(holomem.stack[0], '桃鈴ねね')
      && (engine._hasBloomLevel(holomem, '1st') || engine._hasBloomLevel(holomem, '2nd')),
  },
};
