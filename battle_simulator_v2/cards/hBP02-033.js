/** 宝鐘マリン (hBP02-033) 赤・2nd */
export default {
  number: 'hBP02-033',
  ai: { roleTags: ['recycle', 'removal'] },
  bloomEffect: {
    name: 'ゴシッククィーン',
    *run(ctx) {
      yield* ctx.recoverArchiveToHand({
        match: { kind: 'holomen' },
        optional: true,
        title: '手札に戻すアーカイブのホロメンを選択',
      });
      if (Math.max(0, (ctx.sourceHolomem.stack.length || 1) - 1) >= 3) {
        yield* ctx.dealSpecialDamageTo({
          target: { zone: ['center', 'collab'] },
          amount: 50,
          title: '特殊ダメージ50を与える相手ホロメンを選択（センターかコラボ）',
        });
      }
    },
  },
  arts: {
    'キミたち～？　船長、かわいい？': {
      dmgBonus(ctx) {
        return Math.max(0, (ctx.sourceHolomem?.stack?.length || 1) - 1) * 20;
      },
    },
  },
};
