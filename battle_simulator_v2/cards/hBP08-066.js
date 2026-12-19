/**
 * 鷹嶺ルイ (hBP08-066) 紫・2nd・HP200
 * コラボエフェクト「そんなに顔赤い？」: アーカイブのサポート1枚をデッキ上に戻せる
 * アーツ「酔い、覚ましていこ？」(60+): 手札1〜2枚アーカイブ可→1枚につき+20
 */
export default {
  number: 'hBP08-066',
  ai: { collabValue: ({ player }) => (player.archive.some((c) => c.kind === 'support') ? 40 : 0) },
  collabEffect: {
    name: 'そんなに顔赤い？',
    *run(ctx) {
      yield* ctx.returnCardsToDeck({
        from: 'archive', match: { kind: 'support' },
        count: 1, dest: 'top', order: false, optional: true,
        title: 'デッキの上に戻すサポートカードを選択',
      });
    },
  },
  arts: {
    '酔い、覚ましていこ？': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'hand', min: 1, max: 2, optional: true,
          title: 'アーカイブする手札を選択（1枚につきこのアーツ+20／1～2枚）',
        });
        if (paid.paid && paid.count > 0) ctx.addArtBonus(paid.count * 20, `手札${paid.count}枚をアーカイブ`);
      },
    },
  },
};
