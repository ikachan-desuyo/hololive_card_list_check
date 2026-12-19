/** 風真いろは (hBP06-003) 推しホロメン */
import { nameIs } from '../core/effects/matchers.js';

const isBuzzIroha = (e, engine) => !!e.top.buzz || (nameIs(engine, e.top, '風真いろは') && !!e.holomem.stack[1]?.buzz);

export default {
  number: 'hBP06-003',
  ai: { roleTags: ['ramp', 'finisher', 'draw'], synergyWith: { names: ['風真いろは'] } },
  oshiSkill: {
    canUse: () => true,
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return !(p.cheerDeck.length > 0 && engine._stageHolomems(p).some((h) => isBuzzIroha({ holomem: h, top: h.stack[0] }, engine)));
    },
    *run(ctx) {
      if (ctx.player.cheerDeck.length === 0) return;
      if (ctx.holomems('self', (e) => isBuzzIroha(e, ctx.engine)).length === 0) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => isBuzzIroha(e, ctx.engine),
        title: 'エールデッキの上から1枚を送る対象（Buzzの〈風真いろは〉）を選択',
      });
      if (entry) ctx.sendCheerFromCheerDeckTop(entry.holomem);
    },
  },
  spOshiSkill: {
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      const canBuff = [p.center, p.collab].some((h) => h && !h.rested && nameIs(engine, h.stack[0], '風真いろは'));
      const canDraw = p.deck.length > 0 && engine._stageHolomems(p).some((h) => !!h.stack[0].buzz);
      return !canBuff && !canDraw;
    },
    *run(ctx) {
      const cheerCount = ctx.holomems('self').reduce((s, e) => s + e.holomem.cheers.length, 0);
      if (cheerCount > 0) {
        yield* ctx.addTurnBuff({
          target: { name: '風真いろは' },
          select: 'all',
          kind: 'artsPlus',
          amount: cheerCount * 10,
          description: `このターン、ステージの〈風真いろは〉全員のアーツ+${cheerCount * 10}（エール${cheerCount}枚）`,
        });
      }
      if (ctx.findHolomems('self', { buzz: true }).length > 0) ctx.draw(3);
    },
  },
};
