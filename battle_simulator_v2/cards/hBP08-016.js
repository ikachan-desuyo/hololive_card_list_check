/**
 * ときのそら (hBP08-016) 白・1st・HP180
 * アーツ「Stairway to the Stars」(30): 自〈ときのそら〉3+なら1ドロー
 */
export default {
  number: 'hBP08-016',
  arts: {
    'Stairway to the Stars': {
      *run(ctx) {
        if (ctx.findHolomems('self', { name: 'ときのそら' }).length >= 3) ctx.draw(1);
      },
    },
  },
};
