/**
 * GuyRyS (hBP08-106) サポート・ファン
 * 相手ターンダウン時、付いているエール1枚を自他のホロメンに付け替える。〈IRyS〉のみ・何枚でも
 */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-106',
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'IRyS'),
    unlimited: true,
  },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      yield* ctx.moveCheers({
        from: { self: true },
        to: { excludeSelf: true },
        count: 1, optional: false,
        title: `付け替えるエール1枚を選択（${ctx.sourceHolomem.stack[0].name}）`,
      });
    },
  },
};
