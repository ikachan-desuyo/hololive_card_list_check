/**
 * 百鬼あやめ (hBP08-040) 赤・1st・Buzz・HP220
 * コラボエフェクト「桜の気配に誘われて」: 〈鬼神刀「阿修羅」〉装着＆相手コラボ不在なら相手バック1人コラボ移動
 * アーツ「お花見デート」(30+): アーカイブの赤エール1枚につき+10
 */
export default {
  number: 'hBP08-040',
  ai: { collabValue: ({ engine, player, holomem }) => { const opp = engine.state.players[1 - engine.state.players.indexOf(player)]; return holomem && (holomem.attachments || []).some((a) => engine._nameIs(a, '鬼神刀「阿修羅」')) && !opp?.collab && (opp?.back || []).length > 0 ? 45 : 0; } },
  collabEffect: {
    name: '桜の気配に誘われて',
    *run(ctx) {
      if (!ctx.hasAttachment(ctx.sourceHolomem, { name: '鬼神刀「阿修羅」' })) return;
      if (ctx.opponent.collab || ctx.findHolomems('opp', { zone: 'back' }).length === 0) return;
      const entry = yield ctx.opponentChoosesHolomem({
        filter: (e) => e.pos.zone === 'back',
        title: 'コラボポジションに移動させるバックホロメンを選ぶ（桜の気配に誘われて）',
      });
      if (entry) ctx.moveToCollabOwner(entry.holomem);
    },
  },
  arts: {
    'お花見デート': {
      dmgBonus: (ctx) => ctx.countCards('archive', { kind: 'cheer', color: '赤' }) * 10,
    },
  },
};
