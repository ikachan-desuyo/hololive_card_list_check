/**
 * Pemaloe (hBP09-111) サポート・ファン
 * 相手のターンで、このファンが付いているホロメンがダウンした時、
 * このファンが付いているホロメンのエール1枚を自分の他のホロメンに付け替える。
 * このファンは、自分の〈カエラ・コヴァルスキア〉だけに付けられ、1人につき何枚でも付けられる。
 */
export default {
  number: 'hBP09-111',

  attachRule: {
    canAttach(holomem) {
      const top = holomem?.stack?.[0];
      return !!top && [top.name, ...(top.nameAliases || [])].includes('カエラ・コヴァルスキア');
    },
    unlimited: true,
  },

  triggers: {
    *onDown(ctx) {
      if (ctx.state.turnPlayer === ctx.playerIdx) return;
      const host = ctx.sourceHolomem;
      if (!host || (host.cheers || []).length === 0) return;
      if (ctx.findHolomems('self', { excludeSelf: true }).length === 0) return;
      yield* ctx.moveCheers({
        from: { only: host },
        to: { excludeSelf: true },
        count: 1,
        optional: false,
        title: '他のホロメンに付け替えるエールを選択',
      });
    },
  },

  ai: {
    roleTags: ['recycle', 'ramp'],
    synergyWith: { names: ['カエラ・コヴァルスキア'], tags: ['ID3期生'] },
  },
};
