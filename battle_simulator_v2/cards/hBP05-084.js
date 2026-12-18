/** 角巻わためのハープ (hBP05-084) サポート・ツール */
import { hasBloomLevel, nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP05-084',
  ai: { roleTags: ['ramp', 'finisher'], synergyWith: { names: ['角巻わため', 'わためいと'] } },
  attached: {
    artsPlus(holomem, engine) {
      let plus = 10;
      if (nameIs(engine, holomem.stack[0], '角巻わため') && hasBloomLevel(engine, holomem, '2nd')) {
        const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(holomem));
        if (owner && engine._stageHolomems(owner).some((h) => (h.attachments || []).some((a) => nameIs(engine, a, 'わためいと')))) {
          plus += 10;
        }
      }
      return plus;
    },
  },
  triggers: {
    *onArtsUse(ctx) {
      const host = ctx.sourceHolomem;
      if (!host || !ctx.nameIs(host.stack[0], '角巻わため') || !ctx.isBloomLevel(host, '2nd')) return;
      yield* ctx.sendCheerFromArchive({
        target: { name: '角巻わため' },
        count: 1,
        optional: true,
        title: 'アーカイブから〈角巻わため〉に送るエールを選択（任意）',
      });
    },
  },
};
