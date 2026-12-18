/** 大空スバル (hSD04-010) 無色・Spot・HP60 */
export default {
  number: 'hSD04-010',
  collabEffect: {
    name: 'ちよこーーッ！！',
    *run(ctx) {
      if (ctx.findHolomems('self', { zone: 'center', name: '癒月ちょこ' }).length === 0) return;
      yield* ctx.sendCheerFromArchive({ count: 1, optional: true, title: 'アーカイブから送るエールを選択（任意）' });
    },
  },
};
