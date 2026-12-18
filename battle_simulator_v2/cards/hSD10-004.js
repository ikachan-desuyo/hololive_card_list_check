/** 輪堂千速 (hSD10-004) 緑・1st・HP150 */
export default {
  number: 'hSD10-004',
  specialBloom(h, handCard, engine, ownerIdx) {
    const s = engine.state;
    const me = s.players[ownerIdx];
    const opp = s.players[1 - ownerIdx];
    if (!engine._nameIs(me.oshi, '輪堂千速')) return false;
    const oppHas1st = engine._stageHolomems(opp).some((oh) => !oh.faceDown && engine._hasBloomLevel(oh, '1st'));
    if (!oppHas1st) return false;
    if (me.turnCount <= 1) return false;
    if (h.bloomedTurn !== s.turn) return false;
    if (h.stack[0].number !== 'hSD10-004') return false;
    if (handCard.kind !== 'holomen' || !engine._hasBloomLevel(handCard, '2nd')) return false;
    if (h.faceDown || h.stack[0].cannotBloom) return false;
    if (!engine._nameIs(handCard, h.stack[0].name)) return false;
    return handCard.hp > h.damage;
  },
  arts: {
    'パワフルな運転手だよ！': {
      *run(ctx) {
        if (ctx.findHolomems('self', { allTags: ['FLOW', 'GLOW'] }).length < 3) return;
        if (ctx.player.cheerDeck.length === 0 || ctx.findHolomems('self', { zone: 'back' }).length === 0) return;
        const ok = yield ctx.confirm('エールデッキの上から1枚をバックホロメンに送りますか？');
        if (!ok) return;
        const target = yield ctx.chooseHolomem({ side: 'self', filter: { zone: 'back' }, title: 'エールを送るバックホロメンを選択' });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
  },
};
