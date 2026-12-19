/** 開拓者 (hBP01-124) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP01-124',
  ai: { synergyWith: { names: ['AZKi'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'AZKi'),
    unlimited: true,
  },
  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const host = ctx.sourceHolomem;
      const cheers = [...host.cheers];
      if (cheers.length === 0) return;
      const targets = ctx.holomems('self', { excludeSelf: true });
      if (targets.length === 0) return;
      const cheer = cheers.length === 1
        ? cheers[0]
        : yield ctx.chooseCard({ cards: cheers, title: `付け替えるエール1枚を選択（${host.stack[0].name}）` });
      if (!cheer) return;
      const dest = targets.length === 1
        ? targets[0]
        : yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => e.holomem !== host,
          title: 'エールの付け替え先を選択（自分の他のホロメン）',
          intent: 'cheerTarget',
        });
      if (dest) ctx.moveCheer(cheer, host, dest.holomem);
    },
  },
};
