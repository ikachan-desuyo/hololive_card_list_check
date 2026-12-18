/** Jailbird (hBP05-087) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP05-087',
  ai: { roleTags: ['ramp'], synergyWith: { names: ['ネリッサ・レイヴンクロフト'], tags: ['歌'] } },
  attachRule: {
    canAttach: (holomem, engine) => nameIs(engine, holomem.stack[0], 'ネリッサ・レイヴンクロフト'),
    unlimited: true,
  },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      yield* ctx.moveCheers({
        from: { self: true },
        to: { excludeSelf: true, tag: '歌' },
        count: 1,
        optional: true,
        title: '付け替えるエールを選択（任意）',
      });
    },
  },
};
