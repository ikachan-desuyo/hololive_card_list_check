/** 輪堂千速 (hSD10-001) 推しホロメン・緑 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

const hasFG = (c) => !!c && (c.tags || []).includes('FLOW') && (c.tags || []).includes('GLOW');

export default {
  number: 'hSD10-001',
  ai: { roleTags: ['ramp', 'finisher'] },
  oshiSkill: {
    name: 'エンジン全開！レッツゴー！',
    aiSkip(eng, idx) {
      const p = eng.state.players[idx];
      const mems = eng._stageHolomems(p);
      return !mems.some((h) => h.bloomedTurn === eng.state.turn) || !mems.some((h) => hasFG(h.stack[0]));
    },
    *run(ctx) {
      if (!ctx.holomems('self', { bloomedThisTurn: true }).length) return;
      yield* ctx.addTurnBuff({ target: { allTags: ['FLOW', 'GLOW'] }, select: 'choose', kind: 'artsPlus', amount: 30, title: 'このターン アーツ+30する #FLOW GLOW ホロメンを選択' });
    },
  },
  spOshiSkill: {
    name: '向こう側の景色を見に行かない？',
    aiSkip(eng, idx) {
      const p = eng.state.players[idx];
      const mems = eng._stageHolomems(p);
      return !(mems.length > 0 && p.cheerDeck.length > 0) && !mems.some((h) => hasFG(h.stack[0]));
    },
    *run(ctx) {
      if (ctx.player.cheerDeck.length > 0) {
        const dest = yield ctx.chooseHolomem({ side: 'self', title: 'エールデッキの上から1枚を送るホロメンを選択' });
        if (dest) ctx.sendCheerFromCheerDeckTop(dest.holomem);
      }
      yield* ctx.addTurnBuff({
        target: { allTags: ['FLOW', 'GLOW'] },
        select: 'choose',
        kind: 'artsPlus',
        amount: (h, eng) => getEffectiveCheerCount({ engine: eng, playerIdx: ctx.playerIdx }, h) * 20,
        title: 'エール1枚につきアーツ+20する #FLOW GLOW ホロメンを選択',
        description: 'このターンの間、選んだ #FLOW GLOW ホロメンのエール1枚につきアーツ+20',
      });
    },
  },
};
