/** 森カリオペ (hBP04-062) 紫・1st・Buzz */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-062',
  ai: { roleTags: ['finisher'], synergyWith: { names: ['森カリオペの鎌', 'Death-sensei'], tags: ['Myth'] } },
  auraArtsPlus(src, target, engine) {
    const z = engine._zoneOf(src);
    if (z !== 'center' && z !== 'collab') return 0;
    if (!src.attachments.some((a) => nameIs(engine, a, '森カリオペの鎌') || nameIs(engine, a, 'Death-sensei'))) return 0;
    return engine._zoneOf(target) === 'center' && (target.stack[0].tags || []).includes('Myth') ? 30 : 0;
  },
  arts: {
    '最期の一杯': {
      *run(ctx) {
        yield* ctx.lookTopDeckAndPick({
          count: 2,
          min: 1,
          max: 1,
          upTo: false,
          dest: 'archive',
          rest: 'top',
          orderRest: false,
          revealPicked: false,
          title: 'アーカイブするカードを選択',
        });
      },
    },
  },
};
