/**
 * 宝鐘マリン (hEB01-017) 2nd・青・#サマー
 * ブルームエフェクト「キミにも一口、あげるゾ♡」:
 *   自分のアーカイブのエール1枚をこのホロメンに送る。
 * アーツ「ねぇ、口元のチョコ……とって？♡」100+:
 *   自分の推しホロメンが〈宝鐘マリン〉なら、このホロメンに重なっているホロメンすべてをアーカイブできる：
 *   1枚以上アーカイブしたなら、このアーツ+100。
 *   5枚以上アーカイブしたなら、さらに、相手のDebut以外のバックホロメン1人に特殊ダメージ100を与える。
 */
export default {
  number: 'hEB01-017',
  bloomEffect: {
    name: 'キミにも一口、あげるゾ♡',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer' },
        target: { self: true },
        count: 1,
        optional: false,
      });
    },
  },
  arts: {
    'ねぇ、口元のチョコ……とって？♡': {
      *run(ctx) {
        if (!ctx.player.oshi || !ctx.nameIs(ctx.player.oshi, '宝鐘マリン')) return;
        const h = ctx.sourceHolomem;
        if (!h || h.stack.length <= 1) return;
        const ok = yield ctx.confirm(
          `このホロメンに重なっているホロメンすべて（${h.stack.length - 1}枚）をアーカイブしますか？`,
          '発動する',
          '発動しない',
        );
        if (!ok) return;
        const lowers = h.stack.splice(1);
        ctx.player.archive.push(...lowers);
        ctx.log(`${h.stack[0].name}: 重なっているホロメン${lowers.length}枚をアーカイブ`);
        if (lowers.length >= 1) {
          ctx.addArtBonus(100, 'ねぇ、口元のチョコ……とって？♡');
        }
        if (lowers.length >= 5) {
          yield* ctx.dealSpecialDamageTo({
            side: 'opp',
            target: { zone: 'back', not: { level: 'Debut' } },
            count: 1,
            amount: 100,
          });
        }
      },
    },
  },
  ai: {
    bloomValue: ({ player }) => (player.archive.some((c) => c.kind === 'cheer') ? 18 : 0),
    roleTags: ['ramp', 'finisher', 'removal'],
    synergyWith: { names: ['宝鐘マリン'] },
  },
};
