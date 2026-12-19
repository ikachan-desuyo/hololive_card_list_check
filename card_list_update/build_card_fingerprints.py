#!/usr/bin/env python3
"""
全カード画像の特徴量辞書（json_file/card_fingerprints.json）を生成・差分更新するスクリプト。

特徴量仕様（js/deck_image_recognizer.js と完全互換）:
  - RGBA/透過画像は白背景 (#FFFFFF) へ合成
  - 外周 TRIM_X=2.5%, TRIM_Y=2.5% をトリミング
  - Pillow BOX（面積平均）で 12×16 へ縮小
  - BT.601 フルレンジ YCbCr へ変換:
      * Y  : 12×16 = 192 bytes (uint8)
      * Cb :  6×8  =  48 bytes (uint8, 2×2 セルのRGB平均から算出)
      * Cr :  6×8  =  48 bytes (uint8, 2×2 セルのRGB平均から算出)
    合計 288 bytes -> Base64 384 chars / カード
  - バッジマスク除外（右下 x >= 65%, y >= 74%）は照合時に適用するため、
    辞書にはカード全体のグリッドを保持する（バッジ無しの推し枠では全セルを使用可能）。

使い方:
  python card_list_update/build_card_fingerprints.py              # 差分更新
  python card_list_update/build_card_fingerprints.py --rebuild    # 全件再構築
  python card_list_update/build_card_fingerprints.py --no-cache   # 画像キャッシュ無効
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import requests
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_INPUT = REPO_ROOT / "json_file" / "card_data.json"
DEFAULT_OUTPUT = REPO_ROOT / "json_file" / "card_fingerprints.json"
DEFAULT_CACHE_DIR = REPO_ROOT / "card_list_update" / ".cache" / "card_images"

FINGERPRINT_VERSION = 1
GRID_W = 12
GRID_H = 16
CHROMA_W = 6
CHROMA_H = 8
TRIM_X = 0.025
TRIM_Y = 0.025
BADGE_MASK_X = 0.65
BADGE_MASK_Y = 0.74
CATEGORIES = ["oshi", "main", "cheer", "excluded"]

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/124.0.0.0 Safari/537.36"
)

_thread_local = threading.local()


def _get_session() -> requests.Session:
    session = getattr(_thread_local, "session", None)
    if session is None:
        session = requests.Session()
        session.headers.update({"User-Agent": USER_AGENT})
        _thread_local.session = session
    return session


def _clamp_u8(val: float) -> int:
    iv = int(round(val))
    if iv < 0:
        return 0
    if iv > 255:
        return 255
    return iv


def get_card_category_index(card: dict) -> int:
    """js/deck_rules.js getCardCategory() と同一ルールでカテゴリindexを返す。"""
    number = card.get("number")
    if number is None or number == "null":
        return 3  # excluded
    card_type = card.get("card_type") or ""
    if card_type == "推しホロメン":
        return 0  # oshi
    if card_type == "エール":
        return 2  # cheer
    if (
        card_type == "ホロメン"
        or card_type == "Buzzホロメン"
        or card_type.startswith("サポート")
    ):
        return 1  # main
    return 3  # excluded


def _safe_cache_name(card_id: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "_", card_id) + ".png"


def composite_on_white(img: Image.Image) -> Image.Image:
    """RGBA/LA/透過パレット画像を白背景 RGB へ合成する。"""
    if img.mode == "RGB":
        return img
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (255, 255, 255))
        bg.paste(rgba, mask=rgba.split()[3])
        return bg
    return img.convert("RGB")


def extract_fingerprint_b64(img: Image.Image) -> str:
    """カード画像から Y(12×16) + Cb(6×8) + Cr(6×8) = 288バイトの Base64 特徴量を抽出する。"""
    rgb_img = composite_on_white(img)
    w, h = rgb_img.size
    box = (w * TRIM_X, h * TRIM_Y, w * (1.0 - TRIM_X), h * (1.0 - TRIM_Y))
    small = rgb_img.resize((GRID_W, GRID_H), resample=Image.Resampling.BOX, box=box)
    # Pillow 14以降でも警告が出ないように get_flattened_data があれば使う
    if hasattr(small, "get_flattened_data"):
        pixels = list(small.get_flattened_data())
    else:
        pixels = list(small.getdata())

    y_vals = bytearray(GRID_W * GRID_H)
    for i, (r, g, b) in enumerate(pixels):
        y_vals[i] = _clamp_u8(0.299 * r + 0.587 * g + 0.114 * b)

    cb_vals = bytearray(CHROMA_W * CHROMA_H)
    cr_vals = bytearray(CHROMA_W * CHROMA_H)
    for cy in range(CHROMA_H):
        for cx in range(CHROMA_W):
            sr = sg = sb = 0.0
            for dy in (0, 1):
                row_off = (cy * 2 + dy) * GRID_W
                for dx in (0, 1):
                    r, g, b = pixels[row_off + cx * 2 + dx]
                    sr += r
                    sg += g
                    sb += b
            mr = sr * 0.25
            mg = sg * 0.25
            mb = sb * 0.25
            idx = cy * CHROMA_W + cx
            cb_vals[idx] = _clamp_u8(128.0 - 0.168736 * mr - 0.331264 * mg + 0.5 * mb)
            cr_vals[idx] = _clamp_u8(128.0 + 0.5 * mr - 0.418688 * mg - 0.081312 * mb)

    packed = bytes(y_vals) + bytes(cb_vals) + bytes(cr_vals)
    return base64.b64encode(packed).decode("ascii")


def fetch_image_bytes(
    card_id: str,
    url: str,
    cache_dir: Optional[Path],
    refresh_cache: bool,
    retries: int = 3,
    timeout: int = 20,
) -> bytes:
    cache_path = cache_dir / _safe_cache_name(card_id) if cache_dir else None
    if cache_path and not refresh_cache and cache_path.is_file() and cache_path.stat().st_size > 0:
        return cache_path.read_bytes()

    session = _get_session()
    last_err: Optional[Exception] = None
    for attempt in range(retries):
        try:
            resp = session.get(url, timeout=timeout)
            resp.raise_for_status()
            data = resp.content
            if not data:
                raise ValueError("空レスポンス")
            if cache_path:
                cache_path.parent.mkdir(parents=True, exist_ok=True)
                tmp_path = cache_path.with_suffix(".tmp")
                tmp_path.write_bytes(data)
                os.replace(tmp_path, cache_path)
            return data
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            if attempt + 1 < retries:
                time.sleep(0.5 * (2 ** attempt))
    raise RuntimeError(f"取得失敗 ({card_id}): {url} -> {last_err}")


def process_card(
    card_id: str,
    card: dict,
    cache_dir: Optional[Path],
    refresh_cache: bool,
) -> Tuple[str, str, int, str, Tuple[int, int]]:
    url = card.get("image_url") or ""
    if not url:
        raise ValueError(f"image_url が空です: {card_id}")
    raw_bytes = fetch_image_bytes(card_id, url, cache_dir, refresh_cache)
    with Image.open(io.BytesIO(raw_bytes)) as img:
        img.load()
        size = img.size
        b64 = extract_fingerprint_b64(img)
    number = "" if card.get("number") in (None, "null") else str(card.get("number"))
    cat_idx = get_card_category_index(card)
    return (card_id, number, cat_idx, b64, size)


def load_existing_entries(output_path: Path) -> Dict[str, List]:
    if not output_path.is_file():
        return {}
    try:
        with output_path.open("r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception as exc:  # noqa: BLE001
        print(f"[警告] 既存辞書の読み込みに失敗したため全件再構築します: {exc}", file=sys.stderr)
        return {}

    if data.get("version") != FINGERPRINT_VERSION:
        print("[情報] 辞書バージョンが異なるため全件再構築します。")
        return {}
    grid = data.get("grid") or {}
    if (
        grid.get("w") != GRID_W
        or grid.get("h") != GRID_H
        or grid.get("cw") != CHROMA_W
        or grid.get("ch") != CHROMA_H
    ):
        print("[情報] グリッド仕様が異なるため全件再構築します。")
        return {}

    existing: Dict[str, List] = {}
    for entry in data.get("cards") or []:
        if isinstance(entry, list) and len(entry) == 4:
            existing[entry[0]] = entry
    return existing


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="全カード画像の特徴量辞書を生成・差分更新")
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT, help="入力 card_data.json パス")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="出力 card_fingerprints.json パス")
    parser.add_argument("--cache-dir", type=Path, default=DEFAULT_CACHE_DIR, help="画像キャッシュ先ディレクトリ")
    parser.add_argument("--no-cache", action="store_true", help="ディスクキャッシュを使わずメモリ処理のみ")
    parser.add_argument("--refresh-cache", action="store_true", help="キャッシュを無視して再ダウンロード")
    parser.add_argument("--rebuild", action="store_true", help="既存辞書を無視して全件再構築")
    parser.add_argument("--workers", type=int, default=16, help="並列ダウンロード数 (既定: 16)")
    parser.add_argument("--limit", type=int, default=0, help="デバッグ用: 先頭N件のみ処理 (0=全件)")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    t0 = time.perf_counter()

    if not args.input.is_file():
        print(f"[エラー] 入力ファイルが見つかりません: {args.input}", file=sys.stderr)
        return 1

    with args.input.open("r", encoding="utf-8") as f:
        card_data: Dict[str, dict] = json.load(f)

    all_ids = sorted(card_data.keys())
    if args.limit > 0:
        all_ids = all_ids[: args.limit]

    existing = {} if args.rebuild else load_existing_entries(args.output)
    merged: Dict[str, List] = {}
    todo_ids: List[str] = []

    for cid in all_ids:
        if cid in existing:
            # カテゴリ・番号は最新の card_data.json に追従
            card = card_data[cid]
            number = "" if card.get("number") in (None, "null") else str(card.get("number"))
            cat_idx = get_card_category_index(card)
            merged[cid] = [cid, number, cat_idx, existing[cid][3]]
        else:
            todo_ids.append(cid)

    print(
        f"対象: {len(all_ids)}件 / 既存スキップ: {len(merged)}件 / 新規・再計算: {len(todo_ids)}件"
    )

    cache_dir = None if args.no_cache else args.cache_dir
    failures: List[str] = []
    ratios: List[Tuple[float, str, Tuple[int, int]]] = []

    if todo_ids:
        done = 0
        total = len(todo_ids)
        with ThreadPoolExecutor(max_workers=max(1, args.workers)) as ex:
            future_map = {
                ex.submit(process_card, cid, card_data[cid], cache_dir, args.refresh_cache): cid
                for cid in todo_ids
            }
            for fut in as_completed(future_map):
                cid = future_map[fut]
                done += 1
                try:
                    card_id, number, cat_idx, b64, size = fut.result()
                    merged[card_id] = [card_id, number, cat_idx, b64]
                    ratios.append((size[1] / max(1, size[0]), card_id, size))
                except Exception as exc:  # noqa: BLE001
                    failures.append(f"{cid}: {exc}")
                if done % 200 == 0 or done == total:
                    elapsed = time.perf_counter() - t0
                    print(f"  進捗: {done}/{total} ({elapsed:.1f}s, 失敗={len(failures)})", flush=True)

    # 既存辞書にあり、まだ失敗で欠けたエントリを念のため報告
    cards_list = [merged[cid] for cid in sorted(merged.keys())]

    out_obj = {
        "version": FINGERPRINT_VERSION,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source_count": len(card_data),
        "count": len(cards_list),
        "grid": {"w": GRID_W, "h": GRID_H, "cw": CHROMA_W, "ch": CHROMA_H},
        "trim": {"x": TRIM_X, "y": TRIM_Y},
        "badgeMask": {"x": BADGE_MASK_X, "y": BADGE_MASK_Y},
        "encoding": "y_cb_cr_uint8_b64",
        "categories": CATEGORIES,
        "cards": cards_list,
    }

    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = args.output.with_suffix(".json.tmp")
    with tmp_out.open("w", encoding="utf-8") as f:
        json.dump(out_obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp_out, args.output)

    size_bytes = args.output.stat().st_size
    elapsed = time.perf_counter() - t0
    print(
        f"出力完了: {args.output} ({len(cards_list)}件, {size_bytes:,} bytes = {size_bytes / 1024 / 1024:.2f} MB, {elapsed:.1f}s)"
    )

    if ratios:
        ratios.sort(key=lambda t: t[0])
        outliers = [r for r in ratios if r[0] < 1.35 or r[0] > 1.45]
        print(
            f"アスペクト比(H/W): min={ratios[0][0]:.4f} ({ratios[0][1]} {ratios[0][2]}), "
            f"max={ratios[-1][0]:.4f} ({ratios[-1][1]} {ratios[-1][2]}), 異常値={len(outliers)}件"
        )
        for ratio, cid, sz in outliers[:10]:
            print(f"  [注意] {cid}: {sz[0]}x{sz[1]} (H/W={ratio:.4f})")

    if failures:
        print(f"[エラー] {len(failures)}件の取得・処理に失敗しました:", file=sys.stderr)
        for msg in failures[:20]:
            print(f"  - {msg}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
