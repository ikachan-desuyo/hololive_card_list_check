/**
 * 水宮枢 (hBP08-004) 推しホロメン・青・ライフ5
 * 推しスキル「すうだけ見てたらいいのにね」[-1][T1]: 次の相手ターン終了まで相手センターのバトン無色+3
 * SP推しスキル「いけいけどんどん！」[-2][G1]: 相手バック1人に相手センターのダメージと同値の特殊ダメージ
 */
import { COLORLESS } from '../core/constants.js';

export default {
  number: 'hBP08-004',
  oshiSkill: {
    name: 'すうだけ見てたらいいのにね',
    ai: { value: 35 },
    *run(ctx) {
      const targets = yield* ctx.buffHolomems({
        side: 'opp', target: { zone: 'center' }, kind: 'batonCostReduce',
        amount: -3, duration: 'oppTurn', extra: { color: COLORLESS },
        title: 'バトンタッチに必要な無色+3にする相手センターを選択',
      });
      if (targets[0]) {
        ctx.log(`すうだけ見てたらいいのにね: ${targets[0].stack[0].name} のバトンタッチに必要な無色+3（次の相手のターン終了まで）`);
      }
    },
  },
  spOshiSkill: {
    name: 'いけいけどんどん！',
    ai: { value: 75 },
    *run(ctx) {
      const amount = ctx.opponent.center?.damage || 0;
      if (amount <= 0) return;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: 'back' }, amount,
        title: `特殊ダメージ${amount}を与える相手バックホロメンを選択`,
      });
    },
  },
};
