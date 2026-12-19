/**
 * モココ・アビスガード (hBP08-039) 赤・2nd・HP200
 * ブルームエフェクト「深淵からの信頼」: 自青エール6+ならお休み〈フワワ〉1人アクティブ (赤→青エイリアス対応)
 * アーツ「もこもこバウンティハンター」(90+): 青エール1枚につき+20→その後青エール好きな枚数〈フワワ〉1人へ付け替え
 */
function shouldConfirmCheerRelay(engine, player, sourceNum, partnerName) {
  const srcCandidates = [player.collab, player.center].filter((h) => h && h.stack[0]?.number === sourceNum && h._artsUsedTurn === engine.state.turn);
  const src = srcCandidates[0] || player.center || player.collab;
  const targets = engine._stageHolomems(player).filter((h) => h !== src && engine._nameIs(h.stack[0], partnerName));
  if (targets.length === 0) return -10;
  const turn = engine.state.turn;
  const hasUnattackedFront = targets.some((h) => (h === player.center || h === player.collab)
    && !h.rested && h._artsUsedTurn !== turn);
  if (hasUnattackedFront) return 20;
  if (src === player.collab && targets.some((h) => h !== player.collab)) return 12;
  return -10;
}

export default {
  number: 'hBP08-039',
  ai: {
    bloomValue: ({ engine, player }) => { const i = engine.state.players.indexOf(player); const ctx = engine._effectContext(i); const blue = engine._stageHolomems(player).reduce((s, h) => s + ctx.cheerCountOfColor(h, '青'), 0); return blue >= 6 && engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], 'フワワ・アビスガード') && h.rested) ? 55 : 0; },
    confirmValue: ({ engine, player }) => shouldConfirmCheerRelay(engine, player, 'hBP08-039', 'フワワ・アビスガード'),
  },
  bloomEffect: {
    name: '深淵からの信頼',
    *run(ctx) {
      const blue = ctx.holomems('self').reduce((s, e) => s + ctx.cheerCountOfColor(e.holomem, '青'), 0);
      if (blue < 6) return;
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.nameIs(e.top, 'フワワ・アビスガード') && e.holomem.rested,
        title: 'アクティブにするお休み中の〈フワワ・アビスガード〉を選択',
      });
      if (entry) ctx.setActive(entry.holomem);
    },
  },
  arts: {
    'もこもこバウンティハンター': {
      *run(ctx) {
        const self = ctx.sourceHolomem;
        if (!self) return;
        const blueCount = ctx.cheerCountOfColor(self, '青');
        if (blueCount > 0) ctx.addArtBonus(blueCount * 20, `青エール${blueCount}枚`);
        if (blueCount === 0) return;
        if (ctx.findHolomems('self', { name: 'フワワ・アビスガード', excludeSelf: true }).length === 0) return;
        if (!(yield ctx.confirm('青エールを〈フワワ・アビスガード〉に付け替えますか？'))) return;
        const target = yield ctx.chooseHolomem({
          side: 'self',
          filter: (e) => ctx.nameIs(e.top, 'フワワ・アビスガード') && e.holomem !== self,
          title: '青エールの付け替え先〈フワワ・アビスガード〉を選択',
          intent: 'cheerTarget',
        });
        if (!target) return;
        const blueCheers = self.cheers.filter((c) => ctx.cheerEffectiveColors(self, c).has('青'));
        if (blueCheers.length === 0) return;
        const selfPos = ctx.holomems('self').find((e) => e.holomem === self)?.pos;
        const picked = yield ctx.chooseCards({
          cards: blueCheers,
          min: 0,
          max: blueCheers.length,
          title: '付け替える青エールを選択（好きな枚数）',
          intent: 'cheerTransfer',
          cheerSourcePos: selfPos ? blueCheers.map(() => selfPos) : undefined,
          cheerDestPos: target.pos,
          side: 'self',
        });
        for (const c of picked || []) ctx.moveCheer(c, self, target.holomem);
      },
    },
  },
};
