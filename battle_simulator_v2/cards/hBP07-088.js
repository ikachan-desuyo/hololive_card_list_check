/**
 * 虎金妃笑虎 (hBP07-088) 黄・1st・HP160
 * ギフト「虎の威」: 自バック#FLOW#GLOW 1st全員は相手からの特殊ダメージを受けない (Layer 2 damageImmune)
 * アーツ「みんなが居るから幸せだ！」(50+): 今ターン自エールアーカイブ済みなら+30
 */
export default {
  number: 'hBP07-088',
  auraDamageImmune(src, target, zone, engine, kind, attacker) {
    if (kind !== 'special' || zone !== 'back') return false;
    const srcOwner = engine.effects._ownerOf(src);
    const tgtOwner = engine.effects._ownerOf(target);
    if (srcOwner < 0 || srcOwner !== tgtOwner) return false;
    if (!engine._hasBloomLevel(target, '1st')) return false;
    const tags = target.stack[0]?.tags || [];
    if (!tags.includes('FLOW') || !tags.includes('GLOW')) return false;
    if (attacker && engine.effects._ownerOf(attacker) === tgtOwner) return false;
    return true;
  },
  arts: {
    'みんなが居るから幸せだ！': {
      dmgBonus: (ctx) => (ctx.player.cheerArchivedThisTurn ? 30 : 0),
    },
  },
};
