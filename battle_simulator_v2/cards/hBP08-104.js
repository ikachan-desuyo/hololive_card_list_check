/**
 * けはい (hBP08-104) サポート・ツール
 * ◆〈水宮枢〉に付いていたら能力追加:
 *   ■[センター/コラボ限定]相手センターのバトン必要無色+1 (Q683)
 *   ■Bloomレベルが上がった時1ドロー
 */
const RANK = { Debut: 0, '1st': 1, '2nd': 2 };

export default {
  number: 'hBP08-104',
  triggers: {
    *onBloom(ctx) {
      const host = ctx.sourceHolomem;
      const top = host?.stack?.[0];
      const prev = host?.stack?.[1];
      if (!top || !prev || !ctx.nameIs(top, '水宮枢')) return;
      if ((RANK[top.bloomLevel] ?? 0) <= (RANK[prev.bloomLevel] ?? 0)) return;
      ctx.draw(1);
    },
  },
  oppBatonCostDelta(src, target, engine) {
    if (!engine._nameIs(src.stack[0], '水宮枢')) return [];
    const sz = engine._zoneOf(src);
    if (sz !== 'center' && sz !== 'collab') return [];
    return engine._zoneOf(target) === 'center' ? [{ color: '無色', amount: -1 }] : [];
  },
};
