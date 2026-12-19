/**
 * 一伊那尓栖 (hBP08-072) 紫・1st・HP170
 * ブルームエフェクト「Natsu Ina!!」[T1]: アーカイブの#Mythホロメン8+なら1枚手札へ
 * アーツ「マルチカラー・スケッチ」(30+): 相手推しと異なる色の相手ホロメン1人につき+10
 */
const MYTH_HOLOMEN = { kind: 'holomen', tag: 'Myth' };

export default {
  number: 'hBP08-072',
  ai: { bloomValue: ({ player }) => (player.archive.filter((c) => c.kind === 'holomen' && (c.tags || []).includes('Myth')).length >= 8 ? 45 : 0) },
  bloomEffect: {
    name: 'Natsu Ina!!',
    *run(ctx) {
      if (ctx.countCards('archive', MYTH_HOLOMEN) < 8) return;
      yield* ctx.withOncePerTurn('hBP08-072_NatsuIna', function* (c) {
        yield* c.recoverArchiveToHand({
          match: MYTH_HOLOMEN, count: 1,
          title: '手札に戻す#Mythホロメンを選択',
        });
      });
    },
  },
  arts: {
    'マルチカラー・スケッチ': {
      dmgBonus: (ctx) => ctx.findHolomems('opp', { diffColorFrom: 'oppOshi' }).length * 10,
    },
  },
};
