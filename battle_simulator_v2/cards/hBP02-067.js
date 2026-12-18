/** ネリッサ・レイヴンクロフト (hBP02-067) 紫・1st */
export default {
  number: 'hBP02-067',
  ai: { roleTags: ['search'], synergyWith: { tags: ['歌'] } },
  bloomEffect: {
    name: 'ネリッサとお茶会',
    *run(ctx) {
      yield* ctx.lookTopDeckAndPick({
        count: 3,
        pick: 1,
        // 4.1.2.3: 非公開領域からの条件付き検索は見つからなかったことにできる
        upTo: true,
        match: { kind: 'holomen', tag: '歌' },
        dest: 'hand',
        rest: 'bottom',
        orderRest: true,
        title: '手札に加える #歌 を持つホロメンを選択（加えなくてもよい）',
        skipLabel: '加えない',
      });
    },
  },
};
