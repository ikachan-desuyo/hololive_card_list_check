/** はあとん (hBP03-108) サポート・ファン */
import { rollDie } from '../core/rng.js';
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP03-108',
  ai: { synergyWith: { names: ['赤井はあと'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '赤井はあと'),
    unlimited: true,
  },
  onDiceRollReact: {
    batchReroll: true,
    title: 'はあとんをアーカイブして、サイコロを振り直す？',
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
      engine.log(`はあとんをアーカイブ → サイコロを振り直し: ${newValue}`);
      return newValue;
    },
  },
};
