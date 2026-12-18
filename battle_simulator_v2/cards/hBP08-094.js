/**
 * パパは仕事を辞める (hBP08-094) サポート・イベント・LIMITED
 * 条件: コラボ存在
 * 効果: 次の相手ターンに自センターが最初に受けるアーツダメージ-300
 */
export default {
  number: 'hBP08-094',
  ai: { supportValue: () => 22 },
  support: {
    canUse: (ctx) => !!ctx.player.collab && !!ctx.player.center,
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self', filter: (e) => e.pos.zone === 'center',
        title: 'アーツダメージ-300を付与する自分のセンターホロメンを選ぶ',
      });
      if (!entry) return;
      const selected = entry.holomem;
      const nextTurn = ctx.state.turn + 1;
      ctx.addTurnModifier({
        kind: 'damageReceivedDelta', ownerIdx: ctx.playerIdx, matchKind: 'arts',
        match: (h, zone, kind) => ctx.state.turnPlayer !== ctx.playerIdx
          && h === selected && zone === 'center' && kind === 'arts',
        amount: -300, once: true, fromTurn: nextTurn, untilTurn: nextTurn,
        description: `${entry.top.name} が次の相手ターン中にセンターで受けるアーツダメージ-300`,
      });
    },
  },
};
