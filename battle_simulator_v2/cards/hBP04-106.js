/** 雪民 (hBP04-106) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP04-106',
  ai: { roleTags: ['removal'], synergyWith: { names: ['雪花ラミィ'] } },
  attachRule: {
    canAttach: (holomem, engine) => nameIs(engine, holomem.stack[0], '雪花ラミィ'),
    unlimited: true,
  },
  attached: {
    specialDmgPlus: (sourceHolomem, targetEntry) => targetEntry.pos.zone === 'center' ? 10 : 0,
  },
};
