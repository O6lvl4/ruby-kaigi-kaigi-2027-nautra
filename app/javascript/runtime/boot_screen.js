// The loading / error screen shown until Rails has rendered the guide (index.html #boot-panel).
import { LaunchStack } from './launch_stack.js';

const $ = id => document.getElementById(id);
const stack = new LaunchStack($('launch-stack'));
const PHASES = ['download', 'start', 'pages'];
// The parts that start, in order.
const STARTING = ['linux', 'ruby', 'rails', 'app'];
const FADE_MS = 500;

let received;
let starting;
let phases;
let shown = new Map();
let frame = 0;

function measure({ part, state, loaded, total, share, done }) {
  if (state === 'loading' || state === 'loaded') received.set(part, { loaded, total });
  else if (part === 'pages') phases.pages = done / total;
  else if (STARTING.includes(part)) starting.set(part, state === 'done' ? 1 : share);
  const bytes = [...received.values()];
  phases.download = bytes.reduce((n, b) => n + b.loaded, 0) / (bytes.reduce((n, b) => n + b.total, 0) || 1);
  phases.start = [...starting.values()].reduce((n, s) => n + s, 0) / STARTING.length;
}

function draw() {
  frame = 0;
  for (const news of shown.values()) stack.show(news);
  shown.clear();
  const percent = Math.floor(((phases.download + phases.start + phases.pages) / PHASES.length) * 100);
  $('launch-percent').textContent = percent;
  $('boot-progress').setAttribute('aria-valuenow', String(percent));
  for (const phase of PHASES) {
    $('boot-progress').querySelector(`[data-phase="${phase}"] b`).style.transform = `scaleX(${phases[phase]})`;
    const state = phases[phase] >= 1 ? 'done' : phases[phase] > 0 ? 'running' : 'waiting';
    document.querySelector(`.launch-phases [data-phase="${phase}"]`).dataset.state = state;
  }
}

export const bootScreen = {
  reset() {
    received = new Map();
    starting = new Map();
    phases = { download: 0, start: 0, pages: 0 };
    shown.clear();
    stack.reset();
    draw();
    $('boot-panel').hidden = false;
    $('boot-panel').dataset.state = 'running';
    $('rails-root').hidden = true;
    $('rails-root').replaceChildren();
    for (const id of ['boot-error', 'retry', 'diagnostics']) $(id).hidden = true;
    $('copy-status').textContent = '';
    document.querySelector('#boot-panel h1').textContent = 'まとめを読み込んでいます';
  },

  progress(message) {
    $('boot-status').textContent = message;
  },

  // News of one part; many arrive between two frames, and the last of each is drawn.
  part(news) {
    measure(news);
    shown.set(news.part, news);
    // Every drawing leaves layout behind for the browser to collect: ten a second are enough.
    frame ||= setTimeout(draw, 100);
  },

  // Leaves the finished picture on the screen while it fades.
  async finished() {
    draw();
    this.progress('準備ができました');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    $('boot-panel').dataset.state = 'leaving';
    await new Promise(resolve => setTimeout(resolve, FADE_MS));
  },

  failed(message, diagnostic) {
    draw();
    stack.fail();
    document.querySelector('#boot-panel h1').textContent = 'まとめを表示できませんでした';
    this.progress('Nautra 上の Rails でまとめを生成できませんでした');
    this.showError(message, diagnostic);
    $('rails-root').hidden = true;
    $('boot-panel').hidden = false;
  },

  interrupted(stage, diagnostic) {
    this.reset();
    this.progress('前回の読み込みが途中で中断されました');
    this.showError(
      `最後に記録した段階：${stage}。再読み込み・タブ終了・ブラウザの停止など、中断の理由はここでは特定できません。`,
      diagnostic
    );
    $('retry').textContent = '読み込みを再開する';
  },

  showError(message, diagnostic) {
    $('boot-panel').dataset.state = 'stopped';
    $('boot-error').textContent = message;
    $('diagnostic-text').textContent = diagnostic;
    for (const id of ['boot-error', 'retry', 'diagnostics']) $(id).hidden = false;
  },

  // Swap the panel for the Rails-rendered guide root.
  showGuide() {
    $('rails-root').hidden = false;
    $('boot-panel').hidden = true;
    return $('rails-root');
  },

  onRetry(handler) {
    $('retry').addEventListener('click', handler);
  },

  onCopyDiagnostics(text) {
    $('copy-diagnostics').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(text());
        $('copy-status').textContent = 'コピーしました';
      } catch {
        $('copy-status').textContent = 'コピーできませんでした。上の詳細を選択してコピーしてください';
      }
    });
  }
};
