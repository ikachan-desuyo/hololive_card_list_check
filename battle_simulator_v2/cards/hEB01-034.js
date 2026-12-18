/**
 * なんでも爆解！ (hEB01-034) サポート・ツール・#こよラボ
 *
 * このツールが付いているホロメンのアーツ+10。
 * ◆2nd〈博衣こより〉に付いていたら能力追加
 *  [センターポジション・コラボポジション限定]自分のパフォーマンスステップが終了する時、
 *  このホロメンに付いている〈なんでも爆解！〉1枚をアーカイブできる：
 *  相手のセンターホロメンに特殊ダメージ30を与える。（Q776: ダメージ発生源はホスト）
 */
export default {
  number: 'hEB01-034',
  attached: {
    artsPlus() {
      return 10;
    },
    *onPerformanceStepEnd(ctx) {
      if (ctx.playerIdx !== ctx.state.turnPlayer) return;
      const h = ctx.sourceHolomem;
      if (!h || !ctx.inSourceZone('center', 'collab')) return;
      if (!ctx.isBloomLevel(h, '2nd') || !ctx.nameIs(h.stack[0], '博衣こより')) return;
      const selfTools = (h.attachments || []).filter((a) => ctx.nameIs(a, 'なんでも爆解！'));
      if (selfTools.length === 0) return;
      const ok = yield ctx.confirm(
        '〈なんでも爆解！〉1枚をアーカイブして、相手のセンターホロメンに特殊ダメージ30を与えますか？',
        '発動する',
        '発動しない',
      );
      if (!ok) return;
      const toArchive = selfTools.includes(ctx.sourceCard) ? ctx.sourceCard : selfTools[0];
      const ai = h.attachments.indexOf(toArchive);
      if (ai !== -1) {
        h.attachments.splice(ai, 1);
        ctx.player.archive.push(toArchive);
        ctx.engine._enqueueSupportArchived?.(ctx.playerIdx, toArchive);
        ctx.log(`${h.stack[0].name}: ${toArchive.name} をアーカイブ`);
      }
      yield* ctx.dealSpecialDamageTo({
        side: 'opp',
        target: { zone: 'center' },
        select: 'unique',
        amount: 30,
      });
    },
  },
  ai: {
    playValue: 35,
    confirmValue: ({ opp }) => (opp?.center ? 1 : 0),
    roleTags: ['removal'],
    synergyWith: { names: ['博衣こより'], tags: ['こよラボ'] },
  },
};
