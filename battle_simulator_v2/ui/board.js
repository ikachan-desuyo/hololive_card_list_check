/**
 * 盤面レンダリング（エンジンの state → DOM）
 *
 * 毎回フル再描画するシンプルな実装。
 * - ドラッグ&ドロップ用の識別子を data 属性で付与する:
 *     data-src  = "side:zone:index"（掴める対象。例 "0:hand:2", "0:back:1", "0:center:0"）
 *     data-drop = "side:zone:..."（落とせる場所。例 "0:zone:back", "1:mem:center:0"）
 * - クリックでカード詳細（インスペクタ）を開くため hooks.onInspect を呼ぶ
 */

const SLEEVE = 'images/card_sleeve.jpg'; // 公式カード裏面
import { registerInspectTarget, wasRecentLongPress } from './inspector.js';

const CHEER_COLOR_CLASS = {
  '白': 'color-white',
  '緑': 'color-green',
  '赤': 'color-red',
  '青': 'color-blue',
  '紫': 'color-purple',
  '黄': 'color-yellow',
  '無色': 'color-colorless',
};

const ATTACH_TYPE_ICON = {
  'ツール': '🔧',
  'マスコット': '🧸',
  'ファン': '📣',
};

function el(tag, className, parent) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (parent) parent.appendChild(e);
  return e;
}

/** エールの色別枚数サマリーピルを生成 */
function renderCheerSummary(cheers, parent, zIndex) {
  if (!cheers || cheers.length === 0) return;
  const counts = new Map();
  for (const ch of cheers) {
    const color = ch?.color || '無色';
    counts.set(color, (counts.get(color) || 0) + 1);
  }
  const pill = el('div', 'cheer-summary', parent);
  pill.style.zIndex = String(zIndex);
  const titleParts = [];
  for (const [color, count] of counts.entries()) {
    const item = el('span', 'cheer-summary-item', pill);
    el('span', `cheer-dot ${CHEER_COLOR_CLASS[color] || 'color-colorless'}`, item);
    const num = el('span', 'cheer-summary-count', item);
    num.textContent = String(count);
    titleParts.push(`${color}×${count}`);
  }
  pill.title = `エール合計 ${cheers.length}: ${titleParts.join(' / ')}`;
}

/** 山札系の「厚み」: 枚数に応じた多段シャドウ */
function stackShadow(count) {
  const layers = Math.min(8, Math.ceil(count / 6));
  const shadows = [];
  for (let i = 1; i <= layers; i++) {
    shadows.push(`${i * 1.5}px ${i * 1.5}px 0 rgba(8, 9, 20, 0.9)`);
  }
  return shadows.join(', ');
}

function cardEl(card, opts = {}, hooks = null) {
  const e = el('div', 'card');
  if (opts.faceDown || !card) {
    e.classList.add('facedown');
  } else {
    if (card.imageUrl) {
      const img = document.createElement('img');
      img.src = card.imageUrl;
      img.alt = card.name;
      img.loading = 'lazy';
      img.draggable = false;
      e.appendChild(img);
    }
    e.dataset.preview = card.imageUrl || '';
    e.dataset.previewName = card.name;
    if (hooks?.previewSummary) {
      const sum = hooks.previewSummary(card);
      if (sum) e.dataset.previewSummary = sum;
    }
    if (card.number) e.dataset.cardNumber = card.number;
  }
  return e;
}

/** カード隅の小さな詳細インスペクタボタン（左クリックで常に詳細表示） */
function addInspectButton(parent, onInspectDetail) {
  const btn = el('button', 'inspect-btn', parent);
  btn.type = 'button';
  btn.textContent = 'i';
  btn.title = 'カード詳細（右クリックでも開けます）';
  btn.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    onInspectDetail();
  });
  return btn;
}

/** ステージのホロメン1人（スタックの厚み・エール・付けたサポートを可視化） */
function holomemEl(holomem, sideIdx, zone, index, hooks) {
  const group = el('div', 'holomem-group');
  group.dataset.drop = `${sideIdx}:mem:${zone}:${index}`;
  group.dataset.src = `${sideIdx}:${zone}:${index}`;
  if (holomem.stack[0]?.number && !holomem.faceDown) group.dataset.cardNumber = holomem.stack[0].number;
  if (holomem.rested) group.classList.add('rested');

  // 重なっている下のカード（Bloom元）: 上端を少しずつ見せて厚みを出す
  const lower = holomem.stack.slice(1);
  lower.forEach((card, i) => {
    const under = cardEl(card, { faceDown: holomem.faceDown }, hooks);
    under.classList.add('stack-under');
    under.style.transform = `translateY(${-7 * (lower.length - i)}px)`;
    under.style.zIndex = String(i);
    group.appendChild(under);
  });

  // 本体（一番上のカード）
  const main = cardEl(holomem.stack[0], { faceDown: holomem.faceDown }, hooks);
  main.classList.add('holomem-main');
  main.style.zIndex = String(lower.length + 3);
  group.appendChild(main);

  // 付いているエール（ホロメンの下側に横ファン表示: 色帯・イラスト・枚数をはっきり視認）
  const maxCheerShow = 5;
  const showCheers = holomem.cheers.slice(0, maxCheerShow);
  if (!holomem.faceDown && showCheers.length > 0) {
    const cheerRow = el('div', 'cheer-fan', group);
    cheerRow.style.zIndex = String(lower.length + 1);
    const cheerCount = showCheers.length;
    cheerRow.style.setProperty('--cheer-count', String(cheerCount));
    const step = cheerCount <= 1 ? 0 : Math.min(20, Math.round(78 / (cheerCount - 1)));
    const totalW = 44 + step * Math.max(0, cheerCount - 1);
    const startLeft = Math.round((92 - totalW) / 2);
    showCheers.forEach((cheer, i) => {
      const colorCls = CHEER_COLOR_CLASS[cheer.color] || 'color-colorless';
      const mini = el('div', `mini-card cheer-mini ${colorCls}`, cheerRow);
      mini.style.setProperty('--cheer-idx', String(i));
      if (cheer.imageUrl) {
        const img = document.createElement('img');
        img.src = cheer.imageUrl;
        img.alt = cheer.name;
        img.draggable = false;
        mini.appendChild(img);
      }
      mini.style.left = `${startLeft + i * step}px`;
      mini.style.zIndex = String(i + 1);
      mini.dataset.preview = cheer.imageUrl || '';
      mini.dataset.previewName = cheer.name;
      if (cheer.number) mini.dataset.cardNumber = cheer.number;
      if (hooks?.previewSummary) mini.dataset.previewSummary = hooks.previewSummary(cheer);
      const cheerDetail = () => ({
        title: `${cheer.name}（${holomem.stack[0].name} に装着中）`,
        sections: [{ label: 'エール', cards: [cheer] }],
      });
      mini.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (wasRecentLongPress()) return;
        hooks.onInspect(cheerDetail());
      });
      registerInspectTarget(mini, cheerDetail);
      mini.addEventListener('click', (ev) => {
        if (group.classList.contains('choice-target') || group.classList.contains('click-drop-ok')) return;
        ev.stopPropagation();
        hooks.onInspect(cheerDetail());
      });
    });
  }
  if (holomem.cheers.length > maxCheerShow) {
    const more = el('div', 'badge cheers-more', group);
    more.textContent = `+${holomem.cheers.length - maxCheerShow}`;
    more.title = `エール合計 ${holomem.cheers.length}枚`;
    more.style.zIndex = String(lower.length + 7);
  }
  if (!holomem.faceDown && holomem.cheers.length > 0) {
    renderCheerSummary(holomem.cheers, group, lower.length + 7);
  }

  // 付いているサポート（ツール/マスコット/ファン: 右横にイラスト上部と種別アイコンがしっかり見えるサイズで並べて覗かせる）
  const maxAttachShow = 4;
  if (!holomem.faceDown && holomem.attachments.length > 0) {
    const attachRow = el('div', 'attach-fan', group);
    attachRow.style.zIndex = String(lower.length + 2);
    holomem.attachments.slice(0, maxAttachShow).forEach((att, i) => {
      const mini = el('div', 'mini-card attach-mini', attachRow);
      if (att.imageUrl) {
        const img = document.createElement('img');
        img.src = att.imageUrl;
        img.alt = att.name;
        img.draggable = false;
        mini.appendChild(img);
      }
      const kindIcon = ATTACH_TYPE_ICON[att.supportType] || '📎';
      const iconEl = el('span', 'attach-type-icon', mini);
      iconEl.textContent = kindIcon;
      iconEl.title = `${att.supportType || 'サポート'}: ${att.name}`;
      mini.style.setProperty('--attach-idx', String(i));
      mini.style.left = `${i * 22}px`;
      mini.style.top = `${i * 8}px`;
      mini.style.zIndex = String(maxAttachShow - i);
      mini.dataset.preview = att.imageUrl || '';
      mini.dataset.previewName = att.name;
      if (att.number) mini.dataset.cardNumber = att.number;
      if (hooks?.previewSummary) mini.dataset.previewSummary = hooks.previewSummary(att);
      const attDetail = () => ({
        title: `${att.name}〔${att.supportType || 'サポート'}〕`,
        sections: [
          { label: `${att.supportType || 'サポート'}（${holomem.stack[0].name} に装着中）`, cards: [att] },
        ],
      });
      mini.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (wasRecentLongPress()) return;
        hooks.onInspect(attDetail());
      });
      registerInspectTarget(mini, attDetail);
      mini.addEventListener('click', (ev) => {
        // 選択モード（choice-target / click-drop-ok）中はホストのクリック選択を優先する
        if (group.classList.contains('choice-target') || group.classList.contains('click-drop-ok')) return;
        ev.stopPropagation();
        hooks.onInspect(attDetail());
      });
    });
  }
  if (holomem.attachments.length > maxAttachShow) {
    const moreAtt = el('div', 'badge attach-more', group);
    moreAtt.textContent = `+${holomem.attachments.length - maxAttachShow}`;
    moreAtt.title = `装着サポート合計 ${holomem.attachments.length}枚`;
    moreAtt.style.zIndex = String(lower.length + 7);
  }

  // HPバッジ（残りHP/最大HP＋細いカラーHPゲージバー。無傷でも常に表示する）
  {
    const maxHp = hooks.effectiveHp ? hooks.effectiveHp(holomem) : (holomem.stack[0].hp ?? 0);
    if (maxHp > 0 && !holomem.faceDown) {
      const remain = Math.max(0, maxHp - holomem.damage);
      const ratio = Math.max(0, Math.min(1, remain / maxHp));
      const b = el('div', 'badge damage', group);
      const txt = el('span', 'hp-text', b);
      txt.textContent = `${remain}/${maxHp}`;
      const bar = el('span', 'hp-gauge', b);
      const fill = el('span', 'hp-gauge-fill', bar);
      fill.style.width = `${Math.round(ratio * 100)}%`;
      if (ratio <= 0.3) b.classList.add('hp-low');
      else if (ratio <= 0.6) b.classList.add('hp-mid');
      b.style.zIndex = String(lower.length + 4);
    }
  }

  // 状態・継続効果バッジ群（左上に縦並びで重ね、互いに被らないように整理）
  if (!holomem.faceDown) {
    const statusItems = [];

    // アーツ補正バッジ（継続効果・装着・アウラ等によるアーツ±N）
    if (hooks.artsBonus && (holomem.stack[0].arts || []).length) {
      const bonus = hooks.artsBonus(holomem, sideIdx) || 0;
      if (bonus !== 0) {
        statusItems.push({
          cls: 'arts-mod' + (bonus < 0 ? ' neg' : ''),
          text: `⚔${bonus > 0 ? '+' : ''}${bonus}`,
          title: `継続効果でアーツ${bonus > 0 ? '+' : ''}${bonus}`,
        });
      }
    }

    // バトンタッチ必要コスト変化バッジ（センターのみ）
    if (zone === 'center' && hooks.batonDelta) {
      const d = hooks.batonDelta(holomem, sideIdx) || 0;
      if (d !== 0) {
        statusItems.push({
          cls: 'baton-mod' + (d < 0 ? ' down' : ''),
          text: `🔁${d > 0 ? '+' : ''}${d}`,
          title: `継続効果でバトンタッチ必要エール${d > 0 ? '+' : ''}${d}`,
        });
      }
    }

    // 追加の継続効果・状態バッジ（フック提供時）
    if (hooks.statusBadges) {
      for (const item of hooks.statusBadges(holomem, sideIdx, zone, index) || []) {
        if (item && item.text) statusItems.push(item);
      }
    }

    if (statusItems.length > 0) {
      const wrap = el('div', 'status-badges', group);
      wrap.style.zIndex = String(lower.length + 5);
      for (const item of statusItems) {
        const badge = el('div', `badge ${item.cls || 'status-pill'}`, wrap);
        badge.textContent = item.text;
        if (item.title) badge.title = item.title;
      }
    }
  }

  const buildDetail = () => ({
    title: `${holomem.stack[0].name}（${zone === 'center' ? 'センター' : zone === 'collab' ? 'コラボ' : 'バック'}）`,
    sections: [
      { label: holomem.stack.length > 1 ? 'ホロメン（上から順）' : 'ホロメン', cards: holomem.stack },
      ...(holomem.cheers.length ? [{ label: `エール (${holomem.cheers.length})`, cards: holomem.cheers }] : []),
      ...(holomem.attachments.length ? [{ label: 'サポート', cards: holomem.attachments }] : []),
    ],
    modifiers: hooks.holomemModifiers ? hooks.holomemModifiers(holomem, sideIdx, zone) : null,
    effectiveBaton: hooks.effectiveBaton ? hooks.effectiveBaton(holomem, sideIdx) : null,
    note: (() => {
      const maxHp = hooks.effectiveHp ? hooks.effectiveHp(holomem) : (holomem.stack[0].hp ?? 0);
      const base = holomem.stack[0].hp ?? 0;
      const bonus = maxHp - base;
      return `残りHP: ${Math.max(0, maxHp - holomem.damage)}/${maxHp}` +
        `${bonus !== 0 ? `（基礎${base}${bonus > 0 ? '+' : ''}${bonus}）` : ''}` +
        `（累計ダメージ${holomem.damage}）${holomem.rested ? '（お休み中）' : ''}`;
    })(),
  });

  if (!holomem.faceDown) {
    const ib = addInspectButton(group, () => hooks.onInspect(buildDetail()));
    ib.style.zIndex = String(lower.length + 6);
    registerInspectTarget(group, buildDetail);
  }

  // 右クリックで確実にカード詳細インスペクタ
  group.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (holomem.faceDown || wasRecentLongPress()) return;
    hooks.onInspect(buildDetail());
  });

  // 左クリック: 行動可能ならコンテキスト行動メニュー、なければ詳細
  group.addEventListener('click', (e) => {
    e.stopPropagation();
    if (holomem.faceDown) return;
    const detail = buildDetail();
    if (hooks.onCardClick) {
      hooks.onCardClick({
        kind: 'holomem',
        sideIdx,
        zone,
        index,
        src: group.dataset.src,
        card: holomem.stack[0],
        holomem,
        event: e,
        el: group,
        detail,
      });
    } else {
      hooks.onInspect(detail);
    }
  });

  return group;
}

function zoneEl(className, label, parent, dropKey) {
  const z = el('div', `zone ${className}`, parent);
  const l = el('span', 'zone-label', z);
  l.textContent = label;
  if (dropKey) z.dataset.drop = dropKey;
  return z;
}

function pileEl(count, opts = {}) {
  const e = el('div', `pile ${opts.className || ''}`);
  e.style.backgroundImage = `url(${SLEEVE})`;
  if (count > 0) e.style.boxShadow = stackShadow(count);
  const n = el('span', 'pile-count', e);
  n.textContent = count;
  if (count === 0) e.classList.add('empty');
  return e;
}

/** 片側プレイヤーの盤面を描画 */
export function renderSide(container, p, sideIdx, hooks) {
  container.innerHTML = '';
  container.dataset.drop = `${sideIdx}:zone:table`; // サポート使用などの「場に出す」ドロップ先
  container.dataset.playerIdx = String(sideIdx);

  // ライフ（カード自体は横向き、縦に少しずつ重ねて表示＋残り枚数バッジ）
  const life = zoneEl('life', 'ライフ', container);
  for (let i = 0; i < p.life.length; i++) {
    const slot = el('div', 'life-slot', life);
    el('div', 'life-inner', slot);
  }
  const lifeCount = el('span', 'pile-count life-count', life);
  lifeCount.textContent = `♥ ${p.life.length}`;
  lifeCount.title = `残りライフ: ${p.life.length}枚`;
  if (p.life.length <= 1) lifeCount.classList.add('life-low');
  else if (p.life.length <= 2) lifeCount.classList.add('life-mid');

  const collab = zoneEl('collab', 'コラボ', container, `${sideIdx}:zone:collab`);
  if (p.collab) collab.appendChild(holomemEl(p.collab, sideIdx, 'collab', 0, hooks));

  const center = zoneEl('center', 'センター', container, `${sideIdx}:zone:center`);
  if (p.center) center.appendChild(holomemEl(p.center, sideIdx, 'center', 0, hooks));

  const oshi = zoneEl('oshi', '推し', container);
  if (p.oshi) {
    const oc = cardEl(p.oshi, {}, hooks);
    const oshiDetail = () => ({
      title: `推しホロメン: ${p.oshi.name}`,
      sections: [{ label: '推しホロメン', cards: [p.oshi] }],
    });
    // 推しスキルが発動可能なら金色に光らせる（クリックでスキル選択）
    if (hooks.oshiCanAct?.(sideIdx)) oc.classList.add('can-act');
    addInspectButton(oc, () => hooks.onInspect(oshiDetail()));
    registerInspectTarget(oc, oshiDetail);
    oc.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (wasRecentLongPress()) return;
      hooks.onInspect(oshiDetail());
    });
    oc.addEventListener('click', (e) => {
      e.stopPropagation();
      if (hooks.onOshi) hooks.onOshi(sideIdx, p.oshi, e);
      else hooks.onInspect(oshiDetail());
    });
    oshi.appendChild(oc);
  }

  // ホロパワーはプレイシート準拠でカードを横向きに置く
  const holopower = zoneEl('holopower', 'ホロパワー', container);
  const hpPile = el('div', 'pile landscape');
  el('div', 'pile-rot', hpPile);
  if (p.holoPower.length > 0) hpPile.style.filter = `drop-shadow(2px 2px 0 rgba(8,9,20,0.9))`;
  else hpPile.classList.add('empty');
  const hpCount = el('span', 'pile-count', hpPile);
  hpCount.textContent = p.holoPower.length;
  holopower.appendChild(hpPile);

  const deck = zoneEl('deck', 'デッキ', container, `${sideIdx}:zone:deck`);
  deck.appendChild(pileEl(p.deck.length));

  const backs = zoneEl('backs', 'バック', container, `${sideIdx}:zone:back`);
  p.back.forEach((h, i) => backs.appendChild(holomemEl(h, sideIdx, 'back', i, hooks)));

  const cheer = zoneEl('cheerdeck', 'エールデッキ', container);
  cheer.appendChild(pileEl(p.cheerDeck.length));

  // 公開中のカード（エールステップ/ライフ処理で移動先選択中のカード）
  if (p.revealed.length > 0) {
    const rev = zoneEl('revealed', '公開中', container);
    p.revealed.forEach((card, i) => {
      const c = cardEl(card, {}, hooks);
      c.dataset.src = `${sideIdx}:revealed:${i}`;
      c.classList.add('revealed-card');
      rev.appendChild(c);
    });
  }

  // アーカイブ（クリックで一覧）
  const archive = zoneEl('archive', 'アーカイブ', container);
  const ar = el('div', 'pile archive-pile', archive);
  if (p.archive.length > 0) {
    const last = p.archive[p.archive.length - 1];
    if (last.imageUrl) {
      const img = document.createElement('img');
      img.src = last.imageUrl;
      img.alt = last.name;
      img.draggable = false;
      ar.appendChild(img);
    }
    ar.style.boxShadow = stackShadow(p.archive.length);
  } else {
    ar.classList.add('empty');
  }
  const n = el('span', 'pile-count', ar);
  n.textContent = p.archive.length;
  ar.addEventListener('click', (e) => {
    e.stopPropagation();
    hooks.onArchive(sideIdx);
  });
}

/** 手札を描画（acting player のもの） */
export function renderHand(container, hand, sideIdx, hooks) {
  container.innerHTML = '';
  hand.forEach((card, i) => {
    const e = cardEl(card, {}, hooks);
    e.dataset.src = `${sideIdx}:hand:${i}`;
    const detail = { title: card.name, sections: [{ label: '手札', cards: [card] }] };
    addInspectButton(e, () => hooks.onInspect(detail));
    registerInspectTarget(e, () => detail);
    e.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (wasRecentLongPress()) return;
      hooks.onInspect(detail);
    });
    e.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (hooks.onCardClick) {
        hooks.onCardClick({
          kind: 'hand',
          sideIdx,
          zone: 'hand',
          index: i,
          src: e.dataset.src,
          card,
          event: ev,
          el: e,
          detail,
        });
      } else {
        hooks.onInspect(detail);
      }
    });
    container.appendChild(e);
  });
}

/** 相手の手札。通常は裏向きミニカード（枚数のみ）。showFaces=true（観戦時）は表向きで中身を見せる。 */
export function renderOppHand(container, handOrCount, showFaces = false) {
  container.innerHTML = '';
  if (showFaces && Array.isArray(handOrCount)) {
    for (const card of handOrCount) {
      const c = el('div', 'mini-face', container);
      c.style.backgroundImage = `url(${card.imageUrl || card.image_url || ''})`;
      c.title = card.name || '';
    }
    return;
  }
  const count = Array.isArray(handOrCount) ? handOrCount.length : handOrCount;
  for (let i = 0; i < count; i++) {
    const c = el('div', 'mini-back', container);
    c.style.backgroundImage = `url(${SLEEVE})`;
  }
}
