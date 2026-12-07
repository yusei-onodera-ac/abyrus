import type { DataTexts } from '../dataTexts';

/** 简体中文 of data/missions.ts (the titles; the tab names are in the translation tables), gifts.ts, mails.ts, notices.ts (the two written
 *  notices; the ones the year's calendar makes are in scheduleZhHans.ts and the screen texts) and supply.ts. A gift or mail is copied into
 *  the save when it is delivered, so it keeps the language of that moment (docs/I18N.md). A mission's title stays under about 15 characters. */
export const missionsZhHans: DataTexts = {
  mission: {
    // daily
    quest3: { title: '通关冒险3次' },
    quest10: { title: '通关冒险10次' },
    stamina50: { title: '消耗50体力' },
    gacha1: { title: '召唤1次' },
    hero1: { title: '强化英雄' },
    equip1: { title: '强化装备' },
    idle1: { title: '领取挂机奖励' },
    infinite1: { title: '挑战无限模式' },
    expedition2: { title: '远征归来2次' },
    village1: { title: '村庄建造·升级（1次）' },
    supply2: { title: '领取早晚补给2次' },
    // weekly
    w_quest30: { title: '通关冒险30次' },
    w_quest80: { title: '通关冒险80次' },
    w_stamina400: { title: '消耗400体力' },
    w_gacha10: { title: '召唤10次' },
    w_hero10: { title: '强化英雄10次' },
    w_equip10: { title: '强化装备10次' },
    w_idle5: { title: '领取挂机奖励5次' },
    w_infinite5: { title: '挑战无限模式5次' },
    w_expedition10: { title: '远征归来10次' },
    w_village5: { title: '村庄建造·升级（5次）' },
    w_supply10: { title: '领取早晚补给10次' },
    // achievements
    t_stage10: { title: '推进到主线第10关' },
    t_stage30: { title: '推进到主线第30关' },
    t_stage60: { title: '推进到主线第60关' },
    t_stage100: { title: '推进到主线第100关' },
    t_stage150: { title: '通关全部主线关卡' },
    t_quest10: { title: '累计通关冒险10次' },
    t_quest50: { title: '累计通关冒险50次' },
    t_quest150: { title: '累计通关冒险150次' },
    t_quest500: { title: '累计通关冒险500次' },
    t_level5: { title: '达到玩家Lv.5' },
    t_level10: { title: '达到玩家Lv.10' },
    t_level25: { title: '达到玩家Lv.25' },
    t_level50: { title: '达到玩家Lv.50' },
    t_gacha10: { title: '累计召唤10次' },
    t_gacha50: { title: '累计召唤50次' },
    t_gacha100: { title: '累计召唤100次' },
    t_heroes5: { title: '收集5种英雄' },
    t_heroes15: { title: '收集15种英雄' },
    t_heroes30: { title: '收集30种英雄' },
    t_hero10: { title: '累计强化英雄10次' },
    t_hero50: { title: '累计强化英雄50次' },
    t_equip10: { title: '累计强化装备10次' },
    t_equip50: { title: '累计强化装备50次' },
    t_infinite1: { title: '首次挑战无限模式' },
    t_infinite10: { title: '累计挑战无限模式10次' },
    t_idle7: { title: '累计领取挂机奖励7次' },
    t_idle30: { title: '累计领取挂机奖励30次' },
    t_expedition1: { title: '首次远征归来' },
    t_expedition20: { title: '累计远征归来20次' },
    t_expedition100: { title: '累计远征归来100次' },
    t_supply30: { title: '累计领取早晚补给30次' },
    t_village1: { title: '在村庄首次建造建筑' },
    t_village30: { title: '累计建造·升级村庄建筑30次' },
    t_village150: { title: '累计建造·升级村庄建筑150次' },
  },
  gift: {
    'welcome-gems': { title: '欢迎纪念', message: '欢迎来到ABYRUS！用召唤来集结伙伴吧。' },
    'welcome-gold': { title: '冒险准备金', message: '请用于装备和培养。' },
    'thanks-gems': { title: '感谢游玩', message: '一点谢意。' },
  },
  mail: {
    'welcome-mail': {
      title: '来自ABYRUS的问候',
      body: '初次见面。这里是ABYRUS运营团队。\n感谢您的注册。\n\n我们已在礼物箱中准备了纪念礼物，请务必领取。',
    },
    'tips-mail': {
      title: '致新手玩家',
      body: '在编队界面，最多可以创建5支队伍。\n使用「自动编队」，会从持有的英雄中按强度由高到低自动排列。\n\n使用中的队伍，会在冒险和无限模式中出击。',
    },
  },
  notice: {
    'new-gacha': {
      title: '新召唤开启公告',
      body: '新的召唤正在开放中。\n在召唤界面，可以查看开放中的召唤及其召唤概率。\n\n※活动期间显示在各个召唤的标题上。',
    },
    welcome: {
      title: '欢迎来到ABYRUS',
      body: '感谢您游玩ABYRUS。\n\n在冒险中获取经验值和金币，通过召唤增加伙伴，打造只属于你的编队吧。\n\n公告、礼物、邮件，随时可以通过主页右上角的按钮查看。',
    },
  },
  supply: {
    morning: { name: '早晨补给' },
    evening: { name: '傍晚补给' },
  },
};
