// ============================================================================
// episodes-story.js — 「集齐 7 颗大都会超能宝石」无先后顺序世界观 +
// 7 集独立反派 3D 动态英文故事剧（每集 12 句多角色美式配音 · 约 2 分钟磨耳朵）
// - 剧情结构：反派夺走宝石 → Roxy 单挑遇险 → 亲口呼唤 Haley 救场 → Super Haley 降临闯迷宫！
// ============================================================================

export const POWER_GEMS = {
  stage1: {
    id: 'gem_storm',
    stageId: 'stage1',
    nameCn: '暴风蓝宝石',
    nameEn: 'Storm Sapphire',
    icon: '💎',
    color: '#29b6f6',
    glow: 'rgba(41, 182, 246, 0.72)',
    grad: 'linear-gradient(135deg, #00e5ff, #2962ff)',
    sceneImg: 'assets/img/ep_scene_stage1.webp',
    fxType: 'storm'
  },
  stage2: {
    id: 'gem_amber',
    stageId: 'stage2',
    nameCn: '化石琥珀石',
    nameEn: 'Amber Relic Gem',
    icon: '🧡',
    color: '#ffab40',
    glow: 'rgba(255, 171, 64, 0.72)',
    grad: 'linear-gradient(135deg, #ffd740, #ff6d00)',
    sceneImg: 'assets/img/ep_scene_stage2.webp',
    fxType: 'bones'
  },
  stage3: {
    id: 'gem_matrix',
    stageId: 'stage3',
    nameCn: '矩阵紫晶石',
    nameEn: 'Matrix Amethyst',
    icon: '🔮',
    color: '#d500f9',
    glow: 'rgba(213, 0, 249, 0.72)',
    grad: 'linear-gradient(135deg, #ea80fc, #6200ea)',
    sceneImg: 'assets/img/ep_scene_stage3.webp',
    fxType: 'cubes'
  },
  stage4: {
    id: 'gem_thunder',
    stageId: 'stage4',
    nameCn: '雷鹰红宝石',
    nameEn: 'Thunder Ruby',
    icon: '❤️‍🔥',
    color: '#ff5252',
    glow: 'rgba(255, 82, 82, 0.72)',
    grad: 'linear-gradient(135deg, #ff8a80, #d50000)',
    sceneImg: 'assets/img/ep_scene_stage4.webp',
    fxType: 'wind'
  },
  stage5: {
    id: 'gem_prism',
    stageId: 'stage5',
    nameCn: '彩虹水晶石',
    nameEn: 'Prism Crystal',
    icon: '🫧',
    color: '#ff80ab',
    glow: 'rgba(255, 128, 171, 0.72)',
    grad: 'linear-gradient(135deg, #80d8ff, #ff4081)',
    sceneImg: 'assets/img/ep_scene_stage5.webp',
    fxType: 'bubbles'
  },
  stage6: {
    id: 'gem_emerald',
    stageId: 'stage6',
    nameCn: '幻影翡翠石',
    nameEn: 'Mirage Emerald',
    icon: '❇️',
    color: '#00e676',
    glow: 'rgba(0, 230, 118, 0.72)',
    grad: 'linear-gradient(135deg, #69f0ae, #00c853)',
    sceneImg: 'assets/img/ep_scene_stage6.webp',
    fxType: 'mirrors'
  },
  stage7: {
    id: 'gem_aurora',
    stageId: 'stage7',
    nameCn: '极光星钻',
    nameEn: 'Aurora Diamond',
    icon: '❄️',
    color: '#80deea',
    glow: 'rgba(128, 222, 234, 0.78)',
    grad: 'linear-gradient(135deg, #e0f7fa, #00b0ff)',
    sceneImg: 'assets/img/ep_scene_stage7.webp',
    fxType: 'frost'
  }
};

export function getGemByStageId(stageId) {
  return POWER_GEMS[stageId] || POWER_GEMS.stage1;
}

/**
 * 7 集完全独立、无前后顺序依赖的反派背景故事剧
 * stage: 'intro_mayor' | 'villain_boast' | 'roxy_arrive' | 'clash' | 'roxy_down' | 'call_haley' | 'haley_enter' | 'team_ready'
 */
export const EPISODE_STORIES = {
  stage1: {
    stageId: 'stage1',
    titleEn: 'The Stolen Storm Sapphire',
    titleCn: '暴风蓝宝石失窃记',
    villainName: 'Weatherman',
    villainImg: 'assets/img/villain_weatherman.webp',
    villainVoice: 'en-US-ChristopherNeural',
    videoUrl: 'assets/video/episodes/ep1_storm_sapphire.mp4',
    clipDurationSec: 8,
    beats: [
      {
        id: 'ep1_01',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        sfx: 'alarm',
        en: 'Emergency! Emergency! Weatherman just stole the Storm Sapphire from Metro Clock Tower!',
        cn: '紧急警报！暴风天气怪刚刚从大都会钟楼偷走了【暴风蓝宝石】！'
      },
      {
        id: 'ep1_02',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        en: 'Wild lightning clouds are spinning over the city, and every clock in town has stopped!',
        cn: '狂暴的雷云正在城市上空旋转，全城的时钟都停摆了！'
      },
      {
        id: 'ep1_03',
        speaker: 'villain',
        name: 'Weatherman',
        action: 'villain_boast',
        sfx: 'wind',
        en: 'Haha! With the Storm Sapphire, I control the wind, the rain, and every single thunderbolt!',
        cn: '哈哈！有了暴风蓝宝石，狂风、暴雨和每一道闪电全归我指挥！'
      },
      {
        id: 'ep1_04',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_arrive',
        sfx: 'snap',
        en: 'Not so fast, Weatherman! Put that Storm Sapphire down right now!',
        cn: '别得意太早，天气怪！马上把暴风蓝宝石放下来！'
      },
      {
        id: 'ep1_05',
        speaker: 'villain',
        name: 'Weatherman',
        action: 'clash',
        en: 'You think you can stop my giant tornado, Rocket Girl? Taste my Thunder Cloud!',
        cn: '火箭女孩，你以为你能挡住我的超级龙卷风吗？尝尝我的雷云风暴！'
      },
      {
        id: 'ep1_06',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'clash',
        sfx: 'laser',
        en: 'Heat Vision — FIRE! Whoa! My laser beam bounced right off his storm shield!',
        cn: '热射线——发射！哇啊！我的激光竟然被他的风暴护盾弹开了！'
      },
      {
        id: 'ep1_07',
        speaker: 'villain',
        name: 'Weatherman',
        action: 'roxy_down',
        sfx: 'rain',
        en: 'Thunder Strike! Boom! Now my storm maze is locked tight around the sapphire!',
        cn: '雷霆一击！轰！现在我的风暴迷宫已经把蓝宝石层层锁死了！'
      },
      {
        id: 'ep1_08',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_down',
        sfx: 'bounce',
        en: 'Ouch! My flight power is down to ten percent! I cannot break his thunder shield alone!',
        cn: '哎呀！我的飞行能量跌到只剩 10% 了！我一个人打不破他的雷电护盾！'
      },
      {
        id: 'ep1_09',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        sfx: 'alarm',
        en: 'Haley! Help! Weatherman is too strong for me alone! I need your super brain power, Haley!',
        cn: 'Haley！快来帮帮我！天气怪太强了，我需要你的超级大脑力量，Haley！'
      },
      {
        id: 'ep1_10',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        en: 'Please jump into his storm maze, solve the traps, and grab all four Super Gears for us!',
        cn: '快冲进他的风暴迷宫，破解机关，为我们集齐 4 件超能实战神装！'
      },
      {
        id: 'ep1_11',
        speaker: 'haley',
        name: 'Super Haley',
        action: 'haley_enter',
        sfx: 'ding',
        en: "Don't worry, Roxy! Super Haley is here! No storm maze can stop me!",
        cn: '别担心，Roxy！超级英雄 Haley 赶到啦！什么风暴迷宫都拦不住我！'
      },
      {
        id: 'ep1_12',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'team_ready',
        sfx: 'snap',
        en: "Awesome, Haley! Let's collect all four Super Gears and win back the Storm Sapphire together!",
        cn: '太棒了，Haley！我们一起攒齐 4 件神装，夺回暴风蓝宝石！'
      }
    ]
  },

  stage2: {
    stageId: 'stage2',
    titleEn: 'The Dino Museum Heist',
    titleCn: '恐龙博物馆的琥珀宝石',
    villainName: 'Bonnie Bones',
    villainImg: 'assets/img/villain_bonnie.webp',
    villainVoice: 'en-GB-RyanNeural',
    videoUrl: 'assets/video/episodes/ep2_amber_relic.mp4',
    clipDurationSec: 8,
    beats: [
      {
        id: 'ep2_01',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        sfx: 'alarm',
        en: 'Alert at Shopping Street! Bonnie Bones broke into the Dinosaur Museum and grabbed the Amber Relic Gem!',
        cn: '购物街警报！骨头怪盗闯进了恐龙博物馆，抢走了【化石琥珀石】！'
      },
      {
        id: 'ep2_02',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        en: 'The price tags in every shop are scrambled, and giant fossil cages are blocking the whole street!',
        cn: '整条商业街的价签全被打乱了，巨大的化石牢笼堵住了整条街道！'
      },
      {
        id: 'ep2_03',
        speaker: 'villain',
        name: 'Bonnie Bones',
        action: 'villain_boast',
        en: 'Jolly good! This glowing Amber Relic Gem belongs in my secret dinosaur vault forever!',
        cn: '妙极了！这颗发光的化石琥珀石永远归我的秘密恐龙金库啦！'
      },
      {
        id: 'ep2_04',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_arrive',
        sfx: 'snap',
        en: 'Hold it right there, Bonnie Bones! Return the Amber Relic Gem to Metro City!',
        cn: '站住，骨头怪盗！把化石琥珀石还给大都会！'
      },
      {
        id: 'ep2_05',
        speaker: 'villain',
        name: 'Bonnie Bones',
        action: 'clash',
        en: 'Catch me if you can, Rocket Girl! Say hello to my spinning Dino Boomerang!',
        cn: '有本事就来抓我呀，火箭女孩！尝尝我的回旋恐龙骨！'
      },
      {
        id: 'ep2_06',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'clash',
        sfx: 'laser',
        en: 'Whoa! That boomerang is super fast! My laser missed — and he locked the museum doors!',
        cn: '哇！那根回旋骨太快了！我的激光打偏了——他还把博物馆大门全反锁了！'
      },
      {
        id: 'ep2_07',
        speaker: 'villain',
        name: 'Bonnie Bones',
        action: 'roxy_down',
        sfx: 'bounce',
        en: 'Bone Trap — ACTIVATE! Haha! Nobody can crack my four secret puzzle rooms!',
        cn: '化石陷阱——启动！哈哈！没人能破解我的四个秘密机关房间！'
      },
      {
        id: 'ep2_08',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_down',
        en: 'Oh no! My rocket boots are tangled in glowing bone rings! I cannot escape by myself!',
        cn: '糟糕！我的火箭靴被发光骨环缠住了！我一个人挣脱不了！'
      },
      {
        id: 'ep2_09',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        sfx: 'alarm',
        en: 'Haley! Calling Super Haley! Bonnie Bones trapped me! I need your help right now, Haley!',
        cn: 'Haley！呼叫超级英雄 Haley！骨头怪盗困住我了，我现在急需你的救援，Haley！'
      },
      {
        id: 'ep2_10',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        en: 'Explore his museum maze, crack the locks, and power up our four Super Gears!',
        cn: '快闯进他的博物馆迷宫，解开密码锁，为我们启动 4 件超能神装！'
      },
      {
        id: 'ep2_11',
        speaker: 'haley',
        name: 'Super Haley',
        action: 'haley_enter',
        sfx: 'ding',
        en: "I'm right behind you, Roxy! Super Haley will crack every lock and stop Bonnie Bones!",
        cn: '我马上赶到，Roxy！超级英雄 Haley 会解开所有机关，教训骨头怪盗！'
      },
      {
        id: 'ep2_12',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'team_ready',
        sfx: 'snap',
        en: "You're the best partner, Haley! Let's grab the gears and take back the Amber Relic Gem!",
        cn: '你是最棒的搭档，Haley！出发攒神装，夺回化石琥珀石！'
      }
    ]
  },

  stage3: {
    stageId: 'stage3',
    titleEn: 'Dr. Odd and the Matrix Amethyst',
    titleCn: '奇异博士的紫晶魔方阵',
    villainName: 'Dr. Odd',
    villainImg: 'assets/img/villain_drodd.webp',
    villainVoice: 'en-US-EricNeural',
    videoUrl: 'assets/video/episodes/ep3_matrix_amethyst.mp4',
    clipDurationSec: 8,
    beats: [
      {
        id: 'ep3_01',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        sfx: 'alarm',
        en: 'Code Purple! Dr. Odd hijacked the Metro Power Plant and captured the Matrix Amethyst!',
        cn: '紫色警报！奇异博士奥德占领了大都会发电站，夺走了【矩阵紫晶石】！'
      },
      {
        id: 'ep3_02',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        en: 'He turned the whole power grid into a wild multiplication maze of glowing purple cubes!',
        cn: '他把整座电网变成了一座布满紫色能量魔方的乘法大迷宫！'
      },
      {
        id: 'ep3_03',
        speaker: 'villain',
        name: 'Dr. Odd',
        action: 'villain_boast',
        en: 'Hehehe! How wonderfully odd! With the Matrix Amethyst, my number cubes multiply ten times stronger!',
        cn: '嘿嘿嘿！真是奇异极了！有了矩阵紫晶石，我的数字魔方威力暴增十倍！'
      },
      {
        id: 'ep3_04',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_arrive',
        sfx: 'snap',
        en: 'Game over, Dr. Odd! Hand over the Matrix Amethyst before I melt your silly cubes!',
        cn: '游戏结束了，奥德博士！快交出矩阵紫晶石，不然我把你的魔方全融化！'
      },
      {
        id: 'ep3_05',
        speaker: 'villain',
        name: 'Dr. Odd',
        action: 'clash',
        en: 'Not today, Rocket Girl! Odd Cube Barrier — MULTIPLY AND REFLECT!',
        cn: '今天可不行，火箭女孩！奇异魔方护壁——倍增反弹！'
      },
      {
        id: 'ep3_06',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'clash',
        sfx: 'laser',
        en: 'Whoa! Every time I shoot one cube, two more cubes pop up! My energy is draining fast!',
        cn: '哇啊！我每打碎一个魔方，竟然又冒出两个！我的能量消耗得太快了！'
      },
      {
        id: 'ep3_07',
        speaker: 'villain',
        name: 'Dr. Odd',
        action: 'roxy_down',
        sfx: 'bounce',
        en: 'Zzzap! You are locked outside my energy core, Rocket Girl! Nobody can beat my puzzle matrix!',
        cn: '滋啪！你被锁在能量核心外面啦，火箭女孩！没人能打通我的机关矩阵！'
      },
      {
        id: 'ep3_08',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_down',
        en: 'Oh no! My laser needs a massive power boost to break through Dr. Odd’s cube wall!',
        cn: '糟糕！我的激光需要超级增幅才能轰穿奥德博士的魔方墙！'
      },
      {
        id: 'ep3_09',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        sfx: 'alarm',
        en: 'Haley! Help me, Haley! Dr. Odd’s matrix is too tricky for me alone! I need your math and hero power!',
        cn: 'Haley！快救场，Haley！奥德博士的矩阵太狡猾了，我需要你的数学与超英力量！'
      },
      {
        id: 'ep3_10',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        en: 'Go through the four matrix rooms, collect the Super Gears, and let’s smash his cubes together!',
        cn: '快穿过 4 个矩阵房间，集齐超能神装，我们联手把他的魔方轰个粉碎！'
      },
      {
        id: 'ep3_11',
        speaker: 'haley',
        name: 'Super Haley',
        action: 'haley_enter',
        sfx: 'ding',
        en: 'Hang tight, Roxy! Super Haley loves tough puzzles! Those purple cubes are toast!',
        cn: '撑住，Roxy！超级英雄 Haley 最爱挑战难题了！那些紫魔方完蛋啦！'
      },
      {
        id: 'ep3_12',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'team_ready',
        sfx: 'snap',
        en: "Go, Haley! Power up our gears and let's win back the Matrix Amethyst together!",
        cn: '冲呀，Haley！攒满神装，我们一起夺回矩阵紫晶石！'
      }
    ]
  },

  stage4: {
    stageId: 'stage4',
    titleEn: 'Thunderhawk’s Sonic Skyway',
    titleCn: '雷霆飞鹰与红宝石危机',
    villainName: 'Thunderhawk',
    villainImg: 'assets/img/villain_thunderhawk.webp',
    villainVoice: 'en-AU-WilliamNeural',
    videoUrl: 'assets/video/episodes/ep4_thunder_ruby.mp4',
    clipDurationSec: 8,
    beats: [
      {
        id: 'ep4_01',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        sfx: 'alarm',
        en: 'Look up in the sky! Thunderhawk swooped down and snatched the Thunder Ruby from Metro School!',
        cn: '快看天空！雷霆飞鹰俯冲下来，从大都会学校抢走了【雷鹰红宝石】！'
      },
      {
        id: 'ep4_02',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        en: 'His sonic wings blew all the street signs away — north, south, east, and west are totally mixed up!',
        cn: '他的音爆铁翼把所有方向路标全吹飞了——东南西北彻底乱套了！'
      },
      {
        id: 'ep4_03',
        speaker: 'villain',
        name: 'Thunderhawk',
        action: 'villain_boast',
        sfx: 'wind',
        en: 'Screeech! With the Thunder Ruby, I am the fastest king of the sky! Nobody can catch my wings!',
        cn: '嘎啊！有了雷鹰红宝石，我就是天空最快的王者！谁也追不上我的翅膀！'
      },
      {
        id: 'ep4_04',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_arrive',
        sfx: 'snap',
        en: 'Hey, Thunderhawk! Give back the Thunder Ruby and fix our school road signs right now!',
        cn: '喂，雷霆飞鹰！马上把雷鹰红宝石还回来，修好我们学校的路标！'
      },
      {
        id: 'ep4_05',
        speaker: 'villain',
        name: 'Thunderhawk',
        action: 'clash',
        en: 'Ha! Try dodging my Sonic Feather Storm, little hero! Whoosh!',
        cn: '哈！小英雄，试试躲开我的音爆铁羽风暴吧！呼——！'
      },
      {
        id: 'ep4_06',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'clash',
        sfx: 'laser',
        en: 'Whoa! His wind ring pushed me straight back! I cannot get close to his sky fortress!',
        cn: '哇！他的音爆气环把我直接吹退了！我根本靠近不了他的空中堡垒！'
      },
      {
        id: 'ep4_07',
        speaker: 'villain',
        name: 'Thunderhawk',
        action: 'roxy_down',
        sfx: 'bounce',
        en: 'Sonic Boom! You’re grounded, Rocket Girl! The Thunder Ruby is staying in my sky maze!',
        cn: '音爆重击！你飞不起来了吧，火箭女孩！雷鹰红宝石归我的天空迷宫啦！'
      },
      {
        id: 'ep4_08',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_down',
        en: 'Ugh! The sonic wind scrambled my radar! I need a super partner with a sharp eye!',
        cn: '唔！音爆狂风把我的雷达吹花啦！我需要一位眼明手快的超级搭档！'
      },
      {
        id: 'ep4_09',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        sfx: 'alarm',
        en: 'Haley! Help! Thunderhawk knocked me back! I need you to team up with me, Haley!',
        cn: 'Haley！快救场！雷霆飞鹰把我击退了！我需要你和我并肩作战，Haley！'
      },
      {
        id: 'ep4_10',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        en: 'Navigate his sky maze, grab the four Super Gears, and we will fly right past his feathers!',
        cn: '快闯过他的天空迷宫，拿到 4 件神装，我们一起冲破他的铁羽风暴！'
      },
      {
        id: 'ep4_11',
        speaker: 'haley',
        name: 'Super Haley',
        action: 'haley_enter',
        sfx: 'ding',
        en: 'Jetpack ready, Roxy! Super Haley knows every direction! Let’s clip Thunderhawk’s wings!',
        cn: '火箭背包就绪，Roxy！超级英雄 Haley 方向感满分！我们去教训雷霆飞鹰！'
      },
      {
        id: 'ep4_12',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'team_ready',
        sfx: 'snap',
        en: "Awesome, Haley! Into the maze — let's win back the Thunder Ruby together!",
        cn: '太棒了，Haley！冲进迷宫——一起夺回雷鹰红宝石！'
      }
    ]
  },

  stage5: {
    stageId: 'stage5',
    titleEn: 'Bubbles and the Fruit Market Chaos',
    titleCn: '泡泡捣蛋鬼的彩虹水晶',
    villainName: 'Bubbles',
    villainImg: 'assets/img/villain_bubbles.webp',
    villainVoice: 'en-US-JennyNeural',
    videoUrl: 'assets/video/episodes/ep5_prism_crystal.mp4',
    clipDurationSec: 8,
    beats: [
      {
        id: 'ep5_01',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        sfx: 'alarm',
        en: 'SOS from Fruit Market Square! Bubbles stole the Prism Crystal and trapped the whole market in giant bubbles!',
        cn: '水果市场紧急求救！泡泡捣蛋鬼偷走了【彩虹水晶石】，还把整个市场封进了巨型泡泡！'
      },
      {
        id: 'ep5_02',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        en: 'Mangoes, pineapples, strawberries, and watermelons are floating everywhere in total chaos!',
        cn: '芒果、菠萝、草莓和西瓜飘得满天都是，全乱套了！'
      },
      {
        id: 'ep5_03',
        speaker: 'villain',
        name: 'Bubbles',
        action: 'villain_boast',
        en: 'Tee-hee! Pop, pop, float! With the Prism Crystal, my rainbow bubbles never burst!',
        cn: '嘻嘻！飘呀飘！有了彩虹水晶石，我的超级彩泡泡永远戳不破！'
      },
      {
        id: 'ep5_04',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_arrive',
        sfx: 'snap',
        en: 'Stop right there, Bubbles! Let all those fruits down and give back the Prism Crystal!',
        cn: '快停手，泡泡捣蛋鬼！把水果都放下来，交出彩虹水晶石！'
      },
      {
        id: 'ep5_05',
        speaker: 'villain',
        name: 'Bubbles',
        action: 'clash',
        en: 'No way, Rocket Girl! Try my Mega Bouncy Bubble Trap! Boing!',
        cn: '才不呢，火箭女孩！尝尝我的超级弹力大泡泡陷阱！嘣！'
      },
      {
        id: 'ep5_06',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'clash',
        sfx: 'laser',
        en: 'Hey! My laser just bounced off that giant bubble! Wait — I’m stuck floating inside a bubble!',
        cn: '喂！我的激光竟然从大泡泡上弹走了！等等——我被罩在泡泡里飘起来了！'
      },
      {
        id: 'ep5_07',
        speaker: 'villain',
        name: 'Bubbles',
        action: 'roxy_down',
        sfx: 'bounce',
        en: 'Haha! Enjoy the ride, Rocket Girl! Nobody can sort out my wacky bubble maze!',
        cn: '哈哈！享受漂浮之旅吧，火箭女孩！没人能理清我的古怪泡泡迷宫！'
      },
      {
        id: 'ep5_08',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_down',
        en: 'Oh no! Every time I push, the bubble just spins! I need someone super smart to pop me out!',
        cn: '糟糕！我一推泡泡就打转！我需要一位超级聪明的搭档来救我出去！'
      },
      {
        id: 'ep5_09',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        sfx: 'alarm',
        en: 'Haley! Help! Bubbles trapped me in a giant rainbow sphere! Save me, Super Haley!',
        cn: 'Haley！救命呀！泡泡捣蛋鬼把我关进彩虹大泡泡里了！快来救我，Super Haley！'
      },
      {
        id: 'ep5_10',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        en: 'Clear her four bubble rooms, grab our Super Gears, and let’s pop her giant bubble machine!',
        cn: '快打通她的 4 个泡泡房间，集齐神装，我们一起戳爆她的泡泡机！'
      },
      {
        id: 'ep5_11',
        speaker: 'haley',
        name: 'Super Haley',
        action: 'haley_enter',
        sfx: 'ding',
        en: "Hold on, Roxy! Super Haley is coming! I'll sort every trap and pop you free!",
        cn: '坚持住，Roxy！超级英雄 Haley 来啦！我这就分类破阵，把你救出来！'
      },
      {
        id: 'ep5_12',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'team_ready',
        sfx: 'snap',
        en: "Yay, Haley! Let's gear up and take back the Prism Crystal together!",
        cn: '太好啦，Haley！快去攒神装，一起夺回彩虹水晶石！'
      }
    ]
  },

  stage6: {
    stageId: 'stage6',
    titleEn: 'Professor Ditto’s Hall of Mirrors',
    titleCn: '克隆教授的幻影翡翠石',
    villainName: 'Professor Ditto',
    villainImg: 'assets/img/villain_ditto.webp',
    villainVoice: 'en-US-EricNeural',
    videoUrl: 'assets/video/episodes/ep6_mirage_emerald.mp4',
    clipDurationSec: 8,
    beats: [
      {
        id: 'ep6_01',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        sfx: 'alarm',
        en: 'Warning at Science Plaza! Professor Ditto just cloned himself ten times and stole the Mirage Emerald!',
        cn: '科学广场警报！克隆教授迪托刚刚克隆出十个分身，偷走了【幻影翡翠石】！'
      },
      {
        id: 'ep6_02',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        en: 'The entire square is full of glowing green mirrors — nobody can tell which professor is real!',
        cn: '整座广场摆满了发绿光的幻影镜子——谁也分不清哪个才是真教授！'
      },
      {
        id: 'ep6_03',
        speaker: 'villain',
        name: 'Professor Ditto',
        action: 'villain_boast',
        en: 'Brilliant! With the Mirage Emerald, one Professor Ditto becomes ten! Double, triple, unstoppable!',
        cn: '太天才了！有了幻影翡翠石，一个迪托教授变成十个！翻倍、三倍、无人能挡！'
      },
      {
        id: 'ep6_04',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_arrive',
        sfx: 'snap',
        en: 'Which one of you is the real Professor Ditto? Give back the Mirage Emerald right now!',
        cn: '你们到底哪个是真的迪托教授？马上把幻影翡翠石交出来！'
      },
      {
        id: 'ep6_05',
        speaker: 'villain',
        name: 'Professor Ditto',
        action: 'clash',
        en: 'Guess wrong, Rocket Girl! Mirror Clones — SURROUND HER!',
        cn: '猜错啦，火箭女孩！幻影分身们——包围她！'
      },
      {
        id: 'ep6_06',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'clash',
        sfx: 'laser',
        en: 'Wait! That one was a hologram! And that one too! I’m getting dizzy spinning in circles!',
        cn: '等等！那个是假幻影！那个也是！我转圈都快转晕了！'
      },
      {
        id: 'ep6_07',
        speaker: 'villain',
        name: 'Professor Ditto',
        action: 'roxy_down',
        sfx: 'bounce',
        en: 'Mirror Flash! Haha! Without super scanner gears, you will never find my secret emerald chamber!',
        cn: '镜面闪光！哈哈！没有超级扫描装备，你永远找不到我的翡翠密室！'
      },
      {
        id: 'ep6_08',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_down',
        en: 'Oh no! My vision is full of green reflections! I cannot spot the real villain alone!',
        cn: '糟糕！我眼前全是绿色镜子幻影！我一个人找不出真身！'
      },
      {
        id: 'ep6_09',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        sfx: 'alarm',
        en: 'Haley! Help me, Haley! Professor Ditto tricked me with his clones! I need your sharp brain, Haley!',
        cn: 'Haley！快帮帮我，Haley！克隆教授用分身把我绕晕了！我需要你超强的大脑，Haley！'
      },
      {
        id: 'ep6_10',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        en: 'Crack his four mirror maze rooms, grab all four Super Gears, and help me reveal the real boss!',
        cn: '快破解他的 4 间镜子迷宫，集齐 4 件神装，帮我揪出真正的大反派！'
      },
      {
        id: 'ep6_11',
        speaker: 'haley',
        name: 'Super Haley',
        action: 'haley_enter',
        sfx: 'ding',
        en: 'No tricks can fool Super Haley! Stand back, Roxy — I’ll shatter his mirror maze in no time!',
        cn: '任何小把戏都骗不了超级英雄 Haley！交给我，Roxy——我这就粉碎他的镜子迷宫！'
      },
      {
        id: 'ep6_12',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'team_ready',
        sfx: 'snap',
        en: "Let's do this, Haley! Collect the Super Gears and win back the Mirage Emerald!",
        cn: '干得漂亮，Haley！出发集齐神装，夺回幻影翡翠石！'
      }
    ]
  },

  stage7: {
    stageId: 'stage7',
    titleEn: 'Freddie Freeze and the Aurora Diamond',
    titleCn: '冰霜怪人与极光星钻大决战',
    villainName: 'Freddie Freeze',
    villainImg: 'assets/img/villain_fog.webp',
    villainVoice: 'en-US-ChristopherNeural',
    videoUrl: 'assets/video/episodes/ep7_aurora_diamond.mp4',
    clipDurationSec: 8,
    beats: [
      {
        id: 'ep7_01',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        sfx: 'alarm',
        en: 'Red Alert! Freddie Freeze fired his Giant Freeze Blaster and stole the legendary Aurora Diamond!',
        cn: '红色最高警报！冰霜怪人弗雷迪启动巨型冰冻炮，抢走了传说中的【极光星钻】！'
      },
      {
        id: 'ep7_02',
        speaker: 'mayor',
        name: 'Mayor Bloom',
        action: 'intro_mayor',
        en: 'Metro Downtown Square is turning into solid ice! Everything is freezing solid!',
        cn: '大都会中心广场正在变成一片冰封世界！整座城市快被彻底冻住了！'
      },
      {
        id: 'ep7_03',
        speaker: 'villain',
        name: 'Freddie Freeze',
        action: 'villain_boast',
        sfx: 'wind',
        en: 'Brrr-illiant! With the Aurora Diamond powering my Freeze Blaster, summer is canceled forever!',
        cn: '冻人极了！有了极光星钻给我的冰冻炮充能，夏天永远取消啦！'
      },
      {
        id: 'ep7_04',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_arrive',
        sfx: 'snap',
        en: 'Chill out, Freddie Freeze! Drop that Aurora Diamond before I melt your ice cannon!',
        cn: '冷静点，弗雷迪！快放下极光星钻，不然我融化你的冰冻炮！'
      },
      {
        id: 'ep7_05',
        speaker: 'villain',
        name: 'Freddie Freeze',
        action: 'clash',
        en: 'Too cold for you, Rocket Girl? Mega Frost Blast — FREEZE!',
        cn: '太冷了受不了吗，火箭女孩？终极寒冰炮——冻结！'
      },
      {
        id: 'ep7_06',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'clash',
        sfx: 'laser',
        en: 'Heat Vision — GO! Oh no, his diamond ice wall is way too thick! My heat vision is freezing up!',
        cn: '热射线——发射！糟了，他的钻石冰墙太厚了！我的热射线快被冻住了！'
      },
      {
        id: 'ep7_07',
        speaker: 'villain',
        name: 'Freddie Freeze',
        action: 'roxy_down',
        sfx: 'bounce',
        en: 'Haha! Even Rocket Girl cannot melt my Aurora Fortress! Time to freeze the whole city!',
        cn: '哈哈！连火箭女孩都融化不了我的极光冰堡！现在冰封全城！'
      },
      {
        id: 'ep7_08',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'roxy_down',
        en: 'Brrr! My cape is covered in frost! I need full Super Gear power and my best teammate!',
        cn: '好冷！我的披风全结霜了！我需要全套超能神装和我最棒的搭档！'
      },
      {
        id: 'ep7_09',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        sfx: 'alarm',
        en: 'Haley! Help! Freddie Freeze is freezing Metro City! Only you can power me up, Super Haley!',
        cn: 'Haley！快来救场！弗雷迪要把大都会冻住了！只有你能帮我充满能量，Super Haley！'
      },
      {
        id: 'ep7_10',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'call_haley',
        en: 'Break through his four frozen maze rooms, collect all four Super Gears, and let’s melt him together!',
        cn: '冲破他的 4 间极寒迷宫，集齐 4 件神装，我们联手彻底融化他的冰堡！'
      },
      {
        id: 'ep7_11',
        speaker: 'haley',
        name: 'Super Haley',
        action: 'haley_enter',
        sfx: 'ding',
        en: "I'm on fire, Roxy! Super Haley is turning up the heat! Freddie Freeze doesn't stand a chance!",
        cn: '火力全开，Roxy！超级英雄 Haley 来升温啦！冰霜怪人绝对没胜算！'
      },
      {
        id: 'ep7_12',
        speaker: 'roxy',
        name: 'Rocket Girl',
        action: 'team_ready',
        sfx: 'snap',
        en: "Together we are unstoppable, Haley! Let's grab the four Super Gears and save the Aurora Diamond!",
        cn: '我们联手无人能挡，Haley！快去攒齐 4 件神装，夺回极光星钻！'
      }
    ]
  }
};
