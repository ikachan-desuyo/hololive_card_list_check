/** IRyS (hSD01-007) 白・Debut・HP50 */
import { pushHoloPower } from '../core/zones.js';

export default {
  number: 'hSD01-007',
  ai: { collabValue: ({ player }) => (player.holoPower.length > 0 ? 18 : 0) },
  collabEffect: {
    name: 'HOPE',
    *run(ctx) {
      if (ctx.player.holoPower.length > 0) {
        yield* ctx.lookHoloPowerAndPick({ count: 1, min: 1, max: 1, shuffle: false, dest: 'hand', title: 'ホロパワーから手札に加えるカードを選択' });
      }
      if (ctx.player.hand.length === 0) return;
      const back = yield ctx.chooseCard({ cards: ctx.player.hand, title: 'ホロパワーにする手札を選択', intent: 'discard' });
      if (!back) return;
      ctx.removeFromHand(back);
      pushHoloPower(ctx.player, back);
      ctx.log('手札1枚をホロパワーにした');
    },
  },
};
