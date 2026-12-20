/** 姫森ルーナ (hSD04-011) 無色・Spot・HP60 */
import { pushHoloPower } from '../core/zones.js';

export default {
  number: 'hSD04-011',
  ai: { collabValue: ({ player }) => (player.holoPower.length > 0 ? 18 : 0) },
  collabEffect: {
    name: 'ちょこてんて～',
    *run(ctx) {
      if (ctx.player.holoPower.length > 0) {
        yield* ctx.lookHoloPowerAndPick({ count: 1, min: 1, max: 1, shuffle: false, dest: 'hand', title: 'ホロパワーから手札に加えるカードを選択' });
      }
      if (ctx.player.hand.length === 0) return;
      const toPower = yield ctx.chooseCard({ cards: ctx.player.hand, title: 'ホロパワーにする手札を選択', intent: 'discard' });
      if (!toPower) return;
      ctx.removeFromHand(toPower);
      pushHoloPower(ctx.player, toPower);
      ctx.log(`${ctx.player.name}: 手札の ${toPower.name} をホロパワーにした`);
    },
  },
};
