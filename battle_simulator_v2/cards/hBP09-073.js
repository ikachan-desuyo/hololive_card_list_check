/**
 * ネリッサ・レイヴンクロフト (hBP09-073) ホロメン・紫・Debut (HP: 130)
 * ギフト「歌に乗せる願い」:
 *   [センターポジション限定]自分のホロパワーが2枚以上あるなら、
 *   自分の〈ネリッサ・レイヴンクロフト〉全員が受けるアーツダメージ-30。
 */
export default {
  number: 'hBP09-073',

  auraDamageDelta(src, target, _zone, engine, kind) {
    if (kind !== 'arts' || engine._zoneOf(src) !== 'center') return 0;
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0) return 0;
    const p = engine.state.players[ownerIdx];
    if (p.holoPower.length < 2) return 0;
    if (!engine._stageHolomems(p).includes(target)) return 0;
    return engine._nameIs(target.stack[0], 'ネリッサ・レイヴンクロフト') ? -30 : 0;
  },

  ai: {
    roleTags: ['wall'],
    synergyWith: { names: ['ネリッサ・レイヴンクロフト'], tags: ['Advent', '歌'] },
  },
};
