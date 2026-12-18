/** 35P (hBP03-107) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP03-107',
  ai: { synergyWith: { names: ['さくらみこ'] } },
  attached: {
    cheerSupply() { return [{ color: '赤' }]; },
  },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'さくらみこ'),
    unlimited: true,
  },
  triggers: {
    *onDown(ctx) {
      if (ctx.opponent.deck.length === 0) return;
      const use = yield {
        kind: 'confirm',
        player: 1 - ctx.playerIdx,
        title: '35P: 自身のデッキを1枚引く？',
        buildOptions: () => [
          { id: 'yes', label: '1枚引く', value: true },
          { id: 'no', label: '引かない', value: false },
        ],
      };
      if (!use) return;
      ctx.draw(1, { side: 'opp' });
    },
  },
};
