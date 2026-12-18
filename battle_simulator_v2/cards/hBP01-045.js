/** AZKi (hBP01-045) 緑・Debut */
export default {
  number: 'hBP01-045',
  specialBloom(h, handCard, engine, ownerIdx) {
    if (engine.state.players[ownerIdx].life.length > 3) return false;
    if (handCard.kind !== 'holomen' || !engine._hasBloomLevel(handCard, '2nd')) return false;
    if (!engine._nameIs(handCard, h.stack[0].name)) return false;
    if (handCard.hp <= h.damage) return false;
    if (h.faceDown) return false;
    if (h.placedTurn === engine.state.turn) return false;
    if (h.bloomedTurn === engine.state.turn) return false;
    return true;
  },
};
