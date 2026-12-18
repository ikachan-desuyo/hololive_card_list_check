/**
 * 風真いろは (hBP08-029) 緑・Debut・HP?
 * ギフト「Secret Love -Iroha-」: [コラボ限定][T1]相手ターンに自#秘密結社holoXセンターがアーツ被弾時、デッキ上1枚をホロパワーへ
 * 注: エンジン _dispatchDamageReceivedForced は被弾個体＋装着のみ対象で傍観非対応のため、
 *     onDamageReceivedReact 経路 + ai.confirmValue=100 で運用し、LIFO pushHoloPower / KnowledgeTracker は millToHoloPower 経由に統一。
 */
const ONCE_KEY = 'hBP08-029_SecretLoveIroha';

export default {
  number: 'hBP08-029',
  ai: { confirmValue: 100 },
  onDamageReceivedReact: {
    title: '「Secret Love -Iroha-」: デッキの上から1枚をホロパワーにする？',
    yesLabel: 'ホロパワーにする',
    canUse(engine, info) {
      if (info.kind !== 'arts' || info.dmg <= 0 || engine.state.turnPlayer === info.defIdx) return false;
      if (engine._zoneOf(info.reactor) !== 'collab') return false;
      const defender = engine.state.players[info.defIdx];
      if (defender.center !== info.target) return false;
      if (!(info.target.stack[0].tags || []).includes('秘密結社holoX')) return false;
      if (defender.deck.length === 0) return false;
      return !engine.state.modifiers.some(
        (m) => m.kind === 'oncePerTurnUsed' && m.key === ONCE_KEY && m.ownerIdx === info.defIdx);
    },
    apply(engine, info) {
      engine.state.modifiers.push({
        duration: 'turn', kind: 'oncePerTurnUsed', key: ONCE_KEY, ownerIdx: info.defIdx,
      });
      engine._effectContext(info.defIdx).millToHoloPower(1);
      return info.dmg;
    },
  },
};
