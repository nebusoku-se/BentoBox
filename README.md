# ぽこぽこ弁当 / BENTO BOX!（仮）

好きな弁当箱に、好きな食材を物理でポコポコ詰めて、それっぽく採点されて笑うブラウザゲーム。

- Three.js + cannon-es + TypeScript + Vite
- 食材・弁当箱はすべてプロシージャル生成（外部 3D モデルなし）
- 効果音は Web Audio で合成

## 開発

```sh
npm install
npm run dev
```

チェック: `npm run lint` / `npm run format:check` / `npm test`（採点のテスト） / `npm run build`

### 画面操作のテスト

```sh
npm run e2e                 # すべて（3〜4 分）
npm run e2e -- undo rice    # ファイル名に undo / rice を含むものだけ
E2E_FUZZ=300 npm run e2e -- fuzz   # ランダム操作を多めに
```

ブラウザで実際に置く・戻す・完成するなどを試す（`e2e/tests/`）。開発サーバーはテストが自分で立てる。
初回はテスト用のブラウザ（chrome-headless-shell）を `.cache/` にダウンロードする。`E2E_CHROME` にパスを入れれば、手元のブラウザを使う。
公開の自動チェック（GitHub Actions）では動かさないので、大きく直したら手元で流す。

### 開発用 URL スイッチ（dev サーバーのみ）

| パラメータ | 内容 |
| --- | --- |
| `?box=pastel\|wappa\|shokado\|alumi\|konbini` | その弁当箱で即プレイ開始 |
| `&fill=20` | ランダムに食材を 20 個落とす |
| `&foods=tomato,rice` | fill で使う食材を限定 |
| `&finish` | fill の後に自動で完成→採点 |

`window.dev` から `game`・`fill(n)`・`score()`・`finish()` などを呼べる。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `src/config.ts` | 調整値（上限数・重力・はみ出し判定など） |
| `src/foods/` | 食材。`kit.ts`（型と共通の道具）、`body.ts`（物理）、`staple.ts` / `okazu.ts` / `side.ts` / `extra.ts` / `bentoya/`（お弁当屋さんの定番：揚げ物・肉・そのほか） / `cups.ts`（アルミカップ・しょうゆ入れ・ピック） / `toppings.ts`（カテゴリごとの定義）、`sauceShape.ts`（ソースの帯・水たまりの形）、`index.ts`（一覧） |
| `src/boxes.ts` | 弁当箱 5 種の見た目と物理（壁・床・仕切り・フタ） |
| `src/game.ts` | 配置・着地予測・つまむ（置き直し）・入力・カメラ・撮影 |
| `src/history.ts` | 戻す・進む・全消し（はじかれた食材の位置も記録して戻す） |
| `src/press.ts` | 食材の下になったソースを押しつぶす（戻すと元の形に） |
| `src/puddle.ts` | カレーが広がる計算 |
| `src/placed.ts` | 箱に入っている食材 1 つ分（見た目と物理の組） |
| `src/riceEditor.ts` | ごはんの段階：敷いたごはんと、大きさ・高さ・位置のつまみ |
| `src/deco.ts` | ソースをなぞってかける・カレーを注ぐ・薬味を散らす |
| `src/rice.ts` / `src/foods/riceSlab.ts` | 敷き詰めるごはん（大きさを決め、箱の内側の形で切り抜いた板を底に敷く） |
| `src/measure.ts` | 採点のための計測（はみ出し・こぼれ・詰まり具合） |
| `src/lid.ts` | 完成時のフタの動き |
| `src/scoring.ts` | 4 項目の採点、コンボ、通り名、講評、図鑑の一覧 |
| `src/scoring.test.ts` | 採点のテスト（典型的なお弁当の点数、減点のしくみ、すべての通り名が出るか） |
| `src/card.ts` | シェア用カード（1080×1440） |
| `src/audio.ts` | 効果音の合成 |
| `src/main.ts` | 画面遷移と UI のつなぎ込み |
| `src/ui/` | `tray.ts`（トレイ・タブ・見た目の切り替え）、`combos.ts`（コンボの演出と記録）、`result.ts`（結果画面）、図鑑・カードの演出・DOM の小道具 |
| `src/thumbs.ts` | トレイのアイコン（スプライト読み込みと、無い分のその場描画） |
| `src/dev.ts` | 開発用スイッチ（本番ビルドには含まれない） |
| `e2e/` | 画面操作のテスト（`npm run e2e`） |

## 画像アセットの作り直し

`public/thumbs.webp`（トレイのアイコン）と `public/ogp.png` は、開発サーバーの `window.dev.atlas()` / `window.dev.ogp()` で作る。
食材を追加・変更したらアイコンを作り直す（作り直さなくても、足りない分は起動時にその場で描かれる）。
