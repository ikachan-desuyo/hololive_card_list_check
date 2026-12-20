/** AZKi (hSD01-002) 推しホロメン・緑 */
export default {
  number: 'hSD01-002',
  ai: { roleTags: ['ramp'] },
  oshiSkill: {
    name: '左手に地図',
    aiSkip: (engine, idx) => !((p) => [...p.hand, ...[p.center, p.collab, ...(p.back || [])].filter(Boolean).map((h) => h.stack[0])].some((c) => /サイコロ/.test(JSON.stringify(c?.keywords || '') + (c?.supportText || '') + (c?.arts || []).map((a) => a.text || '').join(''))))(engine.state.players[idx]),
    *run(ctx) {
      const value = yield {
        kind: 'confirm', player: ctx.playerIdx,
        title: 'サイコロの目を宣言（次に能力で振る目をこの目として扱う）',
        buildOptions: () => [1, 2, 3, 4, 5, 6].map((n) => ({ id: `dice${n}`, label: `${n}`, value: n })),
      };
      if (!value) return;
      ctx.addTurnModifier({
        kind: 'diceFixed', once: true, value, ownerIdx: ctx.playerIdx,
        description: `左手に地図: 次のサイコロを${value}として扱う`,
      });
    },
  },
  spOshiSkill: {
    name: '右手にマイク',
    aiSkip(eng, idx) {
      const p = eng.state.players[idx];
      return !p.archive.some((c) => c.kind === 'cheer') || !eng._stageHolomems(p).some((h) => eng._hasColor(h, '緑'));
    },
    ai: {
      value({ engine, player }) {
        const ch = player.archive.filter((c) => c.kind === 'cheer').length;
        if (ch === 0 || !engine._stageHolomems(player).some((h) => engine._hasColor(h, '緑'))) return -10;
        return 16 + Math.min(4, ch) * 10;
      },
    },
    *run(ctx) {
      const max = ctx.countCards('archive', { kind: 'cheer' });
      if (max <= 0) return;
      yield* ctx.sendCheerFromArchive({ target: { color: '緑' }, min: 0, max, singleTarget: true, optional: true });
    },
  },
};
