/** おかにゃん (hSD03-013) サポート・マスコット */
import { getCheerEffectiveColors, nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hSD03-013',
  attached: {
    damageDelta: (_h, zone) => (zone === 'center' || zone === 'collab' ? -10 : 0),
  },
  cheerArchiveReplace: {
    title: 'おかにゃん: 青エール1枚のかわりにおかにゃんをアーカイブする？',
    yesLabel: 'おかにゃんをアーカイブ（青エールは残す）',
    canReplace(cheer, holomem, engine) {
      if (!nameIs(engine, holomem.stack[0], '猫又おかゆ')) return false;
      const ownerIdx = engine?.state?.players?.findIndex((p) => engine._stageHolomems(p).includes(holomem)) ?? 0;
      return getCheerEffectiveColors({ engine, playerIdx: Math.max(0, ownerIdx) }, holomem, cheer).has('青');
    },
  },
};
