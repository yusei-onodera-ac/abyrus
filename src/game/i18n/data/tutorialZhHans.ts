import type { DataTexts } from '../dataTexts';

/** 简体中文 of data/tutorial.ts: what the guide (琉璃) says, step by step ("\n" separates the lines shown together). Her voice stays Japanese.
 *  She talks lightly and says 你 to the Commander. The button names in 「」 are the names the screens use (出击, 自动, 下一关, 详情, 编辑, 强化,
 *  建造, 迎击, 领取, 委托, 目标, 迁移数据). */
export const tutorialZhHans: DataTexts = {
  tutorial: {
    guide: { name: '琉璃' },
    name_entry: { lines: '喂，军团长。首先，告诉我你的名字吧！\n如果有以前玩过的数据，就点「迁移数据」哦。' },
    home_welcome: { lines: '哟吼，军团长！我是琉璃哦。\n接下来，由我来教你在这个世界里的战斗方式。要好好跟上来哦！' },
    home_bar: { lines: '上面的栏是军团长的持有物。有金币、魔晶石和体力哦。\n体力在出发冒险时会减少，随着时间流逝会恢复。' },
    home_quest: { lines: '先从冒险开始！按下发光的按钮，出击吧。' },
    quest_node: { lines: '第一个关卡在这里。试着按一下圆形的标记。' },
    quest_go: { lines: '出击会消耗体力哦。按下「出击」，去战斗吧！' },
    battle_basic: { lines: '战斗会自动进行哦。画面下方排列的英雄的槽蓄满之后，点击他的图标就能发动技能！\n按下右下角的「自动」，槽一满就会自动发动。' },
    battle_result: { lines: '太棒了，胜利！获得了金币、经验值和素材。\n按「下一关」可以继续战斗，也可以回到主页。' },
    home_gacha: { lines: '来增加伙伴吧！按一下召唤按钮试试。' },
    gacha_info: { lines: '在这里可以消耗魔晶石，召唤新的伙伴和装备哦。\n看看「详情」，就能知道会出哪些英雄，出现的概率也一清二楚。首次召唤在第30次之前必定会出稀有英雄，所以放心大胆地召唤吧！\n看完之后，回到下面的主页吧。' },
    home_roster: { lines: '伙伴多了，就来组建队伍吧。按下编队按钮。' },
    roster_info: { lines: '前排3人，后排2人。同一个英雄只能放1名。\n按「编辑」，点击英雄把他们排好。弄完之后，回到主页吧。' },
    home_enhance: { lines: '想让英雄变强，就用「强化」。就在下面这一栏里哦。' },
    enhance_info: { lines: '用经验素材升级，用阶段素材或合成相同的英雄来突破极限。装备也可以在这里强化哦。\n带着变强的英雄，向更远的关卡前进吧！' },
    home_end: { lines: '基本就是这些了。接下来，军团长就随心所欲地去冒险吧！\n主页左边的「挂机奖励」，在关闭游戏期间也会累积哦。完成它下面的「任务」还能领取奖励，别忘了哦。\n琉璃会一直在这里的。' },
    village_welcome: { lines: '这里就是军团长的村庄哦！建造建筑，让它成长吧。\n店铺赚到的「收益」，会变成金币。村庄越大，挂机奖励也越多哦。' },
    village_header: { lines: '左上是村庄的等级和建造员的数量。有空闲的建造员，就能同时施工哦。\n它下面的「收益」，是店铺每小时赚到的金币。' },
    village_materials: { lines: '木材、铁、石头是用于建造的素材。只会显示在这里哦。\n可以通过挂机奖励、每日地下城和冒险收集，建造伐木场、采石场、矿山还能自己增加。' },
    village_build: { lines: '按下「建造」，就能选择要建的东西。\n金币和素材足够的话，可以放在喜欢的地方。放好之后按 ✓ 确定！施工需要时间，不过也可以用魔晶石加急哦。' },
    village_buildings: { lines: '点击建筑，会出现强化、移动、移除的按钮。\n强化城堡，可建造的数量和建筑的最大等级都会增加！先从城堡开始培养吧。' },
    village_raid: { lines: '偶尔会有野兽来袭击村庄。把栅栏和大门强化好，就能挡住它们。\n袭击来临时，按「迎击」就能战斗。就算被破坏了，也可以用素材修好，放心吧。' },
    village_quests: { lines: '「委托」是村庄每天的工作。完成之后，就能获得素材哦。' },
    village_goals: { lines: '达成「目标」，就能获得魔晶石哦。\n把它当作培育村庄的路标吧。' },
    village_claim: { lines: '按「领取」，就能拿到累积的收益金币。\n关闭游戏期间也会累积，偶尔来看看哦！' },
    village_end: { lines: '接下来就随军团长的喜好吧！铺设道路，用树、花和喷泉来装点，打造只属于你的村庄哦。' },
  },
};
