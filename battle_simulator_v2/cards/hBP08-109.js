/**
 * ルイ友 (hBP08-109) サポート・ファン
 * アーツ+10。相手ターンダウン時、[赤/紫]エール1枚を自他のホロメンへ付け替える。〈鷹嶺ルイ〉のみ・何枚でも
 */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-109',
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '鷹嶺ルイ'),
    unlimited: true,
  },
  attached: { artsPlus: () => 10 },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const host = ctx.sourceHolomem;
      yield* ctx.moveCheers({
        from: { self: true },
        to: { excludeSelf: true },
        match: (c) => {
          const eff = ctx.cheerEffectiveColors(host, c);
          return eff.has('赤') || eff.has('紫');
        },
        count: 1, optional: false,
        title: `付け替える[赤か紫]エール1枚を選択（${host.stack[0].name}）`,
      });
    },
  },
};
