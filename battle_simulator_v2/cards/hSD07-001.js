/** 不知火フレア (hSD07-001) 推しホロメン・黄 */
import { isFrontlineMoveBlocked } from '../core/zones.js';

export default {
  number: 'hSD07-001',
  ai: { roleTags: ['wall'] },
  oshiSkill: {
    name: 'イエローマイク',
    aiSkip: (eng, idx) => { const c = eng.state.players[idx].center; return !c || c.rested || !eng._hasColor(c, '黄'); },
    *run(ctx) {
      yield* ctx.addTurnBuff({ target: { zone: 'center', color: '黄' }, select: 'all', kind: 'artsPlus', amount: 20, description: 'このターンの間、自分の黄センターホロメンのアーツ+20' });
    },
  },
  spOshiSkill: {
    name: '後は引き受けた！',
    aiSkip(eng, idx) {
      const p = eng.state.players[idx];
      return !p.center || !p.back.some((h) => h && !h.rested);
    },
    ai: {
      value({ player }) {
        if (!player.center || !player.back.some((h) => h && !h.rested)) return -10;
        return (player.center.damage || 0) >= 60 ? 28 : -8;
      },
    },
    *run(ctx) {
      const formerCenter = ctx.player.center;
      if (!formerCenter || isFrontlineMoveBlocked(ctx.state, formerCenter, ctx.playerIdx)) return;
      const activeBacks = ctx.findHolomems('self', { zone: 'back', rested: false });
      if (activeBacks.length === 0) return;
      const picked = activeBacks.length === 1
        ? activeBacks[0]
        : yield ctx.chooseHolomem({
          side: 'self',
          filter: { zone: 'back', rested: false },
          title: 'センターと交代するお休みしていないバックホロメンを選択',
        });
      if (!picked) return;
      const swapped = yield* ctx.swapStage('self', { zone: 'center' }, { only: picked.holomem });
      if (swapped) ctx.heal(formerCenter, 30);
    },
  },
};
