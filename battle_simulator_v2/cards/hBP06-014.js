/** ラオーラ・パンテーラ (hBP06-014) 白・2nd */
import { pushHoloPower } from '../core/zones.js';

export default {
  number: 'hBP06-014',
  ai: { roleTags: ['finisher', 'ramp', 'comboPiece'], synergyWith: { tags: ['絵'] } },
  triggers: {
    *onArtsUse(ctx) {
      const p = ctx.player;
      if (p.holoPower.length === 0) return;
      const [picked] = yield* ctx.lookHoloPowerAndPick({
        count: 1,
        min: 1,
        max: 1,
        reveal: true,
        shuffle: false,
        title: 'ホロパワーから手札に加えるカードを選択',
      });
      if (picked && p.hand.length > 0) {
        const back = yield ctx.chooseCard({ cards: [...p.hand], title: 'ホロパワーにする手札を選択' });
        if (back) {
          ctx.removeFromHand(back);
          pushHoloPower(p, back);
          ctx.log('手札1枚をホロパワーにした');
        }
      }
      ctx.engine._shuffle(p.holoPower);
      ctx.log('ホロパワーをシャッフルした');
    },
  },
  arts: {
    '色彩のリナシメント': {
      *run(ctx) {
        if (!ctx.inSourceZone('center')) return;
        const targets = yield* ctx.addTurnBuff({ target: { zone: 'collab', tag: '絵' }, select: 'all', kind: 'artsPlus', amount: 50 });
        if (targets.length > 0) {
          yield* ctx.addTurnBuff({
            target: { only: targets },
            select: 'all',
            kind: 'artCostReduce',
            amount: 1,
            extra: { color: '無色' },
          });
        }
      },
    },
  },
};
