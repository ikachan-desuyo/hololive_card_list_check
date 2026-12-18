/** カエラ・コヴァルスキア (hBP04-042) 赤・1st・Buzz */
export default {
  number: 'hBP04-042',
  ai: { roleTags: ['draw', 'removal'], synergyWith: { tags: ['ID3期生', "カエラ'sアームズ"] } },
  arts: {
    'holoh3ro': {
      *run(ctx) {
        if (ctx.findHolomems('self', { excludeSelf: true, tag: 'ID3期生' }).length > 0) ctx.draw(1);
      },
    },
    'お墨付きの一品': {
      *run(ctx) {
        if (ctx.findHolomems('self', { hasAttachment: { supportType: 'ツール', tag: "カエラ'sアームズ" } }).length === 0) return;
        yield* ctx.dealSpecialDamageTo({ target: { zone: 'collab' }, side: 'opp', amount: 30, select: 'unique' });
      },
    },
  },
};
