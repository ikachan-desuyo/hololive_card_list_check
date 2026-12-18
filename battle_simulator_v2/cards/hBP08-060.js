/**
 * FUWAMOCO (hBP08-060) 青赤・1st・HP170
 * ギフト「“BAU” DOL♡」: [コラボ限定]推しスキル「モコちゃん！」のコスト-1
 * アーツ「いっしょういっしょ♡」(50): 推しが青〈FUWAMOCO〉ならデッキ上1枚をホロパワーへ
 */
import { matchCard } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-060',
  oshiSkillCostMod: (skill, _h, zone) =>
    (zone === 'collab' && /モコちゃん！/.test(skill.text || '') ? -1 : 0),
  arts: {
    'いっしょういっしょ♡': {
      *run(ctx) {
        if (!matchCard(ctx, ctx.player.oshi, { name: 'FUWAMOCO', color: '青' })) return;
        ctx.millToHoloPower(1);
      },
    },
  },
};
