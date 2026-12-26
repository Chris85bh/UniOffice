export interface QuoteItem {
  /** 名言中文内容 */
  text: string;
  /** 原文为英文时的英文原文 */
  en?: string;
  /** 出处或作者 */
  source: string;
}

export const QUOTES: QuoteItem[] = [
  // ==================== 中国古典与现当代名言（100句） ====================
  { text: '学而不思则罔，思而不学则殆。', source: '《论语·为政》' },
  { text: '知之者不如好之者，好之者不如乐之者。', source: '《论语·雍也》' },
  { text: '三人行，必有我师焉。择其善者而从之，其不善者而改之。', source: '《论语·述而》' },
  { text: '工欲善其事，必先利其器。', source: '《论语·卫灵公》' },
  { text: '岁寒，然后知松柏之后凋也。', source: '《论语·子罕》' },
  { text: '逝者如斯夫，不舍昼夜。', source: '《论语·子罕》' },
  { text: '己所不欲，勿施于人。', source: '《论语·颜渊》' },
  { text: '君子和而不同，小人同而不和。', source: '《论语·子路》' },
  { text: '不患人之不己知，患不知人也。', source: '《论语·学而》' },
  { text: '人无远虑，必有近忧。', source: '《论语·卫灵公》' },
  { text: '千里之行，始于足下。', source: '《道德经》' },
  { text: '知人者智，自知者明。胜人者有力，自胜者强。', source: '《道德经》' },
  { text: '上善若水，水善利万物而不争。', source: '《道德经》' },
  { text: '合抱之木，生于毫末；九层之台，起于累土。', source: '《道德经》' },
  { text: '大道至简，衍化至繁。', source: '《道德经》' },
  { text: '祸兮福之所倚，福兮祸之所伏。', source: '《道德经》' },
  { text: '大巧若拙，大辩若讷。', source: '《道德经》' },
  { text: '天下难事，必作于易；天下大事，必作于细。', source: '《道德经》' },
  { text: '吾生也有涯，而知也无涯。', source: '《庄子·养生主》' },
  { text: '君子之交淡若水，小人之交甘若醴。', source: '《庄子·山木》' },
  { text: '井蛙不可以语于海者，拘于虚也；夏虫不可以语于冰者，笃于时也。', source: '《庄子·秋水》' },
  { text: '水之积也不厚，则其负大舟也无力。', source: '《庄子·逍遥游》' },
  { text: '天行健，君子以自强不息；地势坤，君子以厚德载物。', source: '《周易》' },
  { text: '穷则变，变则通，通则久。', source: '《周易·系辞下》' },
  { text: '博学之，审问之，慎思之，明辨之，笃行之。', source: '《礼记·中庸》' },
  { text: '凡事预则立，不预则废。', source: '《礼记·中庸》' },
  { text: '玉不琢，不成器；人不学，不知道。', source: '《礼记·学记》' },
  { text: '苟日新，日日新，又日新。', source: '《礼记·大学》' },
  { text: '富贵不能淫，贫贱不能移，威武不能屈。', source: '《孟子·滕文公下》' },
  { text: '生于忧患，死于安乐。', source: '《孟子·告子下》' },
  { text: '得道者多助，失道者寡助。', source: '《孟子·公孙丑下》' },
  { text: '不以规矩，不能成方圆。', source: '《孟子·离娄上》' },
  { text: '尽信书，则不如无书。', source: '《孟子·尽心下》' },
  { text: '不积跬步，无以至千里；不积小流，无以成江海。', source: '《荀子·劝学》' },
  { text: '锲而舍之，朽木不折；锲而不舍，金石可镂。', source: '《荀子·劝学》' },
  { text: '青，取之于蓝，而青于蓝。', source: '《荀子·劝学》' },
  { text: '路漫漫其修远兮，吾将上下而求索。', source: '屈原《离骚》' },
  { text: '知己知彼，百战不殆。', source: '《孙子兵法·谋攻》' },
  { text: '桃李不言，下自成蹊。', source: '司马迁《史记》' },
  { text: '智者千虑，必有一失；愚者千虑，必有一得。', source: '司马迁《史记》' },
  { text: '非淡泊无以明志，非宁静无以致远。', source: '诸葛亮《诫子书》' },
  { text: '勿以恶小而为之，勿以善小而不为。', source: '《三国志·蜀书·先主传》' },
  { text: '老骥伏枥，志在千里；烈士暮年，壮心不已。', source: '曹操《龟虽寿》' },
  { text: '盛年不重来，一日难再晨。及时当勉励，岁月不待人。', source: '陶渊明《杂诗》' },
  { text: '采菊东篱下，悠然见南山。', source: '陶渊明《饮酒》' },
  { text: '海内存知己，天涯若比邻。', source: '王勃《送杜少府之任蜀州》' },
  { text: '落霞与孤鹜齐飞，秋水共长天一色。', source: '王勃《滕王阁序》' },
  { text: '欲穷千里目，更上一层楼。', source: '王之涣《登鹳雀楼》' },
  { text: '天生我材必有用，千金散尽还复来。', source: '李白《将进酒》' },
  { text: '长风破浪会有时，直挂云帆济沧海。', source: '李白《行路难》' },
  { text: '会当凌绝顶，一览众山小。', source: '杜甫《望岳》' },
  { text: '读书破万卷，下笔如有神。', source: '杜甫《奉赠韦左丞丈二十二韵》' },
  { text: '随风潜入夜，润物细无声。', source: '杜甫《春夜喜雨》' },
  { text: '行到水穷处，坐看云起时。', source: '王维《终南别业》' },
  { text: '业精于勤，荒于嬉；行成于思，毁于随。', source: '韩愈《进学解》' },
  { text: '书山有路勤为径，学海无涯苦作舟。', source: '韩愈' },
  { text: '沉舟侧畔千帆过，病树前头万木春。', source: '刘禹锡《酬乐天扬州初逢席上见赠》' },
  { text: '山不在高，有仙则名；水不在深，有龙则灵。', source: '刘禹锡《陋室铭》' },
  { text: '千淘万漉虽辛苦，吹尽狂沙始到金。', source: '刘禹锡《浪淘沙》' },
  { text: '黑发不知勤学早，白首方悔读书迟。', source: '颜真卿《劝学》' },
  { text: '先天下之忧而忧，后天下之乐而乐。', source: '范仲淹《岳阳楼记》' },
  { text: '不以物喜，不以己悲。', source: '范仲淹《岳阳楼记》' },
  { text: '不畏浮云遮望眼，自缘身在最高层。', source: '王安石《登飞来峰》' },
  { text: '博观而约取，厚积而薄发。', source: '苏轼《稼说送张琥》' },
  { text: '竹杖芒鞋轻胜马，谁怕？一蓑烟雨任平生。', source: '苏轼《定风波》' },
  { text: '粗缯大布裹生涯，腹有诗书气自华。', source: '苏轼《和董传留别》' },
  { text: '古之立大事者，不惟有超世之才，亦必有坚忍不拔之志。', source: '苏轼《晁错论》' },
  { text: '人生如逆旅，我亦是行人。', source: '苏轼《临江仙》' },
  { text: '问渠那得清如许？为有源头活水来。', source: '朱熹《观书有感》' },
  { text: '少年易老学难成，一寸光阴不可轻。', source: '朱熹《劝学诗》' },
  { text: '纸上得来终觉浅，绝知此事要躬行。', source: '陆游《冬夜读书示子聿》' },
  { text: '山重水复疑无路，柳暗花明又一村。', source: '陆游《游山西村》' },
  { text: '众里寻他千百度，蓦然回首，那人却在，灯火阑珊处。', source: '辛弃疾《青玉案·元夕》' },
  { text: '近水楼台先得月，向阳花木易为春。', source: '苏麟《断句》' },
  { text: '宝剑锋从磨砺出，梅花香自苦寒来。', source: '《警世贤文》' },
  { text: '知行合一，致良知。', source: '王阳明《传习录》' },
  { text: '志不立，天下无可成之事。', source: '王阳明《教条示龙场诸生》' },
  { text: '天下兴亡，匹夫有责。', source: '顾炎武《日知录》' },
  { text: '海纳百川，有容乃大；壁立千仞，无欲则刚。', source: '林则徐' },
  { text: '千磨万击还坚劲，任尔东西南北风。', source: '郑板桥《竹石》' },
  { text: '落红不是无情物，化作春泥更护花。', source: '龚自珍《己亥杂诗》' },
  { text: '苟利国家生死以，岂因祸福避趋之。', source: '林则徐《赴戍登程口占示家人》' },
  { text: '物来顺应，未来不迎，当时不杂，既过不恋。', source: '曾国藩' },
  { text: '天下古今之庸人，皆以一惰字致败。', source: '曾国藩' },
  { text: '故今日之责任，不在他人，而全在我少年。', source: '梁启超《少年中国说》' },
  { text: '世上本没有路，走的人多了，也便成了路。', source: '鲁迅《故乡》' },
  { text: '哪里有天才，我是把别人喝咖啡的工夫都用在了工作上了。', source: '鲁迅' },
  { text: '横眉冷对千夫指，俯首甘为孺子牛。', source: '鲁迅《自嘲》' },
  { text: '有一分热，发一分光，就令萤火一般，也可以在黑暗里发一点光。', source: '鲁迅《热风》' },
  { text: '大胆假设，小心求证。', source: '胡适' },
  { text: '怕什么真理无穷，进一寸有一寸的欢喜。', source: '胡适' },
  { text: '生活不可能像你想象得那么好，但也不会像你想象得那么糟。', source: '莫泊桑 / 译文流传' },
  { text: '独立之精神，自由之思想。', source: '陈寅恪' },
  { text: '人固有一死，或重于泰山，或轻于鸿毛。', source: '司马迁《报任安书》' },
  { text: '凡是过去，皆为序章。', en: "What's past is prologue.", source: '威廉·莎士比亚《暴风雨》' },
  { text: '既见君子，云胡不喜。', source: '《诗经·郑风·风雨》' },
  { text: '他山之石，可以攻玉。', source: '《诗经·小雅·鹤鸣》' },
  { text: '靡不有初，鲜克有终。', source: '《诗经·大雅·荡》' },
  { text: '静水流深，沧笙踏歌。', source: '民间格言' },
  { text: '行百里者半九十。', source: '《战国策·秦策五》' },

  // ==================== 英文原版名言（100句，含英文原文） ====================
  {
    text: '求知若饥，虚心若愚。',
    en: 'Stay hungry, stay foolish.',
    source: '史蒂夫·乔布斯',
  },
  {
    text: '成就伟业的唯一途径，就是热爱你所做的事。',
    en: 'The only way to do great work is to love what you do.',
    source: '史蒂夫·乔布斯',
  },
  {
    text: '简洁是终极的复杂。',
    en: 'Simplicity is the ultimate sophistication.',
    source: '列奥纳多·达·芬奇',
  },
  {
    text: '在困难之中，蕴藏着机遇。',
    en: 'In the middle of difficulty lies opportunity.',
    source: '阿尔伯特·爱因斯坦',
  },
  {
    text: '想象力比知识更重要，因为知识是有限的，而想象力概括着世界上的一切。',
    en: 'Imagination is more important than knowledge.',
    source: '阿尔伯特·爱因斯坦',
  },
  {
    text: '不要试图成为一个成功的人，而要努力成为一个有价值的人。',
    en: 'Try not to become a man of success, but rather try to become a man of value.',
    source: '阿尔伯特·爱因斯坦',
  },
  {
    text: '人生就像骑自行车，想保持平衡就得不断前行。',
    en: 'Life is like riding a bicycle. To keep your balance, you must keep moving.',
    source: '阿尔伯特·爱因斯坦',
  },
  {
    text: '逻辑会把你从 A 带到 B，而想象力能带你去任何地方。',
    en: 'Logic will get you from A to B. Imagination will take you everywhere.',
    source: '阿尔伯特·爱因斯坦',
  },
  {
    text: '预测未来的最好方式，就是去创造它。',
    en: 'The best way to predict the future is to invent it.',
    source: '艾伦·凯',
  },
  {
    text: '种一棵树最好的时间是十年前，其次是现在。',
    en: 'The best time to plant a tree was 20 years ago. The second best time is now.',
    source: '谚语',
  },
  {
    text: '行动胜于空谈。',
    en: 'Actions speak louder than words.',
    source: '英文谚语',
  },
  {
    text: '知识就是力量。',
    en: 'Knowledge itself is power.',
    source: '弗朗西斯·培根',
  },
  {
    text: '读书使人充实，讨论使人机智，写作使人准确。',
    en: 'Reading maketh a full man; conference a ready man; and writing an exact man.',
    source: '弗朗西斯·培根',
  },
  {
    text: '如果我看得比别人更远，那是因为我站在巨人的肩膀上。',
    en: 'If I have seen further, it is by standing on the shoulders of giants.',
    source: '艾萨克·牛顿',
  },
  {
    text: '活着还是毁灭，这是一个值得考虑的问题。',
    en: 'To be, or not to be, that is the question.',
    source: '威廉·莎士比亚《哈姆雷特》',
  },
  {
    text: '黑夜无论怎样悠长，白昼总会到来。',
    en: 'The night is long that never finds the day.',
    source: '威廉·莎士比亚《麦克白》',
  },
  {
    text: '我们知道自己是什么，但不知道自己可能成为什么。',
    en: 'We know what we are, but know not what we may be.',
    source: '威廉·莎士比亚《哈姆雷特》',
  },
  {
    text: '成功并非终点，失败也并非末日，最重要的是继续前行的勇气。',
    en: 'Success is not final, failure is not fatal: it is the courage to continue that counts.',
    source: '温斯顿·丘吉尔',
  },
  {
    text: '如果你正身处低谷，那就继续往前走。',
    en: "If you're going through hell, keep going.",
    source: '温斯顿·丘吉尔',
  },
  {
    text: '我们唯一值得恐惧的，是恐惧本身。',
    en: 'The only thing we have to fear is fear itself.',
    source: '富兰克林·罗斯福',
  },
  {
    text: '天才就是百分之一的灵感加上百分之九十九的汗水。',
    en: 'Genius is one percent inspiration and ninety-nine percent perspiration.',
    source: '托马斯·爱迪生',
  },
  {
    text: '我没有失败，我只是找到了一万种行不通的方法。',
    en: "I have not failed. I've just found 10,000 ways that won't work.",
    source: '托马斯·爱迪生',
  },
  {
    text: '时间就是金钱。',
    en: 'Time is money.',
    source: '本杰明·富兰克林',
  },
  {
    text: '对知识的投资，总能获得最好的回报。',
    en: 'An investment in knowledge pays the best interest.',
    source: '本杰明·富兰克林',
  },
  {
    text: '今日事，莫待明日。',
    en: 'Never leave that till tomorrow which you can do today.',
    source: '本杰明·富兰克林',
  },
  {
    text: '领先的秘诀就是现在就开始。',
    en: 'The secret of getting ahead is getting started.',
    source: '马克·吐温',
  },
  {
    text: '你生命中最重要的两天，是你出生的那天，以及你明白为何而生的那天。',
    en: 'The two most important days in your life are the day you are born and the day you find out why.',
    source: '马克·吐温',
  },
  {
    text: '二十年后，让你感到失望的不是你做过的事，而是你没有做过的事。',
    en: 'Twenty years from now you will be more disappointed by the things that you didn’t do than by the ones you did do.',
    source: '马克·吐温',
  },
  {
    text: '把每一天都当成你人生的杰作。',
    en: 'Make each day your masterpiece.',
    source: '约翰·伍登',
  },
  {
    text: '你必须成为你希望在世界上看到的改变。',
    en: 'Be the change that you wish to see in the world.',
    source: '圣雄甘地',
  },
  {
    text: '如同明天就会死去般去生活，如同永远活着般去学习。',
    en: 'Live as if you were to die tomorrow. Learn as if you were to live forever.',
    source: '圣雄甘地',
  },
  {
    text: '在事情做成之前，它看起来总是不可完成的。',
    en: 'It always seems impossible until it is done.',
    source: '纳尔逊·曼德拉',
  },
  {
    text: '我从不失败，要么赢，要么学到东西。',
    en: 'I never lose. I either win or learn.',
    source: '纳尔逊·曼德拉',
  },
  {
    text: '不要等待完美的时机，抓住当下，让它变得完美。',
    en: "Don't wait for the right moment. Take the moment and make it right.",
    source: '佐伊·赛义德',
  },
  {
    text: '黑暗无法驱散黑暗，只有光明可以做到。',
    en: 'Darkness cannot drive out darkness; only light can do that.',
    source: '马丁·路德·金',
  },
  {
    text: '哪怕不知道前方的全部阶梯，也要凭着信念迈出第一步。',
    en: "Take the first step in faith. You don't have to see the whole staircase, just take the first step.",
    source: '马丁·路德·金',
  },
  {
    text: '我们都生活在阴沟里，但仍有人仰望星空。',
    en: 'We are all in the gutter, but some of us are looking at the stars.',
    source: '奥斯卡·王尔德',
  },
  {
    text: '做你自己，因为其他角色都已经有人扮演了。',
    en: 'Be yourself; everyone else is already taken.',
    source: '奥斯卡·王尔德',
  },
  {
    text: '所谓经验，不过是人们对自己的错误起的名字。',
    en: 'Experience is simply the name we give our mistakes.',
    source: '奥斯卡·王尔德',
  },
  {
    text: '与其在原地抱怨黑暗，不如点亮一支蜡烛。',
    en: 'It is better to light a single candle than to curse the darkness.',
    source: '埃莉诺·罗斯福',
  },
  {
    text: '未来属于那些相信自己梦想之美的人。',
    en: 'The future belongs to those who believe in the beauty of their dreams.',
    source: '埃莉诺·罗斯福',
  },
  {
    text: '未经你同意，没有人能让你感到自卑。',
    en: 'No one can make you feel inferior without your consent.',
    source: '埃莉诺·罗斯福',
  },
  {
    text: '不要盯着时钟看，要像时钟一样不停前行。',
    en: "Don't watch the clock; do what it does. Keep going.",
    source: '山姆·利文森',
  },
  {
    text: '卓越不是一种行为，而是一种习惯。',
    en: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.',
    source: '威尔·杜兰特',
  },
  {
    text: '不要去走别人走过的路，去走没有路的地方，留下你自己的足迹。',
    en: 'Do not go where the path may lead, go instead where there is no path and leave a trail.',
    source: '拉尔夫·沃尔多·爱默生',
  },
  {
    text: '你所能成就的唯一伟人，就是你决定成为的那个人。',
    en: 'The only person you are destined to become is the person you decide to be.',
    source: '拉尔夫·沃尔多·爱默生',
  },
  {
    text: '自信是成功的第一秘诀。',
    en: 'Self-trust is the first secret of success.',
    source: '拉尔夫·沃尔多·爱默生',
  },
  {
    text: '自信地朝你梦想的方向前进，去过你想象中的生活。',
    en: 'Go confidently in the direction of your dreams. Live the life you have imagined.',
    source: '亨利·戴维·梭罗',
  },
  {
    text: '财富是充分体验生活的能力。',
    en: 'Wealth is the ability to fully experience life.',
    source: '亨利·戴维·梭罗',
  },
  {
    text: '简化，简化，再简化。',
    en: 'Simplify, simplify.',
    source: '亨利·戴维·梭罗《瓦尔登湖》',
  },
  {
    text: '不要以你收获了多少来衡量每一天，而要以你播下了多少种子来衡量。',
    en: "Don't judge each day by the harvest you reap but by the seeds that you plant.",
    source: '罗伯特·路易斯·史蒂文森',
  },
  {
    text: '一个人可以被毁灭，但不能被打败。',
    en: 'A man can be destroyed but not defeated.',
    source: '欧内斯特·海明威《老人与海》',
  },
  {
    text: '高于别人并不高贵，真正的高贵是优于过去的自己。',
    en: 'There is nothing noble in being superior to your fellow man; true nobility is being superior to your former self.',
    source: '欧内斯特·海明威',
  },
  {
    text: '当你停下脚步不再学习时，你就开始老去。',
    en: 'Anyone who stops learning is old, whether at twenty or eighty.',
    source: '亨利·福特',
  },
  {
    text: '无论你认为自己能做到，还是认为自己做不到，你都是对的。',
    en: "Whether you think you can, or you think you can't—you're right.",
    source: '亨利·福特',
  },
  {
    text: '走在一起是开始，保持在一起是进步，共同协作是成功。',
    en: 'Coming together is a beginning; keeping together is progress; working together is success.',
    source: '亨利·福特',
  },
  {
    text: '幸福不是现成的东西，它源于你自己的行动。',
    en: 'Happiness is not something ready made. It comes from your own actions.',
    source: '达赖喇嘛 / 英文演讲',
  },
  {
    text: '你所浪费的今天，是昨天离去的人奢望的明天。',
    en: 'The day you wasted today is the tomorrow that those who died yesterday longed for.',
    source: '英文格言',
  },
  {
    text: '小步前行，终至千里。',
    en: 'Small steps every day lead to big results.',
    source: '英文格言',
  },
  {
    text: '保持好奇，因为好奇心是创造力的起点。',
    en: 'Curiosity is the wick in the candle of learning.',
    source: '威廉·亚瑟·沃德',
  },
  {
    text: '完成比完美更重要。',
    en: 'Done is better than perfect.',
    source: '谢丽尔·桑德伯格',
  },
  {
    text: '把注意力放在你能控制的事情上。',
    en: 'Focus on the things you can control.',
    source: '斯多葛格言',
  },
  {
    text: '不是因为事情困难我们才不敢做，而是因为我们不敢做，事情才变得困难。',
    en: 'It is not because things are difficult that we do not dare; it is because we do not dare that they are difficult.',
    source: '塞涅卡',
  },
  {
    text: '幸运，就是当准备遇上机会。',
    en: 'Luck is what happens when preparation meets opportunity.',
    source: '塞涅卡',
  },
  {
    text: '我们所拥有的时间并不短，只是我们浪费得太多。',
    en: 'It is not that we have a short time to live, but that we waste a lot of it.',
    source: '塞涅卡',
  },
  {
    text: '障碍本身就是道路。',
    en: 'The impediment to action advances action. What stands in the way becomes the way.',
    source: '马可·奥勒留《沉思录》',
  },
  {
    text: '你的幸福取决于你思想的质量。',
    en: 'The happiness of your life depends upon the quality of your thoughts.',
    source: '马可·奥勒留《沉思录》',
  },
  {
    text: '你有权掌控自己的内心，而不是外界的事件。明白这一点，你就会找到力量。',
    en: 'You have power over your mind—not outside events. Realize this, and you will find strength.',
    source: '马可·奥勒留《沉思录》',
  },
  {
    text: '重要的不是发生了什么，而是你如何回应它。',
    en: "It's not what happens to you, but how you react to it that matters.",
    source: '爱比克泰德',
  },
  {
    text: '慢一点没关系，只要你没有停下来。',
    en: 'It does not matter how slowly you go as long as you do not stop.',
    source: '英文格言',
  },
  {
    text: '每一次伟大的成就，最初都曾被视为不可能。',
    en: 'Every great achievement was once considered impossible.',
    source: '英文格言',
  },
  {
    text: '生活不是等待暴风雨过去，而是学会在雨中起舞。',
    en: "Life isn't about waiting for the storm to pass. It's about learning to dance in the rain.",
    source: '维维安·格林',
  },
  {
    text: '你永远不会太老，不能设定新的目标或怀揣新的梦想。',
    en: 'You are never too old to set another goal or to dream a new dream.',
    source: 'C·S·路易斯',
  },
  {
    text: '并非所有流浪者都迷失了方向。',
    en: 'Not all those who wander are lost.',
    source: 'J·R·R·托尔金《魔戒》',
  },
  {
    text: '决定我们成为什么样的人的，不是我们的能力，而是我们的选择。',
    en: 'It is our choices that show what we truly are, far more than our abilities.',
    source: 'J·K·罗琳《哈利·波特》',
  },
  {
    text: '过早的优化是万恶之源。',
    en: 'Premature optimization is the root of all evil.',
    source: '唐纳德·克努特',
  },
  {
    text: '空谈误事，给我看代码。',
    en: 'Talk is cheap. Show me the code.',
    source: '林纳斯·托瓦兹',
  },
  {
    text: '优秀的程序员写出人类能理解的代码。',
    en: 'Any fool can write code that a computer can understand. Good programmers write code that humans can understand.',
    source: '马丁·福勒',
  },
  {
    text: '简单是可靠性的前提。',
    en: 'Simplicity is prerequisite for reliability.',
    source: '艾兹格·迪杰斯特拉',
  },
  {
    text: '先让它运行，再让它正确，最后让它快。',
    en: 'Make it work, make it right, make it fast.',
    source: '肯特·贝克',
  },
  {
    text: '少即是多。',
    en: 'Less is more.',
    source: '密斯·凡·德罗',
  },
  {
    text: '好的设计是尽可能少的设计。',
    en: 'Good design is as little design as possible.',
    source: '迪特·拉姆斯',
  },
  {
    text: '细节不是细节，细节成就了设计。',
    en: 'The details are not the details. They make the design.',
    source: '查尔斯·伊姆斯',
  },
  {
    text: '完美不是无以复加，而是无以复减。',
    en: 'Perfection is achieved, not when there is nothing more to add, but when there is nothing left to take away.',
    source: '安托万·德·圣埃克苏佩里',
  },
  {
    text: '清晰地写作，就是清晰地思考。',
    en: 'Clear thinking becomes clear writing; one can’t exist without the other.',
    source: '威廉·津瑟',
  },
  {
    text: '如果你无法简单地解释它，说明你还没有真正理解它。',
    en: "If you can't explain it simply, you don't understand it well enough.",
    source: '阿尔伯特·爱因斯坦',
  },
  {
    text: '复利是世界第八大奇迹。',
    en: 'Compound interest is the eighth wonder of the world.',
    source: '金融格言',
  },
  {
    text: '纪律是目标与成就之间的桥梁。',
    en: 'Discipline is the bridge between goals and accomplishment.',
    source: '吉姆·罗恩',
  },
  {
    text: '我们不是靠高度而是靠深度来衡量生命。',
    en: 'It is not the length of life, but the depth of life.',
    source: '拉尔夫·沃尔多·爱默生',
  },
  {
    text: '把你的脸朝向阳光，阴影就会落在你身后。',
    en: 'Keep your face always toward the sunshine—and shadows will fall behind you.',
    source: '沃尔特·惠特曼',
  },
  {
    text: '机会不会自己敲门，你得自己建造一扇门。',
    en: "If opportunity doesn't knock, build a door.",
    source: '米尔顿·伯利',
  },
  {
    text: '千里之堤，始于微小习惯的日积月累。',
    en: 'Success is the product of daily habits—not once-in-a-lifetime transformations.',
    source: '詹姆斯·克利尔《掌控习惯》',
  },
  {
    text: '你不会上升到你目标的高度，而会落回你系统的水平。',
    en: 'You do not rise to the level of your goals. You fall to the level of your systems.',
    source: '詹姆斯·克利尔《掌控习惯》',
  },
  {
    text: '专注意味着对一百个好点子说不。',
    en: 'Focusing is about saying no.',
    source: '史蒂夫·乔布斯',
  },
  {
    text: '在嘈杂的世界里，冷静是一种超能力。',
    en: 'Calmness is a superpower in a noisy world.',
    source: '英文格言',
  },
  {
    text: '每一天都是重新开始的全新一页。',
    en: 'Every day is a fresh page to write something meaningful.',
    source: '英文格言',
  },
  {
    text: '伟大的作品不是靠力量，而是靠坚持完成的。',
    en: 'Great works are performed not by strength, but by perseverance.',
    source: '塞缪尔·约翰逊',
  },
  {
    text: '能量流向你注意力所在的地方。',
    en: 'Where focus goes, energy flows.',
    source: '托尼·罗宾斯',
  },
  {
    text: '只要你在路上，就没有白走的路。',
    en: 'No step is ever wasted if it teaches you something along the way.',
    source: '英文格言',
  },
  {
    text: '心怀热爱，奔赴山海。',
    en: 'Follow your passion, and let curiosity light the way.',
    source: '英文格言',
  },
];

export function getRandomQuote(excludeIndex?: number): {
  quote: QuoteItem;
  index: number;
} {
  if (QUOTES.length === 0) {
    return {
      quote: { text: '千里之行，始于足下。', source: '《道德经》' },
      index: 0,
    };
  }
  let idx = Math.floor(Math.random() * QUOTES.length);
  if (excludeIndex !== undefined && QUOTES.length > 1 && idx === excludeIndex) {
    idx = (idx + 1 + Math.floor(Math.random() * (QUOTES.length - 1))) % QUOTES.length;
  }
  return { quote: QUOTES[idx], index: idx };
}
