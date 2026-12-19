/**
 * 音乃瀬奏 (hBP08-078) 黄・Debut・HP100
 * コラボエフェクト「楽しい月曜日だよー！！！！！！！！」: 自#歌 2ndホロメン1人アーツ+20
 */
export default {
  number: 'hBP08-078',
  ai: { collabValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => engine._hasBloomLevel(h, '2nd') && (h.stack[0].tags || []).includes('歌')) ? 35 : 0) },
  collabEffect: {
    name: '楽しい月曜日だよー！！！！！！！！',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { level: '2nd', tag: '歌' },
        select: 'choose', kind: 'artsPlus', amount: 20,
        title: 'アーツ+20する自分の#歌を持つ2ndホロメンを選択',
      });
    },
  },
};
