/** 沙花叉クロヱ (hBP06-055) 青・2nd */
export default {
  number: 'hBP06-055',
  ai: { roleTags: ['ramp', 'draw', 'finisher'], synergyWith: { names: ['紫咲シオン'] }, collabValue: ({ engine, player, opp }) => (player.oshi && engine._nameIs(player.oshi, '紫咲シオン') && (opp.archive.some((c) => c.kind === 'cheer') || player.deck.length > 0) ? 24 : 0), },
  collabEffect: {
    name: 'ワンワーーン！！！',
    *run(ctx) {
      if (!ctx.nameIs(ctx.player.oshi, '紫咲シオン')) return;
      const oppAvail = Math.min(3, ctx.countCards('archive', { kind: 'cheer' }, 'opp'));
      if (oppAvail > 0) {
        yield* ctx.sendCheerFromArchive({
          side: 'opp',
          target: { zone: 'center' },
          min: oppAvail,
          max: oppAvail,
          title: '相手のセンターに送るエールを選択（相手のアーカイブから）',
        });
      }
      yield* ctx.sendCheerFromArchive({
        target: { name: '紫咲シオン' },
        count: 1,
        optional: true,
        title: '自分の〈紫咲シオン〉に送るエールを選択（アーカイブから・任意）',
      });
    },
  },
  arts: {
    '二人で紡いだ魔法': {
      *run(ctx) {
        const { revealed } = yield* ctx.revealTopDeckAndProcess({ count: 4, match: () => true, dest: 'archive', rest: 'archive' });
        const holoCount = revealed.filter((c) => c.kind === 'holomen').length;
        if (holoCount > 0) ctx.addArtBonus(holoCount * 20, '公開したホロメン');
        if (revealed.some((c) => c.kind === 'support' && c.supportType === 'イベント')) ctx.draw(2);
      },
    },
  },
};
