/** ラプラス・ダークネス (hBP04-005) 推しホロメン */
import { COLORS, COLORLESS } from '../core/constants.js';

export default {
  number: 'hBP04-005',
  ai: { roleTags: ['comboPiece', 'finisher'], synergyWith: { tags: ['秘密結社holoX'] } },
  oshiSkill: {
    aiSkip: (engine, idx) => !((p) => [...p.hand, ...[p.center, p.collab, ...(p.back || [])].filter(Boolean).map((h) => h.stack[0])].some((c) => /サイコロ/.test(JSON.stringify(c?.keywords || '') + (c?.supportText || '') + (c?.arts || []).map((a) => a.text || '').join(''))))(engine.state.players[idx]),
    ai: {
      value: ({ player }) => (!player.usedSpOshiSkillThisGame && player.holoPower.length < 5 ? -10 : 20),
    },
    *run(ctx) {
      ctx.addTurnModifier({
        kind: 'diceFixed',
        value: 5,
        batchOf: 3,
        ownerIdx: ctx.playerIdx,
        description: 'このターンの間、自分のホロメンの能力で1度に3回振るサイコロの目をすべて5として扱う',
      });
    },
  },
  spOshiSkill: {
    aiSkip: (engine, idx) => !engine._stageHolomems(engine.state.players[idx])
      .some((h) => (h.stack[0].tags || []).includes('秘密結社holoX')),
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: { tag: '秘密結社holoX' },
        title: 'このターン アーツをエール不要で使う#秘密結社holoXホロメンを選択',
      });
      if (!entry) return;
      const chosen = entry.holomem;
      for (const color of [...COLORS, COLORLESS]) {
        ctx.addTurnModifier({
          kind: 'artCostReduce',
          color,
          amount: 99,
          ownerIdx: ctx.playerIdx,
          targetUids: chosen.uid != null ? [chosen.uid] : undefined,
          match: (h) => h === chosen,
          description: `このターンの間、${chosen.stack[0].name} のアーツはエール不要（${color}）`,
        });
      }
      ctx.log(`我ら秘密結社holoX！: ${chosen.stack[0].name} はこのターン、アーツをエールなしで使える`);
    },
  },
};
