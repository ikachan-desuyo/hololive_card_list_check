/**
 * 常闇トワのブレイクマイク (hBP09-108) サポート・ツール
 * このツールが付いている〈常闇トワ〉のアーツ+20。
 * ◆2nd〈常闇トワ〉に付いていたら能力追加:
 *   このホロメンに付いている青エールすべては、紫エールとしても扱う。
 */
export default {
  number: 'hBP09-108',

  attached: {
    artsPlus(holomem, engine) {
      return engine._nameIs(holomem.stack?.[0], '常闇トワ') ? 20 : 0;
    },
    cheerColorAlias(holomem, cheer, engine) {
      const top = holomem.stack?.[0];
      if (!top || !engine._nameIs(top, '常闇トワ')) return [];
      if (!engine._hasBloomLevel(holomem, '2nd')) return [];
      return engine._hasColorCard(cheer, '青') ? ['紫'] : [];
    },
  },

  ai: {
    roleTags: ['finisher', 'comboPiece'],
    synergyWith: { names: ['常闇トワ'], tags: ['歌'] },
  },
};
