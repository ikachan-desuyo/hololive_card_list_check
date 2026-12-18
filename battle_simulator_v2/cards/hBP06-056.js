/** 沙花叉クロヱ (hBP06-056) 青・2nd */
export default {
  number: 'hBP06-056',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { numbers: ['hBP02-004'] } },
  artsCostReduceAura(src, target, engine) {
    if (src !== target) return [];
    const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(src));
    return owner?.spOshiSkillUsedInfo?.oshiNumber === 'hBP02-004' ? [{ color: '無色', amount: 1 }] : [];
  },
  arts: {
    '沙花叉と青春しよ？': {
      *run(ctx) {
        const { revealed } = yield* ctx.revealTopDeckAndProcess({ count: 6, match: () => true, dest: 'archive', rest: 'archive' });
        const count = revealed.filter((c) => c.kind === 'holomen').length;
        if (count > 0) ctx.addArtBonus(count * 20, `公開したホロメン${count}枚 ×20`);
      },
    },
  },
};
