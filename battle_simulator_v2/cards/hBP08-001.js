/**
 * IRyS (hBP08-001) 推しホロメン・白・ライフ5
 * 推しスキル「ネフィリムの祝福」[-2][T1]: 自1人アーツ+20（紫エール付きなら+50）
 * SP推しスキル「HOPE and DESPAIR」[-2][G1]: 自〈IRyS〉全員のエール数ドロー→紫エール数デッキ上からホロパワー
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-001',
  oshiSkill: {
    name: 'ネフィリムの祝福',
    ai: { value: 50 },
    *run(ctx) {
      const target = yield ctx.chooseHolomem({ side: 'self', title: 'アーツを上げるホロメンを選ぶ' });
      if (!target) return;
      const amount = ctx.cheerCountOfColor(target.holomem, '紫') > 0 ? 50 : 20;
      yield* ctx.buffHolomems({
        target: { only: target.holomem }, kind: 'artsPlus', amount,
        description: `このターン、${target.top.name} のアーツ+${amount}`,
      });
    },
  },
  spOshiSkill: {
    name: 'HOPE and DESPAIR',
    ai: { value: 90 },
    *run(ctx) {
      const iryses = ctx.findHolomems('self', { name: 'IRyS' });
      let cheerTotal = 0;
      let purpleTotal = 0;
      for (const { holomem } of iryses) {
        cheerTotal += getEffectiveCheerCount(ctx, holomem);
        purpleTotal += getEffectiveCheerCount(ctx, holomem, (c) => ctx.cheerEffectiveColors(holomem, c).has('紫'));
      }
      if (cheerTotal > 0) ctx.draw(cheerTotal);
      if (purpleTotal > 0) ctx.millToHoloPower(purpleTotal);
    },
  },
};
