/** まつりす (hBP06-103) サポート・ファン */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-103',
  ai: { roleTags: ['comboPiece'], synergyWith: { names: ['夏色まつり'], tags: ['1期生'] } },
  attachRule: {
    canAttach: (holomem, engine) => nameIs(engine, holomem.stack[0], '夏色まつり'),
    unlimited: true,
  },
  onDiceRollReact: {
    isSetValue: true,
    title: 'まつりすをアーカイブして、出目を4として扱う？',
    yesLabel: 'アーカイブする（目を4に）',
    canUse(_engine, info) {
      const rc = info.rollerCard;
      return info.value !== 4 && !!rc && (rc.kind === 'oshi' || (rc.tags || []).includes('1期生'));
    },
    apply(engine, info) {
      const h = info.fanHolomem;
      const i = h.attachments.indexOf(info.fanCard);
      if (i !== -1) {
        h.attachments.splice(i, 1);
        engine.state.players[info.ownerIdx].archive.push(info.fanCard);
        engine._enqueueSupportArchived?.(info.ownerIdx, info.fanCard);
        engine.log('まつりすをアーカイブ → 出目を4として扱う');
      }
      return 4;
    },
  },
};
