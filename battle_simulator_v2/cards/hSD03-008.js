/** 猫又おかゆ (hSD03-008) 青・1st・HP240・Buzz */
const TARGET_NAMES = ['鷹嶺ルイ', '大神ミオ', '白上フブキ', 'ラプラス・ダークネス', '戌神ころね'];

export default {
  number: 'hSD03-008',
  auraArtsPlus: (src, target, engine) =>
    engine._zoneOf(src) === 'center' && TARGET_NAMES.some((n) => engine._nameIs(target.stack[0], n)) ? 20 : 0,
};
