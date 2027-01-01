// ============================================================================
// en-wordbook.js — 英语「随时点词即查」离线小学高频词典 + 动态 AI 补查 + 家长端生词本联动
// - 内置 360+ 覆盖本项目二年级上册与拓展包的高频实词/短语词（秒开 0 费用）
// - 未命中词先查 localStorage 缓存，再走现有 rg-ocr-proxy (mode='tutor_chat') 查一次并缓存
// - 点击单词时 stopPropagation 防误触外层选项提交，弹出清爽迷你词卡（音标/朗读/中文/例句）
// ============================================================================

import { playVoice, stopVoice } from './asset-manager.js?v=v56';
import { lookupEnglishWordWithAI } from './api-deepseek.js?v=v56';

const DICT_CACHE_KEY = 'rg_en_dict_cache_v1';

// 格式: word: [phonetic, meaning, example, exampleCn]
const BUILTIN_DICT = {
  about: ['/əˈbaʊt/', '关于；大约', 'This book is about animals.', '这本书是关于动物的。'],
  above: ['/əˈbʌv/', '在……上方', 'The bird flies above the tree.', '小鸟在树上方飞。'],
  across: ['/əˈkrɒs/', '穿过；横过', 'Walk across the green bridge.', '走过那座绿色的桥。'],
  after: ['/ˈɑːftə/', '在……之后', 'Wash your hands after dinner.', '晚饭后要洗手。'],
  again: ['/əˈɡen/', '再一次', 'Please read it again!', '请再读一遍！'],
  aircraft: ['/ˈeəkrɑːft/', '飞行器；飞机', 'The aircraft flies in the sky.', '飞行器在天空中飞。'],
  all: ['/ɔːl/', '全部；所有', 'We are all good friends.', '我们都是好朋友。'],
  aloud: ['/əˈlaʊd/', '大声地', 'Read the sentence aloud.', '大声读出这个句子。'],
  always: ['/ˈɔːlweɪz/', '总是；一直', 'I always brush my teeth.', '我总是认真刷牙。'],
  and: ['/ænd/', '和；与', 'I like apples and pears.', '我喜欢苹果和梨。'],
  animal: ['/ˈænɪml/', '动物', 'The panda is a cute animal.', '熊猫是可爱的动物。'],
  apple: ['/ˈæpl/', '苹果', 'I eat a red apple.', '我吃一个红苹果。'],
  apples: ['/ˈæplz/', '苹果（复数）', 'Two red apples are on the plate.', '盘子里有两个红苹果。'],
  arch: ['/ɑːtʃ/', '拱门；弧形', 'Look at the rainbow arch!', '看那道彩虹拱门！'],
  arms: ['/ɑːmz/', '手臂', 'Raise your arms high.', '把手臂高高举起。'],
  around: ['/əˈraʊnd/', '在……周围', 'Look around the bright room.', '看看明亮的房间四周。'],
  aurora: ['/ɔːˈrɔːrə/', '极光', 'The aurora glows at night.', '极光在夜空中发光。'],
  autumn: ['/ˈɔːtəm/', '秋天', 'Leaves fall in autumn.', '秋天树叶会落下来。'],
  avocado: ['/ˌævəˈkɑːdəʊ/', '牛油果', 'The avocado is green inside.', '牛油果里面是绿色的。'],
  away: ['/əˈweɪ/', '离开；远离', 'Put your toys away.', '把你的玩具收起来。'],
  badge: ['/bædʒ/', '徽章', 'You won a shiny badge!', '你赢得了一枚闪亮徽章！'],
  ball: ['/bɔːl/', '球', 'Kick the ball to me!', '把球踢给我！'],
  banana: ['/bəˈnɑːnə/', '香蕉', 'Monkeys love yellow bananas.', '猴子喜欢黄香蕉。'],
  bananas: ['/bəˈnɑːnəz/', '香蕉（复数）', 'I have three bananas.', '我有三根香蕉。'],
  base: ['/beɪs/', '基地；底部', 'Return to our hero base.', '返回我们的英雄基地。'],
  battle: ['/ˈbætl/', '战斗；对决', 'Ready for the final battle?', '准备好终极对决了吗？'],
  bay: ['/beɪ/', '海湾', 'Boats sail in the bay.', '小船在海湾里航行。'],
  bear: ['/beə/', '熊', 'The big bear sleeps in winter.', '大熊在冬天睡觉。'],
  beats: ['/biːts/', '打败；敲打', 'The hero beats the villain.', '英雄打败了反派。'],
  because: ['/bɪˈkɒz/', '因为', 'I smile because I am happy.', '我笑是因为我开心。'],
  bed: ['/bed/', '床', 'The cat sleeps on the bed.', '小猫睡在床上。'],
  bedroom: ['/ˈbedruːm/', '卧室', 'My bedroom is clean and tidy.', '我的卧室干净又整洁。'],
  before: ['/bɪˈfɔː/', '在……之前', 'Brush your teeth before bed.', '睡前要刷牙。'],
  belong: ['/bɪˈlɒŋ/', '属于', 'Where do these words belong?', '这些词属于哪一组？'],
  beneath: ['/bɪˈniːθ/', '在……下面', 'Fish swim beneath the waves.', '鱼儿在海浪下面游。'],
  berry: ['/ˈberi/', '浆果', 'This berry tastes sweet.', '这颗浆果尝起来很甜。'],
  beside: ['/bɪˈsaɪd/', '在……旁边', 'Sit beside your friend.', '坐在你朋友旁边。'],
  best: ['/best/', '最好的', 'You did your very best!', '你已经做到最好啦！'],
  bite: ['/baɪt/', '咬；一口', 'Take a bite of the pear.', '咬一口梨子吧。'],
  blades: ['/bleɪdz/', '桨叶；叶片', 'The helicopter blades spin fast.', '直升机桨叶转得很快。'],
  blanket: ['/ˈblæŋkɪt/', '毯子；被子', 'The blanket feels soft and warm.', '毯子摸起来又软又暖。'],
  blocked: ['/blɒkt/', '被挡住的', 'The road is blocked by snow.', '道路被大雪挡住了。'],
  blooming: ['/ˈbluːmɪŋ/', '盛开的', 'Look at the blooming flowers.', '看那些盛开的花朵。'],
  blue: ['/bluː/', '蓝色的', 'The sky is bright blue.', '天空是明亮的蓝色。'],
  blueberry: ['/ˈbluːbəri/', '蓝莓', 'I like sweet blueberry juice.', '我喜欢甜甜的蓝莓汁。'],
  body: ['/ˈbɒdi/', '身体', 'Move your body and jump!', '动动身体跳起来！'],
  book: ['/bʊk/', '书', 'I read a book every night.', '我每晚读一本书。'],
  bookmark: ['/ˈbʊkmɑːk/', '书签', 'Put the bookmark in the book.', '把书签夹在书里。'],
  books: ['/bʊks/', '书籍（复数）', 'My books are on the shelf.', '我的书在书架上。'],
  bookshelf: ['/ˈbʊkʃelf/', '书架', 'Put the storybook on the bookshelf.', '把故事书放上书架。'],
  boss: ['/bɒs/', '首领；大反派', 'Let us stop the boss!', '让我们阻止大反派！'],
  bow: ['/bəʊ/', '蝴蝶结；弓', 'She wears a red bow.', '她戴着红蝴蝶结。'],
  box: ['/bɒks/', '盒子；箱子', 'The ball is in the box.', '球在盒子里。'],
  break: ['/breɪk/', '休息；打破', 'Let us take a short break.', '我们来短暂休息一下。'],
  breakfast: ['/ˈbrekfəst/', '早餐', 'I make breakfast for my family.', '我为家人做早餐。'],
  breeze: ['/briːz/', '微风', 'The spring breeze feels cool.', '春天的微风吹着好凉爽。'],
  brightly: ['/ˈbraɪtli/', '明亮地', 'The sun shines brightly.', '太阳明亮地照耀着。'],
  brown: ['/braʊn/', '棕色的', 'My puppy has brown fur.', '我的小狗有棕色的毛。'],
  brush: ['/brʌʃ/', '刷子；刷', 'I brush my teeth every morning.', '我每天早上刷牙。'],
  bus: ['/bʌs/', '公交车', 'We go to school by bus.', '我们坐公交车去上学。'],
  but: ['/bʌt/', '但是', 'Small, but very brave!', '虽小，但很勇敢！'],
  can: ['/kæn/', '能够；会', 'I can swim and jump!', '我会游泳和跳高！'],
  "can't": ['/kɑːnt/', '不能；不会', "I can't see it in the fog.", '我在雾里看不见它。'],
  car: ['/kɑː/', '小汽车', 'Dad drives a blue car.', '爸爸开着一辆蓝色的车。'],
  carefully: ['/ˈkeəfəli/', '仔细地；小心地', 'Read every word carefully.', '仔细读每一个词。'],
  carries: ['/ˈkæriz/', '携带；载着', 'The train carries many people.', '火车载着很多人。'],
  catch: ['/kætʃ/', '抓住；接住', 'Catch the red ball!', '接住那个红球！'],
  challenge: ['/ˈtʃælɪndʒ/', '挑战', 'Ready for a fun challenge?', '准备好有趣的挑战了吗？'],
  check: ['/tʃek/', '检查；核对', 'Check your answer one more time.', '再核对一次答案吧。'],
  cheerful: ['/ˈtʃɪəfl/', '开朗欢快的', 'She has a cheerful smile.', '她有欢快的笑容。'],
  cherries: ['/ˈtʃeriz/', '樱桃（复数）', 'The cherries are red and sweet.', '樱桃又红又甜。'],
  cherry: ['/ˈtʃeri/', '樱桃', 'I ate one sweet cherry.', '我吃了一颗甜樱桃。'],
  choose: ['/tʃuːz/', '选择', 'Choose the right answer.', '选出正确答案。'],
  city: ['/ˈsɪti/', '城市', 'Metro City is very big.', '大都会非常大。'],
  clean: ['/kliːn/', '干净的；打扫', 'Keep your desk clean.', '保持书桌干净。'],
  clear: ['/klɪə/', '清楚的；晴朗的', 'The sky is clear today.', '今天天空很晴朗。'],
  clearly: ['/ˈklɪəli/', '清楚地', 'Speak slowly and clearly.', '说得慢一点、清楚一点。'],
  clever: ['/ˈklevə/', '聪明的', 'What a clever idea!', '多聪明的主意啊！'],
  closet: ['/ˈklɒzɪt/', '衣柜', 'Hang your coat in the closet.', '把外套挂进衣柜里。'],
  clothes: ['/kləʊðz/', '衣服', 'Put on warm clothes.', '穿上暖和的衣服。'],
  cloud: ['/klaʊd/', '云', 'A white cloud floats by.', '一朵白云飘过。'],
  clownfish: ['/ˈklaʊnfɪʃ/', '小丑鱼', 'The clownfish lives in coral.', '小丑鱼住在珊瑚里。'],
  clues: ['/kluːz/', '线索', 'Read the clues carefully!', '仔细读这些线索！'],
  coats: ['/kəʊts/', '外套（复数）', 'We wear warm coats in winter.', '我们冬天穿暖和的外套。'],
  coconut: ['/ˈkəʊkənʌt/', '椰子', 'The coconut is hard outside.', '椰子外面硬硬的。'],
  cold: ['/kəʊld/', '冷的', 'Winter days are very cold.', '冬天的日子很冷。'],
  colorful: ['/ˈkʌləfl/', '五彩缤纷的', 'A colorful kite flies high.', '五彩的风筝飞得很高。'],
  combine: ['/kəmˈbaɪn/', '组合；合并', 'Combine two words together.', '把两个词合在一起。'],
  comes: ['/kʌmz/', '来；到来', 'Spring comes after winter.', '冬天过后春天来了。'],
  comet: ['/ˈkɒmɪt/', '彗星', 'A bright comet crosses the sky.', '一颗亮彗星划过天空。'],
  compare: ['/kəmˈpeə/', '比较', 'Compare the two pictures.', '比较这两幅图。'],
  complete: ['/kəmˈpliːt/', '完成；完整的', 'Say a complete sentence.', '说一个完整的句子。'],
  cool: ['/kuːl/', '酷的；凉爽的', 'Autumn winds feel cool.', '秋天的风感觉凉爽。'],
  coral: ['/ˈkɒrəl/', '珊瑚', 'Fish hide near the coral.', '鱼儿躲在珊瑚旁边。'],
  could: ['/kʊd/', '可以；能', 'Could you help me, please?', '请问你能帮帮我吗？'],
  count: ['/kaʊnt/', '数数', 'Count the stars in the sky.', '数一数天上的星星。'],
  cover: ['/ˈkʌvə/', '覆盖；封面', 'Clouds cover the bright moon.', '云层遮住了明亮的月亮。'],
  crab: ['/kræb/', '螃蟹', 'The red crab walks sideways.', '红螃蟹横着走路。'],
  creature: ['/ˈkriːtʃə/', '生物', 'The dolphin is a smart creature.', '海豚是聪明的生物。'],
  creatures: ['/ˈkriːtʃəz/', '生物（复数）', 'Ocean creatures swim in water.', '海洋生物在水里游。'],
  crisp: ['/krɪsp/', '清脆的；爽脆的', 'This apple tastes crisp.', '这个苹果尝起来很脆。'],
  crosses: ['/ˈkrɒsɪz/', '穿过；跨过', 'The bridge crosses the river.', '大桥横跨河流。'],
  crown: ['/kraʊn/', '皇冠', 'She wears a golden crown.', '她戴着金色皇冠。'],
  crunchy: ['/ˈkrʌntʃi/', '嘎嘣脆的', 'Carrots are sweet and crunchy.', '胡萝卜又甜又脆。'],
  dad: ['/dæd/', '爸爸', 'Dad plays football with me.', '爸爸陪我踢足球。'],
  deep: ['/diːp/', '深的', 'Whales live in the deep sea.', '鲸鱼住在深海里。'],
  describe: ['/dɪˈskraɪb/', '描述', 'Describe your favorite season.', '描述你最喜欢的季节。'],
  desk: ['/desk/', '书桌', 'My pencil is on the desk.', '我的铅笔在书桌上。'],
  dew: ['/djuː/', '露珠', 'Morning dew shines on grass.', '晨露在小草上闪闪发光。'],
  diamond: ['/ˈdaɪəmənd/', '钻石', 'Find the aurora diamond!', '找到极光钻石！'],
  dives: ['/daɪvz/', '潜水；俯冲', 'The submarine dives deep.', '潜水艇潜入深海。'],
  dolphin: ['/ˈdɒlfɪn/', '海豚', 'The friendly dolphin leaps high.', '友好的海豚高高跃起。'],
  "don't": ['/dəʊnt/', '不要', "Don't forget your hat!", '别忘了你的帽子！'],
  down: ['/daʊn/', '向下', 'Sit down and listen.', '坐下来听一听。'],
  dry: ['/draɪ/', '干的', 'Towel your face dry.', '用毛巾把脸擦干。'],
  each: ['/iːtʃ/', '每一个', 'Check each word carefully.', '仔细检查每一个单词。'],
  ears: ['/ɪəz/', '耳朵', 'I hear music with my ears.', '我用耳朵听音乐。'],
  eat: ['/iːt/', '吃', 'We eat fresh fruit every day.', '我们每天吃新鲜水果。'],
  eight: ['/eɪt/', '八', 'I have eight stickers.', '我有八张贴纸。'],
  english: ['/ˈɪŋɡlɪʃ/', '英语', 'I love speaking English.', '我喜欢说英语。'],
  everyone: ['/ˈevriwʌn/', '每个人；大家', 'Everyone is special!', '每个人都是特别的！'],
  example: ['/ɪɡˈzɑːmpl/', '例子', 'Listen to the example first.', '先听一听这个例子。'],
  exotic: ['/ɪɡˈzɒtɪk/', '新奇的；异域的', 'Mango is an exotic fruit.', '芒果是热带水果。'],
  eyes: ['/aɪz/', '眼睛', 'I see stars with my eyes.', '我用眼睛看星星。'],
  face: ['/feɪs/', '脸', 'I wash my face in the morning.', '我早上洗脸。'],
  fall: ['/fɔːl/', '落下；秋天', 'Golden leaves fall down.', '金黄的树叶落下来。'],
  family: ['/ˈfæməli/', '家人；家庭', 'I love my happy family.', '我爱我幸福的家人。'],
  famous: ['/ˈfeɪməs/', '著名的', 'It is a famous tower.', '它是一座著名的塔。'],
  fast: ['/fɑːst/', '快的', 'The train runs very fast.', '火车跑得非常快。'],
  favorite: ['/ˈfeɪvərɪt/', '最喜欢的', 'Summer is my favorite season.', '夏天是我最喜欢的季节。'],
  feel: ['/fiːl/', '感觉；摸起来', 'Silk feels very smooth.', '丝绸摸起来很光滑。'],
  ferry: ['/ˈferi/', '渡轮', 'We cross the lake by ferry.', '我们坐渡轮过湖。'],
  fingers: ['/ˈfɪŋɡəz/', '手指', 'I have ten fingers.', '我有十根手指。'],
  first: ['/fɜːst/', '第一；首先', 'First, wash your face.', '首先，洗洗脸。'],
  fish: ['/fɪʃ/', '鱼', 'Little fish swim in the sea.', '小鱼在海里游。'],
  five: ['/faɪv/', '五', 'I have five pencils.', '我有五支铅笔。'],
  flashes: ['/ˈflæʃɪz/', '闪烁；闪光', 'Lightning flashes in the sky.', '闪电在天空闪过。'],
  flies: ['/flaɪz/', '飞（三单）', 'The bird flies over the park.', '小鸟飞过公园。'],
  float: ['/fləʊt/', '漂浮', 'Clouds float in the sky.', '云朵在天空漂浮。'],
  flower: ['/ˈflaʊə/', '花', 'This flower smells sweet.', '这朵花闻起来好香。'],
  flowers: ['/ˈflaʊəz/', '花（复数）', 'Pink flowers bloom in spring.', '粉色的花在春天开放。'],
  flying: ['/ˈflaɪɪŋ/', '飞行的', 'She is flying like a rocket.', '她像火箭一样飞翔。'],
  foot: ['/fʊt/', '脚', 'Put on your shoe on your foot.', '把鞋穿在脚上。'],
  football: ['/ˈfʊtbɔːl/', '足球', 'Let us play football together!', '我们一起踢足球吧！'],
  for: ['/fɔː/', '为了；给', 'This gift is for you.', '这个礼物是给你的。'],
  forget: ['/fəˈɡet/', '忘记', "Don't forget to smile!", '别忘了微笑！'],
  four: ['/fɔː/', '四', 'There are four seasons.', '一年有四个季节。'],
  fragrant: ['/ˈfreɪɡrənt/', '芬芳的；香的', 'The jasmine smells fragrant.', '茉莉花闻起来很香。'],
  fresh: ['/freʃ/', '新鲜的', 'Fresh fruit is yummy!', '新鲜水果很好吃！'],
  friendly: ['/ˈfrendli/', '友好的', 'The dolphin is very friendly.', '海豚非常友好。'],
  from: ['/frɒm/', '来自；从', 'I walk from home to school.', '我从家走路去学校。'],
  fruit: ['/fruːt/', '水果', 'Eat more fruit every day.', '每天多吃水果。'],
  fruits: ['/fruːts/', '水果（复数）', 'Colorful fruits fill the plate.', '五彩水果装满盘子。'],
  full: ['/fʊl/', '满的；完整的', 'Say a full sentence!', '说一个完整的句子！'],
  furniture: ['/ˈfɜːnɪtʃə/', '家具', 'A desk is bedroom furniture.', '书桌是卧室家具。'],
  galaxy: ['/ˈɡæləksi/', '星系；银河', 'Stars shine in the galaxy.', '星星在银河里闪烁。'],
  games: ['/ɡeɪmz/', '游戏', 'We play fun games after class.', '课后我们玩有趣的游戏。'],
  gear: ['/ɡɪə/', '装备', 'Super Haley gets new gear.', '超级海利获得新装备。'],
  gentle: ['/ˈdʒentl/', '轻柔的；温和的', 'A gentle wind blows.', '轻柔的风吹过。'],
  get: ['/ɡet/', '得到；变得', 'Let us get ready to go!', '我们准备好出发吧！'],
  girl: ['/ɡɜːl/', '女孩', 'Rocket Girl saves the day.', '火箭女孩拯救了这一天。'],
  give: ['/ɡɪv/', '给', 'Give it another try!', '再试一次吧！'],
  glowing: ['/ˈɡləʊɪŋ/', '发光的', 'Look at the glowing gem.', '看那颗发光的宝石。'],
  golden: ['/ˈɡəʊldən/', '金黄色的', 'Golden leaves cover the path.', '金黄树叶铺满小路。'],
  grandma: ['/ˈɡrænmɑː/', '奶奶；外婆', 'I visit Grandma on Sundays.', '我周日去看奶奶/外婆。'],
  grape: ['/ɡreɪp/', '葡萄', 'This purple grape is juicy.', '这颗紫葡萄很多汁。'],
  grapes: ['/ɡreɪps/', '葡萄（复数）', 'Sweet grapes grow in bunches.', '甜甜的葡萄一串串长。'],
  grass: ['/ɡrɑːs/', '草；草地', 'Green grass grows in the park.', '公园里长着绿草。'],
  great: ['/ɡreɪt/', '太棒了；很棒', 'You did a great job!', '你做得太棒了！'],
  green: ['/ɡriːn/', '绿色的', 'I like green leaves.', '我喜欢绿色的树叶。'],
  hands: ['/hændz/', '手（复数）', 'Wash your hands with soap.', '用肥皂洗手。'],
  hang: ['/hæŋ/', '悬挂', 'Hang your jacket on the hook.', '把外套挂在钩子上。'],
  hard: ['/hɑːd/', '硬的；努力的', 'The desk feels hard.', '书桌摸起来硬硬的。'],
  head: ['/hed/', '头', 'Wear a helmet on your head.', '头上戴好头盔。'],
  hear: ['/hɪə/', '听见', 'I hear a bird singing.', '我听见小鸟在唱歌。'],
  helicopter: ['/ˈhelɪkɒptə/', '直升机', 'The helicopter flies above us.', '直升机在我们头顶飞。'],
  hello: ['/həˈləʊ/', '你好', 'Hello, my name is Haley!', '你好，我叫 Haley！'],
  helmet: ['/ˈhelmɪt/', '头盔', 'Keep your helmet on.', '把头盔戴稳。'],
  here: ['/hɪə/', '这里', 'Put the red book here.', '把红书放在这里。'],
  hero: ['/ˈhɪərəʊ/', '英雄', 'You are a brave hero!', '你是一位勇敢的英雄！'],
  hidden: ['/ˈhɪdn/', '隐藏的', 'Find the hidden clue!', '找到隐藏的线索！'],
  holds: ['/həʊldz/', '拿着；握着', 'She holds a yellow kite.', '她手里拿着黄风筝。'],
  horse: ['/hɔːs/', '马', 'The white horse runs fast.', '白马跑得很快。'],
  hot: ['/hɒt/', '热的', 'Summer afternoons are hot.', '夏天的下午很热。'],
  how: ['/haʊ/', '怎样；如何', 'How does the apple taste?', '苹果尝起来怎么样？'],
  huge: ['/hjuːdʒ/', '巨大的', 'The whale is a huge animal.', '鲸鱼是巨大的动物。'],
  "i'm": ['/aɪm/', '我是', "I'm ready to fly!", '我准备好起飞啦！'],
  in: ['/ɪn/', '在……里面', 'The toy is in the box.', '玩具在盒子里。'],
  inside: ['/ˌɪnˈsaɪd/', '在里面', 'Look inside the blue bag.', '看看蓝色袋子里面。'],
  into: ['/ˈɪntuː/', '进入', 'Jump into the pool!', '跳进泳池里！'],
  "it's": ['/ɪts/', '它是', "It's sunny and warm today.", '今天阳光明媚很暖和。'],
  its: ['/ɪts/', '它的', 'The cat licks its paws.', '小猫舔它的爪子。'],
  jasmine: ['/ˈdʒæzmɪn/', '茉莉花', 'Jasmine flowers smell lovely.', '茉莉花闻起来好香。'],
  jellyfish: ['/ˈdʒelɪfɪʃ/', '水母', 'The jellyfish floats in the sea.', '水母在海里漂浮。'],
  joy: ['/dʒɔɪ/', '快乐；喜悦', 'Music brings us joy.', '音乐带给我们快乐。'],
  juice: ['/dʒuːs/', '果汁', 'I drink cold orange juice.', '我喝冰橙汁。'],
  juicy: ['/ˈdʒuːsi/', '多汁的', 'Watermelon is sweet and juicy.', '西瓜又甜又多汁。'],
  keep: ['/kiːp/', '保持', 'Keep your room tidy.', '保持房间整洁。'],
  kick: ['/kɪk/', '踢', 'Can you kick the ball?', '你能踢这个球吗？'],
  kiwi: ['/ˈkiːwi/', '猕猴桃', 'Kiwi is sour and sweet.', '猕猴桃酸酸甜甜的。'],
  kiwis: ['/ˈkiːwiz/', '猕猴桃（复数）', 'Two kiwis are in the bowl.', '碗里有两个猕猴桃。'],
  lake: ['/leɪk/', '湖泊', 'Ducks swim on the lake.', '鸭子在湖面上游。'],
  leaps: ['/liːps/', '跳跃', 'The frog leaps into the pond.', '青蛙跳进池塘。'],
  least: ['/liːst/', '最少', 'Use at least two words.', '至少使用两个词。'],
  leaves: ['/liːvz/', '树叶（复数）', 'Red leaves fall in autumn.', '秋天的红叶落下来。'],
  "let's": ['/lets/', '让我们', "Let's read together!", '我们一起读吧！'],
  light: ['/laɪt/', '光；轻的', 'The star gives soft light.', '星星发出柔和的光。'],
  lightning: ['/ˈlaɪtnɪŋ/', '闪电', 'I saw bright lightning!', '我看见明亮的闪电！'],
  like: ['/laɪk/', '喜欢；像', 'I like reading storybooks.', '我喜欢读故事书。'],
  listen: ['/ˈlɪsn/', '听', 'Listen carefully to the word.', '仔细听这个单词。'],
  live: ['/lɪv/', '居住；生活', 'Dolphins live in the ocean.', '海豚住在海洋里。'],
  long: ['/lɒŋ/', '长的', 'The snake has a long body.', '蛇有长长的身体。'],
  loud: ['/laʊd/', '大声的；响亮的', 'The drum sounds loud.', '鼓声听起来很响。'],
  love: ['/lʌv/', '爱；非常喜欢', 'I love drawing pictures!', '我超爱画画！'],
  make: ['/meɪk/', '制作；使', 'Let us make a fruit plate.', '我们来做水果拼盘吧。'],
  makes: ['/meɪks/', '让；制作（三单）', 'What makes you special?', '是什么让你如此特别？'],
  mammal: ['/ˈmæml/', '哺乳动物', 'A whale is a sea mammal.', '鲸鱼是海洋哺乳动物。'],
  mango: ['/ˈmæŋɡəʊ/', '芒果', 'The yellow mango is sweet.', '黄芒果很甜。'],
  market: ['/ˈmɑːkɪt/', '市场；集市', 'We buy fruit at the market.', '我们在市场买水果。'],
  match: ['/mætʃ/', '配对；比赛', 'Match the words with senses.', '把单词和感官连起来。'],
  mayor: ['/meə/', '市长', 'Mayor Bloom calls Roxy.', '布鲁姆市长打给 Roxy。'],
  meal: ['/miːl/', '一餐；饭', 'Enjoy your warm meal!', '享用温暖的一餐吧！'],
  meteor: ['/ˈmiːtiə/', '流星', 'Look! A bright meteor!', '看！一颗明亮的流星！'],
  metro: ['/ˈmetrəʊ/', '大都会；地铁', 'Welcome to Metro City!', '欢迎来到大都会！'],
  milk: ['/mɪlk/', '牛奶', 'I drink warm milk.', '我喝热牛奶。'],
  moon: ['/muːn/', '月亮', 'The moon glows at night.', '月亮在夜里发光。'],
  morning: ['/ˈmɔːnɪŋ/', '早晨', 'Good morning, everyone!', '大家早上好！'],
  my: ['/maɪ/', '我的', 'This is my blue backpack.', '这是我的蓝色书包。'],
  nature: ['/ˈneɪtʃə/', '大自然', 'I love walking in nature.', '我喜欢在大自然散步。'],
  need: ['/niːd/', '需要', 'We need two more stars.', '我们还需要两颗星星。'],
  next: ['/nekst/', '下一个；接着', 'Next, put on your shoes.', '接着，穿上你的鞋子。'],
  nicely: ['/ˈnaɪsli/', '友好地；漂亮地', 'Ask politely and nicely.', '礼貌又友好地提问。'],
  night: ['/naɪt/', '夜晚', 'Stars shine brightly at night.', '星星在夜里闪亮。'],
  nose: ['/nəʊz/', '鼻子', 'I smell roses with my nose.', '我用鼻子闻玫瑰。'],
  notice: ['/ˈnəʊtɪs/', '注意；发现', 'Notice the first letter.', '注意第一个字母。'],
  number: ['/ˈnʌmbə/', '数字；数量', 'Count the right number.', '数出正确的数量。'],
  ocean: ['/ˈəʊʃn/', '海洋', 'Big whales swim in the ocean.', '大鲸鱼在海洋里游。'],
  octopus: ['/ˈɒktəpəs/', '章鱼', 'An octopus has eight arms.', '章鱼有八条腕足。'],
  on: ['/ɒn/', '在……上面', 'The book is on the desk.', '书在书桌上。'],
  orange: ['/ˈɒrɪndʒ/', '橙子；橙色', 'I peel a juicy orange.', '我剥一个多汁的橙子。'],
  our: ['/aʊə/', '我们的', 'This is our cozy school.', '这是我们舒适的学校。'],
  out: ['/aʊt/', '出去；在外面', 'Look out the window!', '向窗外看！'],
  outside: ['/ˌaʊtˈsaɪd/', '在外面', 'Children play outside.', '孩子们在外面玩。'],
  over: ['/ˈəʊvə/', '在……上方；结束', 'The rainbow arches over us.', '彩虹拱在我们上方。'],
  park: ['/pɑːk/', '公园', 'We fly kites in the park.', '我们在公园放风筝。'],
  peach: ['/piːtʃ/', '桃子', 'The pink peach is soft.', '粉桃子软软的。'],
  pear: ['/peə/', '梨', 'A yellow pear tastes sweet.', '黄梨尝起来很甜。'],
  pears: ['/peəz/', '梨（复数）', 'Put two pears in the bowl.', '把两个梨放碗里。'],
  pencil: ['/ˈpensl/', '铅笔', 'Write with your pencil.', '用你的铅笔写字。'],
  petals: ['/ˈpetlz/', '花瓣', 'Pink petals feel velvety.', '粉花瓣摸起来像丝绒。'],
  phrase: ['/freɪz/', '短语；词组', 'Read this English phrase.', '读一读这个英语词组。'],
  picture: ['/ˈpɪktʃə/', '图画；照片', 'Draw a sunny picture!', '画一幅阳光灿烂的画！'],
  pillow: ['/ˈpɪləʊ/', '枕头', 'My pillow is soft and white.', '我的枕头又软又白。'],
  pineapple: ['/ˈpaɪnæpl/', '菠萝', 'The pineapple is spiky outside.', '菠萝外面扎扎的。'],
  'ping-pong': ['/ˈpɪŋpɒŋ/', '乒乓球', 'I play ping-pong with Dad.', '我和爸爸打乒乓球。'],
  place: ['/pleɪs/', '地方；放置', 'Place the toy in the box.', '把玩具放进盒子里。'],
  plate: ['/pleɪt/', '盘子', 'Put the grapes on the plate.', '把葡萄放在盘子上。'],
  platter: ['/ˈplætə/', '大拼盘', 'Make a fresh fruit platter!', '做一个新鲜水果拼盘！'],
  play: ['/pleɪ/', '玩；打（球）', 'I play basketball after school.', '我放学后打篮球。'],
  playful: ['/ˈpleɪfl/', '顽皮爱玩的', 'The kitten is very playful.', '小猫特别爱玩。'],
  pleasant: ['/ˈpleznt/', '宜人的；愉快的', 'What a pleasant morning!', '多愉快的早晨啊！'],
  please: ['/pliːz/', '请', 'Help me, please.', '请帮帮我。'],
  polar: ['/ˈpəʊlə/', '极地的', 'Polar bears love cold snow.', '北极熊喜欢冷雪。'],
  polite: ['/pəˈlaɪt/', '有礼貌的', 'Always say please and be polite.', '常说“请”，做有礼貌的人。'],
  prepare: ['/prɪˈpeə/', '准备', 'Prepare your school bag.', '准备好你的书包。'],
  pretty: ['/ˈprɪti/', '漂亮的', 'The butterfly is pretty.', '蝴蝶真漂亮。'],
  prickly: ['/ˈprɪkli/', '多刺扎手的', 'A cactus feels prickly.', '仙人掌摸起来扎手。'],
  proud: ['/praʊd/', '骄傲的；自豪的', 'I am proud of you!', '我为你感到自豪！'],
  purple: ['/ˈpɜːpl/', '紫色的', 'Grapes are dark purple.', '葡萄是深紫色的。'],
  put: ['/pʊt/', '放', 'Put on your warm coat.', '穿上你的暖外套。'],
  rain: ['/reɪn/', '雨；下雨', 'Rain falls on the umbrella.', '雨落在雨伞上。'],
  rainbow: ['/ˈreɪnbəʊ/', '彩虹', 'I see a bright rainbow!', '我看见一道亮彩虹！'],
  raindrops: ['/ˈreɪndrɒps/', '雨滴', 'Raindrops go pitter-patter.', '雨滴答答落下。'],
  read: ['/riːd/', '阅读；读', 'I read storybooks every day.', '我每天读故事书。'],
  ready: ['/ˈredi/', '准备好的', 'Are you ready to launch?', '准备好发射了吗？'],
  red: ['/red/', '红色的', 'Strawberries are bright red.', '草莓是鲜红的。'],
  remember: ['/rɪˈmembə/', '记住', 'Remember this new word!', '记住这个新单词！'],
  ride: ['/raɪd/', '骑；乘', 'I ride my scooter to the park.', '我骑滑板车去公园。'],
  riddle: ['/ˈrɪdl/', '谜语', 'Solve this fun fruit riddle!', '猜这个有趣的水果谜语！'],
  river: ['/ˈrɪvə/', '河流', 'Clean water flows in the river.', '清澈的河水在流淌。'],
  rocket: ['/ˈrɒkɪt/', '火箭', 'The rocket zooms to the sky.', '火箭冲向天空。'],
  room: ['/ruːm/', '房间', 'Tidy up your room!', '整理一下你的房间！'],
  roses: ['/ˈrəʊzɪz/', '玫瑰花', 'Red roses smell wonderful.', '红玫瑰闻起来棒极了。'],
  round: ['/raʊnd/', '圆的', 'The moon looks round tonight.', '今晚月亮圆圆的。'],
  routine: ['/ruːˈtiːn/', '日常习惯', 'Share your morning routine.', '分享你的早间日常。'],
  safe: ['/seɪf/', '安全的', 'Stay safe on the road.', '在路上注意安全。'],
  school: ['/skuːl/', '学校', 'I walk to school with joy.', '我开心地走路去学校。'],
  scooter: ['/ˈskuːtə/', '滑板车', 'He rides a red scooter.', '他骑着红色滑板车。'],
  sea: ['/siː/', '大海', 'We see blue waves in the sea.', '我们在海边看见蓝浪。'],
  seahorse: ['/ˈsiːhɔːs/', '海马', 'The tiny seahorse swims slowly.', '小海马慢慢地游。'],
  season: ['/ˈsiːzn/', '季节', 'Which season do you like?', '你喜欢哪个季节？'],
  seasons: ['/ˈsiːznz/', '季节（复数）', 'Four seasons change every year.', '四季每年更替。'],
  see: ['/siː/', '看见', 'I see two bright stars.', '我看见两颗亮星星。'],
  seeds: ['/siːdz/', '种子', 'Black seeds hide in watermelon.', '黑籽藏在西瓜里。'],
  sense: ['/sens/', '感官；感觉', 'Sight is one of five senses.', '视觉是五感之一。'],
  senses: ['/ˈsensɪz/', '五官感官', 'We explore with five senses.', '我们用五感探索世界。'],
  shelf: ['/ʃelf/', '架子', 'Put the hat on the top shelf.', '把帽子放到最上层架子。'],
  shell: ['/ʃel/', '贝壳', 'I found a pretty shell.', '我捡到一个漂亮的贝壳。'],
  shine: ['/ʃaɪn/', '闪耀；照耀', 'Stars shine at night.', '星星在夜空闪耀。'],
  shirts: ['/ʃɜːts/', '衬衫（复数）', 'Fold your clean shirts.', '把干净衬衫叠好。'],
  shoes: ['/ʃuːz/', '鞋子（复数）', 'Put on your running shoes.', '穿上你的跑步鞋。'],
  should: ['/ʃʊd/', '应该', 'We should listen carefully.', '我们应该仔细听。'],
  sight: ['/saɪt/', '视觉', 'Eyes give us the sense of sight.', '眼睛带给我们视觉。'],
  signal: ['/ˈsɪɡnəl/', '信号', 'Fix the tower signal!', '修好信号塔的信号！'],
  skin: ['/skɪn/', '皮肤', 'My skin feels soft.', '我的皮肤摸起来软软的。'],
  sky: ['/skaɪ/', '天空', 'Birds fly in the blue sky.', '小鸟在蓝天飞翔。'],
  small: ['/smɔːl/', '小的', 'An ant is very small.', '蚂蚁非常小。'],
  smart: ['/smɑːt/', '聪明的', 'What a smart answer!', '多聪明的回答！'],
  smell: ['/smel/', '闻；嗅觉', 'I smell sweet flowers.', '我闻到甜甜的花香。'],
  smooth: ['/smuːð/', '光滑的', 'This shell feels smooth.', '这个贝壳摸起来光滑。'],
  snow: ['/snəʊ/', '雪', 'White snow covers the ground.', '白雪覆盖大地。'],
  soft: ['/sɒft/', '柔软的', 'The kitten feels soft.', '小猫摸起来软软的。'],
  sonic: ['/ˈsɒnɪk/', '声波的', 'Fire the sonic wave!', '发射声波！'],
  sort: ['/sɔːt/', '分类；整理', 'Sort the words into two bins.', '把单词分到两个框里。'],
  sound: ['/saʊnd/', '声音', 'Listen to the rain sound.', '听一听雨的声音。'],
  sparkling: ['/ˈspɑːklɪŋ/', '闪闪发光的', 'Sparkling stars fill the night.', '闪闪星星布满夜空。'],
  speak: ['/spiːk/', '说；讲', 'Speak loudly and clearly.', '大声清楚地说出来。'],
  special: ['/ˈspeʃl/', '特别的', 'You are a special boy!', '你是一个特别的男孩！'],
  spell: ['/spel/', '拼写', 'Spell the word apple.', '拼写 apple 这个词。'],
  spiky: ['/ˈspaɪki/', '尖刺的', 'A pineapple looks spiky.', '菠萝看起来带尖刺。'],
  sports: ['/spɔːts/', '运动', 'I love outdoor sports.', '我喜欢户外运动。'],
  spring: ['/sprɪŋ/', '春天', 'Flowers wake up in spring.', '花儿在春天醒来。'],
  star: ['/stɑː/', '星星', 'You earned a gold star!', '你赢得了一颗金星！'],
  starfish: ['/ˈstɑːfɪʃ/', '海星', 'The starfish has five arms.', '海星有五条腕。'],
  stars: ['/stɑːz/', '星星（复数）', 'Many stars twinkle at night.', '许多星星在夜里闪烁。'],
  stay: ['/steɪ/', '保持；待在', 'Stay calm and think!', '保持冷静想一想！'],
  straight: ['/streɪt/', '笔直的', 'Walk straight to the park.', '一直走到公园。'],
  strawberries: ['/ˈstrɔːbəriz/', '草莓（复数）', 'I washed fresh strawberries.', '我洗了新鲜草莓。'],
  strawberry: ['/ˈstrɔːbəri/', '草莓', 'This strawberry is juicy.', '这颗草莓很多汁。'],
  submarine: ['/ˌsʌbməˈriːn/', '潜水艇', 'A submarine goes under the sea.', '潜水艇潜入海底。'],
  summer: ['/ˈsʌmə/', '夏天', 'We eat watermelon in summer.', '我们夏天吃西瓜。'],
  sun: ['/sʌn/', '太阳', 'The warm sun shines on us.', '温暖的太阳照耀我们。'],
  superhero: ['/ˈsuːpəhɪərəʊ/', '超级英雄', 'Haley is a superhero!', 'Haley 是超级英雄！'],
  sweet: ['/swiːt/', '甜的', 'Honey tastes very sweet.', '蜂蜜尝起来很甜。'],
  swim: ['/swɪm/', '游泳', 'Fish swim in the river.', '鱼儿在河里游。'],
  take: ['/teɪk/', '带走；拿；做', 'Take care of your pet.', '照顾好你的宠物。'],
  tall: ['/tɔːl/', '高的', 'The giraffe is very tall.', '长颈鹿非常高。'],
  taste: ['/teɪst/', '品尝；味觉', 'I taste apples with my tongue.', '我用舌头尝苹果。'],
  teeth: ['/tiːθ/', '牙齿（复数）', 'Brush your teeth twice a day.', '每天刷牙两次。'],
  temperature: ['/ˈtemprətʃə/', '温度', 'Summer has a hot temperature.', '夏天温度很高。'],
  then: ['/ðen/', '然后', 'First wash, then eat!', '先洗脸，然后吃早餐！'],
  think: ['/θɪŋk/', '思考；想', 'Stop and think for a second.', '停下来想一秒钟。'],
  three: ['/θriː/', '三', 'Three little birds sing.', '三只小鸟在唱歌。'],
  tidy: ['/ˈtaɪdi/', '整洁的', 'Make your desk tidy.', '把书桌收拾整洁。'],
  tiny: ['/ˈtaɪni/', '微小的', 'Look at the tiny ant.', '看那只小小的蚂蚁。'],
  together: ['/təˈɡeðə/', '一起', 'Let us read together!', '我们一起读吧！'],
  tongue: ['/tʌŋ/', '舌头', 'Our tongue helps us taste.', '舌头帮我们品尝味道。'],
  top: ['/tɒp/', '顶部', 'Look at the top shelf.', '看最上面的架子。'],
  touch: ['/tʌtʃ/', '触摸；触觉', 'Touch the soft blanket.', '摸一摸软软的毯子。'],
  tower: ['/ˈtaʊə/', '塔；信号塔', 'Climb up the tall tower.', '登上高高的塔。'],
  toys: ['/tɔɪz/', '玩具（复数）', 'Put your toys in the box.', '把玩具放进盒子里。'],
  train: ['/treɪn/', '火车', 'The fast train leaves soon.', '快车马上要出发了。'],
  transport: ['/ˈtrænspɔːt/', '交通工具', 'A bus is city transport.', '公交车是城市交通工具。'],
  travel: ['/ˈtrævl/', '旅行', 'We travel by train.', '我们乘火车旅行。'],
  tree: ['/triː/', '树', 'Birds rest in the tree.', '小鸟在树上休息。'],
  trees: ['/triːz/', '树木（复数）', 'Tall trees turn green.', '高大的树变绿了。'],
  tropical: ['/ˈtrɒpɪkl/', '热带的', 'Mango is a tropical fruit.', '芒果是热带水果。'],
  turtle: ['/ˈtɜːtl/', '乌龟；海龟', 'The sea turtle swims calmly.', '海龟静静地游泳。'],
  two: ['/tuː/', '二', 'I have two happy eyes.', '我有两只开心的眼睛。'],
  under: ['/ˈʌndə/', '在……下面', 'The ball is under the chair.', '球在椅子下面。'],
  underground: ['/ˌʌndəˈɡraʊnd/', '地铁；地下', 'The train runs underground.', '地铁在地下运行。'],
  underneath: ['/ˌʌndəˈniːθ/', '在……正下方', 'The cat hides underneath.', '小猫躲在下面。'],
  unique: ['/juːˈniːk/', '独特的', 'Everyone has unique gifts.', '每个人都有独特的天赋。'],
  use: ['/juːz/', '使用', 'Use your own words!', '用你自己的话来说！'],
  vehicle: ['/ˈviːəkl/', '车辆；交通工具', 'A scooter is a fun vehicle.', '滑板车是有趣的代步工具。'],
  velvety: ['/ˈvelvɪti/', '丝绒般柔软的', 'The petal feels velvety.', '花瓣摸起来像丝绒。'],
  very: ['/ˈveri/', '非常', 'Thank you very much!', '非常感谢你！'],
  victory: ['/ˈvɪktəri/', '胜利', 'We celebrate our victory!', '我们庆祝胜利！'],
  villain: ['/ˈvɪlən/', '反派', 'The villain ran away!', '反派逃跑啦！'],
  voice: ['/vɔɪs/', '声音', 'Use a clear, bright voice.', '用清楚响亮的声音。'],
  walk: ['/wɔːk/', '走路', 'I walk to school safely.', '我安全地走路去上学。'],
  wardrobe: ['/ˈwɔːdrəʊb/', '衣橱', 'Shirts hang in the wardrobe.', '衬衫挂在衣橱里。'],
  warm: ['/wɔːm/', '温暖的', 'Spring feels nice and warm.', '春天感觉温暖又舒服。'],
  wash: ['/wɒʃ/', '洗', 'Wash your face every morning.', '每天早上洗脸。'],
  watch: ['/wɒtʃ/', '观看；手表', 'Watch the bright rainbow.', '看那道明亮的彩虹。'],
  water: ['/ˈwɑːtə/', '水', 'Drink clean water every day.', '每天喝干净的水。'],
  watermelon: ['/ˈwɔːtəmelən/', '西瓜', 'Watermelon is green outside.', '西瓜外面是绿色的。'],
  waves: ['/weɪvz/', '海浪', 'Listen to the blue waves.', '听一听蓝色海浪声。'],
  wear: ['/weə/', '穿；戴', 'I wear a coat in winter.', '我冬天穿外套。'],
  weather: ['/ˈweðə/', '天气', 'How is the weather today?', '今天天气怎么样？'],
  whale: ['/weɪl/', '鲸鱼', 'The blue whale is huge.', '蓝鲸非常巨大。'],
  what: ['/wɒt/', '什么', 'What makes you happy?', '什么让你开心？'],
  wheels: ['/wiːlz/', '轮子', 'A bike has two wheels.', '自行车有两个轮子。'],
  when: ['/wen/', '什么时候', 'When do flowers bloom?', '花什么时候开？'],
  where: ['/weə/', '在哪里', 'Where is the red book?', '红书在哪里？'],
  which: ['/wɪtʃ/', '哪一个', 'Which fruit is sour?', '哪种水果是酸的？'],
  white: ['/waɪt/', '白色的', 'Snow is soft and white.', '雪又软又白。'],
  why: ['/waɪ/', '为什么', 'Why do leaves turn yellow?', '树叶为什么变黄？'],
  winter: ['/ˈwɪntə/', '冬天', 'It snows in winter.', '冬天下雪。'],
  with: ['/wɪð/', '用；和……一起', 'Play with your friends!', '和朋友们一起玩！'],
  without: ['/wɪðˈaʊt/', '没有', 'Think without rushing!', '别急，慢慢想！'],
  wonderful: ['/ˈwʌndəfl/', '精彩的；美妙的', 'Have a wonderful day!', '祝你有美好的一天！'],
  wonders: ['/ˈwʌndəz/', '奇观；奇迹', 'See the wonders of nature.', '欣赏大自然的奇观。'],
  world: ['/wɜːld/', '世界', 'Explore the big wide world.', '探索广阔的世界。'],
  yellow: ['/ˈjeləʊ/', '黄色的', 'The sun looks bright yellow.', '太阳看起来是亮黄色。'],
  yummy: ['/ˈjʌmi/', '好吃的', 'Fresh strawberries are yummy!', '新鲜草莓好好吃！']
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function readLocalDictCache() {
  try {
    const raw = window.localStorage.getItem(DICT_CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_err) {
    return {};
  }
}

function writeLocalDictCache(cache) {
  try {
    window.localStorage.setItem(DICT_CACHE_KEY, JSON.stringify(cache));
  } catch (_err) {}
}

/**
 * 将英文纯文本安全转义后，把所有 >= 2 字母的英文单词包裹为可直点查词按钮
 * （单个字母 I / a 跳过防误触）
 */
export function wrapEnglishWordsHtml(rawText) {
  const s = String(rawText ?? '');
  if (!s) return '';
  const re = /[A-Za-z]+(?:'[A-Za-z]+)?/g;
  let out = '';
  let lastIdx = 0;
  let m;
  while ((m = re.exec(s)) !== null) {
    out += esc(s.slice(lastIdx, m.index));
    const tok = m[0];
    const cleanLen = tok.replace(/'/g, '').length;
    if (cleanLen >= 2) {
      out += `<button type="button" class="en-tap-word" data-en-word="${esc(tok.toLowerCase())}">${esc(tok)}</button>`;
    } else {
      out += esc(tok);
    }
    lastIdx = m.index + tok.length;
  }
  out += esc(s.slice(lastIdx));
  return out;
}

export async function resolveEnglishWordCard(rawWord, settings = {}) {
  const key = String(rawWord || '').trim().toLowerCase().replace(/[^a-z'-]/g, '');
  if (!key) return null;

  if (BUILTIN_DICT[key]) {
    const [phonetic, meaning, example, exampleCn] = BUILTIN_DICT[key];
    return { word: key, phonetic, meaning, example, exampleCn, source: 'builtin' };
  }

  // 常见词形变化尝试（复数/三单/过去式）
  const stems = [];
  if (key.endsWith('ies') && key.length > 4) stems.push(`${key.slice(0, -3)}y`);
  if (key.endsWith('es') && key.length > 3) stems.push(key.slice(0, -2));
  if (key.endsWith('s') && key.length > 3) stems.push(key.slice(0, -1));
  if (key.endsWith('ing') && key.length > 5) {
    stems.push(key.slice(0, -3), `${key.slice(0, -3)}e`);
  }
  if (key.endsWith('ed') && key.length > 4) {
    stems.push(key.slice(0, -2), key.slice(0, -1));
  }
  for (const st of stems) {
    if (BUILTIN_DICT[st]) {
      const [phonetic, meaning, example, exampleCn] = BUILTIN_DICT[st];
      return { word: key, phonetic, meaning, example, exampleCn, source: 'builtin_stem' };
    }
  }

  const cache = readLocalDictCache();
  if (cache[key] && cache[key].meaning) {
    return { ...cache[key], word: key, source: 'cache' };
  }

  try {
    const aiRes = await lookupEnglishWordWithAI(key, settings);
    if (aiRes && aiRes.meaning) {
      const card = {
        word: key,
        phonetic: aiRes.phonetic || '',
        meaning: aiRes.meaning,
        example: aiRes.example || `I know the word "${key}".`,
        exampleCn: aiRes.exampleCn || '',
        source: aiRes.source || 'ai'
      };
      cache[key] = card;
      writeLocalDictCache(cache);
      return card;
    }
  } catch (_err) {}

  return {
    word: key,
    phonetic: '',
    meaning: '先点击喇叭跟读记住它吧',
    example: `Listen and say "${key}".`,
    exampleCn: `听一听并读出 "${key}"。`,
    source: 'fallback'
  };
}

function speakEnText(text, rate = 0.94, sfxEnabled = true) {
  stopVoice();
  try {
    if (window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(String(text || ''));
      utt.lang = 'en-US';
      utt.rate = rate;
      window.speechSynthesis.speak(utt);
      return;
    }
  } catch (_err) {}
  playVoice(null, text, 'en-US', sfxEnabled);
}

let activePopoverEl = null;
let outsideClickBound = false;

export function closeEnglishWordPopover() {
  if (activePopoverEl) {
    activePopoverEl.classList.add('hidden');
  }
}

function ensurePopoverEl() {
  if (activePopoverEl && document.body.contains(activePopoverEl)) return activePopoverEl;
  const el = document.createElement('div');
  el.id = 'en-word-popover';
  el.className = 'en-word-popover hidden';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', '英语单词点查卡');
  document.body.appendChild(el);
  activePopoverEl = el;

  if (!outsideClickBound) {
    outsideClickBound = true;
    document.addEventListener('pointerdown', (e) => {
      if (!activePopoverEl || activePopoverEl.classList.contains('hidden')) return;
      if (activePopoverEl.contains(e.target)) return;
      if (e.target && e.target.closest && e.target.closest('.en-tap-word')) return;
      closeEnglishWordPopover();
    }, true);
  }
  return el;
}

function positionPopoverNear(el, anchorBtn) {
  const rect = anchorBtn.getBoundingClientRect();
  const popW = Math.min(340, window.innerWidth - 20);
  el.style.width = `${popW}px`;
  const estH = 210;
  let left = rect.left + rect.width / 2 - popW / 2;
  left = Math.max(10, Math.min(window.innerWidth - popW - 10, left));
  let top = rect.bottom + 8;
  if (top + estH > window.innerHeight - 12) {
    top = Math.max(12, rect.top - estH - 8);
  }
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
}

/**
 * 为指定容器挂载「英语单词随时直点即查」事件委托
 * 关键：捕获阶段阻止 pointerdown/click 冒泡到外层选项按钮，避免查词时误选中提交答案！
 */
export function bindEnglishWordTapPopover(rootEl, { getSettings, getQuestTitle, onRecordWord } = {}) {
  if (!rootEl || rootEl.dataset.enWordTapBound === '1') return;
  rootEl.dataset.enWordTapBound = '1';

  const stopBubbleForDrag = (e) => {
    const wordBtn = e.target && e.target.closest ? e.target.closest('.en-tap-word') : null;
    if (wordBtn && rootEl.contains(wordBtn)) {
      e.stopPropagation();
    }
  };
  rootEl.addEventListener('pointerdown', stopBubbleForDrag, true);

  rootEl.addEventListener('click', async (e) => {
    const wordBtn = e.target && e.target.closest ? e.target.closest('.en-tap-word') : null;
    if (!wordBtn || !rootEl.contains(wordBtn)) return;
    e.preventDefault();
    e.stopPropagation();

    const rawWord = wordBtn.getAttribute('data-en-word') || wordBtn.textContent || '';
    const word = String(rawWord).trim().toLowerCase();
    if (!word) return;

    const settings = (getSettings && getSettings()) || {};
    const pop = ensurePopoverEl();
    pop.innerHTML = `
      <div class="ewp-head">
        <div>
          <strong class="ewp-word">${esc(word)}</strong>
          <span class="ewp-phonetic">查询中…</span>
        </div>
        <button type="button" class="ewp-close" aria-label="关闭">✕</button>
      </div>
      <div class="ewp-loading">正在翻开魔法小词典…</div>
    `;
    pop.classList.remove('hidden');
    positionPopoverNear(pop, wordBtn);
    pop.querySelector('.ewp-close')?.addEventListener('click', () => closeEnglishWordPopover());

    speakEnText(word, 0.92, settings.sfxEnabled !== false);
    const card = await resolveEnglishWordCard(word, settings);
    if (!card || pop.classList.contains('hidden')) return;

    pop.innerHTML = `
      <div class="ewp-head">
        <div class="ewp-title-line">
          <strong class="ewp-word">${esc(card.word)}</strong>
          ${card.phonetic ? `<span class="ewp-phonetic">${esc(card.phonetic)}</span>` : ''}
        </div>
        <button type="button" class="ewp-close" aria-label="关闭">✕</button>
      </div>
      <div class="ewp-audio-row">
        <button type="button" class="ewp-audio-btn" id="btn-ewp-say">🔊 正常读</button>
        <button type="button" class="ewp-audio-btn" id="btn-ewp-slow">🐢 慢速读</button>
        <span class="ewp-saved-tag">📚 已记入生词本</span>
      </div>
      <div class="ewp-example-box">
        <button type="button" class="ewp-ex-say" id="btn-ewp-ex-say" title="朗读例句">🔊</button>
        <div>
          <div class="ewp-ex-en">${esc(card.example)}</div>
          ${card.exampleCn ? `<div class="ewp-ex-cn hidden" id="ewp-ex-cn">${esc(card.exampleCn)}</div>` : ''}
        </div>
      </div>
      <div class="ewp-meaning hidden" id="ewp-meaning">${esc(card.meaning)}</div>
      <button type="button" class="ewp-reveal-cn-btn" id="btn-ewp-reveal-cn">👀 还是不懂，显示中文</button>
    `;
    positionPopoverNear(pop, wordBtn);
    pop.querySelector('.ewp-close')?.addEventListener('click', () => closeEnglishWordPopover());
    pop.querySelector('#btn-ewp-say')?.addEventListener('click', () => speakEnText(card.word, 0.92, settings.sfxEnabled !== false));
    pop.querySelector('#btn-ewp-slow')?.addEventListener('click', () => speakEnText(card.word, 0.62, settings.sfxEnabled !== false));
    pop.querySelector('#btn-ewp-ex-say')?.addEventListener('click', () => speakEnText(card.example, 0.88, settings.sfxEnabled !== false));

    const sourceTitle = (getQuestTitle && getQuestTitle()) || '';
    if (onRecordWord) {
      onRecordWord({
        ...card,
        revealedCn: false,
        sourceTitle
      });
    }

    pop.querySelector('#btn-ewp-reveal-cn')?.addEventListener('click', () => {
      pop.querySelector('#ewp-meaning')?.classList.remove('hidden');
      pop.querySelector('#ewp-ex-cn')?.classList.remove('hidden');
      pop.querySelector('#btn-ewp-reveal-cn')?.classList.add('hidden');
      positionPopoverNear(pop, wordBtn);
      if (onRecordWord) {
        onRecordWord({
          ...card,
          revealedCn: true,
          revealOnlyUpdate: true,
          sourceTitle
        });
      }
    });
  }, true);
}
