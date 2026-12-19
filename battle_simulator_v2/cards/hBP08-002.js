/**
 * セシリア・イマーグリーン (hBP08-002) 推しホロメン・緑・ライフ5
 * 推しステージスキル「Justiceの古代自動人形」: 自〈セシリア・イマーグリーン〉全員はリセットでアクティブにならない
 * 推しスキル「SPIN TO WIN!」[-2][T1]: エールデッキ上2枚をお休み〈セシリア〉に割り振り送付→送られた全員をアクティブ化
 */
import { nameIs } from '../core/effects/matchers.js';

const RESTING_CECILIA = { rested: true, name: 'セシリア・イマーグリーン' };

export default {
  number: 'hBP08-002',
  ai: {
    cheerGain: ({ engine, player }) => (!player.usedOshiSkillThisTurn && player.holoPower.length >= 2
      && player.cheerDeck.length > 0
      && engine._stageHolomems(player).some((h) => h.rested && engine._nameIs(h.stack[0], 'セシリア・イマーグリーン')) ? 2 : 0),
  },
  oshiStageSkill: {
    name: 'Justiceの古代自動人形',
    blocksReset: (holomem, engine) => nameIs(engine, holomem.stack[0], 'セシリア・イマーグリーン'),
  },
  oshiSkill: {
    name: 'SPIN TO WIN!',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      return p.cheerDeck.length === 0 || !engine._stageHolomems(p).some((h) => h.rested && engine._nameIs(h.stack[0], 'セシリア・イマーグリーン'));
    },
    ai: { value: 65, cheerGain: 2 },
    *run(ctx) {
      const targeted = new Set();
      for (let i = 0; i < 2; i++) {
        if (ctx.player.cheerDeck.length === 0) break;
        if (ctx.findHolomems('self', RESTING_CECILIA).length === 0) break;
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => e.holomem.rested && ctx.nameIs(e.top, 'セシリア・イマーグリーン'),
          title: `エールデッキの上から${i + 1}枚目を送るお休み中の〈セシリア・イマーグリーン〉を選択`,
        });
        if (!entry) break;
        ctx.sendCheerFromCheerDeckTop(entry.holomem);
        targeted.add(entry.holomem);
      }
      for (const holomem of targeted) ctx.setActive(holomem);
    },
  },
};
