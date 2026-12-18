/**
 * FUWAMOCO (hBP08-003) 推しホロメン・赤・ライフ5
 * 推しステージスキル「準備は出来てるよね！」: 自〈フワワ/モココ〉の赤エールを青としても扱う
 * 推しスキル「みんなの笑顔はモココが守る！」[-2][T1]: 赤エールあり→アーカイブ#Adventホロメン1枚手札／青エールあり→アーカイブエール1枚を自#Adventへ
 */
export default {
  number: 'hBP08-003',
  oshiStageSkill: {
    name: '準備は出来てるよね！',
    cheerColorAlias(holomem, cheer, engine) {
      const top = holomem.stack[0];
      const ok = engine._nameIs(top, 'フワワ・アビスガード') || engine._nameIs(top, 'モココ・アビスガード');
      return ok && cheer.color === '赤' ? ['青'] : [];
    },
  },
  oshiSkill: {
    name: 'みんなの笑顔はモココが守る！',
    ai: { value: 65, cheerGain: 1 },
    // 12.1.5.4: 対象不在でも使用可（Q1/Q204/Q755）。tests/test.js L703 の直接呼出互換のため常に true。
    canUse: () => true,
    aiSkip(engine, idx) {
      const ctx = engine._effectContext(idx);
      const colors = ctx.ownStageCheerColors();
      const redOk = colors.includes('赤') && ctx.hasCards('archive', { kind: 'holomen', tag: 'Advent' });
      const blueOk = colors.includes('青')
        && ctx.hasCards('archive', { kind: 'cheer' })
        && ctx.findHolomems('self', { tag: 'Advent' }).length > 0;
      return !(redOk || blueOk);
    },
    *run(ctx) {
      const colors = ctx.ownStageCheerColors();
      if (colors.includes('赤')) {
        yield* ctx.recoverArchiveToHand({
          match: { kind: 'holomen', tag: 'Advent' }, count: 1,
          title: 'アーカイブから手札に戻す#Adventホロメンを選択',
        });
      }
      if (colors.includes('青')) {
        yield* ctx.sendCheerFromArchive({
          target: { tag: 'Advent' }, count: 1,
          title: 'アーカイブから送るエールを選択',
        });
      }
    },
  },
};
