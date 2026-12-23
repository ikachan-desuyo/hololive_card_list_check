/** 虎金妃笑虎 Buzz 1st（hBP10-083） */
export default {
  number: 'hBP10-083',
  bloomEffect: {
    name: '仲間たちに笑顔を',
    *run(ctx) {
      yield* ctx.moveCheers({
        to: { excludeSelf: true, allTags: ['FLOW', 'GLOW'] },
        min: 1,
        max: 2,
        distribute: true,
        optional: true,
      });
    },
  },
  arts: {
    '笑いに捧げた人生': {
      *run(ctx) {
        const paid = yield* ctx.payCost({
          type: 'selfCheer',
          count: 2,
          optional: true,
          costReward: { drawCards: 2 },
          title: 'エール2枚をアーカイブして2枚引きますか？',
        });
        if (paid.paid) ctx.draw(2);
      },
    },
  },
  ai: { roleTags: ['ramp', 'draw'], synergyWith: { names: ['虎金妃笑虎'], tags: ['FLOW', 'GLOW'] } },
};
