/**
 * 赤井はあと (hBP07-041) 赤・2nd・HP200
 * コラボエフェクト「EVERYBODY SAY HENTAI」: 相手コラボに特殊50
 * アーツ「万物に愛されちゃま計画」(80+): 自ステージの全エールが赤なら+20
 */
export default {
  number: 'hBP07-041',
  ai: { collabValue: ({ engine, player }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return opp?.collab ? 55 : 0; } },
  collabEffect: {
    name: 'EVERYBODY SAY HENTAI',
    *run(ctx) {
      yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, select: 'unique', amount: 50 });
    },
  },
  arts: {
    '万物に愛されちゃま計画': {
      dmgBonus(ctx) {
        let count = 0;
        for (const { holomem } of ctx.holomems('self')) {
          for (const cheer of holomem.cheers) {
            count++;
            if (!ctx.cheerEffectiveColors(holomem, cheer).has('赤')) return 0;
          }
        }
        return count > 0 ? 20 : 0;
      },
    },
  },
};
