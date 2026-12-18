/**
 * セシリア・イマーグリーン (hBP08-024) 緑・1st・HP170
 * ギフト「グーテ・ライゼ -良き旅を-」: [センター/コラボ限定]相手メイン間、自お休み〈セシリア〉全員は相手の能力でHPが減らず、変動しない (Layer 2 damageImmune)
 * アーツ「風の赴くままに」(60): 自身をお休みさせる
 */
export default {
  number: 'hBP08-024',
  auraDamageImmune(src, target, _zone, engine, _kind) {
    // Q327/Q382/Q536: 「HPは相手の能力で減らず、変動しない」は hpSet / hpSetDecrease を含め全 kind を防ぐ
    const srcZone = engine._zoneOf(src);
    if (srcZone !== 'center' && srcZone !== 'collab') return false;
    const s = engine.state;
    if (s.step !== 'main') return false;
    const owner = s.players.findIndex((p) => engine._stageHolomems(p).includes(target));
    const srcOwner = engine.effects._ownerOf(src);
    if (owner < 0 || srcOwner !== owner || s.turnPlayer === owner) return false;
    if (!target.rested || !engine._nameIs(target.stack?.[0], 'セシリア・イマーグリーン')) return false;
    return { ignoreByNoReduce: false };
  },
  arts: {
    '風の赴くままに': {
      *run(ctx) {
        if (ctx.sourceHolomem && !ctx.sourceHolomem.rested) {
          ctx.sourceHolomem.rested = true;
          ctx.log(`${ctx.sourceHolomem.stack[0].name} をお休みさせた`);
        }
      },
    },
  },
};
