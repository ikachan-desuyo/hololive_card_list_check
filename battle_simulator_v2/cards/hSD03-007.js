/** 猫又おかゆ (hSD03-007) 青・1st・HP110 */
export default {
  number: 'hSD03-007',
  bloomEffect: {
    name: 'また、たくさん笑ってよね！',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({ target: { tag: 'ゲーマーズ' }, count: 1, optional: true, title: 'アーカイブから送るエールを選択（任意）' });
    },
  },
};
