/** 森カリオペ (hBP02-007) 推しホロメン・紫 */
const CALLI_NAME = '森カリオペ';

export default {
  number: 'hBP02-007',
  ai: { roleTags: ['recycle', 'finisher'], synergyWith: { names: [CALLI_NAME], tags: ['EN'] } },
  oshiSkill: {
    name: 'サンプリング',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return p.hand.length < 2 || !p.archive.some((c) => c.kind === 'holomen' && (c.tags || []).includes('EN'));
    },
    *run(ctx) {
      const paid = yield* ctx.payCost({
        type: 'hand',
        count: 2,
        ability: false,
        title: 'アーカイブする手札を選択（2枚）',
      });
      if (!paid.paid) {
        ctx.log('手札2枚をアーカイブできないため、何もせず効果の解決を終えた（Q237）');
        return;
      }
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', tag: 'EN' },
        count: 2,
        title: '手札に戻す#ENホロメンを選択（2枚）',
      });
    },
  },
  spOshiSkill: {
    name: '死神ラップ',
    canUse(engine, ownerIdx) {
      const c = engine.state.players[ownerIdx].center;
      return !!c && engine._nameIs(c.stack[0], CALLI_NAME);
    },
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      if (engine.state.firstPlayer === idx && p.turnCount === 1) return true;
      return ![p.center, p.collab].some((h) => h && !h.rested && engine._nameIs(h.stack[0], CALLI_NAME) && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
    },
    ai: {
      value({ engine, idx, player }) {
        if (engine.state.firstPlayer === idx && player.turnCount === 1) return -10;
        const ready = [player.center, player.collab].some((h) => h && !h.rested && engine._nameIs(h.stack[0], CALLI_NAME)
          && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
        return ready ? 56 : -10;
      },
    },
    *run(ctx) {
      const cands = ctx.holomems('self', { name: CALLI_NAME });
      if (cands.length === 0) return;
      const entry = cands.length === 1
        ? cands[0]
        : yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.nameIs(e.top, CALLI_NAME),
          title: 'アーツをもう1回使う〈森カリオペ〉を選択',
        });
      if (!entry) return;
      const sel = entry.holomem;
      ctx.addTurnModifier({
        kind: 'reArts',
        ownerIdx: ctx.playerIdx,
        used: false,
        match: (hm) => hm === sel,
        description: `${sel.stack[0].name}はアーツを使った後もう1回同じアーツを使う`,
      });
    },
  },
};
