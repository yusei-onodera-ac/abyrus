# アプリのプライバシー棚卸し (App Privacy の回答案・PrivacyInfo.xcprivacy の案)

2026-12-07 作成。ABYRUS が**実際に**集める・保存する・送るデータを、ソースコードを読んで一覧にし、そこから App Store Connect の「App Privacy (栄養表示)」の答えと `PrivacyInfo.xcprivacy` の案を作った。
プライバシーポリシーの文面 (`site/content/*/privacy.md`) は、この表と食い違わないように書いてある。**法的助言ではない。** 公開前に、運営者と弁護士が確かめること (`docs/SITE.md` の「弁護士に確認してほしい点」)。

## 0. 何を読んだか / 確かめたこと / 確かめていないこと

**対象**: `main` の 2237598 (このブランチの土台)。課金 (StoreKit) は別 PR #29 (`feature/payments-storekit`、未マージ) で、`git show feature/payments-storekit:docs/PAYMENTS.md` と同ブランチのコードを読んだ。**課金の行は「PR #29 がマージされたあと」の状態**で、表に印を付けた。

**確かめたこと** (コードと設定ファイルを読んだ・手元でビルドして調べた)
- クライアントのコード: `systems/SaveSystem` `SettingsSystem` `SocialSystem` `ChatSystem` `LeaderboardSystem` `Transfer*` `Remote*` `firebaseConfig` `AdSystem` `PaymentSystem`、`alliance/OnlineAllianceBackend`、`scenes/SettingsScene`。
- サーバー側: `firestore.rules` (全文の match を確認)、`functions/src/index.ts` (関数の一覧と `cleanup`)、`docs/ALLIANCE_SERVER.md` `docs/BACKEND_SETUP.md`。PR #29 側の `functions/src/purchaseClaims.ts`。
- **分析・広告・クラッシュ収集の SDK が入っていないこと**: (1) `package.json` の依存は `@capacitor/core` `@capacitor/ios` `firebase` `phaser` だけ。(2) ソースが import する Firebase は `firebase/app` `firebase/auth` `firebase/firestore` `firebase/functions` だけ (`grep` で確認。`analytics` `messaging` `performance` `remote-config` は import されていない)。(3) **本番と同じ `vite build` を作業場所に作り (出力は scratch)、出力した JS を検索**: `googletagmanager` `google-analytics` `firebaseinstallations` `firebaselogging` `crashlytics` `app-measurement` `doubleclick` `sentry` `admob` `appsflyer` `mixpanel` `amplitude` はどれも 0 件。外部ホスト名として出てくるのは、`identitytoolkit.googleapis.com` / `securetoken.googleapis.com` (匿名サインイン)、`firestore.googleapis.com` (Firestore)、`cloudfunctions.net` (Functions) だけ。ほかに、Auth SDK の中にポップアップ/reCAPTCHA 用の `apis.google.com` `www.google.com` が文字としてある (匿名サインインでは使わないはずだが、実機の通信記録では見ていない)。
- iOS 側: `ios/App/App/Info.plist` に、位置情報・カメラ・連絡先・トラッキングなどの権限の文言が一つもない。ネイティブのコードは Capacitor が作った `AppDelegate.swift` `SceneDelegate.swift` だけで、独自の処理がない。Capacitor 8.6.2 の npm の中身 (`@capacitor/ios`) の Swift を検索 (`UserDefaults` `systemUptime` `mach_absolute_time` `creationDate` `modificationDate` `stat(` `volumeAvailable…` `systemFreeSize` `activeInputModes` `getattrlist` `statfs` など。Apple の「Required Reason API」の一覧) → 一致なし。Capacitor が同梱する `PrivacyInfo.xcprivacy` (`Capacitor` と `CapacitorCordova`) は、どちらも収集データ・API・トラッキングが空。
- PR #29 が足すプラグイン `@capgo/native-purchases` 8.11.0 を、`npm pack` で scratch に取り寄せて (リポジトリには入れていない)、Swift のソースを同じ語で検索 → 一致なし。パッケージに `PrivacyInfo.xcprivacy` は無い。
- Apple の資料: **App Privacy の定義と質問の形は、Apple の「App Privacy Details」ページ (https://developer.apple.com/app-store/app-privacy-details/) の本文を取得して確かめた**。`PrivacyInfo.xcprivacy` のデータ型の文字列 (34 個) と、Required Reason API のカテゴリ・理由コードは、Apple の開発者ドキュメントの JSON (`developer.apple.com/tutorials/data/documentation/bundleresources/...`) を取得して確かめた。App Review ガイドライン (1.2, 3.1.1, 5.1.1) は https://developer.apple.com/app-store/review/guidelines/ の本文で確かめた。

**確かめていないこと**
- **実機・実サーバーでの通信の記録** (Safari の Web インスペクタ・プロキシ・Firebase コンソールのログ)。上の「SDK が入っていない」は、ビルドの出力と依存関係の確認であって、通信を見たのではない。
- **本番の Firebase の設定**: リージョン (Firestore を作った地域)、Functions がデプロイされているか (`cleanup` が毎日動いているか)、`firestore.rules` が最新か、Google 側のログの保持期間、Google との契約 (データ処理条項)。`docs/PAYMENTS.md` によれば、**Functions は一度もデプロイされていない**。
- Capacitor の**ビルド済みバイナリ** (`capacitor-swift-pm` の xcframework) が、npm のソースと同じ中身か。Xcode の「Product → Archive → Distribute → Generate Privacy Report」で、最終的に確かめること。
- Apple が将来 Required Reason API の一覧を増やす可能性。
- 実際の Apple の App Store Connect の画面の文言 (画面は、Apple のページと言い回しが違うことがある)。

## 1. 結論

| 項目 | 結論 |
|---|---|
| 分析・広告・クラッシュ収集の SDK | **無い** (上の確認)。`AdSystem` は、本番ビルドでは何も表示しない「不可」の窓口 (`unavailableGateway`) のまま。広告 SDK を入れたら、この文書・ポリシー・Apple の回答を直す |
| トラッキング (Apple の定義) | **しない**。`NSPrivacyTracking = false`、`NSPrivacyTrackingDomains` は空。App Tracking Transparency の許可画面は不要 |
| 運営者のサーバーに送るデータ | 匿名サインインの ID、プレイヤー名、ランキングの成績、同盟のデータ (チャット・助っ人のキャラの写しを含む)、暗号化した引き継ぎデータ、(PR #29 後) 購入の取引 ID。**氏名・住所・電話・メールアドレス・位置情報・連絡先・写真・広告 ID は、アプリは集めない** |
| 端末の中だけに置くデータ | セーブ全体 (進行・所持品・設定)、入力したメールアドレスと X のユーザー名、問い合わせ・バグ報告の下書き (**今は、どこにも送られない**) |
| アカウント削除 | 設定の「アカウント削除」は、**この端末のセーブを消すだけ**。サーバーのデータは消えない (ルールが `delete: false`)。→ 5 章の食い違い #1 |
| 通報・ブロック・不適切語の絞り込み | **無い** (同盟チャットは、絵文字・制御文字の除去と 100 文字の上限だけ)。→ 5 章の食い違い #2 |

## 2. データの流れ

```
 端末 (WKWebView の中のゲーム)
   localStorage: abyrus_save_v1 (セーブ全体) / abyrus.lang / abyrus_transfer_v1 / abyrus_transfer_lock_v1
   Firebase Auth の匿名サインインの記録 (SDK の既定の保存先は IndexedDB。実機では未確認)
        │
        │ HTTPS (Firebase の Web SDK)      ← 設定 (VITE_FIREBASE_*) が無いビルドでは、ここは一切動かない
        ▼
 Firebase (Google Cloud): Authentication (匿名) / Cloud Firestore / Cloud Functions (東京の想定。実際の地域は未確認)
        ▲
        │ 運営の管理画面 (別リポジトリ abyrus-admin) が書く: お知らせ・メンテナンス・ショップ・ログボ・プレゼント・メール
        │   → ゲームは「サインインなしで、読むだけ」(起動時に 1 回)
```

サーバーを使う操作は、**その操作をしたときだけ**、匿名サインインして動く (`ensureSignedIn`)。
- 無限モードのスコア送信 / ランキング表示 (`LeaderboardSystem`)
- 同盟の画面を開く・同盟に関する操作 (`OnlineAllianceBackend.session`)。下のナビの「同盟」タブを開くだけで、サーバーにプロフィールができる
- データ引き継ぎの発行・受け取り (`TransferStore`)
- (PR #29) 購入の確認 (`verifyPurchase`)

フレンド・メッセージ (全体 / DM / 軍団) は、**このビルドでは端末の中だけで動く**ダミーの機能 (`SocialSystem.ts` `ChatSystem.ts` の冒頭コメント「There is no server yet」。ダミーの友達・会話が `data/socialSeed.ts` から入る)。フレンドへのプレゼントも、記録だけで届かない。実在のプレイヤー同士が文字をやりとりするのは、**同盟チャットだけ**。

## 3. 棚卸し (何を / どこに / なぜ / 誰に見えるか / いつ消えるか / コード)

### 3-1. 端末の中だけに置くもの (運営者には送られない)

| データ | どこに | なぜ | 誰に見えるか | いつ消えるか | コード |
|---|---|---|---|---|---|
| セーブ全体: 所持キャラ・編成・ゴールド・魔晶石・素材・装備・ステージ進行・ミッション・村・設定・プレイヤー名・プレイヤーID (フレンドID, 8 文字)・フレンド/メッセージ (ダミー含む)・ガチャの天井の回数・購入の回数 | `localStorage` の `abyrus_save_v1` (WebView の保存領域) | ゲームを続けるため | 端末の中だけ | アプリの削除 / OS の初期化 / 設定の「アカウント削除」(`SaveSystem.reset`) | `SaveSystem.ts` (キー: 354 行、書き込み: `persist`、削除: `reset`) |
| メールアドレス (入力した場合) | セーブの `settings.email` | 「お知らせに使う」と画面にあるが、**現在どこにも送らない** (「未確認」の印。確認メールは通信機能の追加後と画面に書いてある) | 端末の中だけ | 設定で「解除」/ アカウント削除 | `SettingsScene.ts` `askEmail`、`SettingsSystem.ts` |
| X (旧 Twitter) のユーザー名 (入力した場合) | セーブの `settings.twitter` | 同上 (連携の確認は、通信機能の追加後) | 端末の中だけ | 同上 | `SettingsScene.ts` `askTwitter` |
| お問い合わせ・バグ報告の下書き (本文 500 文字まで・種類・環境 = アプリの版 / 画面サイズ / プレイヤーID / `navigator.userAgent`) | セーブの `reports` (最大 20 件) | 画面は「通信機能の追加後に送信されます」と書く。**今は、`sent` が `true` になる処理も、送る処理も無い** | 端末の中だけ | アカウント削除 | `SettingsSystem.fileReport` / `describeEnvironment`。`firestore.rules` の `inquiries` `bugReports` は管理者だけが読み書きでき、クライアントは書けない (246-247 行) |
| 言語の設定 | `localStorage` の `abyrus.lang` | 表示の言語 | 端末の中だけ | アプリの削除 (アカウント削除では消えない) | `i18n/core.ts` |
| 引き継ぎコードの控え (コード・発行時刻・自分の認証 uid)、パスワードの誤りの回数 | `localStorage` の `abyrus_transfer_v1` / `abyrus_transfer_lock_v1` | 「発行したコードを見る」画面と、5 回間違えたら 10 分止める制限 | 端末の中だけ | 再発行 / アプリの削除 (アカウント削除では消えない: `SaveSystem.reset` は `abyrus_save_v1` だけ消す) | `TransferSystem.ts` (136-137 行) |
| 通知・サウンドの設定 | セーブの `settings` | **どちらも、機能そのものが未実装** (画面に「今後追加予定」)。プッシュ通知のプラグインは入っていない | 端末の中だけ | アカウント削除 | `SettingsScene.ts` |

### 3-2. 運営者のサーバー (Firebase) に送って、保存するもの

認証はすべて**匿名** (`signInAnonymously`)。メール・パスワード・Apple/Google のサインインは無い。**認証 uid** (ランダムな文字列) が、端末 (アプリのデータ領域) ごとに 1 つできる。

| データ | どこに (Firestore) | なぜ | 誰に見えるか (`firestore.rules`) | いつ消えるか | コード |
|---|---|---|---|---|---|
| **匿名の認証 uid** | Firebase Authentication | サーバーの書き込みを「本人だけ」に限るため | Firebase コンソールで運営者 | 運営者が手作業で削除 (クライアントからは消せない) | `LeaderboardSystem.ensureSignedIn` `TransferStore` `OnlineAllianceBackend` |
| **無限モードのスコア**: プレイヤー名 (24 文字まで)・スコア・生存秒・倒した数・到達難度・更新時刻。文書 ID = 認証 uid | `infiniteModeScores/{uid}` | ランキング | **誰でも (サインインなしでも) 読める** (`allow read: if true`、66 行)。uid も画面データに含まれる | **消えない** (`delete: false`)。運営者が手作業で削除 | `LeaderboardSystem.submitScore` |
| **プロフィール**: プレイヤーID (フレンドID)・名前・レベル・総合力・所属の同盟 ID・更新時刻 | `users/{uid}`、`playerIndex/{フレンドID}` (= `{authUid}`) | 同盟のメンバー表示・招待・「フレンドID → uid」の対応 | **サインイン済みなら誰でも読める・一覧できる** (346・388 行。匿名サインインは誰でもできる) → 実質、**公開** | **消えない** (`delete: false`)。運営者が手作業で削除 | `OnlineAllianceBackend.session` (同盟の画面を開いたとき) |
| **同盟**: 名前 (2〜10 文字)・紋章・説明 (60 文字まで)・レベル・人数・参加方式・同盟長の名前・週のポイント・総合力・リーグ・資金・研究 | `alliances/{id}`、`allianceNames/{名前}`、`seasons/{週}/entries` ほか | 同盟の機能 | サインイン済みなら誰でも読める (549・852 行) | 同盟が解散されるまで。解散は同盟長 (全員が抜けると自動で解散)。解散すると Functions (`onAllianceDeleted`) が下の文書も消す | 同上 |
| **同盟のメンバー**: プレイヤーID・名前・レベル・総合力・役職・貢献・コイン・最終の活動・参加日・**助っ人に登録したキャラの写し** (キャラ ID・名前・職・レアリティ・レベル・フェーズ・スキルのレベル・装備 3 つ・総合力) | `alliances/{id}/members/{uid}` | 同盟の機能 (助っ人を貸す・貢献の集計) | **同じ同盟のメンバーだけ** (576 行) | 同盟を抜ける・外される・解散で消える (`leave` / `kick`) | `OnlineAllianceBackend.setHelper` `leave` |
| **同盟チャット**: 本文 (アプリは 100 文字まで / ルールは 200 文字まで)・送り手の名前・プレイヤーID・認証 uid・時刻。「救援」の呼びかけ | `alliances/{id}/chat/{id}` | 同盟のチャット | 同じ同盟のメンバーだけ (821 行) | **30 日で `cleanup` が消す** (Functions が動いていれば。**未デプロイ**)。ユーザーは削除できない (`delete: false`) | `OnlineAllianceBackend.sendChat` `requestHelp` |
| 同盟の参加申請・招待・受け取り箱 (スタミナ・コインの支援)・1 日ごとの回数・ミッションの掲示板の集計 (ステージ・ガチャ・寄付などの回数)・ボスへのダメージ (1 回ごとの記録を含む)・報酬の受け取り済みの印 | `users/{uid}/invites` `requestsOut`、`alliances/{id}/requests` `…/inbox` `…/daily` `…/missionTotals` `…/raid/…` `…/tickets` `…/lends`、`seasons/{週}/claims` | 同盟の機能と、不正の抑え (1 日の上限) | 主に同盟のメンバー (権限は文書ごと。`ALLIANCE_SERVER.md` の表) | `daily` / `missionTotals` は 14 日、`tickets` は期限の 1 日後に `cleanup` が消す (**未デプロイ**)。ほかは同盟の解散まで、または残る | 同上 |
| **引き継ぎデータ**: セーブ全体を、**パスワードで端末の中で暗号化**した暗号文 (AES-GCM-256、鍵は PBKDF2-SHA256 60 万回) + 暗号化の設定 (塩・IV・回数) + 発行した認証 uid + 保存時刻。文書 ID = 引き継ぎコード (20 文字) | `transfers/{コード}` | 機種変更で、セーブを移す | コードを知っている**サインイン済みの人**が 1 件だけ読める (一覧は不可。420 行)。**パスワードが無ければ、運営者を含めて、中身は読めない** (パスワードは端末の外に出ない) | 新しいコードを発行すると、前のコードの文書を消す (同じ uid の場合)。**自動の期限は無い**。運営者が手作業で削除 | `TransferSystem.issue` `TransferStore.ts` `TransferCrypto.ts` |
| **(PR #29 後) 購入の確認**: 署名つき取引 (Apple の JWS) を Functions に送り、サーバーが `{uid, 商品 ID, ストアの商品 ID, 環境 (Sandbox/Production), 元の取引 ID, 購入日時, 確認日時}` を、取引 ID を文書 ID にして保存 | `purchases/{取引ID}` (Admin SDK だけが書く) | 偽造・使い回しの防止 (同じ取引を別の uid に渡さない) | **クライアントからは読めも書けもしない** (`match` が無い = 拒否) | **消す処理は無い** (期限なし)。→ 5 章の食い違い #5 | PR #29: `functions/src/purchaseClaims.ts` `purchases.ts` |

運営者の側に残らないもの: **パスワード** (引き継ぎ)、**カード番号などの決済情報** (Apple が処理して、アプリにも運営者にも来ない)。

### 3-3. 運営者が書いたものを、読むだけ (個人のデータは送らない)

起動時に 1 回、サインインなしで読む: `announcements` (お知らせ)、`config/maintenance`、`shopProducts` と `config/premium`、`loginBonusDays`、`gifts` と `mail` (全員宛て)。読めなければ、黙って、端末の中の表のまま動く。

| データ | 送るもの | 備考 |
|---|---|---|
| 上の読み取り | 通信そのもの (Firestore への問い合わせ) | **IP アドレスは、通信の仕組み上、Google のサーバーに届く**。アプリのコードは、IP アドレスを保存・利用する処理を持たない。Google 側のログの保持は、Google の定めによる (未確認) |

### 3-4. 取得しないもの

位置情報・連絡先・写真/動画・マイク・カメラ・健康データ・広告 ID (IDFA)・ベンダー ID (IDFV)・端末の識別子・氏名・住所・電話番号・決済情報。アプリのコードに、これらを読む処理が無い (権限の文言も `Info.plist` に無い)。Firebase の Installations (端末の識別子を作る) は、バンドルに入っていない (上の確認)。

## 4. 入っていない SDK

Firebase Analytics / Crashlytics / Messaging (プッシュ) / Performance / Remote Config / App Check、広告ネットワーク (AdMob など)、アトリビューション (AppsFlyer など)、第三者の課金サービス (RevenueCat など。PR #29 は選ばなかった)。**これらを足すときは、先に、この文書・ポリシー・App Privacy・`PrivacyInfo.xcprivacy` を直す。**

## 5. 実装と文面の食い違い・判断が要る点 (先に直す / 決める)

| # | 事実 | 困ること | 案 |
|---|---|---|---|
| 1 | アカウント削除は端末のセーブを消すだけ。サーバーの `users` `playerIndex` `infiniteModeScores` は、ルールで消せない。`transfers` は、削除の流れで消していない | App Review ガイドライン 5.1.1(v)「アカウントの作成に対応するなら、アプリの中でアカウント削除を提供する」(上で本文を確かめた)。匿名サインインが「アカウント」に当たるかは、私には断定できない。ポリシーに「削除できる」と書くなら、実態が要る | (a) アプリの削除ボタンが呼ぶ Cloud Function で、uid に結びつく文書を全部消す (別の仕事)。(b) いまは、メールで請求 → 運営者が消す、と文面に書く (**ポリシーの下書きは (b)**。請求に必要な ID を FAQ に書いた) |
| 2 | 同盟チャット・同盟の名前/説明は、利用者が書く文字。フィルタは絵文字と制御文字の除去・文字数だけ。**通報・ブロック・不適切語のフィルタは無い** (`ALLIANCE_SERVER.md` の「未実装」にも「通報・ミュートは、入っていない」) | ガイドライン 1.2 は、ユーザーが作る内容を扱うアプリに「不適切な内容を絞り込む方法」「通報の仕組みと、すぐの対応」「ブロックの仕組み」「連絡先の公開」を求める (上で本文を確かめた)。規約・ポリシーに、無い機能は書けない | 公開前に、(a) 通報とブロックを実装する (別の仕事)、または (b) 同盟チャットを出さない。**文面の下書きは、メールでの通報だけを書いてある** |
| 3 | `users/{uid}` `playerIndex` `alliances` は、サインイン済み (= 匿名サインインした誰でも) が一覧できる | 「同じ同盟の人にだけ見える」と書けない | 文面は、「他のプレイヤーに表示される」と書いた。ルールを絞るかは別の判断 |
| 4 | `cleanup` (チャット 30 日など) は Functions で動く。**Functions は未デプロイ** | ポリシーに「30 日で消える」と書くと、デプロイするまで嘘になる | 文面は「30 日を過ぎたものは自動で削除」と書いた。**デプロイして動くのを確かめてから公開する** |
| 5 | (PR #29) `purchases` は消す処理が無い | 保存期間をポリシーに書く必要 (5.1.1(i): 保存・削除の方針を説明する) | 文面は「請求により削除」と書いた。会計・不正対策のための保存期間を決めて、書き直す |
| 6 | 引き継ぎデータ (`transfers`) に自動の期限が無い | 古い暗号文が残り続ける | Firestore の TTL (`savedAt` に有効期限のフィールドを足す) を使うか決める。文面は「自動の期限は設けていない」と書いた |
| 7 | メールアドレス・X ユーザー名の入力欄が、ある (送信はしない) | 画面は「お知らせに使います」と書く。送らないなら、画面の言葉が実態より広い | 通信の機能を足すまで、欄を隠すか、言葉を直す (ゲームのコードは、この PR では触らない)。**足すとき、メールアドレスは App Privacy の「Email Address」に入る** |
| 8 | 問い合わせ・バグ報告の画面は、書いても**どこにも届かない** | 利用者は、運営に届いたと思う | サポートの窓口は、サイトのメールだけと文面に書いた。画面から送れるようにするか、画面を隠す |
| 9 | 会員を区別しない: 年齢の確認が無い。チャットの自由入力がある | 児童のデータ (COPPA・韓国の 14 歳未満・GDPR の子どもの年齢) | 年齢レーティング・対象年齢を決めてから、文面を直す (`docs/SITE.md`) |

## 6. App Store Connect の App Privacy の回答案

Apple の質問の形 (App Privacy Details ページで確かめた): データの**種類**ごとに、(1) 集めるか、(2) ユーザーの身元に結びつくか (結びつく = 既定。匿名化してから集め、再び結びつけない場合だけ「結びつかない」)、(3) トラッキングに使うか (第三者のデータと結びつけて、ターゲット広告・広告の効果測定に使う、または、データブローカーに渡す)、(4) 目的 (第三者の広告 / 自社の広告・マーケティング / 分析 / 製品のパーソナライズ / **アプリの機能** / その他)。「集める」の定義は「端末の外に送り、あなたまたは第三者のパートナーが、リクエストをその場で処理する時間より長く扱える形で保存すること」。端末の中だけで処理するデータは「集める」に当たらない。**「IP アドレスや認証トークンを、サーバーへの呼び出しで送るが保存しない」は、申告しなくてよい**と Apple が書いている。

| Apple のデータの種類 | 集める? | 結びつく? | トラッキング? | 目的 | 何のデータか |
|---|---|---|---|---|---|
| Contact Info > Name | **しない** | — | — | — | プレイヤー名は「ユーザー名・画面名」で、Apple の定義では User ID に入る (User ID の定義に「screen name, handle」とある)。本名は集めない |
| Contact Info > Email Address | **しない** (現在) | — | — | — | 端末の中に入力欄はあるが、送らない。**送る機能を足したら「集める・結びつく・アプリの機能 (またはお知らせ → 自社のマーケティング)」** |
| Contact Info > Phone / Address | しない | — | — | — | — |
| Health & Fitness / Financial Info (Payment Info を含む) / Location / Sensitive Info / Contacts / Browsing History / Search History | しない | — | — | — | カード情報は Apple が処理し、アプリは受け取らない (Apple が「決済情報にアクセスしないなら、集めない」と書いている) |
| **Identifiers > User ID** | **する** | **結びつく** | しない | **アプリの機能** | 匿名の認証 uid、プレイヤーID、プレイヤー名 (画面名) |
| Identifiers > Device ID | しない | — | — | — | IDFA・IDFV を読まない。Firebase Installations は入っていない |
| **User Content > Gameplay Content** | **する** | **結びつく** | しない | **アプリの機能** | ランキングの成績、同盟のデータ (貢献・ボスへのダメージ・助っ人に登録したキャラの写し・ミッションの回数)、暗号化した引き継ぎデータ (暗号文でも、保存して運営者が扱える。Apple の追記には「読める形で保存」とあり、暗号文を外せる余地はあるが、**入れて申告する方が安全**) |
| **User Content > Other User Content** | **する** | **結びつく** | しない | **アプリの機能** | 同盟チャットの本文、同盟の名前・説明 |
| User Content > Customer Support | しない (現在) | — | — | — | アプリ内の問い合わせは、どこにも送らない。メールでの問い合わせは、アプリが集めたものではない。**画面から送れるようにしたら「集める・結びつく・アプリの機能」** |
| User Content > Photos or Videos / Audio / Emails or Text Messages | しない | — | — | — | 同盟チャットは「Other User Content」に入れた (メッセージのアプリではなく、ゲーム内の文字) |
| **Purchases > Purchase History** | **PR #29 のあと: する** (今は、しない) | **結びつく** | しない | **アプリの機能** (不正・使い回しの防止) | `purchases/{取引ID}` の uid・商品・日時 |
| Usage Data > Product Interaction / Advertising Data / Other Usage Data | しない | — | — | — | 分析を行っていない。同盟の行動の回数 (ステージ・ガチャ・寄付の回数) は、同盟ミッションの進み具合・上限の判定のためのゲームの情報で、Gameplay Content として申告した。**より保守的に Product Interaction (結びつく・アプリの機能) も足してよい** (足しても罰はない) |
| Diagnostics > Crash / Performance / Other | しない | — | — | — | クラッシュの収集を行っていない (Apple が TestFlight / App Store Connect で提供する、利用者が許可したクラッシュ情報は、運営者が集めたものではない) |
| Other Data Types | しない | — | — | — | — |

- **トラッキング**: 「アプリまたは第三者のパートナーが、トラッキングに使うデータを集めますか」→ **いいえ**。
- **第三者のパートナー**: Google (Firebase) は、データを預かって処理する委託先として動く。Google が自分の目的で使うかは、Firebase のデータ処理条項による (**未確認**。Firebase コンソールの設定とあわせて確かめる)。Apple の「第三者のパートナー」に当たるかも、Apple の問いの文面で確かめる。
- **プライバシーポリシーの URL**: `{SITE_ORIGIN}/ja/privacy/` (多言語の App Store 掲載には、言語ごとの URL (`/en/privacy/` など) を入れられる)。`docs/SITE.md` に URL の一覧がある。
- 「Privacy Choices の URL (任意)」: 要らない。サポートのページ (`/…/support/`) の FAQ に、削除の請求の方法を書いた。

## 7. `PrivacyInfo.xcprivacy` の案

置き場所: `ios/App/App/PrivacyInfo.xcprivacy` を作り、**Xcode でファイルを App ターゲットに追加する** (Copy Bundle Resources に入ること。ファイルを置くだけでは、バンドルに入らない)。これは、Mac の Xcode での作業 (Windows のこの環境では、Xcode のプロジェクトを触っていない)。Capacitor の SPM のひな形 (`@capacitor/cli` の `ios-spm-template.tar.gz`) には、アプリ側の `PrivacyInfo.xcprivacy` は入っていない (展開して確かめた)。

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>NSPrivacyTracking</key>
	<false/>
	<key>NSPrivacyTrackingDomains</key>
	<array/>
	<key>NSPrivacyCollectedDataTypes</key>
	<array>
		<dict>
			<key>NSPrivacyCollectedDataType</key>
			<string>NSPrivacyCollectedDataTypeUserID</string>
			<key>NSPrivacyCollectedDataTypeLinked</key>
			<true/>
			<key>NSPrivacyCollectedDataTypeTracking</key>
			<false/>
			<key>NSPrivacyCollectedDataTypePurposes</key>
			<array>
				<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>
			</array>
		</dict>
		<dict>
			<key>NSPrivacyCollectedDataType</key>
			<string>NSPrivacyCollectedDataTypeGameplayContent</string>
			<key>NSPrivacyCollectedDataTypeLinked</key>
			<true/>
			<key>NSPrivacyCollectedDataTypeTracking</key>
			<false/>
			<key>NSPrivacyCollectedDataTypePurposes</key>
			<array>
				<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>
			</array>
		</dict>
		<dict>
			<key>NSPrivacyCollectedDataType</key>
			<string>NSPrivacyCollectedDataTypeOtherUserContent</string>
			<key>NSPrivacyCollectedDataTypeLinked</key>
			<true/>
			<key>NSPrivacyCollectedDataTypeTracking</key>
			<false/>
			<key>NSPrivacyCollectedDataTypePurposes</key>
			<array>
				<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>
			</array>
		</dict>
		<!-- PR #29 (課金) をマージしたら、次も足す:
		<dict>
			<key>NSPrivacyCollectedDataType</key>
			<string>NSPrivacyCollectedDataTypePurchaseHistory</string>
			<key>NSPrivacyCollectedDataTypeLinked</key>
			<true/>
			<key>NSPrivacyCollectedDataTypeTracking</key>
			<false/>
			<key>NSPrivacyCollectedDataTypePurposes</key>
			<array>
				<string>NSPrivacyCollectedDataTypePurposeAppFunctionality</string>
			</array>
		</dict>
		-->
	</array>
	<key>NSPrivacyAccessedAPITypes</key>
	<array/>
</dict>
</plist>
```

- データ型と目的の文字列は、Apple のドキュメント (`NSPrivacyCollectedDataType` の「Possible Values」34 個) で確かめた。目的の文字列 (`NSPrivacyCollectedDataTypePurposeAppFunctionality`) は、Apple の例の中の値で確かめた (目的の一覧そのものの取得はできなかった。Xcode の plist エディタの選択肢で、最終確認する)。
- **`NSPrivacyAccessedAPITypes` を空にする根拠 (確かめたこと)**: アプリ自身の Swift (`AppDelegate` `SceneDelegate`) は、Required Reason API を呼ばない。Capacitor 8.6.2 のソースにも、PR #29 のプラグイン (`@capgo/native-purchases` 8.11.0) のソースにも、Apple の一覧 (FileTimestamp `stat`/`creationDate`/`modificationDate` など、SystemBootTime `systemUptime`/`mach_absolute_time`、DiskSpace `volumeAvailableCapacity…`/`systemFreeSize`/`statfs`、ActiveKeyboards `activeInputModes`、UserDefaults) の語が無い。WKWebView の中の JavaScript が使う `localStorage` / IndexedDB は、Apple の一覧にあるネイティブ API ではない (**これは、Apple の「アプリまたは SDK のコードが使う API」という書き方からの私の読みで、Apple に確かめたのではない**)。
- **確かめていないこと**: ビルド済みの Capacitor (xcframework) が、npm のソースと同じか。**Xcode の Archive → 「Generate Privacy Report」で、アプリ + 全 SDK の合成を見て、App Store Connect にアップロードしたときの警告 (ITMS-91053 など、Required Reason API の指摘) が出ないことを、最後に確かめる。** 警告が出たら、指摘されたカテゴリと理由コード (Apple の表: UserDefaults なら `CA92.1` = アプリ自身だけが読み書きするデータ、など) を、この配列に足す。
- Firebase の JS SDK は、ネイティブの Firebase ではないので、Firebase 自身の `PrivacyInfo.xcprivacy` (ネイティブ SDK 用) は関係しない。

## 8. ついでに (プライバシーではないが、同じ作業で出る)

- **輸出コンプライアンス (暗号)**: `Info.plist` に `ITSAppUsesNonExemptEncryption` が無い。通信は HTTPS、引き継ぎで Web Crypto の AES-GCM / PBKDF2 を使う (OS が提供する暗号の呼び出し)。免除に当たるかの答えは、App Store Connect の質問で決める (私は断定しない)。決めたら、`Info.plist` にも同じ答えを書くと、アップロードごとの質問が出なくなる (`docs/RELEASE_CHECKLIST.md` の同じ項目)。
- **ガチャの確率の表示**: 画面に出している (`GachaDetailScene`、`gacha.detail.rates` / 天井)。ガイドライン 3.1.1 の「確率を購入の前に開示する」に対応 (上で本文を確かめた)。
- **魔晶石の有効期限**: ガイドライン 3.1.1 は、課金で買った通貨の期限切れを禁じる。実装に期限は無い (魔晶石は 1 つの数字 `SaveData.gems`)。
- **「購入の復元」**: 消耗型には要らない見込みだが、プレミアムパス (自動更新しない定期購入) は未決 (`PAYMENTS.md` 8 章)。サポートの FAQ は、その未決を前提に、「引き継ぎコードで移す」と書いてある。決まったら FAQ を直す。

## 9. 公開前のチェックリスト (この文書の続き)

1. 5 章の #1〜#9 を、直す / 決める (特に #1 削除と #2 通報)。
2. 本番の Firebase を確かめる: リージョン・Functions のデプロイ (`cleanup`)・ルールの公開・Google のデータ処理条項。分かった値を `site/config.json` の `infra` に入れる。
3. Mac で: `PrivacyInfo.xcprivacy` を追加 → Archive → Privacy Report → App Store Connect の App Privacy を 6 章のとおり入力。
4. PR #29 をマージするなら、Purchase History の行を有効にする (6 章・7 章)。
5. 広告・分析・通知を足すなら、先にこの文書を直す。
