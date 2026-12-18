/**
 * 桃鈴ねね (hBP07-007) 推しホロメン・黄
 * 推しスキル「スーパーねぽらぼエナジー」[-2][T1]: アーカイブのエールを自#5期生2nd全員に1枚ずつ送る
 * SP推しスキル「ねねちの大・暴・走！」[-1][G1]: デッキからDebut〈桃鈴ねね〉1〜4枚をステージへ
 */
const TARGET_5TH_2ND = { level: '2nd', tag: '5期生' };
const DEBUT_NENE = { kind: 'holomen', level: 'Debut', name: '桃鈴ねね' };

export default {
  number: 'hBP07-007',
  oshiSkill: {
    name: 'スーパーねぽらぼエナジー',
    ai: { value: 65, cheerGain: 2 },
    *run(ctx) {
      const targets = ctx.findHolomems('self', TARGET_5TH_2ND);
      if (targets.length === 0) return;
      yield* ctx.sendCheerFromArchive({
        target: TARGET_5TH_2ND,
        count: targets.length,
        eachTarget: true,
        title: '送るエールを選択（アーカイブから）',
      });
    },
  },
  spOshiSkill: {
    name: 'ねねちの大・暴・走！',
    ai: { value: 80 },
    *run(ctx) {
      yield* ctx.searchDeckToStage({
        match: DEBUT_NENE, min: 1, max: 4,
        title: 'デッキから Debut〈桃鈴ねね〉をステージに出す（1～4枚）',
      });
    },
  },
};
