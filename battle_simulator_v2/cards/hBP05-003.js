/** 尾丸ポルカ (hBP05-003) 推しホロメン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP05-003',
  ai: { roleTags: ['draw', 'search'], synergyWith: { names: ['尾丸ポルカ', '座員'] } },
  oshiSkill: {
    *run(ctx) {
      const zainCount = ctx.holomems('self').reduce(
        (s, e) => s + e.holomem.attachments.filter((a) => nameIs(ctx.engine, a, '座員')).length, 0,
      );
      const drawN = Math.max(0, Math.min(zainCount - ctx.player.hand.length, 4));
      if (drawN > 0) ctx.draw(drawN);
    },
  },
  spOshiSkill: {
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 7,
        specs: [
          { match: { name: '尾丸ポルカ' }, title: '手札に加える〈尾丸ポルカ〉を選択（任意）' },
          { match: { supportType: 'スタッフ' }, title: '手札に加えるスタッフを選択（任意）' },
        ],
        upTo: true,
        dest: 'hand',
        rest: 'archive',
        orderRest: false,
        revealPicked: true,
      });
    },
  },
};
