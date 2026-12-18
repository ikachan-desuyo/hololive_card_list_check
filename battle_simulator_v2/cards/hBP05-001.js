/** 白銀ノエル (hBP05-001) 推しホロメン */
import { EffectContext } from '../core/effects/context.js';
import { hasBloomLevel } from '../core/effects/matchers.js';
import { archiveHoloPower } from '../core/zones.js';

export default {
  number: 'hBP05-001',
  ai: { roleTags: ['search', 'wall', 'draw'], synergyWith: { tags: ['3期生'] } },
  onDamageDealtOshiSkills: [{
    cost: 2,
    title: '推しスキル「白銀の騎士達」: デッキから#3期生ホロメン1枚を手札に加える？（ホロパワー-2）',
    canUse: (engine, idx, info) => !!info.sourceHolomem && (info.downed || []).length > 0,
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { kind: 'holomen', tag: '3期生' },
        count: 1,
        title: '手札に加える#3期生ホロメンを選択',
      });
    },
  }],
  onDownOshiSkill: {
    cost: 2,
    sp: true,
    title: 'SP推しスキル「スーパーまずった太郎」: 減るライフ-1する？（ホロパワー-2 / ゲームに1回）',
    canUse(engine, ownerIdx, downedHolomem) {
      const p = engine.state.players[ownerIdx];
      return engine.state.turnPlayer !== ownerIdx
        && !p.usedSpOshiSkillThisGame
        && p.holoPower.length >= 2
        && (downedHolomem.stack[0]?.tags || []).includes('3期生');
    },
    apply(engine, ownerIdx, downedHolomem) {
      const p = engine.state.players[ownerIdx];
      const popped = archiveHoloPower(p, 2);
      if (popped.length) engine._enqueueOnArchivedFromHoloPower?.(ownerIdx, popped);
      engine._markSpOshiSkillUsed(p, 'スーパーまずった太郎');
      downedHolomem.lifeReductionOnDown = (downedHolomem.lifeReductionOnDown || 0) + 1;
      engine.log('SP推しスキル「スーパーまずった太郎」: 自分の減るライフ-1');
      if (downedHolomem.stack[0]?.buzz || hasBloomLevel(engine, downedHolomem, '2nd')) {
        new EffectContext(engine, ownerIdx, {}).draw(2);
      }
    },
  },
};
