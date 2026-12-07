# ストア用スクリーンショットの自動作成

App Store に載せるスクリーンショットを、**5 言語 (ja / en / ko / zh-Hans / zh-Hant) × 6 画面 × 2 サイズ**まとめて作る道具。
ゲームの画面は偽造しない: 進んだ状態のセーブを入れて、**本物のゲームを開発サーバーで動かし、ヘッドレス Chrome で撮る**。
撮った絵に、見出しと背景を付けて、ストアにそのまま上げられる大きさの PNG にする。

道具は `tools/store/` にある。**ゲームのコード (`src/**`) は変えていない。** 出力は**リポジトリの外**に出す (PNG は Git LFS の容量を食うのでコミットしない)。

| ファイル | 役目 |
| --- | --- |
| `tools/store/capture.mjs` | 撮影。言語ごとにセーブを作ってゲームを開き、6 画面を撮る |
| `tools/store/compose.mjs` | 仕上げ。見出し・背景を付けて、2 サイズの PNG にする。言語ごとの一覧 (`contact_<言語>.png`) も作る |
| `tools/store/captions.json` | 見出し (言語 × 画面)。ここを直して、見出しを変える |
| `tools/store/make_save.ts` | 撮影用のセーブをゲームのコードで作る (Lv48・本編 75 面・キャラ 95 体・村・同盟入り) |
| `tools/store/save.mjs` / `node_env.mjs` | 上を node で動かす部品 (rolldown でまとめて実行) |
| `tools/store/page.mjs` / `lib.mjs` | ページ操作、開発サーバーと Chrome の起動、出力先 |

## 作り直す手順

出力先は `~/Documents/abyrus-store` (環境変数 `STORE_OUT` で変えられる)。

```bash
# 1. 初回だけ: puppeteer-core を、リポジトリの外に入れる (リポジトリの package.json は変えない)
mkdir -p ~/Documents/abyrus-store/_tools && cd ~/Documents/abyrus-store/_tools
npm init -y && PUPPETEER_SKIP_DOWNLOAD=1 npm install puppeteer-core     # 場所は STORE_TOOLS で変えられる

# 2. 撮る (全言語・全画面で 30 分ほど。ゲームの起動が重く、描画は 3fps ほど)
cd <リポジトリ>
node tools/store/capture.mjs                       # → <出力先>/raw/<言語>/NN_name.png (1440x2560)
node tools/store/capture.mjs --lang ja,en          # 言語を絞る
node tools/store/capture.mjs --shot home,battle    # 画面を絞る (home hero summon battle village roster)

# 3. 仕上げる (全部で 20 分ほど)
node tools/store/compose.mjs                       # → <出力先>/screenshots/<言語>/<サイズ名>/NN_name.png と contact_<言語>.png
node tools/store/compose.mjs --lang ko --size large --shot village
```

- 要るもの: Node 22 以上 (`zlib.crc32` を使う)、Windows の Google Chrome (`CHROME_PATH` で場所を変えられる)、リポジトリの `npm ci` 済みの `node_modules` (vite と rolldown を借りる)。Windows でだけ動かした。
- 開発サーバーは、撮影のプロセスの**中で**起動して、終わると止める (別のプロセスを残さない)。ポートは 5311 (`STORE_PORT`)。Vite の最適化キャッシュも出力先の `_tools/vite-cache` に置く (`node_modules` はメインのチェックアウトとの共有なので、そこへ書かない)。
- 開いたままの開発サーバーと Chrome で試したいときは `STORE_WS=<Chrome の ws アドレス> STORE_URL=<開発サーバーの URL>` を付けると、そこへつなぐ (起動の待ちが要らない)。
- Chrome のプロファイルは `<出力先>/_tools/chrome-profile-<PID>`。途中で止めたときの取り残しは、これで見分けられる。

### 出力

```
<出力先>/screenshots/
  ja/
    iphone-large-1320x2868/01_home.png … 06_roster.png
    iphone-medium-1206x2622/01_home.png … 06_roster.png
    contact_ja.png        … 6 枚を並べた確認用 (ストアには上げない)
  en/ ko/ zh-Hans/ zh-Hant/   (同じ)
```

5 言語 × 2 サイズ × 6 枚 = 60 枚と、一覧 5 枚の、計 65 ファイル。

## 撮る 6 画面と、そのセーブ

| 画面 | 何を撮るか | 手順 (どれもゲームの普通の操作) |
| --- | --- | --- |
| `01_home` | ホーム (放置報酬が 6 時間半たまっている) | 起動したまま、入場の動きが終わるのを待つ |
| `02_hero` | キャラ詳細 (ファイ) | 画面遷移 (`HeroDetail`) |
| `03_summon` | 特設ガチャ 10 連の結果 | ガチャ画面で 10 連ボタンを押し、魔晶石の山をタップ、演出をスキップして、10 枚が出そろうまで待つ |
| `04_battle` | 戦闘中 (本編 75 面、蒼氷の山嶺 第15層) | 編成のまま戦わせ、条件の揃ったコマで時間を止める (下) |
| `05_village` | 村 (城 Lv5、建物 30 ほど、行商人と宝箱) | 画面遷移 (`Village`) して、ホイールで 2 段引く |
| `06_roster` | キャラ編成 (前衛 3・後衛 2) | 画面遷移 (`Roster`) |

- **画面遷移**は、いま動いている画面の `scene.start(key, data)` を呼ぶ。ゲームの中の普通の遷移と同じ呼び方 (開発用の URL 引数 `?scene=` は使わない)。
- **セーブ** (`make_save.ts`) は、ゲームの `SaveSystem` / `createHeroInstance` / `VillageSystem` / `LocalAllianceBackend` などを呼んで作る。値は「中盤の人」: プレイヤー Lv48、本編 74 面クリア済み、キャラは★5 以上のほぼ全員と★4 以下の半分 (95 体)、主力 5 体は装備つき。**名前はゲームの初期値のまま** (個人の名前を入れない)。**キャラのレベルは 26〜44 前後にしてある**: 75 面に見合う強さにしないと、戦闘が 2 秒ほどで終わって、戦闘中の絵が撮れない。
- **ゲームの時計は 2026-12-07 の昼に固定** (`capture.mjs` の `GAME_DATE`)。ブラウザ側は `?date=` で、その日の昼から時計が進む。開催中のガチャ・イベント・月の日付が毎回同じになる。**日付を変えると、その日に開催のガチャ・新キャラが変わる** (`docs/EVENT_SCHEDULE.md` `docs/HERO_RELEASES.md`)。
- ログインボーナスと朝夕の補給は、今日の分を受け取り済みにしてある (起動時のポップアップを出さない)。
- **戦闘** (`04_battle`): 戦闘は十数秒で終わり、ヒット演出の白い塗りつぶしが写ると台無しになる。外から様子見しても (描画 3fps なので) すり抜けるため、戦闘の画面の `postupdate` に見張りを付け、**描画 1 コマごと**に調べる。条件は「塗りつぶし中の絵がない / ダメージ数字が 3 つ以上 / 敵が 3 体以上立っている / 味方は 5 人とも立っている / 敵のだれかが傷ついている」。揃ったコマで `game.loop.sleep()` で時間を止めて撮る。揃わずに終わったら、最大 5 回やり直す。
- **召喚**: 特設ガチャは、天井の手前 (あと 1 回で★5 以上) にしてある。`Math.random` を決まった並びにして (`__seedRandom`)、結果を毎回同じにする。

## サイズ (iPhone のみ)

出典: App Store Connect ヘルプ「Screenshot specifications」
<https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications>

| サイズ名 | 画面 | 大きさ (縦向き) | 出す理由 |
| --- | --- | --- | --- |
| `iphone-large-1320x2868` | Dynamic Island のある大きい画面 (6.9 インチ) | 1320 × 2868 | 大きい画面の 1 組があれば、小さい画面へは自動で縮小される (ページの記述: UI が同じなら、最も大きい必須の解像度だけでよい) |
| `iphone-medium-1206x2622` | Dynamic Island のある標準の画面 (6.3 インチ) | 1206 × 2622 | 「必須」と書かれている欄の側。念のため、大きさを合わせたものも出す |

- 形式: PNG (または JPEG)、1 機種につき 1〜10 枚。**アルファチャンネル・透明は入れられない**。→ 出力は、アルファ無しの **RGB の PNG (8 ビット、色の種類 2)** に書き直し、書いたあとに IHDR を読んで確かめている。透明な画素があれば失敗にする。
- iPad のスクリーンショットは出さない: 要るのは「アプリが iPadOS に対応するとき」だけ (ページの記述から読み取った。**明記された文ではない**。iPad に対応させるなら、13 インチの大きさが別に要る)。
- 1320 × 2868 と 1206 × 2622 は縦横比がほぼ同じ (0.4603 / 0.4599) なので、同じ設計を幅の比で拡縮して作っている。
- ページに書かれていない/確かめていない: ファイルの大きさの上限、色のプロファイルの決まり。出力は sRGB で、1 枚 2〜4 MB。

## 見出しを直す

`tools/store/captions.json` の `captions.<言語>.<画面 id>` が、見出しの行の配列 (**1 要素が 1 行**、1〜2 行)。直したら `node tools/store/compose.mjs --lang <言語>` を回し直す (撮り直しは要らない)。

- 1 行目は白、最後の行は金色で出る。文字の大きさは、最も長い行が幅の 86% に収まるまで自動で縮む (上限は 1320 幅で 108px)。長いと小さくなるので、**1 行は全角 11 字 / 英語 25 字ほど**までにする。
- 用語は `docs/I18N.md` の §5 用語集に従う: 召喚 (ガチャ) / Summon / 소환 / 召唤 / 召喚、同盟 / Alliance、村 / Village / 마을 / 村庄 / 村莊、放置報酬 / Idle Rewards / 방치 보상 / 挂机奖励 / 掛機獎勵、キャラ = Hero / 영웅 / 英雄、編成 = Party / 편성 / 编队 / 編隊、前衛・後衛 = Front・Back / 전위・후위 / 前排・后排 / 前排・後排。日本語の「ガチャ」は、ゲームの日本語の画面がそう出すので、見出しも合わせている (英語・韓国語・中国語では使わない)。
- ゲームにない機能や、大げさな言い方、数の縮め書き (万・億・K・M) は書かない。
- `compose.mjs` は、始める前に見出しを**検査**して、違えば止まる: 行数、使ってはいけない語 (ギルド・キャラクター・gacha・guild・가챠・뽑기・抽卡・公会 など)、数の縮め書き、画面ごとに入っているべき用語、簡体字の見出しに混ざった繁體字 (とその逆)。
- 文字のフォントは `src/game/i18n/fonts.ts` の `sans` と同じ並び (Arial の次に、言語ごとの字形を出すフォント) で、`<html lang>` も言語に合わせる。`compose.mjs` はフォントの並びが `fonts.ts` とずれていないかも見る。描いたあとに Chrome (CDP の `CSS.getPlatformFontsForNode`) へ、**見出しの字を実際に描いたフォント**を聞いて、想定外 (例: 簡体字の見出しを日本語のフォントで描いた) なら止まる。この PC では ja = Noto Sans JP、ko = Malgun Gothic、zh-Hans = Microsoft YaHei、zh-Hant = Microsoft JhengHei。他の PC では `EXPECTED_FONTS` を直す。

## 作りの要点 (直すとき)

- ゲームを `window.__game` で触れるように、`window.Phaser` に setter を付けて `Phaser.Game` を包む (Phaser 3.90 は `Phaser.GAMES` を持たない)。画面遷移・待ち・凍結 (`game.loop.sleep()`) は、これで行う。
- 起動直後は描画が 3fps ほどなので、固定の待ちは使わず、**条件が揃うまで待つ**。ページへの問い合わせが何分も待たされることがあるので、Chrome の `protocolTimeout` は 15 分にしてある。
- 撮影は `Page.captureScreenshot` で、720×1280 のキャンバスだけを `deviceScaleFactor` 2 で撮る (1440×2560)。
- 画面に出る「ガチャ」「魔晶石」などの文字は、ゲームの言語設定 (`?lang=`) どおり。絵に焼き込まれた文字 (ホームのひし形ボタン「クエスト / ガチャ / 編成」) は、日本語の絵のまま出る (`docs/I18N.md` §4)。

## 確かめたこと / 確かめていないこと

(作業の最後に埋める)
