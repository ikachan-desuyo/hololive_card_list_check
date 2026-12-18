/**
 * 桃鈴ねね (hBP09-088) ホロメン・黄・2nd (HP: 180)
 * ギフト「キミと二度寝」:
 *   自分の推しホロメンが〈桃鈴ねね〉なら、このホロメンは1回に200以上のアーツダメージを受けない。
 *   （Q714-717: 単発判定・合算不可）
 * アーツ「布団にもぐりこんじゃうぞ」(黄黄 100):
 *   自分のアーカイブのエールを自分の#5期生を持つホロメン1～2人に1枚ずつ送る。
 */
export default {
  number: 'hBP09-088',

  onDamageReceivedReplace: {
    id: 'hBP09-088:singleHit200',
    label: 'キミと二度寝（1回に200以上のアーツダメージを受けない）',
    isReduction: true,
    canApply(ev, engine, host, target) {
      if (host !== target || ev.kind !== 'arts' || ev.amount < 200) return false;
      const oshi = engine.state.players[ev.receiverIdx]?.oshi;
      return !!oshi && engine._nameIs(oshi, '桃鈴ねね');
    },
    apply: () => 0,
  },

  arts: {
    '布団にもぐりこんじゃうぞ': {
      *run(ctx) {
        yield* ctx.sendCheerFromArchive({
          target: { tag: '5期生' },
          min: 1,
          max: 2,
          eachTarget: true,
          optional: false,
          title: '#5期生を持つホロメンに1枚ずつ送るエールを選択',
        });
      },
    },
  },

  ai: {
    roleTags: ['wall', 'ramp', 'recycle'],
    synergyWith: { names: ['桃鈴ねね'], tags: ['5期生'] },
  },
};
