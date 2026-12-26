// Runs the guide's Rails off the main thread: Nautra, in this worker, boots the stock
// ruby:4.0.7-alpine image (arm64 Linux) and Puma answers over HTTP. Messages: boot, request, close.
import { createLinux } from '../../../nautra/engine/nautra.mjs';
import kernel from '../../../nautra/engine/kernel.wasm?url';
import { exchange } from './http.js';

const PORT = 3000;
const IMAGE = `${import.meta.env.BASE_URL}nautra/`;
const MEMORY_MIB = 512;
// How many pieces of arm64 code Nautra has translated by the time Ruby, and then Rails, is up:
// measured, and only used to show how far a start has come.
const RUBY_UP = 7300;
const RAILS_UP = 10500;
const progress = message => postMessage({ type: 'progress', message });
const part = (name, state, detail = {}) => postMessage({ type: 'part', part: name, state, ...detail });

let vm;
let ended;
let log = '';

async function fetchOk(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} を取得できませんでした（${response.status}）`);
  return response;
}

function counted(body, onBytes) {
  return body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        onBytes(chunk.byteLength);
        controller.enqueue(chunk);
      }
    })
  );
}

// Reports the bytes received of each part of the picture.
function meter(sizes) {
  const loaded = {};
  for (const [name, total] of Object.entries(sizes)) part(name, 'loading', { loaded: 0, total });
  return name => bytes => {
    loaded[name] = (loaded[name] || 0) + bytes;
    part(name, loaded[name] >= sizes[name] ? 'loaded' : 'loading', { loaded: loaded[name], total: sizes[name] });
  };
}

async function fetchKernel(onBytes) {
  const { body } = await fetchOk(kernel);
  const wasm = await new Response(counted(body, onBytes)).arrayBuffer();
  return URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
}

async function fetchLayer(file, onBytes) {
  const { body } = await fetchOk(IMAGE + file);
  const tar = counted(body, onBytes).pipeThrough(new DecompressionStream('gzip'));
  return { name: file, data: new Uint8Array(await new Response(tar).arrayBuffer()) };
}

// Follows the start by what the guest does: its first translated code, and what Puma says.
function follow() {
  let phase = 'linux';
  let count = 0;
  const share = (from, to) => Math.min(0.98, Math.max(0, (count - from) / (to - from)));
  return {
    translated(more) {
      count += more;
      part('nautra', 'running', { count, share: Math.min(1, count / RAILS_UP) });
      if (phase === 'linux') {
        phase = 'ruby';
        part('linux', 'done');
        progress('Ruby を起動しています');
      }
      if (phase === 'ruby') part('ruby', 'running', { share: share(0, RUBY_UP) });
      if (phase === 'rails') part('rails', 'running', { share: share(RUBY_UP, RAILS_UP) });
    },
    said(text) {
      if (phase === 'ruby' && text.includes('Puma starting')) {
        console.debug(`translated before Ruby was up: ${count}`);
        phase = 'rails';
        part('ruby', 'done');
        part('rails', 'running', { share: 0 });
        progress('Puma が Rails を読み込んでいます');
      }
      if (phase === 'rails' && text.includes('Listening on')) {
        console.debug(`translated before Rails was up: ${count}`);
        phase = 'app';
        part('rails', 'done');
        part('app', 'running', { share: 0.5 });
        progress('最初のページを Rails に頼んでいます');
      }
    }
  };
}

async function boot() {
  if (typeof WebAssembly.Suspending !== 'function' || typeof WebAssembly.promising !== 'function')
    throw new Error(
      'このブラウザには、Nautra の実行に必要な WebAssembly の機能（JSPI）がありません。パソコンの新しい Chrome か Edge で開いてください。'
    );
  const image = await (await fetchOk(`${IMAGE}image.json`)).json();
  const sizes = { nautra: image.kernelSize };
  for (const layer of image.layers) sizes[layer.part] = (sizes[layer.part] || 0) + layer.size;
  progress('Nautra と Linux イメージをダウンロードしています');
  const received = meter(sizes);
  const [engine, ...layers] = await Promise.all([
    fetchKernel(received('nautra')),
    ...image.layers.map(({ file, part: name }) => fetchLayer(file, received(name)))
  ]);
  progress('Nautra で Linux を起動しています');
  part('nautra', 'running', { count: 0, share: 0 });
  part('linux', 'running', { share: 0.5 });
  const started = follow();
  vm = await createLinux({
    kernel: engine,
    layers,
    memoryMiB: MEMORY_MIB,
    publish: [PORT],
    workdir: image.workdir,
    args: image.args,
    env: [...image.env, 'HOME=/root', `BASE_PATH=${import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}`],
    translated: started.translated,
    write(text) {
      log = (log + text).slice(-2000);
      console.debug(text.trimEnd());
      started.said(text);
    }
  });
  URL.revokeObjectURL(engine);
  ended = vm.done.then(code => {
    throw new Error(`Linux が終了しました（終了コード ${code}）：${log.slice(-600)}`);
  });
  ended.catch(() => {});
  // Waits for Puma to listen, and for Rails to answer.
  await Promise.race([ended, exchange(vm.open(PORT), { path: import.meta.env.BASE_URL })]);
  part('app', 'done');
  return { ready: true, railsLoaded: true };
}

async function request({ method, path, accept, scriptName }) {
  const answer = await Promise.race([
    ended,
    exchange(vm.open(PORT), { method, path: `${scriptName}${path}`, accept })
  ]);
  const json = (answer.headers['content-type'] || '').includes('application/json');
  return { ...answer, body: json ? JSON.parse(answer.body) : answer.body };
}

async function handle(data) {
  switch (data.type) {
    case 'boot':
      return boot();
    case 'request':
      return request(data.request);
    case 'close':
      vm?.stop();
      return { closed: true };
    default:
      throw new Error(`Unknown message: ${data.type}`);
  }
}

let queue = Promise.resolve();
self.onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try {
      postMessage({ id: data.id, result: await handle(data) });
    } catch (error) {
      console.error(error);
      postMessage({ id: data.id, error: error.message || String(error) });
    }
  });
};
