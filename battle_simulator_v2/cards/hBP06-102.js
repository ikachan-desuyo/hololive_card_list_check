/** えびふらいおん (hBP06-102) サポート・マスコット */
export default {
  number: 'hBP06-102',
  ai: { roleTags: ['wall', 'ramp'], synergyWith: { names: ['夏色まつり'] } },
  attached: { hpPlus: () => 20 },
  triggers: {
    *onDown(ctx) {
      const h = ctx.sourceHolomem;
      if (ctx.state.turnPlayer === ctx.playerIdx || !h || !ctx.nameIs(h.stack[0], '夏色まつり')) return;
      yield* ctx.moveCheers({
        from: { self: true },
        to: { excludeSelf: true, name: '夏色まつり' },
        match: (c) => c.kind === 'cheer' && ctx.cheerEffectiveColors(h, c).has('黄'),
        count: 1,
        optional: true,
        title: '付け替える黄エールを選択（任意）',
      });
    },
  },
};
