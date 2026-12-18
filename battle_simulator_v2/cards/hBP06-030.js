/** 姫森ルーナ (hBP06-030) 緑・1st */
import { nameIs } from '../core/effects/matchers.js';

export default {
  number: 'hBP06-030',
  ai: { roleTags: ['recycle', 'wall'], synergyWith: { names: ['ルーナイト', '姫森ルーナ'] } },
  arts: {
    '届けたいのら！': {
      *run(ctx) {
        yield* ctx.recoverArchiveToAttach({
          match: { name: 'ルーナイト' },
          target: { name: '姫森ルーナ' },
          count: 1,
          optional: true,
          triggerAttach: true,
          title: '付ける〈ルーナイト〉を選択（アーカイブ・任意）',
        });
      },
    },
  },
  attachArchiveReplace: {
    title: 'ギフト「みんなへ感謝の気持ち」: 〈ルーナイト〉をアーカイブするかわりにバックの〈姫森ルーナ〉に付け替えますか？',
    canUse(engine, ownerIdx, { downedPos, attachment, giftHolomem }) {
      if (engine._zoneOf(giftHolomem) !== 'collab' || engine.state.turnPlayer === ownerIdx) return false;
      if (downedPos.zone !== 'center' || !nameIs(engine, attachment, 'ルーナイト')) return false;
      return engine.state.players[ownerIdx].back.some((h) => nameIs(engine, h.stack[0], '姫森ルーナ') && engine._canAttachSupport(h, attachment));
    },
    *run(ctx, { attachment }) {
      const dest = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => e.pos.zone === 'back' && ctx.nameIs(e.top, '姫森ルーナ') && ctx.engine._canAttachSupport(e.holomem, attachment),
        title: `${attachment.name} を付け替えるバックの〈姫森ルーナ〉を選択`,
      });
      return dest ? dest.holomem : null;
    },
  },
};
