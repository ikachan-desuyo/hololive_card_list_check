/** 鷹嶺ルイ 2nd（hBP10-066） */
export default {
  number: 'hBP10-066',
  // ギフト: 交渉成立 (推し〈鷹嶺ルイ〉＆前相手ターン自ダウン時、Debutから直接Bloom可)
  specialBloom(h, handCard, eng, ownerIdx) {
    if (handCard.number !== 'hBP10-066') return false;
    const p = eng.state.players[ownerIdx];
    return eng._nameIs(p.oshi, '鷹嶺ルイ')
      && (p.downedCardsLastOppTurn || []).length > 0
      && eng._hasBloomLevel(h, 'Debut');
  },
  arts: {
    'ﾊｯﾊｰ↑': {
      dmgBonus: (ctx) => (
        ctx.inSourceZone('center') && ctx.sourceHolomem?.bloomedTurn === ctx.state.turn ? 70 : 0
      ),
    },
  },
  ai: { roleTags: ['comboPiece', 'finisher'], synergyWith: { names: ['鷹嶺ルイ'] } },
};
