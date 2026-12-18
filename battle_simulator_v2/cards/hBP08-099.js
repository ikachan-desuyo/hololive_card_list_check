/**
 * HOLOTORI (hBP08-099) サポート・イベント
 * [T1] モード選択:
 *   A: 自#トリのエール1枚アーカイブ→2ドロー＆手札1枚デッキ下
 *   B: アーカイブのエール1枚を自#トリへ送る
 */
const ONCE_KEY = 'support:HOLOTORI';
const canModeA = (ctx) => ctx.findHolomems('self', { tag: 'トリ', cheerCount: { gte: 1 } }).length > 0;
const canModeB = (ctx) => ctx.hasCards('archive', { kind: 'cheer' }) && ctx.findHolomems('self', { tag: 'トリ' }).length > 0;

export default {
  number: 'hBP08-099',
  ai: { supportValue: () => 28, cheerGain: 1 },
  support: {
    canUse: (ctx) => !ctx.oncePerTurnUsed(ONCE_KEY) && (canModeA(ctx) || canModeB(ctx)),
    *run(ctx) {
      ctx.markOncePerTurn(ONCE_KEY);
      yield* ctx.chooseMode([
        {
          label: '能力A（トリのエールをアーカイブ→2枚引き→1枚をデッキ下へ）',
          canUse: canModeA,
          *run(c) {
            const paid = yield* c.payCost({
              type: 'stageCheer', from: { tag: 'トリ' }, count: 1,
              title: 'アーカイブする#トリホロメンのエールを選択',
            });
            if (!paid.paid) return;
            c.draw(2);
            yield* c.returnCardsToDeck({
              from: 'hand', count: 1, dest: 'bottom', order: false,
              title: 'デッキの下に戻す手札を選択',
            });
          },
        },
        {
          label: '能力B（アーカイブのエール1枚をトリに送る）',
          canUse: canModeB,
          *run(c) {
            yield* c.sendCheerFromArchive({
              target: { tag: 'トリ' }, count: 1,
              title: '#トリホロメンに送るエールを選択（アーカイブ）',
            });
          },
        },
      ], { title: 'HOLOTORI: 使う能力を選択' });
    },
  },
};
