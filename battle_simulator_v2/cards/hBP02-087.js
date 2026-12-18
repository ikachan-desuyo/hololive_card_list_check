/** 紫咲シオンの魔法のステッキ (hBP02-087) サポート・ツール（#魔法） */
export default {
  number: 'hBP02-087',
  ai: { synergyWith: { names: ['紫咲シオン'] } },
  attached: {
    artsPlus() { return 10; },
  },
  oshiSkillCapBonus(holomem, engine, ownerIdx) {
    if (!engine._nameIs(holomem.stack[0], '紫咲シオン')) return 0;
    if (!engine._hasBloomLevel(holomem, '1st') && !engine._hasBloomLevel(holomem, '2nd')) return 0;
    if (engine._zoneOf(holomem) !== 'center') return 0;
    return engine.state.players[ownerIdx]?.oshi?.number === 'hBP02-005' ? 1 : 0;
  },
};
