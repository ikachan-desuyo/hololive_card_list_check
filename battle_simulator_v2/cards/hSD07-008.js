/** 不知火フレア (hSD07-008) 黄・1st・HP250・Buzz */
export default {
  number: 'hSD07-008',
  arts: {
    'エルフレパーティー': {
      *run(ctx) {
        yield* ctx.recoverArchiveToAttach({
          match: { kind: 'support', name: 'エルフレンド' },
          target: { self: true },
          count: 1, optional: true,
          title: 'このホロメンに付ける〈エルフレンド〉を選択',
        });
      },
    },
  },
};
