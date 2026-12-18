/** アキ・ローゼンタール 2nd（hBP10-039） */
export default {
  number: 'hBP10-039',
  // ギフト: テイムの名手 (Buzzホロメンからアーツダメージを受けない)
  auraDamageImmune(src, target, _zone, _eng, kind, attacker) {
    return src === target && kind === 'arts' && !!attacker?.stack?.[0]?.buzz;
  },
  arts: {
    '恐竜ちゃんたち、やっちゃって！': {
      *run(ctx) {
        if (!ctx.inSourceZone('center')) return;
        if (!ctx.hasAttachment(ctx.sourceHolomem, { name: 'ティラノサウルス' })) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          select: 'all',
          amount: 50,
        });
      },
    },
  },
  ai: { roleTags: ['wall', 'removal', 'finisher'], synergyWith: { names: ['アキ・ローゼンタール', 'ティラノサウルス'], tags: ['恐竜'] } },
};
