/** 儒烏風亭らでん 1st（hBP10-050） */
import { pushHoloPower } from '../core/zones.js';

export default {
  number: 'hBP10-050',
  bloomEffect: {
    name: '湧き出る知識',
    *run(ctx) {
      const key = 'hBP10-050:bloom:湧き出る知識';
      if (ctx.oncePerTurnUsed(key)) return;
      if (ctx.player.holoPower.length < 5) return;
      ctx.markOncePerTurn(key);
      ctx.draw(2);
      if (ctx.player.hand.length > 0) {
        const card = yield ctx.chooseCard({
          cards: [...ctx.player.hand],
          title: 'ホロパワーにする手札1枚を選択',
          optional: false,
        });
        if (card) {
          ctx.removeFromHand(card);
          pushHoloPower(ctx.player, card);
          ctx.log(`${ctx.player.name}: ${card.name} をホロパワーに置いた`);
        }
      }
    },
  },
  ai: { roleTags: ['draw', 'ramp'], synergyWith: { names: ['儒烏風亭らでん'], tags: ['ReGLOSS', '文化'] }, bloomValue: ({ engine, idx, player }) => (player.holoPower.length >= 5 && !engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP10-050:bloom:湧き出る知識' && m.ownerIdx === idx) ? 36 : 0), },
};
