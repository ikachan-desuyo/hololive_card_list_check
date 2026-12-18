/** ライフル (hBP03-096) サポート・ツール */
export default {
  number: 'hBP03-096',
  ai: { roleTags: ['removal'], synergyWith: { tags: ['シューター'] } },
  attached: {
    artsPlus() { return 10; },
    specialDmgPlus(sourceHolomem, _targetEntry, engine) {
      const host = sourceHolomem.stack[0];
      const isOver1st = engine._hasBloomLevel(sourceHolomem, '1st') || engine._hasBloomLevel(sourceHolomem, '2nd');
      const hasShooter = (host.tags || []).includes('シューター');
      return (isOver1st && hasShooter) ? 10 : 0;
    },
  },
};
