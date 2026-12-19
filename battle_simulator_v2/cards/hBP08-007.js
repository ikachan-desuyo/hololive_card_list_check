/**
 * 音乃瀬奏 (hBP08-007) 推しホロメン・黄・ライフ5
 * 推しスキル「奏でるメロディー」[-2][T1](終了時): 〈音乃瀬奏〉がセンターでアーツ使用済みならセンターと#ReGLOSSバック交代
 * SP推しスキル「ぱちぱちありがとう！」[-1][G1]: エールデッキ上3枚をセンター〈音乃瀬奏〉へ、終了時に自エール3枚アーカイブ
 */
export default {
  number: 'hBP08-007',
  ai: {
    cheerGain: ({ engine, player }) => (!player.usedSpOshiSkillThisGame && player.holoPower.length >= 1
      && player.cheerDeck.length > 0 && player.center
      && engine._nameIs(player.center.stack[0], '音乃瀬奏') && !player.center.rested ? 3 : 0),
  },
  onEndOfTurnOshiSkill: {
    name: '奏でるメロディー',
    cost: 2,
    ai: { value: 45 },
    canUse(engine, idx) {
      return (engine.state.players[idx].centerArtsUsedNamesThisTurn || []).includes('音乃瀬奏');
    },
    *run(ctx) {
      yield* ctx.swapStage('self', { zone: 'center' }, { zone: 'back', tag: 'ReGLOSS' }, {
        title: 'センターと交代する#ReGLOSSのバックホロメンを選択',
      });
    },
  },
  spOshiSkill: {
    name: 'ぱちぱちありがとう！',
    aiSkip(engine, idx) {
      const p = engine.state.players[idx];
      return !p.center || !engine._nameIs(p.center.stack[0], '音乃瀬奏') || p.center.rested || p.cheerDeck.length === 0;
    },
    ai: { value: 80, cheerGain: 3 },
    *run(ctx) {
      const center = ctx.player.center;
      if (center && ctx.nameIs(center.stack[0], '音乃瀬奏')) {
        ctx.sendCheersFromCheerDeckTop(center, { count: 3 });
      }
      ctx.scheduleEndOfTurn(function* (ctx2) {
        const avail = ctx2.holomems('self').reduce((s, e) => s + e.holomem.cheers.length, 0);
        if (avail === 0) return;
        yield* ctx2.payCost({
          type: 'stageCheer', min: Math.min(3, avail), max: 3, ability: false,
          title: 'ターン終了時: アーカイブするステージのエールを選択',
        });
      }, '〈音乃瀬奏〉SP: ステージのエール3枚をアーカイブ');
    },
  },
};
