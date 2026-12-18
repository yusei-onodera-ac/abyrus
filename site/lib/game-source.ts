// The part of the game the 召喚の確率 page is made from. site/build.mjs bundles this one file with rolldown (the game's own build tool,
// already in node_modules) and reads the exports: nothing here is copied or typed by hand, so the page can never say anything the
// game does not do. Do not add logic here - only re-exports.
export { getActiveGachaBanners, GACHA_BANNERS } from '../../src/game/data/gachaBanners';
export type { GachaBannerEntry } from '../../src/game/data/gachaBanners';
export { costOf, heroRatesOf, ratesOf, pickupHeroesOf, heroPoolOf, equipPoolOf, GACHA_RATES, EQUIP_GACHA_RATES } from '../../src/game/systems/GachaSystem';
export { applyHeroReleases, defShort, HERO_ROSTER } from '../../src/game/data/heroes';
export { EQUIP_DEFS } from '../../src/game/data/equipment';
export { PREMIUM } from '../../src/game/data/premium';
export { setLanguage } from '../../src/game/i18n/core';
export { t } from '../../src/game/i18n';
