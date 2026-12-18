/** 大空スバル (hSD19-005) 黄・Debut・HP100 */
export default {
  number: 'hSD19-005',
  auraDamageDelta: (src, target, _zone, engine, _kind, attacker) =>
    src === target && attacker && engine._zoneOf(attacker) === 'center' ? -10 : 0,
};
