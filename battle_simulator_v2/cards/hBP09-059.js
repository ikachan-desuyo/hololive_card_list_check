/**
 * ムーナ・ホシノヴァ (hBP09-059) ホロメン・青・Debut (HP: 130)
 * ギフト「月の歌い手」[ターンに1回]:
 *   相手のターンで、自分の〈ムーナ・ホシノヴァ〉がダウンした時、
 *   自分のエールデッキの上から1枚をこのホロメン以外の自分の#ID1期生を持つバックホロメンに送る。
 */
export default {
  number: 'hBP09-059',

  triggers: {
    *onAnyDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const info = ctx.downedInfo;
      if (!info || info.ownerIdx !== ctx.playerIdx) return;
      if (!ctx.nameIs(info.card, 'ムーナ・ホシノヴァ')) return;
      if (ctx.player.cheerDeck.length === 0) return;
      if (ctx.findHolomems('self', { zone: 'back', excludeSelf: true, tag: 'ID1期生' }).length === 0) return;
      const key = 'hBP09-059:月の歌い手';
      yield* ctx.withOncePerTurn(key, function* () {
        const entry = yield ctx.chooseHolomem({
          side: 'self',
          filter: { zone: 'back', excludeSelf: true, tag: 'ID1期生' },
          title: 'エールを送る他の#ID1期生バックホロメンを選択',
        });
        if (entry) ctx.sendCheersFromCheerDeckTop(entry.holomem, { count: 1 });
      });
    },
  },

  ai: {
    roleTags: ['ramp'],
    synergyWith: { names: ['ムーナ・ホシノヴァ'], tags: ['ID1期生'] },
  },
};
