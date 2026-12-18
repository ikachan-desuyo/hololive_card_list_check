/** SSRB (hBP03-106) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP03-106',
  ai: { synergyWith: { names: ['獅白ぼたん'] } },
  attachRule: {
    canAttach: (h) => nameIs(null, h.stack[0], '獅白ぼたん'),
    unlimited: true,
  },
  cheerArchiveReplace: {
    title: 'SSRB: アーカイブするエール1枚のかわりにSSRBをアーカイブする？',
    yesLabel: 'SSRBをアーカイブ（エールは残す）',
  },
};
