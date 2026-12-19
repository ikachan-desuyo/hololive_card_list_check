/**
 * ジジ・ムリン (hBP07-086)
 * コラボエフェクト「執念のチェイサー」: 自〈ジジ・ムリン〉1人は相手の負傷バックも対象にできる
 * アーツ「追撃のライオット」: 対象が負傷相手なら+30
 */
export default {
  number: 'hBP07-086',
  ai: { collabValue: ({ engine, player }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return (opp?.back || []).some((h) => h && h.damage > 0) ? 45 : 0; } },
  collabEffect: {
    name: '執念のチェイサー',
    *run(ctx) {
      yield* ctx.buffHolomems({
        target: { name: 'ジジ・ムリン' },
        select: 'choose',
        kind: 'artTargetDamagedBack',
        amount: 0,
        title: 'アーツの対象を拡張する〈ジジ・ムリン〉を選択',
        description: 'アーツはHPの減った相手バックも対象にできる',
      });
    },
  },
  arts: {
    '追撃のライオット': {
      dmgBonus: (ctx) => (ctx.artTarget && ctx.artTarget.damage > 0 ? 30 : 0),
    },
  },
};
