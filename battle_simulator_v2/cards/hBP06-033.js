/** 儒烏風亭らでん (hBP06-033) 緑・1st */
export default {
  number: 'hBP06-033',
  ai: { roleTags: ['draw', 'ramp'], synergyWith: { tags: ['きのこ', 'ReGLOSS'] }, bloomValue: ({ engine, idx, player }) => (!engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === 'hBP06-033:濡羽色のほころび' && m.ownerIdx === idx) && (player.supportsPlayedThisTurn || []).some((c) => c.supportType === 'イベント' && (c.tags || []).includes('きのこ')) ? 40 : 0), },
  bloomEffect: {
    name: '濡羽色のほころび',
    *run(ctx) {
      const KEY = 'hBP06-033:濡羽色のほころび';
      if (ctx.oncePerTurnUsed(KEY)) return;
      const used = ctx.countSupportThisTurn((c) => c.supportType === 'イベント' && ctx.hasTag(c, 'きのこ')) > 0;
      if (!used) return;
      ctx.markOncePerTurn(KEY);
      ctx.draw(2);
    },
  },
  arts: {
    '茸 （くさびら）': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({
          target: { tag: 'ReGLOSS' },
          count: 1,
          optional: true,
          title: '#ReGLOSS ホロメンに送るアーカイブのエールを選択（任意）',
        });
      },
    },
  },
};
