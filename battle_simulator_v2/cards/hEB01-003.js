/**
 * 博衣こより (hEB01-003) 推しホロメン・黄 ライフ5
 *
 * 推しステージスキル「助手くん限定の『こよ色観測』」:
 *   自分のステージの〈こよりの助手くん〉1枚につき、
 *   自分の推しスキルと自分の黄の〈博衣こより〉の能力で、デッキの上から公開する枚数+1。
 * 推しスキル「解析完了！ 二人だけの独占海域」[ホロパワー:-2][ターンに1回]:
 *   自分のデッキの上から、自分のステージのエールと同じ枚数を公開する。
 *   その中にホロメンが3枚以上あるなら、このターンの間、自分のステージの〈博衣こより〉全員のアーツ+30。
 *   そして公開したDebut以外のホロメンすべてを手札に加え、残ったカードをアーカイブする。
 */
export default {
  number: 'hEB01-003',
  oshiStageSkill: {
    name: '助手くん限定の『こよ色観測』',
    revealCountBonus(ctx, info) {
      const srcCard = info?.sourceCard;
      const srcH = info?.sourceHolomem;
      const isOshiSkill = srcCard === ctx.player.oshi || srcCard?.kind === 'oshi';
      const isYellowKoyori = srcH
        ? (ctx.nameIs(srcH.stack[0], '博衣こより') && ctx.engine._hasColor(srcH, '黄'))
        : (srcCard?.kind === 'holomen' && ctx.nameIs(srcCard, '博衣こより') && ctx.engine._hasColorCard(srcCard, '黄'));
      if (!isOshiSkill && !isYellowKoyori) return 0;
      return ctx.holomems('self').reduce(
        (sum, e) => sum + (e.holomem.attachments || []).filter((a) => ctx.nameIs(a, 'こよりの助手くん')).length,
        0,
      );
    },
  },
  oshiSkill: {
    name: '解析完了！ 二人だけの独占海域',
    canUse: () => true,
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return p.deck.length === 0;
    },
    *run(ctx) {
      const totalCheers = ctx.holomems('self').reduce(
        (sum, e) => sum + (ctx.engine._cheerCountValue ? ctx.engine._cheerCountValue(e.holomem, ctx.playerIdx) : e.holomem.cheers.length),
        0,
      );
      const { revealed } = yield* ctx.revealTopDeckAndProcess({
        count: totalCheers,
        useRevealBonus: true,
        match: { kind: 'holomen', not: { level: 'Debut' } },
        dest: 'hand',
        rest: 'archive',
      });
      if (revealed.filter((c) => c.kind === 'holomen').length >= 3) {
        yield* ctx.buffHolomems({
          target: { name: '博衣こより' },
          select: 'all',
          kind: 'artsPlus',
          amount: 30,
          description: '解析完了！: 〈博衣こより〉全員のアーツ+30（このターン）',
        });
      }
    },
  },
  ai: {
    roleTags: ['draw', 'comboPiece'],
    synergyWith: { names: ['博衣こより', 'こよりの助手くん'], tags: ['こよラボ'] },
  },
};
