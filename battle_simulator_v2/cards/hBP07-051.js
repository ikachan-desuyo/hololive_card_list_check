/**
 * オーロ・クロニー (hBP07-051) 青・Debut・HP130
 * コラボエフェクト「TAKE YOUR TIME」: 自ステージのエール1枚を自身以外の#Promiseへ付け替え可
 */
export default {
  number: 'hBP07-051',
  ai: { collabValue: () => 40 },
  collabEffect: {
    name: 'TAKE YOUR TIME',
    *run(ctx) {
      const self = ctx.sourceHolomem;
      const promiseDest = (fromH) => ctx.findHolomems('self', {
        tag: 'Promise',
        excludeSelf: true,
      }).filter((e) => e.holomem !== fromH);
      const sources = ctx.holomems('self', (e) => e.holomem.cheers.length > 0 && promiseDest(e.holomem).length > 0);
      if (sources.length === 0) return;
      if (!(yield ctx.confirm('自分のステージのエール1枚を、このホロメン以外の#Promiseに付け替えますか？'))) return;
      const fromEntry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => e.holomem.cheers.length > 0 && promiseDest(e.holomem).length > 0,
        title: '付け替え元のホロメンを選択',
      });
      if (!fromEntry) return;
      const cheer = fromEntry.holomem.cheers.length === 1
        ? fromEntry.holomem.cheers[0]
        : yield ctx.chooseCard({ cards: fromEntry.holomem.cheers, title: '付け替えるエールを選択' });
      if (!cheer) return;
      const toEntry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => e.holomem !== self && e.holomem !== fromEntry.holomem && ctx.hasTag(e.top, 'Promise'),
        title: '付け替え先の#Promiseを選択',
      });
      if (!toEntry) return;
      ctx.moveCheer(cheer, fromEntry.holomem, toEntry.holomem);
    },
  },
};
