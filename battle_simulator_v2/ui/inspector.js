/**
 * モーダル・ポップアップ・カード詳細インスペクタ・ホバープレビュー
 */

export function escapeText(s) {
  const d = document.createElement('div');
  d.textContent = s ?? '';
  return d.innerHTML;
}

// アーツ必要コスト（エール）と特攻のアイコン画像（カード一覧と同じ images/ を使用）。
// コストは日本語色（'赤'…'白'/'無色'）、特攻は {color:'紫', value:50} で来る。
export const COST_ICON_IMG = {
  赤: 'images/TCG-ColorArtIcon-Red.png',
  青: 'images/TCG-ColorArtIcon-Blue.png',
  黄: 'images/TCG-ColorArtIcon-Yellow.png',
  緑: 'images/TCG-ColorArtIcon-Green.png',
  紫: 'images/TCG-ColorArtIcon-Purple.png',
  白: 'images/TCG-ColorArtIcon-White.png',
  無色: 'images/TCG-ColorArtIcon-Colorless.png',
};
export const TOKKOU_ICON_IMG = {
  赤: 'images/tokkou_50_red.png',
  青: 'images/tokkou_50_blue.png',
  黄: 'images/tokkou_50_yellow.png',
  緑: 'images/tokkou_50_green.png',
  紫: 'images/tokkou_50_purple.png',
  白: 'images/tokkou_50_white.png',
};

/** 必要エール1個ぶんの表示（対応画像があれば画像、無ければ文字チップ） */
export function costIconHtml(color, size = 18) {
  const src = COST_ICON_IMG[color];
  return src
    ? `<img src="${src}" alt="${escapeText(color)}" class="cost-icon" style="height:${size}px;width:${size}px;object-fit:contain;vertical-align:middle;">`
    : `<span class="cost-chip">${escapeText(color)}</span>`;
}

/** 特攻1件ぶんの表示（+50 は対応画像、それ以外は文字） */
export function tokkouIconHtml(t) {
  const src = t.value === 50 ? TOKKOU_ICON_IMG[t.color] : null;
  return src
    ? `<img src="${src}" alt="特攻:${escapeText(t.color)}+${t.value}" class="tokkou-icon" style="height:26px;object-fit:contain;vertical-align:middle;">`
    : `${escapeText(t.color)}+${t.value}`;
}

/** カード番号の末尾短縮表記（同名別カード識別用: hBP02-042 -> #042） */
export function shortCardNumber(number) {
  if (!number) return '';
  const m = /-([A-Za-z0-9]+)$/.exec(String(number));
  return m ? `#${m[1]}` : String(number);
}

/** カード選択グリッド用の識別ミニバッジHTML */
export function buildCardMiniBadgesHtml(card) {
  if (!card) return '';
  const chips = [];
  if (card.bloomLevel) {
    const lvCls = card.bloomLevel === 'Debut' ? 'lv-debut'
      : card.bloomLevel === '1st' ? 'lv-1st'
      : card.bloomLevel === '2nd' ? 'lv-2nd'
      : 'lv-spot';
    chips.push(`<span class="mini-badge ${lvCls}">${escapeText(card.bloomLevel)}</span>`);
  } else if (card.supportType) {
    chips.push(`<span class="mini-badge lv-support">${escapeText(card.supportType)}</span>`);
    if (card.limited) chips.push('<span class="mini-badge lv-lim">LIM</span>');
  } else if (card.color && card.kind === 'cheer') {
    chips.push(`<span class="mini-badge lv-cheer">${escapeText(card.color)}エール</span>`);
  }
  if (card.hp != null) {
    chips.push(`<span class="mini-badge lv-hp">HP${card.hp}</span>`);
  }
  if (card.life != null) {
    chips.push(`<span class="mini-badge lv-hp">♥${card.life}</span>`);
  }
  const num = shortCardNumber(card.number);
  if (num) {
    chips.push(`<span class="mini-badge lv-num">${escapeText(num)}</span>`);
  }
  return chips.length ? `<div class="choice-card-meta">${chips.join('')}</div>` : '';
}

/** ホバープレビュー用の短い効果テキスト要約 */
export function cardPreviewSummary(card) {
  if (!card) return '';
  const parts = [];
  const head = [];
  if (card.bloomLevel) head.push(card.bloomLevel);
  if (card.supportType) head.push(card.supportType + (card.limited ? '・LIMITED' : ''));
  if (card.color) head.push(card.color);
  if (card.hp != null) head.push(`HP ${card.hp}`);
  if (card.life != null) head.push(`ライフ ${card.life}`);
  if (head.length) parts.push(head.join(' / '));
  for (const kw of (card.keywords || []).slice(0, 2)) {
    const txt = (kw.text || '').replace(/\s+/g, ' ').trim();
    const short = txt.length > 52 ? `${txt.slice(0, 52)}…` : txt;
    parts.push(`《${kw.subtype}》${kw.name || ''}${short ? `: ${short}` : ''}`);
  }
  for (const art of (card.arts || []).slice(0, 2)) {
    const tk = (art.tokkou || []).map((t) => `${t.color}+${t.value}`).join('/');
    parts.push(`⚔ ${art.name} ${art.dmg}${art.dmgPlus ? '+' : ''}${tk ? ` [特攻:${tk}]` : ''}`);
  }
  if (card.oshiStageText) {
    const txt = card.oshiStageText.replace(/\s+/g, ' ').trim();
    parts.push(`推しステージ: ${txt.length > 52 ? `${txt.slice(0, 52)}…` : txt}`);
  }
  for (const sk of (card.oshiSkills || []).slice(0, 2)) {
    const txt = (sk.text || '').replace(/\s+/g, ' ').trim();
    parts.push(`${sk.sp ? 'SP' : ''}推し: ${txt.length > 48 ? `${txt.slice(0, 48)}…` : txt}`);
  }
  if (card.supportText) {
    const txt = card.supportText.replace(/\s+/g, ' ').trim();
    parts.push(txt.length > 76 ? `${txt.slice(0, 76)}…` : txt);
  }
  return parts.join('\n');
}

/** パフォーマンスのアーツ選択肢リッチHTML（右パネル・ポップアップ共通） */
export function formatArtMetaHtml(opt) {
  const m = opt.artMeta;
  if (!m) return escapeText(opt.label || '');
  const costHtml = (m.cost && m.cost.length)
    ? m.cost.map((c) => costIconHtml(c, 15)).join('')
    : '<span class="art-cost-free">無コスト</span>';
  const breakdown = [`基礎${m.baseDmg}`];
  if (m.artBonus > 0) breakdown.push(`<span class="bd-bonus">強化+${m.artBonus}</span>`);
  else if (m.artBonus < 0) breakdown.push(`<span class="bd-red">弱体${m.artBonus}</span>`);
  if (m.hasWeakness && m.weaknessBonus > 0) breakdown.push(`<span class="bd-weak">特攻+${m.weaknessBonus}</span>`);
  const rawSum = Math.max(0, m.baseDmg + (m.artBonus || 0) + (m.weaknessBonus || 0));
  const reduced = rawSum - m.predictedDmg;
  if (reduced > 0) breakdown.push(`<span class="bd-red">軽減-${reduced}</span>`);
  const zoneJa = m.targetZone === 'center' ? 'センター' : m.targetZone === 'collab' ? 'コラボ' : 'バック';
  const atkZoneJa = opt.zone === 'center' ? 'センター' : opt.zone === 'collab' ? 'コラボ' : '';
  return `
    <div class="art-opt-top">
      <span class="art-opt-name">⚔ ${escapeText(m.artName || 'アーツ')}</span>
      <span class="art-opt-cost">${costHtml}</span>
    </div>
    <div class="art-opt-sub">
      ${atkZoneJa ? `<span class="art-opt-from">${escapeText(atkZoneJa)}</span>→` : ''}
      <span>${escapeText(m.targetName || '')}（${escapeText(zoneJa)}）</span>
      <span class="art-opt-hp">残HP ${m.targetRemainHp}/${m.targetMaxHp}</span>
    </div>
    <div class="art-opt-bottom">
      <span class="art-opt-dmg">予測 <b>${m.predictedDmg}</b></span>
      <span class="art-opt-bd">${breakdown.join(' ')}</span>
      ${m.predictedLethal ? '<span class="art-opt-lethal">💥 ダウン確定！</span>' : ''}
    </div>
  `;
}

/** カードプレビューを即時非表示にする */
export function hidePreview() {
  const preview = document.getElementById('card-preview');
  if (preview) preview.style.display = 'none';
  document.body.classList.remove('preview-left');
}

/** 選択ポップアップを閉じる */
let activeChooserOnClose = null;
const inspectTargetMap = new WeakMap();
let longPressTriggeredAt = 0;
let lastTouchAt = 0;
let lastPointerType = '';

function isTouchOnlyDevice() {
  return window.matchMedia?.('(hover: none), (pointer: coarse)').matches || false;
}

export function isMobileSheetMode() {
  return window.innerWidth <= 768 || (window.innerHeight <= 500 && window.matchMedia?.('(orientation: landscape)').matches);
}

/** 要素にタッチ長押し詳細表示ターゲットを登録する */
export function registerInspectTarget(el, getDetail) {
  if (!el || typeof getDetail !== 'function') return;
  inspectTargetMap.set(el, getDetail);
}

/** 直近でタッチ長押し詳細表示が発火したか（直後の click 誤発火抑止用） */
let suppressNextLongPressClick = false;
export function wasRecentLongPress(windowMs = 650) {
  return suppressNextLongPressClick || (longPressTriggeredAt > 0 && (Date.now() - longPressTriggeredAt) < windowMs);
}

function ensureChooserBackdrop() {
  let bd = document.getElementById('chooser-backdrop');
  if (!bd) {
    bd = document.createElement('div');
    bd.id = 'chooser-backdrop';
    const host = document.getElementById('game-screen') || document.body;
    host.appendChild(bd);
    bd.addEventListener('click', (e) => {
      e.stopPropagation();
      closeChooser();
    });
  }
  return bd;
}

export function closeChooser() {
  const chooser = document.getElementById('chooser');
  if (chooser) {
    chooser.style.display = 'none';
    chooser.classList.remove('is-bottom-sheet');
  }
  const bd = document.getElementById('chooser-backdrop');
  if (bd) bd.classList.remove('active');
  const cb = activeChooserOnClose;
  activeChooserOnClose = null;
  if (cb) cb();
}

/** カード1枚の詳細HTML */
export function cardDetailHtml(card, opts = {}) {
  const rows = [];
  rows.push(`<div class="detail-type">${escapeText(card.rawType)}${card.color ? ` / ${escapeText(card.color)}` : ''}${card.limited ? ' / LIMITED' : ''}${card.number ? ` <span class="detail-number">${escapeText(card.number)}</span>` : ''}</div>`);
  if (card.bloomLevel) rows.push(`<div>Bloomレベル: ${escapeText(card.bloomLevel)}</div>`);
  if (card.hp != null) rows.push(`<div>HP: ${card.hp}</div>`);
  if (card.life != null) rows.push(`<div>ライフ: ${card.life}</div>`);
  if (card.batonTouch?.length) {
    const batonIcons = card.batonTouch.map((c) => costIconHtml(c, 16)).join(' ');
    let batonExtra = '';
    if (Array.isArray(opts.effectiveBaton) && opts.effectiveBaton.length !== card.batonTouch.length) {
      const effIcons = opts.effectiveBaton.length ? opts.effectiveBaton.map((c) => costIconHtml(c, 16)).join(' ') : 'なし';
      batonExtra = ` <span class="detail-baton-mod">→ 現在: ${effIcons}</span>`;
    }
    rows.push(`<div class="detail-baton">バトンタッチ: ${batonIcons}${batonExtra}</div>`);
  }
  if (card.tags?.length) rows.push(`<div class="detail-tags">${card.tags.map((t) => `<span>${escapeText(t)}</span>`).join('')}</div>`);
  for (const kw of card.keywords || []) {
    rows.push(`<div class="detail-skill"><b>《${escapeText(kw.subtype)}》${escapeText(kw.name)}</b><br>${escapeText(kw.text)}</div>`);
  }
  for (const art of card.arts || []) {
    const cost = art.cost.length ? art.cost.map((c) => costIconHtml(c, 18)).join(' ') : 'なし';
    rows.push(
      `<div class="detail-skill art">` +
      `<div class="art-head"><b>アーツ: ${escapeText(art.name)}</b>` +
      `<span class="art-dmg">${art.dmg}${art.dmgPlus ? '+' : ''}</span></div>` +
      `<div class="art-cost">コスト: ${cost}` +
      `${art.tokkou?.length ? `　特攻: ${art.tokkou.map(tokkouIconHtml).join(' ')}` : ''}</div>` +
      `${art.text ? `<div>${escapeText(art.text)}</div>` : ''}` +
      `</div>`
    );
  }
  // 推しステージスキル（常時能力）は推しスキルより上に表示する
  if (card.oshiStageText) {
    rows.push(`<div class="detail-skill"><b>推しステージスキル</b><br>${escapeText(card.oshiStageText)}</div>`);
  }
  for (const skill of card.oshiSkills || []) {
    rows.push(`<div class="detail-skill"><b>${skill.sp ? 'SP' : ''}推しスキル</b><br>${escapeText(skill.text)}</div>`);
  }
  if (card.supportText) {
    rows.push(`<div class="detail-skill"><b>サポート効果</b><br>${escapeText(card.supportText)}</div>`);
  }
  return rows.join('');
}

/** インスペクタ: スタック・付帯カード・継続効果修正内訳を画像+詳細で表示 */
export function showInspector({ title, sections, note, modifiers = null, effectiveBaton = null }) {
  hidePreview();
  const modal = document.getElementById('inspector-modal');
  document.getElementById('inspector-title').textContent = title;
  const body = document.getElementById('inspector-body');
  body.innerHTML = '';
  if (note) {
    const n = document.createElement('div');
    n.className = 'inspector-note';
    n.textContent = note;
    body.appendChild(n);
  }
  if (Array.isArray(modifiers) && modifiers.length > 0) {
    const modBox = document.createElement('div');
    modBox.className = 'inspector-modifiers';
    const mh = document.createElement('div');
    mh.className = 'inspector-section-label';
    mh.textContent = '現在の継続効果・修正内訳';
    modBox.appendChild(mh);
    const list = document.createElement('ul');
    list.className = 'inspector-mod-list';
    for (const m of modifiers) {
      const li = document.createElement('li');
      li.className = `mod-item ${m.tone || 'info'}`;
      const badge = document.createElement('span');
      badge.className = 'mod-badge';
      badge.textContent = m.label || '効果';
      const detail = document.createElement('span');
      detail.textContent = m.detail || '';
      li.appendChild(badge);
      li.appendChild(detail);
      list.appendChild(li);
    }
    modBox.appendChild(list);
    body.appendChild(modBox);
  }
  let isFirstCard = true;
  for (const section of sections) {
    const h = document.createElement('div');
    h.className = 'inspector-section-label';
    h.textContent = section.label;
    body.appendChild(h);
    for (const card of section.cards) {
      const row = document.createElement('div');
      row.className = 'inspector-card';
      const detailOpts = isFirstCard && effectiveBaton ? { effectiveBaton } : {};
      isFirstCard = false;
      row.innerHTML = `
        <img src="${card.imageUrl || ''}" alt="${escapeText(card.name)}" loading="lazy">
        <div class="inspector-card-info">
          <div class="inspector-card-name">${escapeText(card.name)}</div>
          ${cardDetailHtml(card, detailOpts)}
        </div>`;
      body.appendChild(row);
    }
  }
  modal.classList.add('active');
}

/** アーカイブ一覧モーダル */
export function showArchive(player) {
  hidePreview();
  const modal = document.getElementById('inspector-modal');
  document.getElementById('inspector-title').textContent = `${player.name} のアーカイブ（${player.archive.length}枚）`;
  const body = document.getElementById('inspector-body');
  body.innerHTML = '';
  if (player.archive.length === 0) {
    body.innerHTML = '<div class="inspector-note">アーカイブは空です</div>';
  } else {
    const grid = document.createElement('div');
    grid.className = 'archive-grid';
    // 新しい順に表示
    [...player.archive].reverse().forEach((card) => {
      const c = document.createElement('div');
      c.className = 'archive-grid-card';
      c.dataset.preview = card.imageUrl || '';
      c.dataset.previewName = card.name || '';
      c.dataset.previewSummary = cardPreviewSummary(card);
      c.innerHTML = `<img src="${card.imageUrl || ''}" alt="${escapeText(card.name)}" loading="lazy">${buildCardMiniBadgesHtml(card)}<div class="archive-card-name">${escapeText(card.name)}</div>`;
      const openDetail = (ev) => {
        if (ev) { ev.preventDefault(); ev.stopPropagation(); }
        if (ev?.type === 'click' && wasRecentLongPress()) return;
        showInspector({ title: card.name, sections: [{ label: 'アーカイブ', cards: [card] }] });
      };
      registerInspectTarget(c, () => ({ title: card.name, sections: [{ label: 'アーカイブ', cards: [card] }] }));
      c.addEventListener('click', openDetail);
      c.addEventListener('contextmenu', (ev) => {
        if (wasRecentLongPress()) { ev.preventDefault(); ev.stopPropagation(); return; }
        openDetail(ev);
      });
      grid.appendChild(c);
    });
    body.appendChild(grid);
  }
  modal.classList.add('active');
}

/**
 * 小ポップアップ（アーツ選択・推しスキル選択・左クリック行動メニュー）。
 * opt.run があればそれを実行、無ければ onApply(opt.id)
 */
export function showChooser(x, y, options, infoHtml = '', onApply = null, opts = {}) {
  const chooser = document.getElementById('chooser');
  if (activeChooserOnClose) {
    const prev = activeChooserOnClose;
    activeChooserOnClose = null;
    prev();
  }
  activeChooserOnClose = opts.onClose || null;
  const mobileSheet = isMobileSheetMode();
  chooser.innerHTML = '';
  chooser.dataset.sourceKey = opts.sourceKey || '';
  chooser.classList.toggle('is-bottom-sheet', mobileSheet);
  if (mobileSheet) {
    const handle = document.createElement('div');
    handle.className = 'chooser-sheet-handle';
    chooser.appendChild(handle);
    if (opts.title) {
      const hdr = document.createElement('div');
      hdr.className = 'chooser-sheet-title';
      hdr.textContent = opts.title;
      chooser.appendChild(hdr);
    }
  }
  if (infoHtml) {
    const info = document.createElement('div');
    info.className = 'chooser-info';
    info.innerHTML = infoHtml;
    chooser.appendChild(info);
  }
  for (const opt of options) {
    if (opt.separator) {
      const sep = document.createElement('div');
      sep.className = 'chooser-sep';
      chooser.appendChild(sep);
      continue;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    if (opt.artMeta) {
      btn.className = 'art-option-btn' + (opt.artMeta.predictedLethal ? ' is-lethal' : '');
      btn.innerHTML = formatArtMetaHtml(opt);
    } else if (opt.html) {
      btn.innerHTML = opt.html;
    } else {
      btn.textContent = opt.label;
    }
    if (opt.className) btn.classList.add(...opt.className.split(/\s+/).filter(Boolean));
    if (opts.onHover) {
      btn.addEventListener('mouseenter', () => opts.onHover(opt));
      btn.addEventListener('focus', () => opts.onHover(opt));
    }
    if (opts.onLeave) {
      btn.addEventListener('mouseleave', () => opts.onLeave(opt));
      btn.addEventListener('blur', () => opts.onLeave(opt));
    }
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      opts.onLeave?.(opt);
      closeChooser();
      if (opt.run) opt.run();
      else onApply?.(opt.id);
    });
    chooser.appendChild(btn);
  }
  if (mobileSheet) {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'chooser-close-item';
    closeBtn.textContent = '✕ 閉じる';
    closeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      closeChooser();
    });
    chooser.appendChild(closeBtn);
    chooser.style.left = '';
    chooser.style.top = '';
    chooser.style.display = 'flex';
    ensureChooserBackdrop().classList.add('active');
    return;
  }
  const bd = document.getElementById('chooser-backdrop');
  if (bd) bd.classList.remove('active');
  chooser.style.display = 'flex';
  const maxRight = window.innerWidth > 768 ? window.innerWidth - 328 : window.innerWidth - 8;
  const cw = Math.min(chooser.offsetWidth || 300, 350);
  const ch = chooser.offsetHeight || Math.min(48 * options.length + 24, window.innerHeight - 24);
  const clampedX = Math.max(8, Math.min(x, maxRight - cw));
  const clampedY = Math.max(8, Math.min(y, window.innerHeight - ch - 10));
  chooser.style.left = `${clampedX}px`;
  chooser.style.top = `${clampedY}px`;
}

/** アプリ内カスタム確認モーダル（window.confirm 代替） */
let pendingConfirmResolve = null;
export function closeConfirmModal(result = false) {
  const modal = document.getElementById('app-confirm-modal');
  if (modal) modal.classList.remove('active');
  const res = pendingConfirmResolve;
  pendingConfirmResolve = null;
  if (res) res(!!result);
}

export function showConfirmModal(message, { okText = 'OK', cancelText = 'キャンセル', danger = false } = {}) {
  const modal = document.getElementById('app-confirm-modal');
  if (!modal) return Promise.resolve(false);
  if (pendingConfirmResolve) closeConfirmModal(false);
  const msgEl = document.getElementById('app-confirm-message');
  const okBtn = document.getElementById('app-confirm-ok');
  const cancelBtn = document.getElementById('app-confirm-cancel');
  msgEl.textContent = message;
  okBtn.textContent = okText;
  okBtn.classList.toggle('danger', !!danger);
  cancelBtn.textContent = cancelText;
  modal.classList.add('active');
  setTimeout(() => cancelBtn?.focus(), 0);
  return new Promise((resolve) => {
    pendingConfirmResolve = resolve;
  });
}

/** インスペクタ・ピーク復帰・確認モーダル・chooser外クリック閉じを配線する */
export function setupModals() {
  // 選択モーダルの「盤面を確認」: モーダルを一時的に隠して場のカードを見られるようにする
  document.getElementById('choice-peek')?.addEventListener('click', () => {
    document.getElementById('choice-modal').classList.add('peek');
    document.getElementById('choice-restore').classList.add('show');
  });
  document.getElementById('choice-restore')?.addEventListener('click', () => {
    document.getElementById('choice-modal').classList.remove('peek');
    document.getElementById('choice-restore').classList.remove('show');
  });

  document.getElementById('inspector-close')?.addEventListener('click', () => {
    document.getElementById('inspector-modal').classList.remove('active');
  });
  document.getElementById('inspector-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'inspector-modal') e.currentTarget.classList.remove('active');
  });
  document.getElementById('app-confirm-ok')?.addEventListener('click', () => closeConfirmModal(true));
  document.getElementById('app-confirm-cancel')?.addEventListener('click', () => closeConfirmModal(false));
  document.getElementById('app-confirm-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'app-confirm-modal') closeConfirmModal(false);
  });
  document.addEventListener('click', (e) => {
    const chooser = document.getElementById('chooser');
    if (chooser && chooser.style.display !== 'none' && !chooser.contains(e.target)) {
      closeChooser();
    }
  });
}

/** カードプレビュー（ホバー）を配線する（画面端自動退避・効果要約表示・タッチ暴発抑止） */
export function setupPreview() {
  const preview = document.getElementById('card-preview');
  const img = preview.querySelector('img');
  const name = preview.querySelector('.preview-name');
  const summary = preview.querySelector('.preview-summary');

  function shouldAllowHoverPreview() {
    if (isTouchOnlyDevice()) return false;
    if (lastPointerType === 'touch') return false;
    if (lastTouchAt > 0 && Date.now() - lastTouchAt < 800) return false;
    return true;
  }

  function positionPreview(cursorX) {
    const sideW = window.innerWidth > 768 ? 320 : 0;
    const playW = window.innerWidth - sideW;
    const placeRight = cursorX < playW * 0.48;
    preview.style.top = placeRight ? '62px' : 'var(--left-hud-bottom, 108px)';
    preview.style.bottom = 'auto';
    if (placeRight) {
      preview.style.left = 'auto';
      preview.style.right = `${sideW + 12}px`;
      document.body.classList.remove('preview-left');
    } else {
      preview.style.left = '12px';
      preview.style.right = 'auto';
      document.body.classList.add('preview-left');
    }
  }

  document.addEventListener('pointerdown', (e) => {
    lastPointerType = e.pointerType || '';
    if (e.pointerType === 'touch') lastTouchAt = Date.now();
    hidePreview();
  }, { passive: true });
  document.addEventListener('touchstart', () => {
    lastPointerType = 'touch';
    lastTouchAt = Date.now();
    hidePreview();
  }, { passive: true });
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType) lastPointerType = e.pointerType;
  }, { passive: true });
  document.addEventListener('mouseover', (e) => {
    if (!shouldAllowHoverPreview()) { hidePreview(); return; }
    if (document.body.classList.contains('dragging')) return;
    if (document.getElementById('inspector-modal')?.classList.contains('active')) return;
    const card = e.target.closest?.('[data-preview]');
    if (card && card.dataset.preview) {
      img.src = card.dataset.preview;
      name.textContent = card.dataset.previewName || '';
      if (summary) {
        const sumTxt = card.dataset.previewSummary || '';
        summary.textContent = sumTxt;
        summary.hidden = !sumTxt;
      }
      positionPreview(e.clientX);
      preview.style.display = 'block';
    }
  });
  document.addEventListener('mousemove', (e) => {
    if (!shouldAllowHoverPreview()) { hidePreview(); return; }
    if (preview.style.display === 'block') {
      positionPreview(e.clientX);
    }
  });
  document.addEventListener('mouseout', (e) => {
    const fromCard = e.target.closest?.('[data-preview]');
    if (!fromCard) return;
    const toCard = e.relatedTarget?.closest?.('[data-preview]');
    if (toCard !== fromCard) hidePreview();
  });
  document.addEventListener('wheel', hidePreview, { passive: true });
}

/** タッチ長押し（約420ms・指ブレ12px以内）でカード詳細インスペクタを開く */
export function setupTouchLongPress({ onCancelDrag = () => {} } = {}) {
  let timer = null;
  let startX = 0;
  let startY = 0;
  let targetFn = null;
  let activePointerId = null;

  const cancel = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    targetFn = null;
    activePointerId = null;
  };

  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    suppressNextLongPressClick = false;
    if (e.target.closest?.('.inspect-btn')) return;
    let n = e.target;
    let found = null;
    while (n && n !== document.body) {
      if (inspectTargetMap.has(n)) {
        found = inspectTargetMap.get(n);
        break;
      }
      n = n.parentElement;
    }
    if (!found) return;
    cancel();
    startX = e.clientX;
    startY = e.clientY;
    targetFn = found;
    activePointerId = e.pointerId;
    timer = setTimeout(() => {
      const fn = targetFn;
      cancel();
      if (!fn) return;
      longPressTriggeredAt = Date.now();
      suppressNextLongPressClick = true;
      hidePreview();
      onCancelDrag();
      closeChooser();
      try { navigator.vibrate?.(10); } catch { /* ignore */ }
      const detail = fn();
      if (detail) showInspector(detail);
    }, 420);
  }, { passive: true });

  document.addEventListener('pointermove', (e) => {
    if (!timer || (activePointerId != null && e.pointerId !== activePointerId)) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (dx * dx + dy * dy > 144) cancel(); // 12px以上移動したらスクロール/ドラッグ扱い
  }, { passive: true });

  document.addEventListener('pointerup', cancel, { passive: true });
  document.addEventListener('pointercancel', cancel, { passive: true });
  document.addEventListener('scroll', cancel, { capture: true, passive: true });

  // 長押し直後に発生するブラウザ合成 click を1回だけ握りつぶす
  document.addEventListener('click', (e) => {
    if (suppressNextLongPressClick || wasRecentLongPress(650)) {
      suppressNextLongPressClick = false;
      longPressTriggeredAt = 0;
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
}
