/**
 * 一伊那尓栖 (hBP08-006) 推しホロメン・紫・ライフ5
 * 推しステージスキル「WORLD DOMINATION」: 相手全員が相手推しと異色なら自〈一伊那尓栖〉アーツのエール不要
 * 推しスキル「Ina'nisの色彩」[-X][T1]: 払った枚数分の相手ホロメンを全色扱いにする
 */
import { COLORS, COLORLESS } from '../core/constants.js';
import { matchCard } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-006',
  oshiStageSkill: {
    name: 'WORLD DOMINATION',
    artsCostReduce(holomem, engine, ownerIdx) {
      if (!engine._nameIs(holomem.stack[0], '一伊那尓栖')) return [];
      const ctx = engine._effectContext(ownerIdx);
      const oppHolos = ctx.holomems('opp');
      if (oppHolos.length === 0) return [];
      const allDiffer = oppHolos.every((e) => matchCard(ctx, e.top, { diffColorFrom: 'oppOshi' }, { holomem: e.holomem }));
      return allDiffer ? [...COLORS, COLORLESS].map((c) => ({ color: c, amount: 99 })) : [];
    },
  },
  oshiSkill: {
    name: "Ina'nisの色彩",
    aiSkip: (engine, idx) => engine._stageHolomems(engine.state.players[1 - idx]).length === 0,
    ai: { value: 45 },
    canUse(engine, idx) {
      return engine.state.players[idx].holoPower.length > 0;
    },
    *run(ctx) {
      const n = ctx.payX || 0;
      if (n <= 0) return;
      yield* ctx.buffHolomems({
        side: 'opp', target: {}, select: 'choose', count: n,
        kind: 'treatedAllColors', amount: 0,
        extra: { ownerIdx: ctx.playerIdx },
        title: `すべての色として扱う相手ホロメンを選ぶ（最大${n}人）`,
        description: 'このターン、すべての色を持つホロメンとして扱う',
      });
    },
  },
};
