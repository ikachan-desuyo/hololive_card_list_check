/**
 * 鷹嶺ルイ (hBP08-067) 紫・2nd・HP200
 * ブルームエフェクト「ヴァイオレットドミネーション」: [センター限定]手札2枚アーカイブ可→相手エール1枚を相手別ホロメンへ付け替え
 * アーツ「逆転の一手」(130+): 手札2枚以下+50／0枚ならかわりに+70
 */
export default {
  number: 'hBP08-067',
  ai: { bloomValue: ({ engine, player, holomem }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return holomem && engine._zoneOf(holomem) === 'center' && player.hand.length >= 3 && engine._stageHolomems(opp).length >= 2 && engine._stageHolomems(opp).some((h) => h.cheers.length > 0) ? 50 : 0; } },
  bloomEffect: {
    name: 'ヴァイオレットドミネーション',
    zone: ['center'],
    *run(ctx) {
      if (!ctx.inSourceZone('center')) return;
      const oppCheck = ctx.holomems('opp');
      const condMet = oppCheck.length >= 2 && oppCheck.some((e) => (e.holomem.cheers || []).length > 0);
      const paid = yield* ctx.payCost({
        type: 'hand', count: 2, optional: true,
        condMet,
        title: 'ブルームエフェクト「ヴァイオレットドミネーション」: 手札2枚をアーカイブして相手のエール1枚を付け替えますか？',
      });
      if (!paid.paid) return;
      const oppHolomems = ctx.holomems('opp');
      if (oppHolomems.length < 2 || !oppHolomems.some((e) => (e.holomem.cheers || []).length > 0)) return;
      const fromEntry = yield ctx.chooseHolomem({
        side: 'opp', filter: (e) => (e.holomem.cheers || []).length > 0,
        title: '付け替えるエールが付いている相手ホロメンを選択',
        intent: 'cheerSource',
      });
      if (!fromEntry) return;
      const cheer = yield ctx.chooseCard({
        cards: [...fromEntry.holomem.cheers],
        title: '付け替えるエールを選択',
        intent: 'cheerSource',
        cheerSourcePos: fromEntry.holomem.cheers.map(() => fromEntry.pos),
        side: 'opp',
      });
      if (!cheer) return;
      const toEntry = yield ctx.chooseHolomem({
        side: 'opp', filter: (e) => e.holomem !== fromEntry.holomem,
        title: 'エールの付け替え先（相手の別のホロメン）を選択',
        intent: 'cheerTarget',
      });
      if (toEntry) ctx.moveCheer(cheer, fromEntry.holomem, toEntry.holomem);
    },
  },
  arts: {
    '逆転の一手': {
      dmgBonus(ctx) {
        const hand = ctx.player.hand.length;
        return hand === 0 ? 70 : (hand <= 2 ? 50 : 0);
      },
    },
  },
};
