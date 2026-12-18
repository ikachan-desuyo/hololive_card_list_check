/** アキ・ローゼンタール 1st（hBP10-036） */
export default {
  number: 'hBP10-036',
  // ギフト: 熟練のサバイバル術 ([コラボポジション限定] センターに#恐竜ツールがあれば相手アーツはセンターのみ)
  oppArtsTargetRestrict(src, eng, defender) {
    if (eng._zoneOf(src) !== 'collab') return null;
    const hasDinoTool = !!defender.center?.attachments?.some(
      (a) => a.supportType === 'ツール' && (a.tags || []).includes('恐竜'),
    );
    return hasDinoTool ? ['center'] : null;
  },
  ai: { roleTags: ['wall'], synergyWith: { names: ['アキ・ローゼンタール'], tags: ['恐竜'] } },
};
