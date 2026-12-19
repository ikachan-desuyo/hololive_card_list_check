/**
 * フワワ・アビスガード (hBP08-059) 青・2nd・HP210
 * ギフト「深淵からの愛情」: 自赤エール6+なら相手Debut以外バックも対象にできる
 * アーツ「ふわふわバウンダリースパナー」(80+): 今ターン〈モココ〉がアーツ使用済みなら+50→赤エール好きな枚数〈モココ〉1人へ付け替え
 */
import { getEffectiveCheerCount } from '../core/effects/matchers.js';

export default {
  number: 'hBP08-059',
  artTargetExtraTargets(h, engine, opp) {
    const ownerIdx = engine.state.players.findIndex((p) => engine._stageHolomems(p).includes(h));
    if (ownerIdx < 0) return [];
    const ctx = engine._effectContext(ownerIdx);
    const red = ctx.holomems('self').reduce(
      (s, e) => s + getEffectiveCheerCount(ctx, e.holomem, (c) => ctx.cheerEffectiveColors(e.holomem, c).has('赤')), 0);
    if (red < 6) return [];
    const extra = [];
    opp.back.forEach((b, bi) => {
      if (b && !engine._hasBloomLevel(b, 'Debut')) extra.push({ zone: 'back', index: bi });
    });
    return extra;
  },
  arts: {
    'ふわふわバウンダリースパナー': {
      dmgBonus(ctx) {
        const usedMococo = (ctx.player.artsUsedNamesThisTurn || [])
          .some((nm) => nm === 'モココ・アビスガード' || nm === 'FUWAMOCO');
        return usedMococo ? 50 : 0;
      },
      *run(ctx) {
        const self = ctx.sourceHolomem;
        if (!self || ctx.cheerCountOfColor(self, '赤') === 0) return;
        if (ctx.findHolomems('self', { name: 'モココ・アビスガード', excludeSelf: true }).length === 0) return;
        if (!(yield ctx.confirm('赤エールを〈モココ・アビスガード〉に付け替えますか？'))) return;
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.nameIs(e.top, 'モココ・アビスガード') && e.holomem !== self,
          title: '赤エールの付け替え先〈モココ・アビスガード〉を選択',
          intent: 'cheerTarget',
        });
        if (!target) return;
        const redCheers = self.cheers.filter((c) => ctx.cheerEffectiveColors(self, c).has('赤'));
        if (redCheers.length === 0) return;
        const picked = yield ctx.chooseCards({
          cards: redCheers,
          min: 0,
          max: redCheers.length,
          title: '付け替える赤エールを選択（好きな枚数）',
        });
        for (const c of picked || []) ctx.moveCheer(c, self, target.holomem);
      },
    },
  },
};
