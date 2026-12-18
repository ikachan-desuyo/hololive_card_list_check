/** シオリ・ノヴェラ (hSD12-005) 青・1st・HP160 */
export default {
  number: 'hSD12-005',
  collabEffect: {
    name: '『異世界への旅立ちと幸せ』',
    *run(ctx) {
      yield* ctx.sendCheerFromArchive({ target: { tag: 'Advent' }, count: 1, title: '#Adventホロメンに送るエールを選択（アーカイブ）' });
    },
  },
};
