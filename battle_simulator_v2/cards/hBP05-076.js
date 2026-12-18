/** ちょこのビーフストロガノフ (hBP05-076) サポート・イベント */
export default {
  number: 'hBP05-076',
  ai: { roleTags: ['finisher'], synergyWith: { names: ['癒月ちょこ'] } },
  support: {
    *run(ctx) {
      yield* ctx.addTurnBuff({ select: 'choose', kind: 'artsPlus', amount: 10, title: 'アーツ+10するホロメンを選択' });
      yield* ctx.addTurnBuff({
        target: { name: '癒月ちょこ', level: '2nd' },
        select: 'choose',
        kind: 'artsPlus',
        amount: 10,
        title: 'さらにアーツ+10する2ndの〈癒月ちょこ〉を選択',
      });
    },
  },
};
