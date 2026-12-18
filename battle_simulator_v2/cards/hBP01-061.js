/** 鷹嶺ルイ (hBP01-061) 赤・2nd */
export default {
  number: 'hBP01-061',
  ai: {
    roleTags: ['recycle', 'removal'],
    synergyWith: { tags: ['秘密結社holoX'] },
    confirmValue: ({ engine, idx }) => (engine.state.players[idx].hand.length >= 2 ? 8 : -5),
  },
  bloomEffect: {
    name: '組織の司令塔',
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen', tag: '秘密結社holoX' },
        min: 0,
        max: 2,
        optional: true,
        title: 'アーカイブの#秘密結社holoXホロメンを手札に戻す（最大2枚・任意）',
      });
    },
  },
  arts: {
    'ホークレイヴ': {
      *run(ctx) {
        if (ctx.holomems('opp', { zone: ['center', 'collab'] }).length === 0) return;
        const p = ctx.player;
        const oshiDef = ctx.engine.registry.get(p.oshi?.number);
        const canReplaceWithHoloPower = !!oshiDef?.handArchiveCostReplace
          && ctx.engine._hasColor(ctx.sourceHolomem, '赤')
          && p.hand.length > 0
          && p.holoPower.length > 0
          && p._saihaiUsedTurn !== ctx.state.turn
          && p.usedOshiSkillThisTurn < ctx.engine._oshiSkillCap(ctx.playerIdx);
        // Q34/Q35: 女幹部の采配で置換できる場合は、手札＋ホロパワーの合計（最大5枚）まで支払い可能
        const maxPay = Math.min(5, p.hand.length + (canReplaceWithHoloPower ? p.holoPower.length : 0));
        const paid = yield* ctx.payCost({
          type: 'hand',
          min: 1,
          max: maxPay,
          optional: true,
          title: '手札を1～5枚アーカイブして、アーカイブ枚数×特殊ダメージ20を与えますか？',
        });
        if (!paid.paid || paid.count === 0) return;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          amount: paid.count * 20,
          title: `特殊ダメージ${paid.count * 20}を与える相手ホロメンを選択（センターかコラボ）`,
        });
      },
    },
  },
};
