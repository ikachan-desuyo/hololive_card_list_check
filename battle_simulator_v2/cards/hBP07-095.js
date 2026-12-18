/**
 * クロスインパクト (hBP07-095) サポート・イベント・LIMITED
 * 条件: お互いのセンターが2ndでなければ使えない
 * 効果: お互いにサイコロ→自分>=相手なら自センターアーツ+100／未満ならエールデッキ上1枚を自ホロメンへ
 */
import { rollDie } from '../core/rng.js';

export default {
  number: 'hBP07-095',
  ai: { supportValue: () => 25 },
  support: {
    canUse(ctx) {
      const my = ctx.player.center;
      const opp = ctx.opponent.center;
      return !!my && !!opp && ctx.isBloomLevel(my, '2nd') && ctx.isBloomLevel(opp, '2nd');
    },
    *run(ctx) {
      const myRoll = yield* ctx.rollDice();
      const oppRoll = rollDie(ctx.engine.rng);
      ctx.log(`🎲 相手のサイコロ: ${oppRoll}`);
      if (myRoll >= oppRoll) {
        if (ctx.player.center) {
          yield* ctx.buffHolomems({
            target: { zone: 'center' }, kind: 'artsPlus', amount: 100,
            description: `このターンの間、${ctx.player.center.stack[0].name}（センター）のアーツ+100`,
          });
        }
      } else if (ctx.player.cheerDeck.length > 0) {
        const target = yield ctx.chooseHolomem({ side: 'self', title: 'エールデッキの上から1枚を送る自分のホロメンを選択' });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      }
    },
  },
};
