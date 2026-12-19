/** 戌神ころね (hBP03-006) 推しホロメン・黄 */
const restingKorone = (h, engine) => h && h.rested === true && engine._nameIs(h.stack[0], '戌神ころね');

export default {
  number: 'hBP03-006',
  ai: { roleTags: ['recycle'], synergyWith: { names: ['戌神ころね'] } },
  oshiSkill: {
    aiSkip(engine, ownerIdx) {
      return !engine._stageHolomems(engine.state.players[ownerIdx]).some((h) => restingKorone(h, engine));
    },
    ai: {
      value: ({ player }) => (!player.usedSpOshiSkillThisGame && player.holoPower.length < 5 ? -10 : 22),
    },
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => restingKorone(e.holomem, ctx.engine),
        title: 'アクティブにする、お休み中の〈戌神ころね〉を選択',
      });
      if (!entry) return;
      ctx.setActive(entry.holomem);
      ctx.addTurnModifier({
        kind: 'activatedByOshiSkill',
        skillName: '無限の体力',
        ownerIdx: ctx.playerIdx,
        match: (h) => h === entry.holomem,
        description: `${entry.top.name}は「無限の体力」でアクティブになった`,
      });
    },
  },
  onDownOshiSkill: {
    sp: true,
    cost: 3,
    title: 'SP推しスキル「ウォウウォウウォウウォウ」: エール1枚を付け替え、重なっているホロメン1枚を手札に戻しますか？',
    canUse(engine, ownerIdx, downedHolomem) {
      const p = engine.state.players[ownerIdx];
      return !p.usedSpOshiSkillThisGame
        && p.holoPower.length >= 3
        && engine._hasColor(downedHolomem, '黄');
    },
    *run(ctx) {
      const downed = ctx.downedHolomem;
      if (!downed) return;
      const others = ctx.holomems('self', (e) => e.holomem !== downed);
      if (downed.cheers.length > 0 && others.length > 0) {
        const cheer = downed.cheers.length === 1
          ? downed.cheers[0]
          : yield ctx.chooseCard({ cards: [...downed.cheers], title: '付け替えるエール1枚を選択' });
        if (cheer) {
          const entry = yield ctx.chooseHolomem({
            side: 'self',
            filter: (e) => e.holomem !== downed,
            title: `${cheer.name} を付け替える自分のホロメンを選択`,
            intent: 'cheerTarget',
          });
          if (entry) ctx.moveCheer(cheer, downed, entry.holomem);
        }
      }
      if (downed.stack.length > 0) {
        const card = downed.stack.length === 1
          ? downed.stack[0]
          : yield ctx.chooseCard({ cards: [...downed.stack], title: '手札に戻すホロメンを選択（重なっているカード）' });
        if (card) {
          const idx = downed.stack.indexOf(card);
          if (idx !== -1) downed.stack.splice(idx, 1);
          ctx.addToHand(card);
        }
      }
    },
  },
};
