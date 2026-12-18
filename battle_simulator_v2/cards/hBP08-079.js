/**
 * 音乃瀬奏 (hBP08-079) 黄・1st・HP170
 * ギフト「黎明の歌姫」: 自ステージに#ReGLOSS 2ndがいるならHP+50
 * アーツ「清廉なる歌声」(10): アーカイブのエール1枚を自#ReGLOSSセンターに送れる
 */
export default {
  number: 'hBP08-079',
  auraHpPlus(src, target, engine) {
    if (src !== target) return 0;
    const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(src));
    if (!owner) return 0;
    return engine._stageHolomems(owner).some(
      (h) => engine._hasBloomLevel(h, '2nd') && (h.stack[0].tags || []).includes('ReGLOSS'),
    ) ? 50 : 0;
  },
  arts: {
    '清廉なる歌声': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({
          target: { zone: 'center', tag: 'ReGLOSS' }, count: 1, optional: true,
          title: 'アーカイブから#ReGLOSSセンターに送るエールを選択',
        });
      },
    },
  },
};
