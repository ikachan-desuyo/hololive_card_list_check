/** ムーナびと (hBP06-101) サポート・マスコット */
export default {
  number: 'hBP06-101',
  ai: { roleTags: ['wall', 'ramp'], synergyWith: { names: ['ムーナ・ホシノヴァ'] } },
  attached: { hpPlus: () => 20 },
  triggers: {
    *onSpecialDamageDealt(ctx) {
      const host = ctx.sourceHolomem;
      if (!host || !ctx.nameIs(host.stack[0], 'ムーナ・ホシノヴァ')) return;
      const KEY = `hBP06-101:cheer:${ctx.sourceCard?.uid ?? ctx.sourceCard?.id ?? 'default'}`;
      if (ctx.oncePerTurnUsed(KEY)) return;
      const sent = yield* ctx.sendCheerFromArchive({
        match: { kind: 'cheer', color: '青' },
        target: { zone: 'back' },
        count: 1,
        optional: true,
        title: 'バックに送る青エールをアーカイブから選択',
      });
      if (sent.length > 0) ctx.markOncePerTurn(KEY);
    },
  },
};
