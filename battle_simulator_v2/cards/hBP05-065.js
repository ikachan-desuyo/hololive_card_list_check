/** 不知火フレア (hBP05-065) 黄・1st */
import { rollDie } from '../core/rng.js';

const onceKeyOf = (info) => `hBP05-065:幸運の石:${info.reactor?.uid ?? 'default'}`;

export default {
  number: 'hBP05-065',
  ai: { roleTags: ['wall'] },
  onDamageReceivedReact: {
    title: '「幸運の石」: サイコロを振って受けるダメージを軽減する？（奇数-40 / 偶数-20）',
    yesLabel: 'サイコロを振る',
    canUse(engine, info) {
      if (engine.state.turnPlayer === info.defIdx || info.dmg <= 0) return false;
      if (engine._zoneOf(info.reactor) !== 'collab' || info.target === info.reactor) return false;
      const key = onceKeyOf(info);
      return !engine.state.modifiers.some((m) => m.kind === 'oncePerTurnUsed' && m.key === key && m.ownerIdx === info.defIdx);
    },
    apply(engine, info) {
      engine.state.modifiers.push({ duration: 'turn', kind: 'oncePerTurnUsed', key: onceKeyOf(info), ownerIdx: info.defIdx });
      const v = rollDie(engine.rng);
      const reduce = (v % 2 === 1) ? 40 : 20;
      engine.log(`「幸運の石」: 🎲 ${v} → ${info.target.stack[0].name} の受けるダメージ-${reduce}`);
      return Math.max(0, info.dmg - reduce);
    },
  },
};
