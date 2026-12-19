/**
 * 博衣こより (hEB01-023) 2nd・黄・#サマー
 * ブルームエフェクト「助手くんお待ちかね、こよの水着姿だよ！」:
 *   自分のアーカイブの〈博衣こより〉1～4枚を好きな順でデッキの下に戻せる。
 *   4枚戻したなら、自分のアーカイブの#こよラボを持つサポートカード1枚を自分の〈博衣こより〉に付けられる。
 * アーツ「こよ以外見えなくしちゃった！♡」50:
 *   自分の手札が自分のステージの〈こよりの助手くん〉の枚数と同じになるまで、自分のデッキを引く。
 */
export default {
  number: 'hEB01-023',
  bloomEffect: {
    name: '助手くんお待ちかね、こよの水着姿だよ！',
    *run(ctx) {
      const returned = yield* ctx.returnCardsToDeck({
        from: 'archive',
        match: { name: '博衣こより' },
        min: 0,
        max: 4,
        dest: 'bottom',
        order: true,
        optional: true,
        title: 'デッキの下に戻すアーカイブの〈博衣こより〉を選択（1～4枚）',
      });
      if (returned.length === 4) {
        yield* ctx.recoverArchiveToAttach({
          match: { kind: 'support', tag: 'こよラボ' },
          target: { name: '博衣こより' },
          count: 1,
          optional: true,
          triggerAttach: true,
        });
      }
    },
  },
  arts: {
    'こよ以外見えなくしちゃった！♡': {
      *run(ctx) {
        const assistantCount = ctx.holomems('self').reduce(
          (sum, e) => sum + (e.holomem.attachments || []).filter((a) => ctx.nameIs(a, 'こよりの助手くん')).length,
          0,
        );
        ctx.drawUntil(assistantCount);
      },
    },
  },
  ai: {
    bloomValue: ({ engine, player }) => (player.archive.some((c) => engine._nameIs(c, '博衣こより')) ? 18 : 0),
    roleTags: ['recycle', 'draw'],
    synergyWith: { names: ['博衣こより', 'こよりの助手くん'], tags: ['こよラボ'] },
  },
};
