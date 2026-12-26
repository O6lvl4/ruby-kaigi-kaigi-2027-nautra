// Runs the guide's Rails off the main thread: Nautra, in this worker, boots the stock
// ruby:4.0.7-alpine image (arm64 Linux) and Puma answers over HTTP. Messages: boot, request, close.
import { createLinux } from '../../../nautra/engine/nautra.mjs';
import kernel from '../../../nautra/engine/kernel.wasm?url';
import { exchange } from './http.js';

const PORT = 3000;
const IMAGE = `${import.meta.env.BASE_URL}nautra/`;
const MEMORY_MIB = 512;
const progress = (message, ratio) => postMessage({ type: 'progress', message, ratio });

let vm;
let ended;
let log = '';

async function fetchOk(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} を取得できませんでした（${response.status}）`);
  return response;
}

async function fetchLayers(layers) {
  const total = layers.reduce((sum, { size }) => sum + size, 0);
  let loaded = 0;
  return Promise.all(
    layers.map(async ({ file }) => {
      const { body } = await fetchOk(IMAGE + file);
      const counted = body.pipeThrough(
        new TransformStream({
          transform(chunk, controller) {
            loaded += chunk.byteLength;
            progress('Linux イメージ（Ruby / Rails 入り）をダウンロードしています…', (loaded / total) * 0.5);
            controller.enqueue(chunk);
          }
        })
      );
      const tar = await new Response(counted.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      return { name: file, data: new Uint8Array(tar) };
    })
  );
}

async function boot() {
  if (typeof WebAssembly.Suspending !== 'function' || typeof WebAssembly.promising !== 'function')
    throw new Error(
      'このブラウザには、Nautra の実行に必要な WebAssembly の機能（JSPI）がありません。パソコンの新しい Chrome か Edge で開いてください。'
    );
  const image = await (await fetchOk(`${IMAGE}image.json`)).json();
  const layers = await fetchLayers(image.layers);
  progress('Nautra で Linux を起動しています…', 0.55);
  vm = await createLinux({
    kernel,
    layers,
    memoryMiB: MEMORY_MIB,
    publish: [PORT],
    workdir: image.workdir,
    args: image.args,
    env: [...image.env, 'HOME=/root', `BASE_PATH=${import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}`],
    write(text) {
      log = (log + text).slice(-2000);
      console.debug(text.trimEnd());
      if (text.includes('Puma starting')) progress('Puma が Rails を読み込んでいます…', 0.75);
      if (text.includes('Listening on')) progress('Rails の準備完了', 1);
    }
  });
  ended = vm.done.then(code => {
    throw new Error(`Linux が終了しました（終了コード ${code}）：${log.slice(-600)}`);
  });
  ended.catch(() => {});
  // Waits for Puma to listen, and for Rails to answer.
  await Promise.race([ended, exchange(vm.open(PORT), { path: import.meta.env.BASE_URL })]);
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
