/** うぱお (hBP01-116) サポート・マスコット */
export default {
  number: 'hBP01-116',
  ai: { synergyWith: { names: ['天音かなた'] } },
  attached: {
    artsPlus() { return 10; },
    onDamageReceivedForced(holomem, engine, self, ownerIdx) {
      if (engine.state.turnPlayer === ownerIdx) return;
      if (self._counterUsedTurn === engine.state.turn) return;
      if (!engine._nameIs(holomem.stack[0], '天音かなた')) return;
      const oppCenter = engine.state.players[1 - ownerIdx].center;
      if (!oppCenter) return;
      self._counterUsedTurn = engine.state.turn;
      const dmg = engine._applyDamageReceived(oppCenter, 20, 'special', holomem);
      if (dmg <= 0) return;
      oppCenter.damage += dmg;
      engine.log(`うぱお: ${holomem.stack[0].name}が被ダメージ→相手センターに特殊ダメージ${dmg}`);
    },
  },
};
