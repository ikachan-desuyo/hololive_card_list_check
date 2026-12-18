/** ツートンカラーパソコン (hBP04-089) サポート・アイテム・LIMITED */
import { getCardColors, hasBloomLevel, hasColorCard } from '../core/effects/matchers.js';

const isSingleColor = (entry) => getCardColors(entry.top).length === 1;
const singleColorOf = (entry) => getCardColors(entry.top)[0];

export default {
  number: 'hBP04-089',
  ai: {
    roleTags: ['search'],
    supportValue({ engine, player }) {
      const colors = [...new Set(
        engine._stageHolomems(player)
          .map((h) => getCardColors(h.stack[0]))
          .filter((cs) => cs.length === 1)
          .map((cs) => cs[0]),
      )];
      if (colors.length < 2) return 0;
      const hits = colors.filter((col) => player.deck.some((c) =>
        c.kind === 'holomen' && hasBloomLevel(engine, c, '1st') && !c.buzz && hasColorCard(engine, c, col))).length;
      return hits > 0 ? 28 + hits * 4 : 0;
    },
  },
  support: {
    canUse: (ctx) => ctx.player.deck.length > 0
      && new Set(ctx.holomems('self').filter(isSingleColor).map(singleColorOf)).size >= 2,
    *run(ctx) {
      const first = yield ctx.chooseHolomem({
        side: 'self',
        filter: isSingleColor,
        title: '1人目（単色ホロメン）を選択',
      });
      if (!first) return;
      const c1 = singleColorOf(first);
      const second = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => isSingleColor(e) && singleColorOf(e) !== c1,
        title: '2人目（1人目と異なる色の単色ホロメン）を選択',
      });
      if (!second) return;
      const c2 = singleColorOf(second);
      yield* ctx.searchDeckToHandEach({
        specs: [
          { match: { kind: 'holomen', level: '1st', buzz: false, color: c1 }, title: `手札に加える${c1}の1stホロメンを選択` },
          { match: { kind: 'holomen', level: '1st', buzz: false, color: c2 }, title: `手札に加える${c2}の1stホロメンを選択` },
        ],
      });
    },
  },
};
