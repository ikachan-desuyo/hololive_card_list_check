/** 古代武器 (hBP04-099) サポート・ツール */
import { hasBloomLevel, nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-099',
  ai: { roleTags: ['recycle', 'finisher'], synergyWith: { names: ['アーニャ・メルフィッサ'] } },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const self = ctx.sourceCard;
      const host = ctx.sourceHolomem;
      if (!self || !host || ctx.player.hand.length === 0) return;
      const paid = yield* ctx.payCost({
        type: 'hand',
        count: 1,
        optional: true,
        title: '手札1枚をアーカイブして〈古代武器〉を手札に戻す？',
      });
      if (!paid.paid) return;
      const i = host.attachments.indexOf(self);
      if (i !== -1) {
        host.attachments.splice(i, 1);
        ctx.addToHand(self, { reveal: false });
      }
    },
  },
  attached: {
    artsPlus(holomem, engine) {
      if (!nameIs(engine, holomem.stack[0], 'アーニャ・メルフィッサ')) return 0;
      if (!hasBloomLevel(engine, holomem, '1st') && !hasBloomLevel(engine, holomem, '2nd')) return 0;
      const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(holomem));
      if (!owner) return 0;
      let count = 0;
      for (const h of engine._stageHolomems(owner)) {
        count += h.attachments.filter((a) => nameIs(engine, a, '古代武器')).length;
      }
      return count * 10;
    },
  },
};
