/** じゃあ敵だね (hBP01-108) サポート・イベント・LIMITED */
import { isFrontlineMoveBlocked } from '../core/zones.js';

export default {
  number: 'hBP01-108',
  ai: {
    roleTags: ['disrupt'],
    keepValue: 75,
    discardCost: -50,
    supportValue({ engine, player }) {
      const idx = engine.state.players[0] === player ? 0 : 1;
      const opp = engine.state.players[1 - idx];
      if (!opp?.center || !(opp.back && opp.back.length)) return -15;
      if (isFrontlineMoveBlocked(engine.state, opp.center, 1 - idx)) return -15;
      // 今ターン実際にアーツを撃てる（お休みでない）前衛のみ計上する
      const activeFronts = [player.center, player.collab].filter((h) => h && !h.rested);
      if (activeFronts.length === 0) return -15;
      const reachVs = (targetColor) => activeFronts.reduce((s, h) => {
        let d = 0;
        for (const a of (h.stack[0].arts || [])) {
          if (engine._canPayCheers(h.cheers, a.cost)) {
            d = Math.max(d, engine._artEffectiveDamage(h, a, idx, targetColor));
          }
        }
        return s + d;
      }, 0);
      let best = -15;
      for (const h of opp.back) {
        if (!h) continue;
        const top = h.stack[0];
        const remain = engine.effectiveHp(h) - h.damage;
        const reach = reachVs(top.color);
        const threat = Math.max(0, ...(top.arts || []).map((a) => a.dmg || 0));
        const cheers = (h.cheers || []).length;
        const lifeLoss = h.noLifeOnDown ? 0 : Math.max(0, (top.extraLifeLossOnDown ?? (top.buzz ? 2 : 1)) - (h.lifeReductionOnDown || 0));
        const isEvolved = engine._hasBloomLevel(h, '1st') || engine._hasBloomLevel(h, '2nd');
        if (remain > 0 && reach >= remain) {
          // 倒せるBuzz(2ライフ獲得)を最優先、次いで育成済み1st/2nd・エール持ち
          const val = 55 + (lifeLoss - 1) * 40 + threat * 0.1 + cheers * 6 + (isEvolved ? 8 : 0);
          best = Math.max(best, val);
        } else if (reach > 0 && isEvolved && cheers >= 2 && reach >= remain * 0.5) {
          // 倒しきれなくてもエールの溜まった育成中1st/2ndを大きく削り崩せるなら有効
          best = Math.max(best, 22 + cheers * 4 + (lifeLoss - 1) * 10);
        }
      }
      // 誰も倒せず相手センターも脅威でない序盤の空撃ちは温存(-15)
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
