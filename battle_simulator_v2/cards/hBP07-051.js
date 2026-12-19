/**
 * オーロ・クロニー (hBP07-051) 青・Debut・HP130
 * コラボエフェクト「TAKE YOUR TIME」: 自ステージのエール1枚を自身以外の#Promiseへ付け替え可
 */
export default {
  number: 'hBP07-051',
  ai: {
    collabValue: ({ engine, player, holomem }) => {
      const stage = engine._stageHolomems(player);
      const hasMove = stage.some((src) => src.cheers.length > 0 && stage.some((dst) => dst !== holomem && dst !== src && (dst.stack[0].tags || []).includes('Promise')));
      if (!hasMove) return 0;
      // 剥がして得する元（お休み/バック/余剰エール）がいる場合のみ高評価
      const hasGoodSource = stage.some((src) => {
        if (src.cheers.length === 0) return false;
        const zone = engine._zoneOf(src);
        const allArts = [...(src.stack[0].arts || []), ...engine._higherFormArts(src.stack[0])];
        const cap = Math.max(0, ...allArts.map((a) => (a.cost || []).length));
        return src.rested || zone === 'back' || src.cheers.length > cap;
      });
      return hasGoodSource ? 40 : 0;
    },
    confirmValue: ({ engine, idx, player }) => {
      const self = player.collab;
      const stage = engine._stageHolomems(player);
      const goodMove = stage.some((src) => {
        if (src.cheers.length === 0) return false;
        const zone = engine._zoneOf(src);
        const allArts = [...(src.stack[0].arts || []), ...engine._higherFormArts(src.stack[0])];
        const cap = Math.max(0, ...allArts.map((a) => (a.cost || []).length));
        const isGoodSrc = src.rested || zone === 'back' || src.cheers.length > cap;
        if (!isGoodSrc) return false;
        return stage.some((dst) => {
          if (dst === self || dst === src || !(dst.stack[0].tags || []).includes('Promise')) return false;
          const dArts = [...(dst.stack[0].arts || []), ...engine._higherFormArts(dst.stack[0])];
          const dCap = Math.max(0, ...dArts.map((a) => (a.cost || []).length));
          return dst.cheers.length < dCap;
        });
      });
      return goodMove ? 15 : -15;
    },
  },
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
        intent: 'cheerSource',
      });
      if (!fromEntry) return;
      const cheer = fromEntry.holomem.cheers.length === 1
        ? fromEntry.holomem.cheers[0]
        : yield ctx.chooseCard({
          cards: fromEntry.holomem.cheers,
          title: '付け替えるエールを選択',
          intent: 'cheerSource',
          cheerSourcePos: fromEntry.holomem.cheers.map(() => fromEntry.pos),
          side: 'self',
        });
      if (!cheer) return;
      const toEntry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => e.holomem !== self && e.holomem !== fromEntry.holomem && ctx.hasTag(e.top, 'Promise'),
        title: '付け替え先の#Promiseを選択',
        intent: 'cheerTarget',
      });
      if (!toEntry) return;
      ctx.moveCheer(cheer, fromEntry.holomem, toEntry.holomem);
    },
  },
};
