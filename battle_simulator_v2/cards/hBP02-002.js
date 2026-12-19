/** パヴォリア・レイネ (hBP02-002) 推しホロメン・緑 */
import { COLORLESS } from '../core/constants.js';

function distinctCheerColorCount(holomem, engine, ownerIdx) {
  const colors = new Set();
  for (const cheer of holomem.cheers || []) {
    for (const col of engine.effects.cheerEffectiveColors(holomem, cheer, ownerIdx)) {
      if (col && col !== COLORLESS) colors.add(col);
    }
  }
  return colors.size;
}

export default {
  number: 'hBP02-002',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['ID2期生'] } },
  oshiSkill: {
    name: 'HALU',
    aiSkip(engine, ownerIdx) {
      const p = engine.state.players[ownerIdx];
      return p.cheerDeck.length === 0 || !engine._stageHolomems(p).some((h) =>
        (h.cheers || []).some((c) => engine.effects.cheerEffectiveColors(h, c, ownerIdx).has('緑')));
    },
    *run(ctx) {
      const fromEntry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => (e.holomem.cheers || []).some((c) => ctx.cheerEffectiveColors(e.holomem, c).has('緑')),
        title: 'コスト: 緑エールをアーカイブするホロメンを選ぶ',
        intent: 'cheerSource',
      });
      if (!fromEntry) return;
      const greens = fromEntry.holomem.cheers.filter((c) => ctx.cheerEffectiveColors(fromEntry.holomem, c).has('緑'));
      const cheer = yield ctx.chooseCard({ cards: greens, title: 'コスト: アーカイブする緑エールを選ぶ', intent: 'cheerSource', cheerSourcePos: greens.map(() => fromEntry.pos), side: 'self' });
      if (!cheer) return;
      yield* ctx.archiveCheer(fromEntry.holomem, cheer);
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer' },
        optional: false,
        title: 'エールデッキから送るエールを選択',
      });
    },
  },
  spOshiSkill: {
    name: '極彩色の宴',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      if (engine.state.firstPlayer === idx && p.turnCount === 1) return true;
      return ![p.center, p.collab].some((h) => h && !h.rested && (h.stack[0].tags || []).includes('ID2期生') && h.cheers.length > 0);
    },
    *run(ctx) {
      const ownerIdx = ctx.playerIdx;
      const targets = ctx.holomems('self', { tag: 'ID2期生' }).map((e) => e.holomem);
      if (targets.length === 0) return;
      const targetUids = targets.map((h) => h.uid).filter((u) => u != null);
      const allHaveUid = targetUids.length === targets.length;
      ctx.addTurnModifier({
        kind: 'artsPlus',
        ownerIdx,
        ...(allHaveUid ? { targetUids } : {}),
        match: (h) => (allHaveUid ? targetUids.includes(h?.uid) : targets.includes(h)),
        amount: (h, eng) => distinctCheerColorCount(h, eng, ownerIdx) * 20,
        description: 'このターン、解決時の#ID2期生ホロメンはエール1色につきアーツ+20',
      });
    },
  },
};
