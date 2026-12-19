/**
 * セシリア・イマーグリーン (hBP08-025) 緑・1st・HP160
 * コラボエフェクト「喫茶の時間」: 自お休み#Justice 2+なら自全員アーツ+20
 */
export default {
  number: 'hBP08-025',
  ai: { collabValue: ({ engine, player }) => (engine._stageHolomems(player).filter((h) => h.rested && (h.stack[0].tags || []).includes('Justice')).length >= 2 ? 45 : 0) },
  collabEffect: {
    name: '喫茶の時間',
    *run(ctx) {
      if (ctx.findHolomems('self', { rested: true, tag: 'Justice' }).length < 2) return;
      yield* ctx.buffHolomems({
        target: {}, kind: 'artsPlus', amount: 20,
        description: 'このターンの間、自分のステージのホロメン全員のアーツ+20',
      });
    },
  },
};
