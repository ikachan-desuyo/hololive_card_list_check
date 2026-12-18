/** 森カリオペ (hBP06-059) 青・1st */
export default {
  number: 'hBP06-059',
  ai: { roleTags: ['ramp'], synergyWith: { tags: ['EN'] } },
  bloomEffect: {
    name: 'お泊りパーリナイ!',
    *run(ctx) {
      if (ctx.findHolomems('self', { tag: 'EN' }).length < 3) return;
      yield* ctx.searchCheerDeckAndSend({
        match: { kind: 'cheer', color: ['青', '紫'] },
        count: 1,
        title: '青エールか紫エールを選択（エールデッキ）',
      });
    },
  },
};
