/** ネリッサ・レイヴンクロフトの杖 (hBP05-083) サポート・ツール */
export default {
  number: 'hBP05-083',
  ai: { roleTags: ['removal', 'finisher'], synergyWith: { names: ['ネリッサ・レイヴンクロフト'] } },
  attached: {
    artsPlus: () => 10,
    *onHostHandArchived(ctx, host, self) {
      if (!ctx.nameIs(host.stack[0], 'ネリッサ・レイヴンクロフト') || !ctx.isBloomLevel(host, '2nd')) return;
      if (!ctx.inSourceZone('center', 'collab') || self._handArchiveDmgTurn === ctx.state.turn) return;
      if (ctx.findHolomems('opp', { zone: ['center', 'collab'] }).length === 0) return;
      self._handArchiveDmgTurn = ctx.state.turn;
      yield* ctx.dealSpecialDamageTo({
        target: { zone: ['center', 'collab'] },
        side: 'opp',
        amount: 20,
        title: '特殊ダメージ20を与える相手のセンター/コラボを選択',
      });
    },
  },
};
