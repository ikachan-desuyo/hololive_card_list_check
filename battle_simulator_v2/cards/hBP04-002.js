/** 儒烏風亭らでん (hBP04-002) 推しホロメン */
const KINOKO_EVENT = { supportType: 'イベント', tag: 'きのこ' };

export default {
  number: 'hBP04-002',
  ai: { roleTags: ['ramp', 'recycle', 'draw'], synergyWith: { tags: ['ReGLOSS', 'きのこ'] } },
  oshiSkill: {
    name: 'ReGLOSSの風流人',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !p.archive.some((c) => c.kind === 'cheer')
        || !engine._stageHolomems(p).some((h) => (h.stack[0].tags || []).includes('ReGLOSS'));
    },
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { tag: 'ReGLOSS' },
        count: 1,
        title: '#ReGLOSSホロメンに送るエールをアーカイブから選択',
      });
    },
  },
  spOshiSkill: {
    name: '余った時間でぐるぐる',
    aiSkip: (engine, ownerIdx) => !engine.state.players[ownerIdx].archive
      .some((c) => c.kind === 'support' && c.supportType === 'イベント' && (c.tags || []).includes('きのこ')),
    ai: {
      value({ player }) {
        const cnt = player.archive.filter((c) => c.kind === 'support' && c.supportType === 'イベント' && (c.tags || []).includes('きのこ')).length;
        return cnt > 0 ? Math.min(4, cnt) * 12 : -10;
      },
    },
    *run(ctx) {
      const recovered = yield* ctx.recoverArchiveToHand({
        match: KINOKO_EVENT,
        min: 1,
        max: 4,
        title: '手札に戻す#きのこイベントをアーカイブから選択（1～4枚）',
      });
      const drawCount = Math.floor(recovered.length / 2);
      if (drawCount > 0) ctx.draw(drawCount);
    },
  },
};
