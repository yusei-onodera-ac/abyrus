# App Review Notes (English)

App Store Connect > App Review Information > Notes. 英語のまま貼る (4,000 bytes まで)。検査: `node tools/check/store_listing.mjs` (この欄の bytes も数える)。

**そのまま貼れる文ではない。** `[TODO before submission: ...]` の行は、まだ実装が無い・確かめていない内容で、提出前に (1) 実装して本文を「ある」形に書き直すか、(2) 「予定」のまま出すか、(3) 行を消す。`https://abyrus.com` も貼るときに置き換える。残っている間は検査が WARN を出す。一覧は `docs/STORE_LISTING.md` の「提出前に直すこと」。
各行の根拠 (どのファイルを読んだか) は `docs/STORE_LISTING.md` の「確かめたこと」。中国本土の件は、ここには書かない。

## notes

```text
ABYRUS is an idle fantasy RPG (Phaser, wrapped with Capacitor). Free to play with in-app purchases. No ads in this version.

1. SIGN-IN
No account or login is needed and there is no demo account. The game starts directly with an opening story and a short tutorial; progress is saved on the device. Alliance, the Infinite Mode ranking and Data Transfer sign in anonymously in the background (Firebase); the player never sees a sign-in screen.

2. SUMMON ODDS (Guideline 3.1.1)
Summon is the only random-item mechanic (heroes and gear, paid with in-game Gems). Before pulling, tap "Details" on any banner of the Summon screen to open "Summon Details": rates for every rarity and for every hero (Rate-Up heroes included), the pity rule, and the cost of 1 and 10 pulls. No purchase is needed to see it. The same rates will be published at https://abyrus.com/en/rates/ [TODO before submission: this page does not exist yet].

3. IN-APP PURCHASES
11 products. Consumable: Gems (6 sizes) and 4 packs. Non-renewing subscription: Premium Pass (30 days, no auto-renewal). Shop is in the bottom navigation bar. Product IDs match the in-game IDs (pack-starter, pack-limited, pack-weekly, pack-daily, gems-50, gems-160, gems-330, gems-850, gems-1800, gems-3800, premium-pass; hyphens may be underscores in App Store Connect). To test, sign in with a Sandbox Apple Account on the device and buy any item in the Shop. [TODO before submission: confirm the submitted build uses real StoreKit purchases and that sandbox purchases work on a device.]
Restore Purchases: [TODO before submission: planned, not yet in the app. Planned location: Settings > Purchases > Restore. It will restore the Premium Pass; consumables cannot be restored.]

4. DATA TRANSFER
Settings > Data Transfer: "Issue Transfer Code" (Issue button) stores an encrypted copy of the save on our server and shows a code. On the new device, use "Transfer Data" (Transfer button) and enter the code and the password. Needs an internet connection.

5. ACCOUNT DELETION
Settings > Other > Delete Account (confirm, then type DELETE). Currently this erases all data on the device and restarts the game. [TODO before submission: deleting the server-side data (anonymous sign-in user, alliance membership, chat messages, ranking entry, transfer data) is planned and not yet implemented. Update this paragraph when it is.]

6. USER-GENERATED CONTENT (Guideline 1.2)
Text written by players: Alliance chat messages, player names, alliance names and descriptions. Friends, global chat and direct messages are local-only in this version and do not reach other players. [TODO before submission: reporting, blocking and a word filter do not exist yet; they are planned and will be added before submission. Describe where they are, and how reports are handled, once they exist.]

7. CONTACT
Settings > Support > Contact Us and Report a Bug. Support page: https://abyrus.com/en/support/. [TODO before submission: the in-app forms currently only save on the device and are not sent; sending is planned.]

8. OTHER
Alliance, the ranking and Data Transfer need an internet connection; everything else works offline. Languages: Japanese, English, Korean, Simplified and Traditional Chinese. Voice-overs are Japanese only. The privacy policy is at https://abyrus.com/en/privacy/.
```
