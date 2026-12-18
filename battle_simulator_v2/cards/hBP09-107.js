/**
 * カエラが作ったホロソード (hBP09-107) サポート・ツール (#カエラ'sアームズ)
 * このツールが付いている[Buzzか2nd]の〈カエラ・コヴァルスキア〉のアーツ+40。
 */
export default {
  number: 'hBP09-107',

  attached: {
    artsPlus(holomem, engine) {
      const top = holomem.stack?.[0];
      if (!top || !engine._nameIs(top, 'カエラ・コヴァルスキア')) return 0;
      return (top.buzz || engine._hasBloomLevel(holomem, '2nd')) ? 40 : 0;
    },
  },

  ai: {
    roleTags: ['finisher'],
    synergyWith: { names: ['カエラ・コヴァルスキア'], tags: ["カエラ'sアームズ"] },
  },
};
