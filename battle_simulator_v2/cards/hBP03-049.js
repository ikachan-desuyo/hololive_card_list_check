/** 火威青 (hBP03-049) 青・1st・Buzz */
export default {
  number: 'hBP03-049',
  ai: { roleTags: ['ramp', 'removal'], synergyWith: { tags: ['ReGLOSS'] }, bloomValue: ({ player }) => (player.center && (player.center.stack[0].tags || []).includes('ReGLOSS') && player.cheerDeck.length > 0 ? 42 : 0), },
  bloomEffect: {
    name: '困ったお姫様たちだね',
    *run(ctx) {
      const center = ctx.holomems('self', { zone: 'center', tag: 'ReGLOSS' })[0];
      if (!center) return;
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', sameColorAs: center },
        target: { tag: 'ReGLOSS' },
        title: 'エールデッキからセンターと同色のエールを選択',
      });
    },
  },
  arts: {
    'イケメンにお任せを': {
      *run(ctx) {
        const reglossBacks = ctx.holomems('self', { zone: 'back', tag: 'ReGLOSS' });
        const count = new Set(reglossBacks.map((e) => e.top.name)).size;
        if (count === 0) return;
        const amount = count * 10;
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'back'] },
          amount,
          title: `特殊ダメージ${amount}を与える相手ホロメンを選択`,
        });
      },
    },
  },
};
