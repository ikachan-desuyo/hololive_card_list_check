/** 戌神ころね (hBP03-065) 黄・1st */
export default {
  number: 'hBP03-065',
  ai: { roleTags: ['ramp', 'wall'], synergyWith: { names: ['戌神ころね'], tags: ['ゲーマーズ'] } },
  auraDamageImmune(src, target, zone, engine) {
    if (engine._zoneOf(src) !== 'collab') return false;
    if (zone !== 'center' || !engine._nameIs(target.stack[0], '戌神ころね')) return false;
    const s = engine.state;
    if (s.step !== 'main') return false;
    const owner = s.players.findIndex((p) => engine._stageHolomems(p).includes(target));
    return owner >= 0 && s.turnPlayer !== owner;
  },
  arts: {
    'ほらよ～': {
      *run(ctx) {
        if (ctx.player.cheerDeck.length === 0) return;
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.hasTag(e.top, 'ゲーマーズ'),
          title: 'エールデッキの上から1枚を送る #ゲーマーズ ホロメンを選択',
        });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      },
    },
  },
};
