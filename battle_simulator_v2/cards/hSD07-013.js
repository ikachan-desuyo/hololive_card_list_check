/** 星街すいせい (hSD07-013) 青・Debut・HP70 */
export default {
  number: 'hSD07-013',
  ai: { collabValue: ({ engine, player }) => (player.center && engine._nameIs(player.center.stack[0], '不知火フレア') && player.archive.some((c) => c.kind === 'cheer') ? 30 : 0) },
  collabEffect: {
    name: 'ご飯が底をつきそう……',
    *run(ctx) {
      if (ctx.findHolomems('self', { zone: 'center', name: '不知火フレア' }).length === 0) return;
      yield* ctx.sendCheerFromArchive({ target: { excludeSelf: true }, count: 1, optional: true, title: 'アーカイブから送るエール1枚を選択（任意）' });
    },
  },
};
