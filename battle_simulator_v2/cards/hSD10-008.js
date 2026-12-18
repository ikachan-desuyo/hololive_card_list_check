/** 綺々羅々ヴィヴィ (hSD10-008) 紫・1st・HP130 */
export default {
  number: 'hSD10-008',
  collabEffect: {
    name: 'FLOW GLOWのメイク担当',
    *run(ctx) {
      ctx.log(`${ctx.player.name}: 相手の手札 ${ctx.opponent.hand.length} 枚を確認した`);
      if (ctx.hasCards('hand', { kind: 'support' }, 'opp')) ctx.draw(1);
    },
  },
};
