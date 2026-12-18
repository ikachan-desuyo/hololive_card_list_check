/** 博衣こより (hBP04-001) 推しホロメン */
import { nameIs, normalizeTag } from '../core/effects/matchers.js';

const koyoriWithLab = (e, engine) => nameIs(engine, e.top, '博衣こより')
  && e.holomem.attachments.some((a) => (a.tags || []).includes(normalizeTag('こよラボ')));

export default {
  number: 'hBP04-001',
  ai: { roleTags: ['finisher', 'wall'], synergyWith: { names: ['博衣こより', 'こよりの助手くん'], tags: ['こよラボ'] } },
  onDamageOshiSkill: {
    cost: 2,
    sp: true,
    title: 'SP推しスキル「助手くん、んーまっ！」: 受けるダメージ-100しますか？',
    canUse(engine, defIdx, target) {
      return engine.state.turnPlayer !== defIdx
        && nameIs(engine, target.stack[0], '博衣こより')
        && target.attachments.some((a) => nameIs(engine, a, 'こよりの助手くん'));
    },
    reduce: () => 100,
  },
  oshiSkill: {
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !engine._stageHolomems(p).some((h) => koyoriWithLab({ holomem: h, top: h.stack[0] }, engine));
    },
    *run(ctx) {
      yield* ctx.addTurnBuff({
        target: { name: '博衣こより', hasAttachment: { tag: 'こよラボ' } },
        select: 'choose',
        kind: 'artsPlus',
        amount: 30,
        title: 'このターン アーツ+30 する〈博衣こより〉を選択',
      });
    },
  },
};
