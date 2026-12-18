/** ときのそら (hSD01-006) 白・1st・HP240・Buzz */
export default {
  number: 'hSD01-006',
  arts: {
    'SorAZ シンパシー': {
      dmgBonus: (ctx) => (ctx.findHolomems('self', { name: 'AZKi' }).length > 0 ? 50 : 0),
    },
  },
};
