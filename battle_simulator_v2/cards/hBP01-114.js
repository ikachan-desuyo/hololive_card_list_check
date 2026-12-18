/** 石の斧 (hBP01-114) サポート・ツール */
import { KnowledgeTracker } from '../core/knowledge.js';

export default {
  number: 'hBP01-114',
  ai: { synergyWith: { names: ['アキ・ローゼンタール'] } },
  attached: {
    artsPlus() { return 20; },
    onHealed(holomem, engine, self, ownerIdx) {
      const top = holomem.stack[0];
      if (!engine._nameIs(top, 'アキ・ローゼンタール')) return;
      if (!engine._hasBloomLevel(holomem, '1st') && !engine._hasBloomLevel(holomem, '2nd')) return;
      if (holomem._akiHealDrewTurn === engine.state.turn) return;
      holomem._akiHealDrewTurn = engine.state.turn;
      const p = engine.state.players[ownerIdx];
      if (p.deck.length > 0) {
        const card = p.deck.shift();
        p.hand.push(card);
        if (engine.state.knowledge) {
          KnowledgeTracker.notifyDraw(engine.state.knowledge, {
            ownerIdx,
            cards: [card],
            fromBottom: false,
            oppHandLength: p.hand.length,
          });
        }
        engine.log('石の斧（アキ・ローゼンタール）: 回復したのでデッキを1枚引いた');
      }
    },
  },
  triggers: {
    *onArtsUse(ctx) {
      const host = ctx.sourceHolomem;
      if (host) yield* ctx.dealSpecialDamage({ holomem: host, top: host.stack[0] }, 10);
    },
  },
};
