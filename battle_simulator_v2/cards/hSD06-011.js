/** ﾁｬｷ丸 (hSD06-011) サポート・ツール */
export default {
  number: 'hSD06-011',
  attached: {
    artsPlus: () => 10,
    onDamageReceivedForced(holomem, engine, self, ownerIdx) {
      if (engine.state.turnPlayer === ownerIdx) return;
      if (self._counterUsedTurn === engine.state.turn) return;
      const host = holomem.stack[0];
      if (!engine._nameIs(host, '風真いろは')) return;
      if (!engine._hasBloomLevel(holomem, '1st') && !engine._hasBloomLevel(holomem, '2nd')) return;
      const oppCenter = engine.state.players[1 - ownerIdx].center;
      if (!oppCenter) return;
      self._counterUsedTurn = engine.state.turn;
      const dmg = engine._applyDamageReceived(oppCenter, 20, 'special', holomem);
      if (dmg <= 0) return;
      oppCenter.damage += dmg;
      if (oppCenter.damage >= engine.effectiveHp(oppCenter)) oppCenter.noLifeOnDown = true;
      engine.log(`ﾁｬｷ丸: ${host.name}が被ダメージ→相手センターに特殊ダメージ${dmg}（ダウンしてもライフは減らない）`);
    },
  },
};
