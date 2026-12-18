/** ラプラス・ダークネス (hSD06-010) 紫・Debut・HP60 */
export default {
  number: 'hSD06-010',
  arts: {
    '狂気の宴': {
      dmgBonus(ctx) {
        if (!ctx.inSourceZone('collab')) return 0;
        const info = ctx.player.spOshiSkillUsedInfo;
        return info && info.turn === ctx.state.turn ? 50 : 0;
      },
    },
  },
};
