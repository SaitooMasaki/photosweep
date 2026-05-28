'use strict';

// SVG → PNG 変換スクリプト（sharp 使用）
// 実行: node create-icons.js

const sharp = require('sharp');
const path  = require('path');
const fs    = require('fs');

const OUT_DIR = path.join(__dirname, 'icons');
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR);

const SIZES = [16, 48, 128];

// ─── アイコン SVG を生成（128px ベースでデザイン、sharp がリサイズ）
function buildSVG(size) {
  const rx = Math.round(size * 0.2);      // 角丸 20%
  const s  = size / 128;                  // スケール係数

  // 各パーツ座標（128px 基準）
  const hx = 50, hy = 18, hw = 28, hh = 9, hr = 4.5;   // 取っ手
  const lx = 28, ly = 28, lw = 72, lh = 11, lr = 5;     // 蓋
  // ボディ（台形: 上辺 56px、下辺 48px、高さ 60px）
  const bx1 = 36, bx2 = 92, by1 = 41;                   // 上辺
  const bx3 = 40, bx4 = 88, by2 = 95;                   // 下辺（内側）
  const br  = 6;                                          // ボディ下角丸

  // スケール適用
  const p = v => v * s;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">

  <!-- 青い丸角背景 -->
  <rect width="${size}" height="${size}" rx="${rx}" ry="${rx}" fill="#1a73e8"/>

  <!-- 取っ手 -->
  <rect x="${p(hx)}" y="${p(hy)}" width="${p(hw)}" height="${p(hh)}"
        rx="${p(hr)}" ry="${p(hr)}" fill="white"/>

  <!-- 蓋 -->
  <rect x="${p(lx)}" y="${p(ly)}" width="${p(lw)}" height="${p(lh)}"
        rx="${p(lr)}" ry="${p(lr)}" fill="white"/>

  <!-- ボディ（台形） -->
  <path d="
    M ${p(bx1)} ${p(by1)}
    L ${p(bx2)} ${p(by1)}
    L ${p(bx4)} ${p(by2)}
    Q ${p(bx4)} ${p(by2 + br)} ${p(bx4 - br)} ${p(by2 + br)}
    L ${p(bx3 + br)} ${p(by2 + br)}
    Q ${p(bx3)} ${p(by2 + br)} ${p(bx3)} ${p(by2)}
    Z
  " fill="white"/>

  ${size >= 48 ? `
  <!-- ボディ内の縦線（48px 以上のみ） -->
  <line x1="${p(52)}" y1="${p(51)}" x2="${p(49)}" y2="${p(93)}"
        stroke="#1a73e8" stroke-width="${p(5)}" stroke-linecap="round"/>
  <line x1="${p(64)}" y1="${p(51)}" x2="${p(64)}" y2="${p(93)}"
        stroke="#1a73e8" stroke-width="${p(5)}" stroke-linecap="round"/>
  <line x1="${p(76)}" y1="${p(51)}" x2="${p(79)}" y2="${p(93)}"
        stroke="#1a73e8" stroke-width="${p(5)}" stroke-linecap="round"/>
  ` : ''}

</svg>`;

  return Buffer.from(svg);
}

// ─── 各サイズを生成
(async () => {
  for (const size of SIZES) {
    const svgBuf = buildSVG(size);
    const outPath = path.join(OUT_DIR, `icon${size}.png`);
    await sharp(svgBuf).png().toFile(outPath);
    console.log(`✓ icons/icon${size}.png`);
  }
  console.log('\nAll icons generated!');
})();
