/** ときのそら (hSD01-001) 推しホロメン・白 */
import { isFrontlineMoveBlocked } from '../core/zones.js';

export default {
  number: 'hSD01-001',
  ai: { roleTags: ['disrupt'] },
  oshiSkill: {
    name: 'リプレイスメント',
    aiSkip(eng, idx) {
      const mems = eng._stageHolomems(eng.state.players[idx]);
      return mems.length < 2 || !mems.some((h) => h.cheers.length > 0);
    },
    *run(ctx) {
      yield* ctx.moveCheers({ count: 1, optional: false });
    },
  },
  spOshiSkill: {
    name: 'じゃあ敵だね？',
    aiSkip(eng, idx) {
      const opp = eng.state.players[1 - idx];
      const selfCenter = eng.state.players[idx].center;
      const canSwap = !!opp.center && opp.back.length > 0;
      const canBuff = !!(selfCenter && eng._hasColor(selfCenter, '白') && !selfCenter.rested);
      return !canSwap && !canBuff;
    },
    *run(ctx) {
      const opp = ctx.opponent;
      if (opp.center && opp.back.length > 0 && !isFrontlineMoveBlocked(ctx.state, opp.center, 1 - ctx.playerIdx)) {
        const picked = opp.back.length === 1
          ? { holomem: opp.back[0] }
          : yield ctx.chooseHolomem({
            side: 'opp',
            filter: { zone: 'back' },
            title: '相手センターと交代させるバックホロメンを選択',
          });
        if (picked) {
          yield* ctx.swapStage('opp', { zone: 'center' }, { only: picked.holomem });
        }
      }
      yield* ctx.addTurnBuff({ target: { zone: 'center', color: '白' }, select: 'all', kind: 'artsPlus', amount: 50, description: 'このターンの間、自分の白センターホロメンのアーツ+50' });
    },
  },
};
