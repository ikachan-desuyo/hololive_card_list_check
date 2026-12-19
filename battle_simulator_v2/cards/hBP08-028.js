/**
 * アキ・ローゼンタール (hBP08-028) 緑・1st・HP170
 * ブルームエフェクト「ホロナツ大盛りパフェ」: ツール付き自〈アキ〉1人アーツ+20（Buzz/2ndなら+50）
 * アーツ「一口食べる？」(50): ツール付き自1人HP30回復
 */
const TOOL_MATCH = { supportType: 'ツール' };

export default {
  number: 'hBP08-028',
  ai: { bloomValue: ({ engine, player }) => (engine._stageHolomems(player).some((h) => engine._nameIs(h.stack[0], 'アキ・ローゼンタール') && h.attachments.some((a) => a.supportType === 'ツール')) ? 45 : 0) },
  bloomEffect: {
    name: 'ホロナツ大盛りパフェ',
    *run(ctx) {
      const target = yield ctx.chooseHolomem({
        side: 'self',
        filter: (e) => ctx.nameIs(e.top, 'アキ・ローゼンタール') && ctx.hasAttachment(e.holomem, TOOL_MATCH),
        title: 'アーツを上げる、ツールが付いている〈アキ・ローゼンタール〉を選択',
      });
      if (!target) return;
      const amount = target.top.buzz || ctx.isBloomLevel(target.holomem, '2nd') ? 50 : 20;
      yield* ctx.buffHolomems({
        target: { only: target.holomem }, kind: 'artsPlus', amount,
        description: `このターンの間、${target.top.name}のアーツ+${amount}`,
      });
    },
  },
  arts: {
    '一口食べる？': {
      *run(ctx) {
        yield* ctx.healTargets({
          target: { hasAttachment: TOOL_MATCH }, amount: 30,
          title: 'HP30回復する、ツールが付いている自分のホロメンを選択',
        });
      },
    },
  },
};
