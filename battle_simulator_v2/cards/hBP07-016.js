/**
 * ベスティア・ゼータ (hBP07-016) 白・Debut・HP120
 * ギフト「Pat the BAZO」: マスコットが付いていればHP+30
 */
export default {
  number: 'hBP07-016',
  auraHpPlus: (src, target) =>
    (src === target && (src.attachments || []).some((a) => a.supportType === 'マスコット') ? 30 : 0),
};
