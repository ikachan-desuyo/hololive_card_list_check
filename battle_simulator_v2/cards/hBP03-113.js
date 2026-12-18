/** Risuners (hBP03-113) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP03-113',
  ai: { synergyWith: { names: ['アユンダ・リス'] } },
  attached: {
    onCheerAttached(holomem, engine, self) {
      const keyObj = self || holomem;
      if (keyObj._risunersBonusTurn === engine.state.turn) return;
      keyObj._risunersBonusTurn = engine.state.turn;
      const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(holomem));
      if (ownerIdx < 0) return;
      engine.state.modifiers.push({
        duration: 'turn',
        kind: 'artsPlus',
        ownerIdx,
        amount: 10,
        match: (h) => h === holomem,
        description: 'Risuners: エールが付いたのでこのターン アーツ+10',
      });
    },
  },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'アユンダ・リス'),
    unlimited: true,
  },
};
