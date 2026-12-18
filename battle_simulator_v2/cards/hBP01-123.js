/** 野うさぎ同盟 (hBP01-123) サポート・ファン */
import { rollDie } from '../core/rng.js';
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP01-123',
  ai: { synergyWith: { names: ['兎田ぺこら'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '兎田ぺこら'),
    unlimited: true,
  },
  onDiceRollReact: {
    batchReroll: true,
    title: '野うさぎ同盟をアーカイブして、サイコロを振り直す？',
    yesLabel: 'アーカイブする（振り直し）',
    canUse(engine, info) {
      return info.roller && info.roller === info.fanHolomem;
    },
    apply(engine, info) {
      const h = info.fanHolomem;
      const i = h.attachments.indexOf(info.fanCard);
      if (i !== -1) {
        h.attachments.splice(i, 1);
        engine.state.players[info.ownerIdx].archive.push(info.fanCard);
      }
      const newValue = rollDie(engine.rng);
      engine.log(`野うさぎ同盟をアーカイブ → サイコロを振り直し: ${newValue}`);
      return newValue;
    },
  },
};
