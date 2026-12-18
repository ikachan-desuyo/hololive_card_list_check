/**
 * カエラ・コヴァルスキア (hBP09-044) ホロメン・赤・2nd (HP: 200)
 * ギフト「師から受け継ぎしもの」:
 *   このホロメンにツールが付いているなら、このホロメンは、
 *   #カエラ'sアームズを持つツールをもう1枚まで付けられる。（Q722-723）
 * アーツ「鍛冶屋の本懐」(赤赤 100+):
 *   このホロメンに#カエラ'sアームズを持つツールが付いているなら、このアーツ+60。
 */
export default {
  number: 'hBP09-044',

  hostAttachRule: {
    tool(h, card, engine) {
      const tools = (h.attachments || []).filter(
        (a) => a.supportType === 'ツール' && !engine.registry.get(a.number)?.attachRule?.unlimited,
      );
      if (tools.length === 0) return true;
      if (tools.length >= 2) return false;
      return (card.tags || []).includes("カエラ'sアームズ");
    },
  },

  arts: {
    '鍛冶屋の本懐': {
      dmgBonus(ctx) {
        return ctx.hasAttachment(ctx.sourceHolomem, { supportType: 'ツール', tag: "カエラ'sアームズ" })
          ? 60
          : 0;
      },
    },
  },

  ai: {
    roleTags: ['finisher', 'comboPiece'],
    synergyWith: { names: ['カエラ・コヴァルスキア'], tags: ["カエラ'sアームズ"] },
  },
};
