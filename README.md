# RubyKaigiKaigi 2027 on Nautra

[RubyKaigiKaigi 2027](https://github.com/O6lvl4/ruby-kaigi-kaigi-2027-lab)（個人による非公式ガイド）の Rails アプリを、Wasm 用にビルドし直さず、公式の `ruby:4.0.7-alpine` イメージのままブラウザで動かします。サーバーはありません。

1. ページが arm64 Linux のイメージ（約70 MB）を静的ファイルとして読み込む
2. Web Worker の中の [Nautra](https://github.com/nautrahq/nautra) が Linux として起動し、arm64 の命令を WebAssembly に変換しながら Ruby・Puma・Rails を動かす
3. 画面側が Puma に HTTP で問い合わせ、全ページを生成したら Nautra を終了する

WebAssembly の JSPI が必要です。パソコンの新しい Chrome か Edge で開いてください。

## 動かす

Node.js 24.19 以上と Docker が必要です。

```sh
npm ci
npm run image   # Linux イメージを作り、public/nautra/ に置く
npm run dev
```

ブラウザでの検査は、`VITE_BASE_PATH=/ruby-kaigi-kaigi-2027-nautra/ npm run build` と `npm run preview` のあとに `npm test`。

## 構成

| 場所 | 中身 |
| --- | --- |
| `app/`・`config/`・`db/` | 元のサイトの Rails アプリ。`app/javascript/rails/` だけ Nautra 用 |
| `nautra/image/` | Dockerfile と、Puma で起動するための設定 |
| `nautra/engine/` | ブラウザ用の Nautra 0.9.1（Apache-2.0） |
| `scripts/build-image.mjs` | イメージの層を静的ファイルにする |
