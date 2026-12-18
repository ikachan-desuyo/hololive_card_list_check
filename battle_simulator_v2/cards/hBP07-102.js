/**
 * 角巻わためのハンマー (hBP07-102) サポート・ツール
 * 〈角巻わため〉に付いていればアーツ+20、2ndかつセンターなら追加+30＆アーツ使用時サイコロ3か5で他の自1人に特殊50
 */
export default {
  number: 'hBP07-102',
  attached: {
    artsPlus(holomem, engine) {
      const top = holomem.stack[0];
      if (!top || !engine._nameIs(top, '角巻わため')) return 0;
      return engine._hasBloomLevel(holomem, '2nd') && engine._zoneOf(holomem) === 'center' ? 50 : 20;
    },
  },
  triggers: {
    *onArtsUse(ctx) {
      const host = ctx.sourceHolomem;
      if (!host || !ctx.nameIs(host.stack[0], '角巻わため') || !ctx.isBloomLevel(host, '2nd')) return;
      if (!ctx.inSourceZone('center')) return;
      const v = yield* ctx.rollDice();
      if (v !== 3 && v !== 5) return;
      yield* ctx.dealSpecialDamageTo({
        side: 'self', target: { excludeSelf: true }, amount: 50,
        title: '特殊ダメージ50を与える自分のホロメン（このホロメン以外）を選択',
      });
    },
  },
};
