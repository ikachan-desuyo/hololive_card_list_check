/** アキ・ローゼンタール Debut（hBP10-033） */
export default {
  number: 'hBP10-033',
  // ギフト: 恐竜愛 ([コラボポジション限定] 相手ターンにダウン時、センターに#恐竜ツールが付いていればライフ-1)
  downLifeDelta(holomem, eng, ownerIdx) {
    if (eng.state.turnPlayer === ownerIdx) return 0;
    if (eng._zoneOf(holomem) !== 'collab') return 0;
    const center = eng.state.players[ownerIdx].center;
    const hasDinoTool = !!center?.attachments?.some(
      (a) => a.supportType === 'ツール' && (a.tags || []).includes('恐竜'),
    );
    return hasDinoTool ? -1 : 0;
  },
  ai: { roleTags: ['wall'], synergyWith: { names: ['アキ・ローゼンタール'], tags: ['恐竜'] } },
};
