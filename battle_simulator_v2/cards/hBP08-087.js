/**
 * 不知火フレア (hBP08-087) 黄・2nd
 * コラボエフェクト「ドリーミングエール」: アーカイブのエール1〜2枚を自センター[〈不知火フレア〉か#EN]へ送れる
 */
export default {
  number: 'hBP08-087',
  ai: { collabValue: ({ engine, player }) => (player.center && (engine._nameIs(player.center.stack[0], '不知火フレア') || (player.center.stack[0].tags || []).includes('EN')) && player.archive.some((c) => c.kind === 'cheer') ? 55 : 0), cheerGain: 2 },
  collabEffect: {
    name: 'ドリーミングエール',
    *run(ctx) {
      const center = ctx.player.center;
      if (!center) return;
      const top = center.stack[0];
      if (!ctx.nameIs(top, '不知火フレア') && !ctx.hasTag(top, '#EN')) return;
      yield* ctx.sendCheerFromArchive({
        target: { only: center }, min: 1, max: 2, singleTarget: true, optional: true,
        title: 'センターホロメンに送るエールをアーカイブから選択（1～2枚・任意）',
      });
    },
  },
};
