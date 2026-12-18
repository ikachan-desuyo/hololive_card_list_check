/** 塩っ子 (hBP02-102) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP02-102',
  ai: { synergyWith: { names: ['紫咲シオン'] } },
  attached: {
    artsPlus() { return 10; },
    onDamageReceivedForced(holomem, engine, self, ownerIdx) {
      const i = holomem.attachments.indexOf(self);
      if (i !== -1) {
        holomem.attachments.splice(i, 1);
        engine.state.players[ownerIdx].archive.push(self);
        engine.log(`${holomem.stack[0].name}: ダメージを受けたため 塩っ子 をアーカイブ`);
      }
    },
  },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '紫咲シオン'),
    unlimited: true,
  },
};
