/** 不知火フレア (hBP05-007) 推しホロメン */
import { hasBloomLevel, nameIs } from '../core/effects/matchers.js';

const isDebut1stSpot = (h, engine) =>
  hasBloomLevel(engine, h, 'Debut') || hasBloomLevel(engine, h, '1st') || hasBloomLevel(engine, h, 'Spot');

export default {
  number: 'hBP05-007',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['不知火フレア'] } },
  oshiSkill: {
    name: 'キミの力になりたいから',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !(p.collab && isDebut1stSpot(p.collab, engine)
        && p.back.some((h) => nameIs(engine, h.stack[0], '不知火フレア')));
    },
    *run(ctx) {
      yield* ctx.swapStage(
        'self',
        { zone: 'collab', where: (e) => isDebut1stSpot(e.holomem, ctx.engine) },
        { zone: 'back', name: '不知火フレア' },
        { title: 'コラボと交代させるバックの〈不知火フレア〉を選択' },
      );
    },
  },
  spOshiSkill: {
    name: 'みんなで盛り上がろう！',
    aiSkip: (engine, ownerIdx) => !engine._stageHolomems(engine.state.players[ownerIdx])
      .some((h) => nameIs(engine, h.stack[0], '不知火フレア')),
    *run(ctx) {
      if (ctx.findHolomems('self', { name: '不知火フレア' }).length > 0) {
        const dest = yield ctx.chooseHolomem({
          side: 'self',
          filter: { name: '不知火フレア' },
          title: 'エールの付け替え先〈不知火フレア〉を選択',
          intent: 'cheerTarget',
        });
        if (dest) {
          yield* ctx.moveCheers({ to: { only: dest.holomem }, min: 0, max: 5, optional: true, excludeSameHost: true });
        }
      }
      const centerCheers = ctx.player.center?.cheers.length || 0;
      if (centerCheers > 0) {
        yield* ctx.addTurnBuff({
          target: {},
          select: 'all',
          kind: 'artsPlus',
          amount: centerCheers * 10,
          description: `このターン、解決時のセンターのエール${centerCheers}枚につき自分のステージのホロメン全員のアーツ+${centerCheers * 10}`,
        });
      }
    },
  },
};
