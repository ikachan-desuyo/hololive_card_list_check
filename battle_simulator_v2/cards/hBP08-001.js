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
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      if (engine.state.firstPlayer === idx && p.turnCount === 1) return true;
      return ![p.center, p.collab].some((h) => h && !h.rested && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
    },
    ai: {
      value({ engine, idx, player }) {
        const myIdx = idx ?? engine.state.players.indexOf(player);
        const ctx = engine._effectContext(myIdx);
        const hasPurpleFront = [player.center, player.collab].some((h) => h && !h.rested && ctx.cheerCountOfColor(h, '紫') > 0);
        if (!player.usedSpOshiSkillThisGame && player.holoPower.length < 4 && !hasPurpleFront) return -10;
        return hasPurpleFront ? 55 : 30;
      },
    },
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
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      if (p.deck.length === 0) return true;
      return !engine._stageHolomems(p).some((h) => engine._nameIs(h.stack[0], 'IRyS') && h.cheers.length > 0);
    },
    ai: {
      value({ engine, player }) {
        const cheers = engine._stageHolomems(player).filter((h) => engine._nameIs(h.stack[0], 'IRyS')).reduce((s, h) => s + h.cheers.length, 0);
        return cheers >= 2 ? 90 : cheers === 1 ? 30 : -20;
      },
    },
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
