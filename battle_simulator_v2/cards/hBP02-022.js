/** パヴォリア・レイネ (hBP02-022) 緑・1st */
export default {
  number: 'hBP02-022',
  ai: { roleTags: ['search'], synergyWith: { names: ['Tatang'] } },
  bloomEffect: {
    name: 'What AreYou Waiting For?',
    *run(ctx) {
      yield* ctx.searchDeckToHand({
        match: { name: 'Tatang' },
        title: '手札に加える〈Tatang〉を選択',
      });
    },
  },
  arts: {
    'Spicy Night': {
      dmgBonus(ctx) {
        return ctx.ownStageCheerColors().length >= 2 ? 20 : 0;
      },
    },
  },
};
