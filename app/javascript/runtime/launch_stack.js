// The picture on the loading screen: what this page runs on, as slabs stacked from Nautra up to
// the pages. A slab fills as its bytes arrive, and takes its full colour once it runs.
import alpine from './logos/alpine.svg?url';
import nautra from './logos/nautra.svg?url';
import puma from './logos/puma.svg?url';
import rails from './logos/rails.svg?url';
import ruby from './logos/ruby.svg?url';

const SVG = { width: 300, depth: 130, thick: 20 };
// Lays a 100 × 100 drawing on the top of a slab.
const ON_TOP = 'matrix(1.5 .65 -1.5 .65 150 0)';

// A frame of small squares around Nautra's symbol, lit one after another as code is translated.
const SIDE = 14;
const cells = Array.from({ length: SIDE * SIDE }, (_, n) => ({ x: n % SIDE, y: Math.floor(n / SIDE) }))
  .map(({ x, y }) => ({ x, y, ring: Math.min(x, y, SIDE - 1 - x, SIDE - 1 - y) }))
  .filter(({ ring }) => ring < 2)
  .sort((a, b) => Math.atan2(a.y - 6.5, a.x - 6.5) - Math.atan2(b.y - 6.5, b.x - 6.5));

const logo = (href, x, y, size) => `<image href="${href}" x="${x}" y="${y}" width="${size}" height="${size}"/>`;

const sheet = n => `<rect class="sheet" data-sheet="${n}" x="${8 + n * 17.4}" y="24" width="14" height="52" rx="1.5"/>`;

const PARTS = [
  {
    id: 'pages',
    name: 'ページ',
    about: 'Rails が ERB から生成',
    art: `<path class="line" d="M4 12H96"/><circle class="mark" cx="9" cy="7" r="1.6"/><circle class="mark" cx="14" cy="7" r="1.6"/><circle class="mark" cx="19" cy="7" r="1.6"/>${[0, 1, 2, 3, 4].map(sheet).join('')}`
  },
  {
    id: 'app',
    name: 'RubyKaigiKaigi',
    about: 'アプリのコードとデータ',
    art: '<path class="diamond" d="M27 27H73V73H27Z"/>'
  },
  {
    id: 'rails',
    name: 'Rails 8.1.4 + Puma',
    about: 'gem 一式。HTTP で応答',
    art: logo(rails, 6, 24, 52) + logo(puma, 64, 34, 32)
  },
  {
    id: 'ruby',
    name: 'Ruby 4.0.7',
    about: '公式イメージのまま',
    art: logo(ruby, 24, 24, 52)
  },
  {
    id: 'linux',
    name: 'Alpine Linux',
    about: 'arm64 用のファイル一式',
    art: logo(alpine, 24, 24, 52)
  },
  {
    id: 'nautra',
    name: 'Nautra',
    about: 'arm64 の命令を Wasm に変換',
    art: cells.map(({ x, y }) => `<rect class="cell" x="${3 + x * 6.75}" y="${3 + y * 6.75}" width="5" height="5" rx="1"/>`).join('') + logo(nautra, 21, 21, 58)
  }
];

function slab({ id, art }) {
  const { width, depth, thick } = SVG;
  const mid = depth / 2;
  const top = `M150 0 ${width} ${mid} 150 ${depth} 0 ${mid}Z`;
  const body = `<path class="left" d="M0 ${mid} 150 ${depth}V${depth + thick}L0 ${mid + thick}Z"/><path class="right" d="M${width} ${mid} 150 ${depth}V${depth + thick}L${width} ${mid + thick}Z"/><path class="top" d="${top}"/>`;
  return `<svg viewBox="-2 -2 304 ${depth + thick + 4}" aria-hidden="true">
<clipPath id="fill-${id}"><rect x="-2" y="-2" width="0" height="${depth + thick + 4}"/></clipPath>
<path class="shade" d="${top}" transform="translate(0 ${thick + 12})"/>
<g class="ghost">${body}</g>
<g class="solid" clip-path="url(#fill-${id})">${body}<path class="edge" d="M0 ${mid} 150 ${depth} ${width} ${mid}"/><g transform="${ON_TOP}">${art}</g></g>
</svg>`;
}

const megabytes = bytes => (bytes / 1e6).toFixed(bytes < 1e6 ? 2 : 1);
const WAITING = '待機中';

export class LaunchStack {
  #root;
  #rows = new Map();

  constructor(root) {
    this.#root = root;
  }

  reset() {
    this.#root.innerHTML = PARTS.map(
      (part, n) =>
        `<li data-part="${part.id}" data-state="waiting" style="z-index:${PARTS.length - n}">${slab(part)}<div class="words"><strong>${part.name}</strong><span class="about">${part.about}</span><span class="figure">${WAITING}</span></div></li>`
    ).join('');
    this.#rows = new Map(
      [...this.#root.children].map(row => [
        row.dataset.part,
        {
          row,
          fill: row.querySelector('clipPath rect'),
          figure: row.querySelector('.figure'),
          cells: [...row.querySelectorAll('.cell')],
          sheets: [...row.querySelectorAll('.sheet')]
        }
      ])
    );
  }

  show({ part, state, loaded, total, share, count, done }) {
    const { row, fill, figure, cells: lit, sheets } = this.#rows.get(part);
    row.dataset.state = state;
    const filled = state === 'loading' ? loaded / total : part === 'pages' && state === 'running' ? done / total : 1;
    fill.setAttribute('width', String(filled * 304));
    if (part === 'pages') {
      figure.textContent = `${done} / ${total} 件`;
      sheets.forEach((element, n) => element.classList.toggle('on', done / total >= (n + 1) / sheets.length));
    } else if (state === 'loading') figure.textContent = `${megabytes(loaded)} / ${megabytes(total)} MB`;
    else if (state === 'loaded') figure.textContent = `${megabytes(total)} MB 受信済み`;
    else if (count !== undefined) {
      figure.textContent = `${count.toLocaleString('ja-JP')} か所を変換`;
      lit.forEach((cell, n) => cell.classList.toggle('on', n < share * lit.length));
    } else figure.textContent = state === 'done' ? '動作中' : '起動中';
  }

  // The part a failed start had come to.
  fail() {
    for (const { row, figure } of this.#rows.values())
      if (row.dataset.state === 'loading' || (row.dataset.state === 'running' && row.dataset.part !== 'nautra')) {
        row.dataset.state = 'failed';
        figure.textContent = '停止';
      }
  }
}
