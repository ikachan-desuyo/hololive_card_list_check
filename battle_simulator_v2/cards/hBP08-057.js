/**
 * フワワ・アビスガード (hBP08-057) 青・1st・HP180
 * コラボエフェクト「木漏れ日のブランコ」: 自エール好きな枚数〈モココ〉1人に付け替え可→自エール8+なら自身アーツ+40
 * アーツ「寄り添うふたり」(30+): 赤エール付きなら+20
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-057',
  ai: { collabValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); const ctx = engine._effectContext(i); const total = engine._stageHolomems(player).reduce((s, h) => s + getEffectiveCheerCount(ctx, h), 0); const canMove = engine._stageHolomems(player).some((m) => engine._nameIs(m.stack[0], 'モココ・アビスガード') && engine._stageHolomems(player).some((o) => o !== m && o.cheers.length > 0)); return (total >= 8 ? 40 : 0) + (canMove ? 20 : 0); } },
  collabEffect: {
    name: '木漏れ日のブランコ',
    *run(ctx) {
      const mokokos = ctx.findHolomems('self', { name: 'モココ・アビスガード' });
      const canMoveTo = (m) => ctx.holomems('self').some((e) => e.holomem !== m.holomem && e.holomem.cheers.length > 0);
      if (mokokos.some(canMoveTo)) {
        const dest = yield ctx.chooseHolomem({
          side: 'self', optional: true,
          filter: (e) => ctx.nameIs(e.top, 'モココ・アビスガード') && canMoveTo(e),
          title: 'エールの付け替え先〈モココ・アビスガード〉を選択',
          intent: 'cheerTarget',
        });
        if (dest) {
          const pairs = [];
          for (const src of ctx.holomems('self')) {
            if (src.holomem === dest.holomem) continue;
            for (const cheer of src.holomem.cheers) pairs.push({ cheer, from: src.holomem, pos: src.pos });
          }
          if (pairs.length > 0) {
            const picked = yield ctx.chooseCards({
              cards: pairs.map((pr) => pr.cheer),
              min: 0,
              max: pairs.length,
              title: `〈${dest.top.name}〉へ付け替えるエールを選択（好きな枚数・任意）`,
              intent: 'cheerSource',
              cheerSourcePos: pairs.map((pr) => pr.pos),
              side: 'self',
            });
            for (const cheer of picked || []) {
              const pair = pairs.find((pr) => pr.cheer === cheer);
              if (pair) ctx.moveCheer(cheer, pair.from, dest.holomem);
            }
          }
        }
      }
      const cheerCount = ctx.holomems('self').reduce((s, e) => s + getEffectiveCheerCount(ctx, e.holomem), 0);
      if (cheerCount >= 8) {
        yield* ctx.buffHolomems({
          select: 'self', kind: 'artsPlus', amount: 40,
          description: `このターンの間、フワワ・アビスガードのアーツ+40（ステージのエール${cheerCount}枚）`,
        });
      }
    },
  },
  arts: {
    '寄り添うふたり': {
      dmgBonus: (ctx) => (ctx.sourceHolomem && ctx.cheerCountOfColor(ctx.sourceHolomem, '赤') > 0 ? 20 : 0),
    },
  },
};
