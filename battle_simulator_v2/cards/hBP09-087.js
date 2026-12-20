/**
 * 夏色まつり (hBP09-087) ホロメン・黄・2nd (HP: 210)
 * コラボエフェクト「あざとい清楚担当」:
 *   自分の推しホロメンが黄の〈夏色まつり〉で、自分のステージのホロメン全員が〈夏色まつり〉なら、
 *   自分のホロパワーの上から1枚をアーカイブできる：このターンの間、自分が使える
 *   LIMITEDのサポートの枚数は2枚になる。（Q732 非重複）
 * アーツ「夏色まつりは清楚だよなぁ！？？」(黄 60+):
 *   自分のアーカイブにLIMITEDのサポートが5枚以上あるなら、このアーツ+60。
 */
export default {
  number: 'hBP09-087',

  collabEffect: {
    name: 'あざとい清楚担当',
    *run(ctx) {
      const oshi = ctx.player.oshi;
      if (!oshi || !ctx.nameIs(oshi, '夏色まつり') || !ctx.engine._hasColorCard(oshi, '黄')) return;
      const stage = ctx.holomems('self');
      if (stage.length === 0 || !stage.every((e) => ctx.nameIs(e.top, '夏色まつり'))) return;
      const paid = yield* ctx.payCost({
        type: 'holoPower',
        count: 1,
        optional: true,
        title: 'ホロパワー1枚をアーカイブしてLIMITED上限を2枚にしますか？',
      });
      if (!paid.paid) return;
      ctx.addTurnModifier({
        kind: 'limitedCapBonus',
        amount: 1,
        ownerIdx: ctx.playerIdx,
        description: 'このターン、LIMITEDサポートを2枚まで使える',
      });
    },
  },

  arts: {
    '夏色まつりは清楚だよなぁ！？': {
      dmgBonus(ctx) {
        return ctx.countCards('archive', { kind: 'support', limited: true }) >= 5 ? 60 : 0;
      },
    },
  },

  ai: {
    roleTags: ['comboPiece', 'finisher'],
    synergyWith: { names: ['夏色まつり'], tags: ['1期生'] },
    confirmValue: 3,
    collabValue: ({ engine, player }) => (player.oshi && engine._nameIs(player.oshi, '夏色まつり') && engine._hasColorCard(player.oshi, '黄') && player.holoPower.length > 0 && engine._stageHolomems(player).length > 0 && engine._stageHolomems(player).every((h) => engine._nameIs(h.stack[0], '夏色まつり')) ? 26 : 0),
  },
};
