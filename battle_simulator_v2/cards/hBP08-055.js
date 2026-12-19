/**
 * フワワ・アビスガード (hBP08-055) 青・Debut・HP110
 * コラボエフェクト「FUWAMOCOとなら大丈夫」: アーカイブのエール1枚を自#Adventへ送る
 * アーツ「あなたのふわふわなフワワ」(20): 赤エール付きなら1ドロー (実効色 cheerCountOfColor 対応)
 */
export default {
  number: 'hBP08-055',
  ai: { collabValue: ({ engine, player }) => (player.archive.some((c) => c.kind === 'cheer') && engine._stageHolomems(player).some((h) => (h.stack[0].tags || []).includes('Advent')) ? 55 : 0), cheerGain: 1 },
  collabEffect: {
    name: 'FUWAMOCOとなら大丈夫',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        target: { tag: 'Advent' }, count: 1,
        title: 'アーカイブから#Adventホロメンに送るエールを選択',
      });
    },
  },
  arts: {
    'あなたのふわふわなフワワ': {
      *run(ctx) {
        if (ctx.sourceHolomem && ctx.cheerCountOfColor(ctx.sourceHolomem, '赤') > 0) {
          ctx.draw(1);
        }
      },
    },
  },
};
