# App Store 掲載文: 繁體中文 (zh-Hant)

App Store Connect の「ロケール: 中国語 (繁体字)」に貼る文字 (台湾・香港・マカオ向け)。各欄は `## <キー>` の見出しと、その下のコードブロック (中身をそのまま貼る)。
検査: `node tools/check/store_listing.mjs --locale=zh-Hant`。貼り方と注意は `docs/STORE_LISTING.md`。`{SITE_ORIGIN}` は貼るときに置き換える (`--print=zh-Hant` が置き換えて出す)。
作り方: `docs/store-listing/zh-Hans.md` を、ゲームの繁體字と同じ道具 (`tools/i18n/zh-hant-lib.mjs` の `convertText`、OpenCC s2twp、`zh-hant-overrides.json` の語) で変換し、台湾の言い方に少し手で直した (透過・取得・連線網路・App 內購買・分數)。簡体字を直したら、ここも合わせて直す。
**ネイティブの校正は、まだ** (ローンチ後)。校正者の見る所は `docs/store-listing/proofreading.md`。用語はゲームの繁體字 (`docs/I18N.md` 5 章の用語集) に合わせた: 召喚・掛機獎勵・同盟・村莊・無限模式・每日地下城・遠征・魔晶石。

## name

```text
ABYRUS
```

## subtitle

```text
掛機召喚，集結英雄的奇幻RPG
```

## promotional_text

```text
掛機的時候，冒險也在繼續。召喚160名以上的英雄並培養，挑戰冒險、遠征、村莊和同盟的共鬥首領。傷害與持有數量完整顯示所有位數。基礎遊玩免費（含部分 App 內購買）。
```

## description

```text
含有隨機道具購買內容（召喚）。召喚機率可在遊戲內和官方網站確認。

掛機的時候，冒險也在繼續。
ABYRUS 是一款召喚並培養英雄、揭開陷入狂亂的野獸之謎的掛機奇幻RPG。傷害和持有數量都不做縮寫，所有位數完整顯示。

■ 掛機獎勵
即使關閉 App，獎勵也會不斷累積（最多12小時，加入高階通行證後最多24小時）。可在主頁一次領取，用於培養英雄。每天還有早晚補給和登入獎勵。

■ 英雄召喚與培養
• 登場英雄160名以上。有★1～★6的稀有度，以及戰士、法師、弓箭手、守護者、治療師5種職業
• 召喚分單次和10連。有機率UP召喚，也有帶保底（必得）的召喚
• 召喚機率可在召喚前，於各召喚的「詳情」介面按稀有度、按英雄檢視
• 透過等級（最高100）、階段（最高10，可透過合成相同英雄或階段素材提升）、技能（每名英雄最多4個，各最高Lv.10）、裝備（武器·防具·飾品）來培養
• 前排3人、後排2人組成編隊，最多可儲存5套

■ 戰鬥
戰鬥自動進行。點選技能槽已滿的英雄即可發動技能，也可以切換為自動。加入高階通行證後，還可使用2倍速，以及每次獲勝後自動進入下一關的連戰模式。

■ 玩法
• 冒險：5個地區、150個關卡和最終決戰。有描寫軍團長與烏鴉琉璃旅程的故事
• 每日地下城：每天可獲得的素材各不相同的7個地下城。已通關的難度可用「掃蕩」免戰鬥領取獎勵
• 無限模式：挑戰編隊能走多遠的分數挑戰，另有排行榜
• 遠征：派出英雄，4～12小時後帶著獎勵回來
• 村莊：建造建築、擴大村莊，並抵禦襲擊
• 圖鑑：根據收集的英雄數量領取獎勵

■ 同盟（需要連線網路）
加入同盟，與夥伴合作。有每週共鬥首領、同盟戰、捐獻與研究、借出和借用助手、同盟任務以及同盟聊天。

■ 活動與任務
設有累計獎勵和兌換所的限時活動、全年日程表、每日·每週任務和成就。

■ 須知
• 基礎遊玩免費。魔晶石（遊戲內貨幣）、超值禮包和高階通行證（30天，不自動續訂）可透過 App 內購買取得
• 同盟、無限模式排行榜和資料遷移需要連線網路
• 支援語言：日語、英語、韓語、簡體中文、繁體中文。角色語音為日語
• 資料遷移：在設定中生成遷移碼，即可在其他裝置上接著玩
```

## keywords

```text
掛機遊戲,英雄養成,自動戰鬥,角色收集,奇幻冒險,離線遊戲,村莊建設,抽卡
```

## keywords_long

```text
掛機遊戲,英雄養成,自動戰鬥,角色收集,奇幻冒險,離線遊戲,村莊建設,抽卡,同盟對戰,放置遊戲,養成遊戲,裝備強化,劇情冒險,地下城探險,收集養成
```

## whats_new

```text
ABYRUS 的首個版本。可以體驗掛機獎勵、英雄召喚與培養、冒險、每日地下城、無限模式、遠征、村莊、同盟和活動。
```

## support_url

```text
{SITE_ORIGIN}/zh-hant/support/
```

## marketing_url

```text
{SITE_ORIGIN}/zh-hant/
```

## privacy_url

```text
{SITE_ORIGIN}/zh-hant/privacy/
```

## copyright

```text
2026 小野寺 優正
```

## iap/pack-starter/name

```text
新手禮包
```

## iap/pack-starter/description

```text
魔晶石300·金幣20,000·階段素材3（限購1次）
```

## iap/pack-limited/name

```text
豪華禮包
```

## iap/pack-limited/description

```text
魔晶石700·金幣100,000·階段素材8（每月1次）
```

## iap/pack-weekly/name

```text
每週禮包
```

## iap/pack-weekly/description

```text
魔晶石420·金幣50,000·階段素材5（每週1次）
```

## iap/pack-daily/name

```text
每日特惠禮包
```

## iap/pack-daily/description

```text
魔晶石60·體力30（每日1次）
```

## iap/gems-50/name

```text
魔晶石 ×50
```

## iap/gems-50/description

```text
魔晶石50個
```

## iap/gems-160/name

```text
魔晶石 ×160
```

## iap/gems-160/description

```text
魔晶石160個（含額外贈送10個）
```

## iap/gems-330/name

```text
魔晶石 ×330
```

## iap/gems-330/description

```text
魔晶石330個（含額外贈送30個）
```

## iap/gems-850/name

```text
魔晶石 ×850
```

## iap/gems-850/description

```text
魔晶石850個（含額外贈送100個）
```

## iap/gems-1800/name

```text
魔晶石 ×1,800
```

## iap/gems-1800/description

```text
魔晶石1,800個（含額外贈送250個）
```

## iap/gems-3800/name

```text
魔晶石 ×3,800
```

## iap/gems-3800/description

```text
魔晶石3,800個（含額外贈送600個）
```

## iap/premium-pass/name

```text
高階通行證（30天）
```

## iap/premium-pass/description

```text
每天魔晶石35個·2倍速·連戰·掛機上限提升（不自動續訂）
```
