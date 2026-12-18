/**
 * オーロ・クロニー (hBP07-005) 推しホロメン・青
 * 推しスキル「忘却の輪の上で」[-2][T1]: デッキ下から2枚引き、手札1枚アーカイブ (5.7.4 / Q730)
 * SP推しスキル「時間の典獄」[-4][G1]: センターが2nd〈オーロ・クロニー〉なら追加ターン (5.26.2 LIFO)
 */
const isCenter2ndKronii = (engine, idx) => {
  const c = engine.state.players[idx].center;
  return !!c && engine._nameIs(c.stack[0], 'オーロ・クロニー') && engine._hasBloomLevel(c, '2nd');
};

export default {
  number: 'hBP07-005',
  spOshiSkill: {
    name: '時間の典獄',
    ai: { value: 120 },
    *run(ctx) {
      if (!isCenter2ndKronii(ctx.engine, ctx.playerIdx)) return;
      ctx.queueExtraTurn(ctx.playerIdx);
      ctx.log('時間の典獄: このターンの後にもう1回自分のターンを開始する');
    },
  },
  oshiSkill: {
    name: '忘却の輪の上で',
    ai: { value: 50 },
    *run(ctx) {
      ctx.drawFromBottom(2);
      yield* ctx.payCost({ type: 'hand', count: 1, ability: false, title: 'アーカイブする手札1枚を選択' });
    },
  },
};
