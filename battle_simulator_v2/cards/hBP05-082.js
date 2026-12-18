/** アキ・ローゼンタールの斧 (hBP05-082) サポート・ツール */
import { hasBloomLevel, nameIs } from '../core/effects/matchers.js';

const stageStoneAxes = (ctx) => {
  const out = [];
  for (const { holomem } of ctx.holomems('self')) {
    for (const att of holomem.attachments || []) {
      if (att.supportType === 'ツール' && nameIs(ctx.engine, att, '石の斧')) out.push({ holomem, axe: att });
    }
  }
  return out;
};

export default {
  number: 'hBP05-082',
  ai: {
    roleTags: ['finisher'],
    synergyWith: { names: ['アキ・ローゼンタール', '石の斧'] },
    supportValue({ engine, player }) {
      const hasAxe = engine._stageHolomems(player)
        .some((h) => (h.attachments || []).some((a) => a.supportType === 'ツール' && nameIs(engine, a, '石の斧')));
      return (player.hand.length >= 2 || hasAxe) ? 14 : 0;
    },
  },
  attachRule: {
    // Q475: すでに〈石の斧〉が付いているホロメンにも手札から付け替えられる（コスト解決で既存〈石の斧〉を先にアーカイブ）
    canAttachOver: (h, engine) => (h.attachments || []).some((a) => a.supportType === 'ツール' && nameIs(engine, a, '石の斧')),
  },
  support: {
    canUse: (ctx) => ctx.player.hand.length >= 2 || stageStoneAxes(ctx).length > 0,
  },
  triggers: {
    *onAttach(ctx) {
      const p = ctx.player;
      const options = [
        ...p.hand.map((c) => ({ type: 'hand', card: c })),
        ...stageStoneAxes(ctx).map((a) => ({ type: 'axe', card: a.axe, holomem: a.holomem })),
      ];
      if (options.length === 0) return;
      const picked = yield ctx.chooseCard({
        cards: options.map((o) => o.card),
        title: 'コスト: 手札1枚 か ステージの〈石の斧〉1枚をアーカイブ',
      });
      const opt = options.find((o) => o.card === picked) || options[0];
      if (opt.type === 'hand') {
        yield* ctx.archiveHandCard(opt.card);
      } else {
        const i = opt.holomem.attachments.indexOf(opt.card);
        if (i !== -1) opt.holomem.attachments.splice(i, 1);
        p.archive.push(opt.card);
        ctx.engine._enqueueSupportArchived?.(ctx.playerIdx, opt.card);
        ctx.log('アキ・ローゼンタールの斧 コスト: ステージの〈石の斧〉をアーカイブ');
      }
    },
  },
  attached: {
    artsPlus: (holomem, engine) => 10 + (nameIs(engine, holomem.stack[0], 'アキ・ローゼンタール') && hasBloomLevel(engine, holomem, '2nd') ? 40 : 0),
  },
};
