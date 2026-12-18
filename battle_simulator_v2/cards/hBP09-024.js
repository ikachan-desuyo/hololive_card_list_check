/**
 * 響咲リオナ (hBP09-024) Buzzホロメン・白・1st (HP: 240)
 * ギフト「照れ隠しの微笑」:
 *   [センターポジション限定]自分の#FLOW GLOWを持つコラボホロメンのアーツに必要な
 *   エールの色すべてを無色にする。
 * アーツ「リーダーへのお返し」(白白 70+):
 *   [センターポジション限定]自分のステージに〈虎金妃笑虎〉と〈水宮枢〉と〈輪堂千速〉と
 *   〈綺々羅々ヴィヴィ〉がいるなら、このアーツ+100。
 */
export default {
  number: 'hBP09-024',

  // layers.js の isArtsCostAllColorless から参照されるオーラフック
  auraArtsCostAllColorless(src, target, engine) {
    if (engine._zoneOf(src) !== 'center') return false;
    if (engine._zoneOf(target) !== 'collab') return false;
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(src));
    if (ownerIdx < 0 || !engine._stageHolomems(engine.state.players[ownerIdx]).includes(target)) return false;
    const tags = target.stack?.[0]?.tags || [];
    return tags.includes('FLOW') && tags.includes('GLOW');
  },

  arts: {
    'リーダーへのお返し': {
      dmgBonus(ctx) {
        if (!ctx.inSourceZone('center')) return 0;
        const required = ['虎金妃笑虎', '水宮枢', '輪堂千速', '綺々羅々ヴィヴィ'];
        const ok = required.every((name) => ctx.findHolomems('self', { name }).length > 0);
        return ok ? 100 : 0;
      },
    },
  },

  ai: {
    roleTags: ['finisher', 'comboPiece'],
    synergyWith: {
      names: ['響咲リオナ', '虎金妃笑虎', '水宮枢', '輪堂千速', '綺々羅々ヴィヴィ'],
      tags: ['FLOW', 'GLOW'],
    },
  },
};
