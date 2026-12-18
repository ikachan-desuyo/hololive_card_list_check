/** あとは任せた！ (hBP01-106) サポート・イベント */
import { isFrontlineMoveBlocked } from '../core/zones.js';

export default {
  number: 'hBP01-106',
  ai: {
    roleTags: ['comboPiece'],
    supportValue({ player }) {
      if (!player.center || !(player.back || []).some((h) => !h.rested)) return 0;
      return player.center.damage >= 80 ? 20 : 2;
    },
  },
  support: {
    canUse(ctx) {
      return !!ctx.player.center
        && !isFrontlineMoveBlocked(ctx.state, ctx.player.center, ctx.playerIdx)
        && ctx.holomems('self', { zone: 'back', rested: false }).length > 0;
    },
    *run(ctx) {
      yield* ctx.swapStage('self', { zone: 'center' }, { zone: 'back', rested: false }, {
        title: 'センターと交代させるバックホロメン（お休みしていない）を選択',
      });
    },
  },
};
