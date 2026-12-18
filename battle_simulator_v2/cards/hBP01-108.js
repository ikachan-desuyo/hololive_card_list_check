/** じゃあ敵だね (hBP01-108) サポート・イベント・LIMITED */
import { isFrontlineMoveBlocked } from '../core/zones.js';

export default {
  number: 'hBP01-108',
  ai: {
    roleTags: ['disrupt'],
    supportValue({ engine, player }) {
      const idx = engine.state.players[0] === player ? 0 : 1;
      const opp = engine.state.players[1 - idx];
      if (!opp?.center || !(opp.back && opp.back.length)) return -10;
      const reach = [player.center, player.collab].filter(Boolean).reduce((s, h) => {
        let d = 0;
        for (const a of (h.stack[0].arts || [])) {
          if (engine._canPayCheers(h.cheers, a.cost)) d = Math.max(d, engine._artEffectiveDamage(h, a, idx));
        }
        return s + d;
      }, 0);
      let best = -10;
      for (const h of opp.back) {
        if (!h) continue;
        const remain = engine.effectiveHp(h) - h.damage;
        const threat = Math.max(0, ...(h.stack[0].arts || []).map((a) => a.dmg || 0));
        if (remain > 0 && reach >= remain) best = Math.max(best, 55 + threat * 0.1);
      }
      return best;
    },
  },
  support: {
    canUse(ctx) {
      return !!ctx.opponent.center
        && !isFrontlineMoveBlocked(ctx.state, ctx.opponent.center, 1 - ctx.playerIdx)
        && ctx.opponent.back.length > 0;
    },
    *run(ctx) {
      yield* ctx.swapStage('opp', { zone: 'center' }, { zone: 'back' }, {
        title: '相手のセンターと交代させるバックホロメンを選択',
      });
    },
  },
};
