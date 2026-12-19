/**
 * 桃鈴ねね (hBP07-081)
 * コラボエフェクト「桃鈴ねねは昆虫博士になる！」: ホロパワー4+＆相手コラボ不在なら相手はバック1人をコラボへ移動
 * アーツ「君のハートをブルロック！」: 〈ギラファノコギリクワガタ〉装着なら相手センターとコラボへ変更
 */
export default {
  number: 'hBP07-081',
  ai: { collabValue: ({ engine, player }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return player.holoPower.length >= 4 && !opp?.collab && (opp?.back || []).length > 0 ? 45 : 0; } },
  collabEffect: {
    name: '桃鈴ねねは昆虫博士になる！',
    *run(ctx) {
      if (ctx.player.holoPower.length < 4 || ctx.opponent.collab) return;
      if (ctx.findHolomems('opp', { zone: 'back' }).length === 0) return;
      const entry = yield ctx.opponentChoosesHolomem({
        filter: (e) => e.pos.zone === 'back',
        title: 'コラボポジションに移動させるバックホロメンを選ぶ（昆虫博士）',
      });
      if (entry) ctx.moveToCollabOwner(entry.holomem);
    },
  },
  arts: {
    '君のハートをブルロック！': {
      redirectTargets(ctx) {
        if (!ctx.hasAttachment(ctx.sourceHolomem, { name: 'ギラファノコギリクワガタ' })) return null;
        return [ctx.opponent.center, ctx.opponent.collab].filter(Boolean);
      },
    },
  },
};
