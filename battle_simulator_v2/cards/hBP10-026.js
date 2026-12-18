/** アユンダ・リス 2nd（hBP10-026） */
export default {
  number: 'hBP10-026',
  // ギフト: The Rise of the NUT Warrior (エールデッキ0枚ならアーツダメージ軽減不可)
  noReduce(holomem, eng, kind) {
    if (kind !== 'arts') return false;
    const ownerIdx = eng.state.players.findIndex((p) => eng._stageHolomems(p).includes(holomem));
    return ownerIdx >= 0 && eng.state.players[ownerIdx].cheerDeck.length === 0;
  },
  arts: {
    'エールの導き': {
      *run(ctx) {
        if (!ctx.inSourceZone('center')) return;
        yield* ctx.payCost({ type: 'selfCheer', all: true, ability: true });
        ctx.draw(2);
        ctx.millToHoloPower(2);
        yield* ctx.sendCheerFromArchive({
          target: { tag: 'ID1期生' },
          count: 2,
          singleTarget: true,
          optional: false,
        });
      },
    },
  },
  ai: { roleTags: ['finisher', 'draw', 'ramp'], synergyWith: { names: ['アユンダ・リス'], tags: ['ID1期生'] } },
};
