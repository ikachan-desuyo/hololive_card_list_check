/** 大空スバル (hBP04-072) 黄・2nd */
export default {
  number: 'hBP04-072',
  ai: { roleTags: ['ramp', 'finisher'] },
  bloomEffect: {
    name: 'サンライトステージ',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer', color: '黄' },
        count: 1,
        optional: true,
        title: '送る黄エールを選択（アーカイブ・任意）',
      });
    },
  },
  arts: {
    '太陽少女': {
      dmgBonus(ctx) {
        let n = 0;
        for (const e of [...ctx.holomems('self'), ...ctx.holomems('opp')]) n += e.holomem.cheers.length;
        return Math.min(n, 8) * 10;
      },
    },
  },
};
