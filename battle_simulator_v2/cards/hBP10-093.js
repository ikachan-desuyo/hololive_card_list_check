/** 儒烏風亭らでんの博物館巡り（イベント LIMITED / hBP10-093） */
import { pushHoloPower } from '../core/zones.js';

export default {
  number: 'hBP10-093',
  support: {
    canUse: (ctx) => ctx.nameIs(ctx.player.oshi, '儒烏風亭らでん')
      && (
        ctx.player.deck.length > 0
        || ctx.player.hand.length > 0
        || (
          ctx.countCards('archive', { kind: 'support', tag: '文化' }) >= 3
          && ctx.player.cheerDeck.length > 0
          && ctx.findHolomems('self', { tag: 'ReGLOSS' }).length > 0
        )
      ),
    *run(ctx) {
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
      if (ctx.countCards('archive', { kind: 'support', tag: '文化' }) >= 3 && ctx.player.cheerDeck.length > 0) {
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          filter: { tag: 'ReGLOSS' },
          title: 'エールを送る#ReGLOSSホロメンを選択',
        });
        if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
      }
    },
  },
  ai: { roleTags: ['draw', 'ramp'], playValue: 85, synergyWith: { names: ['儒烏風亭らでん'], tags: ['ReGLOSS', '文化'] } },
};
