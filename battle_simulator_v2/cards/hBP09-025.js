/**
 * 白銀ノエル (hBP09-025) ホロメン・緑・Debut (HP: 130)
 * ギフト「カジュアルノエル」:
 *   自分の推しホロメンが推しステージスキルを持つなら、このホロメンのHP+20。
 */
export default {
  number: 'hBP09-025',

  auraHpPlus(src, target, engine) {
    if (src !== target) return 0;
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return 0;
    const p = engine.state.players[ownerIdx];
    const hasStageSkill = !!engine._oshiStage(ownerIdx) || !!p.oshi?.oshiStageText;
    return hasStageSkill ? 20 : 0;
  },

  ai: {
    roleTags: ['wall'],
    synergyWith: { names: ['白銀ノエル', '牛丼'], tags: ['3期生'] },
  },
};
