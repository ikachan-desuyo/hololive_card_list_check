/**
 * カエラ・コヴァルスキア (hBP09-041) ホロメン・赤・1st (HP: 170)
 * ギフト「美しき装いの職人」:
 *   このホロメンに#カエラ'sアームズを持つツールが付いているなら、このホロメンのアーツに必要な赤-1。
 * アーツ「兼ね備えた冷静と熱意」(赤 30+):
 *   自分のBuzzホロメンか2ndホロメンに#カエラ'sアームズを持つツールが付いているなら、このアーツ+20。
 */
export default {
  number: 'hBP09-041',

  artsCostDeltaAura(src, target) {
    if (src !== target) return [];
    const hasArmsTool = (src.attachments || []).some(
      (a) => a.supportType === 'ツール' && (a.tags || []).includes("カエラ'sアームズ"),
    );
    return hasArmsTool ? [{ color: '赤', delta: -1 }] : [];
  },

  arts: {
    '兼ね備えた冷静と熱意': {
      dmgBonus(ctx) {
        const ok = ctx.findHolomems('self', {
          hasAttachment: { supportType: 'ツール', tag: "カエラ'sアームズ" },
          anyOf: [{ buzz: true }, { level: '2nd' }],
        }).length > 0;
        return ok ? 20 : 0;
      },
    },
  },

  ai: {
    roleTags: ['ramp', 'finisher'],
    synergyWith: { names: ['カエラ・コヴァルスキア'], tags: ["カエラ'sアームズ"] },
  },
};
