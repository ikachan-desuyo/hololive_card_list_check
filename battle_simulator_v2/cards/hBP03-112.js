/** わためいと (hBP03-112) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP03-112',
  ai: { synergyWith: { names: ['角巻わため'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '角巻わため'),
    unlimited: true,
  },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx || !ctx.sourceHolomem) return;
      yield* ctx.moveCheers({
        from: { self: true },
        to: { excludeSelf: true, name: '角巻わため' },
        match: (c) => ctx.cheerEffectiveColors(ctx.sourceHolomem, c).has('黄'),
        min: 1,
        max: 2,
        singleTarget: true,
        optional: true,
        title: '他の〈角巻わため〉に付け替える黄エールを選択（1～2枚／任意）',
      });
    },
  },
};
