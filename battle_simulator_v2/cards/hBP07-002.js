/**
 * ベスティア・ゼータ (hBP07-002) 推しホロメン・白
 * 推しスキル「Good Luck, holoh3ro!」[-3][T1]: 自1人アーツ+50（#ID3期生 Buzzなら+80）
 * SP推しスキル「不可能なんてないんだから！」[-2][G1]: アーカイブの[マスコット/ファン]を好きな枚数#ID3期生1人に付け、3枚+ならアーツ+100 (Q581)
 */
const PART_MATCH = { supportType: ['マスコット', 'ファン'] };

export default {
  number: 'hBP07-002',
  oshiSkill: {
    name: 'Good Luck, holoh3ro!',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      if (engine.state.firstPlayer === idx && p.turnCount === 1) return true;
      return ![p.center, p.collab].some((h) => h && !h.rested && (h.stack[0].arts || []).some((a) => engine._canPayCheers(h.cheers, a.cost)));
    },
    ai: { value: 55 },
    *run(ctx) {
      const target = yield ctx.chooseHolomem({ side: 'self', title: 'アーツを上げるホロメンを選ぶ' });
      if (!target) return;
      const amount = target.top.buzz && ctx.hasTag(target.top, 'ID3期生') ? 80 : 50;
      yield* ctx.buffHolomems({
        target: { only: target.holomem },
        kind: 'artsPlus',
        amount,
        description: `このターン、${target.top.name} のアーツ+${amount}`,
      });
    },
  },
  spOshiSkill: {
    name: '不可能なんてないんだから！',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      const hasTarget = engine._stageHolomems(p).some((h) => (h.stack[0].tags || []).includes('ID3期生'));
      const hasParts = p.archive.some((c) => c.supportType === 'マスコット' || c.supportType === 'ファン');
      return !hasTarget || !hasParts;
    },
    ai: {
      value({ player }) {
        const n = player.archive.filter((c) => c.supportType === 'マスコット' || c.supportType === 'ファン').length;
        return n >= 3 ? 95 : n >= 1 ? 45 : -20;
      },
    },
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.hasTag(e.top, 'ID3期生'),
        title: 'マスコット/ファンを付ける #ID3期生 のホロメンを選ぶ',
      });
      if (!target) return;
      const attached = yield* ctx.recoverArchiveToAttach({
        match: PART_MATCH,
        target: { only: target.holomem },
        min: 0,
        max: ctx.player.archive.length,
        optional: true,
        triggerAttach: false,
        title: `${target.top.name} に付けるマスコット/ファンを選ぶ（任意・複数可）`,
      });
      if (attached.length >= 3) {
        yield* ctx.buffHolomems({
          target: { only: target.holomem },
          kind: 'artsPlus',
          amount: 100,
          description: `このターン、${target.top.name} のアーツ+100`,
        });
      }
    },
  },
};
