/**
 * 熱千めら (hSD21-001) 推しホロメン・紫 ライフ5
 *
 * 推しステージスキル「サラマンダーの恩返し」:
 *   自分のホロメンがコラボした時、自分のセンターが〈熱千めら〉なら、
 *   自分のデッキを1枚引き、手札1枚をアーカイブする。（Q753-754 同時誘発任意順）
 * 推しスキル「ご利益じゃ！」[ホロパワー:-2][ターンに1回]:
 *   自分のステージのホロメン1人を選ぶ。自分のアーカイブのギフトを持つホロメン1枚につき、
 *   このターンの間、選んだホロメンのアーツ+10。
 *   さらに、選んだホロメンが〈熱千めら〉なら、そのホロメンのアーツに必要な無色-1。
 */
export default {
  number: 'hSD21-001',
  oshiStageSkill: {
    name: 'サラマンダーの恩返し',
    *onCollab(ctx) {
      const p = ctx.player;
      if (!p.center || !ctx.nameIs(p.center.stack[0], '熱千めら')) return;
      ctx.draw(1);
      if (p.hand.length === 0) return;
      const card = yield ctx.chooseCard({
        cards: [...p.hand],
        title: 'アーカイブする手札を1枚選択',
        optional: false,
        intent: 'discard',
      });
      if (card) yield* ctx.archiveHandCard(card);
    },
  },
  oshiSkill: {
    name: 'ご利益じゃ！',
    aiSkip(engine, ownerIdx) {
      return engine._stageHolomems(engine.state.players[ownerIdx]).length === 0;
    },
    *run(ctx) {
      const entry = yield ctx.chooseHolomem({
        side: 'self',
        title: 'ご利益じゃ！の対象ホロメンを選択',
      });
      if (!entry) return;
      // Q731 / Q750: 解決時点のアーカイブのギフト持ちホロメン枚数で確定
      const bonus = ctx.countCards('archive', { kind: 'holomen', hasGift: true }) * 10;
      if (bonus > 0) {
        ctx.addTurnModifier({
          kind: 'artsPlus',
          amount: bonus,
          ownerIdx: ctx.playerIdx,
          targetUids: [entry.holomem.uid],
          match: (h) => h === entry.holomem,
          description: `ご利益じゃ！: アーツ+${bonus}（このターン）`,
        });
      }
      if (ctx.nameIs(entry.top, '熱千めら')) {
        ctx.addTurnModifier({
          kind: 'artsCostDelta',
          color: '無色',
          amount: 1,
          ownerIdx: ctx.playerIdx,
          targetUids: [entry.holomem.uid],
          match: (h) => h === entry.holomem,
          description: 'ご利益じゃ！: アーツ必要無色-1（このターン）',
        });
      }
    },
  },
  ai: {
    roleTags: ['draw', 'comboPiece'],
    synergyWith: { names: ['熱千めら'], tags: ['アソビ★まわり隊！'] },
  },
};
