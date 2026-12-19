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
    aiSkip: (engine, idx) => !engine.state.players[1 - idx].center,
    ai: {
      value({ opp, player }) {
        if (!opp?.center) return -20;
        if (!player.usedSpOshiSkillThisGame && player.holoPower.length < 3 && (opp.center.cheers || []).length < 2) return -10;
        return 30;
      },
    },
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
    aiSkip(engine, idx) {
      const opp = engine.state.players[1 - idx];
      return !opp.center || (opp.center.damage || 0) <= 0 || (opp.back || []).length === 0;
    },
    ai: {
      value({ opp }) {
        const dmg = opp?.center?.damage || 0;
        return dmg >= 50 ? 85 : dmg > 0 ? 40 : -20;
      },
    },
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
