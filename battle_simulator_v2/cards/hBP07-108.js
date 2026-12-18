/**
 * Zecretary (hBP07-108) サポート・ファン
 * 推し〈ベスティア・ゼータ〉ならアーツ時に白エール供給。相手ターン被ダメ時にアーカイブ（強制）。
 * 装着: 〈ベスティア・ゼータ〉のみ・何枚でも
 */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP07-108',
  attached: {
    cheerSupply(holomem, engine) {
      const owner = engine.state.players.find((p) => engine._stageHolomems(p).includes(holomem));
      return owner?.oshi && engine._nameIs(owner.oshi, 'ベスティア・ゼータ') ? [{ color: '白' }] : [];
    },
    onDamageReceivedForced(holomem, engine, self, ownerIdx) {
      const i = holomem.attachments.indexOf(self);
      if (i !== -1) {
        holomem.attachments.splice(i, 1);
        engine.state.players[ownerIdx].archive.push(self);
        engine.log(`${holomem.stack[0].name}: ダメージを受けたため Zecretary をアーカイブ`);
      }
    },
  },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], 'ベスティア・ゼータ'),
    unlimited: true,
  },
};
