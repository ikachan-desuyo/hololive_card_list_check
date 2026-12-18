/** 癒月ちょこ (hBP05-056) 紫・2nd */
export default {
  number: 'hBP05-056',
  ai: { roleTags: ['finisher', 'recycle'], synergyWith: { tags: ['食べ物', '料理'] } },
  arts: {
    '愛を込めて': {
      dmgBonus: (ctx) => Math.min(ctx.countSupportThisTurn((c) => c.supportType === 'イベント' && ctx.hasTag(c, '食べ物')), 2) * 20,
    },
    '夜に寄り添う': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand',
          count: 2,
          optional: true,
          title: '手札2枚をアーカイブして、アーカイブの#料理ホロメンを手札に戻しますか？',
        });
        if (!paid.paid) return;
        yield* ctx.recoverArchiveToHand({
          match: { kind: 'holomen', tag: '料理' },
          count: 1,
          title: '手札に戻す #料理 のホロメンを選択',
        });
      },
    },
  },
};
