/** エリザベス・ローズ・ブラッドフレイム (hSD13-001) 推しホロメン・赤 */
const isBuzzOr2ndRed = (eng, h) => eng._hasColor(h, '赤') && (!!h.stack[0]?.buzz || eng._hasBloomLevel(h, '2nd'));

export default {
  number: 'hSD13-001',
  ai: { roleTags: ['wall', 'ramp'] },
  onDamageOshiSkill: {
    cost: 3,
    title: '推しスキル「秩序の先駆者」: このアーツダメージを[Buzzか2nd]の赤ホロメン1人にかわりに受けさせますか？',
    canUse: (eng, defIdx) => eng._stageHolomems(eng.state.players[defIdx]).some((h) => isBuzzOr2ndRed(eng, h)),
    *redirect(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => isBuzzOr2ndRed(ctx.engine, e.holomem),
        title: 'かわりにダメージを受ける[Buzzか2nd]の赤ホロメンを選択',
      });
      return entry ? entry.holomem : null;
    },
  },
  spOshiSkill: {
    name: 'JUST LIKE THAT',
    aiSkip(eng, idx) {
      const p = eng.state.players[idx];
      return !p.archive.some((c) => c.kind === 'holomen' && (c.tags || []).includes('Justice')) || eng._stageCount(p) >= 6;
    },
    ai: {
      value({ engine, player }) {
        const hasJustice = player.archive.some((c) => c.kind === 'holomen' && (c.tags || []).includes('Justice'));
        if (!hasJustice || engine._stageCount(player) >= 6) return -10;
        const cheers = player.archive.filter((c) => c.kind === 'cheer').length;
        return 24 + Math.min(5, cheers) * 8;
      },
    },
    *run(ctx) {
      const [target] = yield* ctx.recoverArchiveToStage({
        match: { kind: 'holomen', tag: 'Justice' },
        count: 1, triggerEnter: true,
        title: 'ステージに出す#Justiceホロメンを選択',
      });
      if (!target) return;
      yield* ctx.sendCheerFromArchive({ target: { only: target }, min: 1, max: 5, singleTarget: true });
    },
  },
};
