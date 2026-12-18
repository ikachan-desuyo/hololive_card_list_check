/**
 * カエラが作ったホロシールド (hBP09-106) サポート・ツール (#カエラ'sアームズ)
 * このツールが付いている[Buzzか2nd]の〈カエラ・コヴァルスキア〉のHP+40。
 */
export default {
  number: 'hBP09-106',

  attached: {
    hpPlus(holomem, engine) {
      const top = holomem.stack?.[0];
      if (!top || !engine._nameIs(top, 'カエラ・コヴァルスキア')) return 0;
      return (top.buzz || engine._hasBloomLevel(holomem, '2nd')) ? 40 : 0;
    },
  },

  ai: {
    roleTags: ['wall'],
    synergyWith: { names: ['カエラ・コヴァルスキア'], tags: ["カエラ'sアームズ"] },
  },
};
