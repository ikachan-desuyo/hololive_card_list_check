/**
 * 領域操作プリミティブ（LIFO 領域: holoPower / life）
 *
 * 総合ルール ver.1.10.1 準拠:
 *   - 4.1.3.2: カードを重ねる領域では、新しく置かれたカードが上になる
 *   - 4.10 / Q153 / Q184 / Q185: ライフは新しく置かれた（上にある）カードから公開・消費する（LIFO）
 *   - 4.15 / Q156 / Q181 / Q182: ホロパワーは新しく置かれた（上にある）カードからアーカイブ・手札化等する（LIFO）
 *
 * 配列規約:
 *   - 末尾 (arr[arr.length - 1]) が「一番上（最新）」
 *   - 先頭 (arr[0]) が「一番下（最古）」
 */

// ---- ホロパワー (4.15) ----

/** ホロパワーの一番上（最新）に1枚置く (4.1.3.2 / 4.15) */
export function pushHoloPower(player, card) {
  if (!card) return null;
  player.holoPower.push(card);
  return card;
}

/** ホロパワーの一番下（最古）に1枚置く */
export function pushHoloPowerBottom(player, card) {
  if (!card) return null;
  player.holoPower.unshift(card);
  return card;
}

/** ホロパワーの一番上（最新）を参照する（取り出さない） */
export function peekTopHoloPower(player) {
  const hp = player.holoPower;
  return hp.length > 0 ? hp[hp.length - 1] : null;
}

/** ホロパワーの上（最新）から1枚取り出す (LIFO / 4.15, Q156, Q182) */
export function popHoloPowerOne(player) {
  return player.holoPower.length > 0 ? player.holoPower.pop() : null;
}

/**
 * ホロパワーの上（最新）から最大 n 枚取り出す (LIFO / 4.15, Q156, Q182)。
 * 戻り値は「一番上から順（新しく置かれた順）」の配列。
 */
export function popHoloPower(player, n = 1) {
  if (n <= 0 || player.holoPower.length === 0) return [];
  const take = Math.min(n, player.holoPower.length);
  const removed = player.holoPower.splice(player.holoPower.length - take, take);
  removed.reverse();
  return removed;
}

/** ホロパワーの上（最新）から n 枚をアーカイブし、アーカイブしたカード配列を返す (8.5 / 12.1.3) */
export function archiveHoloPower(player, n = 1) {
  const removed = popHoloPower(player, n);
  if (removed.length > 0) player.archive.push(...removed);
  return removed;
}

// ---- ライフ (4.10) ----

/** ライフの一番上（最新）に1枚置く (4.1.3.2 / 4.10) */
export function pushLife(player, card) {
  if (!card) return null;
  player.life.push(card);
  return card;
}

/** ライフの一番下（最古）に1枚置く */
export function pushLifeBottom(player, card) {
  if (!card) return null;
  player.life.unshift(card);
  return card;
}

/** ライフの一番上（最新）を参照する（取り出さない） */
export function peekTopLife(player) {
  const life = player.life;
  return life.length > 0 ? life[life.length - 1] : null;
}

/** ライフの上（最新）から1枚取り出す (LIFO / 4.10, Q153, Q185) */
export function popLife(player) {
  return player.life.length > 0 ? player.life.pop() : null;
}

/**
 * ライフのセットアップ配置 (6.2.1.11 / 4.1.3.2):
 * エールデッキの上から1枚ずつライフエリアに重ねて置く。
 * 先頭に引かれたカードが下 (index 0)、最後に引かれたカードが上 (末尾) になる。
 */
export function setupLifeFromCheerDeck(player, count) {
  const take = Math.min(Math.max(0, count || 0), player.cheerDeck.length);
  const placed = player.cheerDeck.splice(0, take);
  player.life = placed;
  return placed;
}

// ---- ステージ位置移動・移動禁止ガード (5.29 / 4.4) ----

/** modifier が holomem（および ownerIdx）に一致するかの共通判定（targetUid / targetUids / match / fromTurn） */
function modifierHitsHolomem(mod, holomem, ownerIdx, state = null) {
  if (state && mod.fromTurn != null && state.turn < mod.fromTurn) return false;
  if (mod.ownerIdx != null && ownerIdx != null && mod.ownerIdx !== ownerIdx) return false;
  if (mod.targetUid != null && holomem?.uid !== mod.targetUid) return false;
  if (mod.targetUids && (holomem?.uid == null || !mod.targetUids.includes(holomem.uid))) return false;
  if (mod.match && !mod.match(holomem)) return false;
  return true;
}

/** ステージ内の holomem の所有プレイヤーインデックスを返す（見つからなければ -1） */
export function findStageOwnerIdx(state, holomem) {
  if (!state?.players || !holomem) return -1;
  return state.players.findIndex(
    (p) => p.center === holomem || p.collab === holomem || (p.back || []).includes(holomem),
  );
}

/**
 * 5.29: ホロメンが前衛移動禁止（cannotMoveFrontline）を受けているか検査する。
 * ownerIdx 省略時は state.players から所有者を解決する。
 */
export function isFrontlineMoveBlocked(state, holomem, ownerIdx = undefined) {
  if (!state || !holomem) return false;
  const effOwner = ownerIdx != null ? ownerIdx : findStageOwnerIdx(state, holomem);
  const owner = effOwner >= 0 ? state.players[effOwner] : null;
  const isFront = owner ? (owner.center === holomem || owner.collab === holomem) : false;
  return (state.modifiers || []).some((m) => {
    if (m.kind === 'cannotMoveFrontline') {
      if (!isFront && owner) return false;
      return modifierHitsHolomem(m, holomem, effOwner >= 0 ? effOwner : null, state);
    }
    return false;
  });
}

/**
 * 共有解決領域ヘルパー (4.16):
 * 既存の player.revealed と互換を保ちつつ state.revealed にも同期登録する。
 */
export function pushRevealed(state, player, card) {
  if (!card) return null;
  if (player?.revealed && !player.revealed.includes(card)) player.revealed.push(card);
  if (state?.revealed && !state.revealed.includes(card)) state.revealed.push(card);
  return card;
}

export function removeRevealed(state, player, card) {
  if (player?.revealed) {
    const i = player.revealed.indexOf(card);
    if (i !== -1) player.revealed.splice(i, 1);
  }
  if (state?.revealed) {
    const i = state.revealed.indexOf(card);
    if (i !== -1) state.revealed.splice(i, 1);
  }
}
