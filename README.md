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

チェック: `npm run lint` / `npm run format:check` / `npm run build`

### 開発用 URL スイッチ（dev サーバーのみ）

| パラメータ | 内容 |
| --- | --- |
| `?box=pastel\|wappa\|shokado\|alumi` | その弁当箱で即プレイ開始 |
| `&fill=20` | ランダムに食材を 20 個落とす |
| `&foods=tomato,rice` | fill で使う食材を限定 |
| `&finish` | fill の後に自動で完成→採点 |

`window.dev` から `game`・`fill(n)`・`score()`・`finish()` などを呼べる。

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `src/config.ts` | 調整値（上限数・重力・はみ出し判定など） |
| `src/foods.ts` | 食材 15 種の見た目・物理形状・栄養/色データ |
| `src/boxes.ts` | 弁当箱 4 種の見た目と物理（壁・床・仕切り） |
| `src/game.ts` | 配置・物理・カメラ・撮影・採点用サンプリング |
| `src/scoring.ts` | 4 項目の採点、コンボ、通り名と講評 |
| `src/card.ts` | シェア用カード（1080×1440） |
| `src/audio.ts` | 効果音の合成 |
| `src/main.ts` | 画面遷移と UI |
| `src/dev.ts` | 開発用スイッチ（本番ビルドには含まれない） |
