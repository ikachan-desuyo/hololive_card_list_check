/**
 * デッキ一覧の取得とデッキ構成の解決（test_deck/ + localStorage の保存デッキ）
 */

// test_deck/ にあるデッキ一覧の取得に失敗した時のフォールバック（通常は manifest.json を読む）
export const TEST_DECKS_FALLBACK = ['ラミィデッキ', 'あの青空のせいだ', 'ジジ', 'FUWAMOCO'];

/** 選択候補となるデッキ一覧（テストデッキ＋保存デッキ）を取得する */
export async function loadDeckSources() {
  const sources = [];
  // test_deck/ の実在デッキを manifest.json（ディレクトリから生成）から取得。失敗時はフォールバック。
  let testDecks = TEST_DECKS_FALLBACK;
  try {
    const res = await fetch('battle_simulator_v2/test_deck/manifest.json', { cache: 'no-store' });
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length) testDecks = list;
    }
  } catch { /* フォールバックを使う */ }
  for (const name of testDecks) {
    sources.push({ label: `テスト: ${name}`, key: `test:${name}` });
  }
  try {
    const saved = JSON.parse(localStorage.getItem('deckData') || '{}');
    for (const name of Object.keys(saved)) {
      sources.push({ label: `保存デッキ: ${name}`, key: `saved:${name}` });
    }
  } catch { /* localStorage 不正は無視 */ }
  return sources;
}

/** デッキキー（'test:名' / 'saved:名' / 接頭辞なし）からデッキ構成オブジェクトを解決する */
export async function resolveDeckMap(key) {
  const i = key.indexOf(':');
  const kind = i >= 0 ? key.slice(0, i) : null; // 'test' / 'saved' / null(接頭辞なし)
  const name = i >= 0 ? key.slice(i + 1) : key;
  // 接頭辞 test: または接頭辞なし（リプレイの素のデッキ名等）→ まずテストデッキを試す。
  if (kind === 'test' || kind === null) {
    const res = await fetch(`battle_simulator_v2/test_deck/${encodeURIComponent(name)}.json`);
    if (res.ok) return res.json();
    if (kind === 'test') throw new Error(`テストデッキの読み込みに失敗: ${name}`);
    // 接頭辞なしはテストに無ければ保存デッキへフォールバック
  }
  const saved = JSON.parse(localStorage.getItem('deckData') || '{}');
  if (!saved[name]) throw new Error(`デッキが見つかりません: ${name}`);
  return saved[name];
}
