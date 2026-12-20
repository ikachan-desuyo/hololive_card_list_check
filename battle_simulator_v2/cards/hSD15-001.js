/** 儒烏風亭らでん (hSD15-001) 推しホロメン・緑 */
const KINOKO_EVENT = { supportType: 'イベント', tag: 'きのこ' };

export default {
  number: 'hSD15-001',
  ai: { roleTags: ['search', 'recycle'] },
  oshiSkill: {
    name: 'ちょっとまつたけ～♪',
    aiSkip: (eng, idx) => eng.state.players[idx].deck.length === 0,
    *run(ctx) {
      yield* ctx.searchDeckToHand({ match: KINOKO_EVENT, count: 1, title: 'デッキから手札に加える#きのこイベントを選択' });
    },
  },
  spOshiSkill: {
    name: 'あなたの世界を広げに行こう',
    aiSkip(eng, idx) {
      const p = eng.state.players[idx];
      const canSend = p.cheerDeck.length > 0 && eng._stageHolomems(p).some((h) => eng._nameIs(h.stack[0], '儒烏風亭らでん'));
      return !canSend && !p.archive.some((c) => c.supportType === 'イベント' && (c.tags || []).includes('きのこ'));
    },
    ai: {
      value({ engine, player }) {
        const canSend = player.cheerDeck.length > 0 && engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], '儒烏風亭らでん'));
        const hasKinoko = player.archive.some((c) => c.supportType === 'イベント' && (c.tags || []).includes('きのこ'));
        if (!canSend && !hasKinoko) return -10;
        return (canSend ? 20 : 0) + (hasKinoko ? 18 : 0);
      },
    },
    *run(ctx) {
      const radens = ctx.findHolomems('self', { name: '儒烏風亭らでん' });
      if (radens.length > 0 && ctx.player.cheerDeck.length > 0) {
        const target = radens.length === 1
          ? radens[0]
          : yield ctx.chooseHolomem({ side: 'self', filter: { name: '儒烏風亭らでん' }, title: 'エールを送る〈儒烏風亭らでん〉を選択' });
        if (target) ctx.sendCheerFromCheerDeckTop(target.holomem);
      }
      yield* ctx.recoverArchiveToHand({ match: KINOKO_EVENT, count: 1, title: '手札に戻す#きのこイベントをアーカイブから選択' });
    },
  },
};
