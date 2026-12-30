// ============================================================================
// seasons-manifest.js — Rocket Girl × 蛋仔派对 多赛季城市巡礼蓝图 (v47)
// 统一管理：第1季大都会(含v47升级后5关) → 第2季上海魔都(肉鸽10地标) → 第3季神州巡礼(北京等)
// 以及 34 篇常考看图写话在三大赛季之间的零重复归属映射
// ============================================================================

export const SEASONS_MANIFEST = [
  {
    id: 'season1_metro',
    title: '第 1 季 · 大都会宝石保卫战',
    subtitle: '二年级上册主线（stage1/stage3 原版保护 · stage2/4/5/6/7 全面升级 + 3D 蛋仔探班彩蛋）',
    status: 'active',
    writingCount: 10,
    writingAssignments: [
      { stageId: 'stage2', titles: ['不要乱丢垃圾（说话）', '妈妈回家（写话）'] },
      { stageId: 'stage4', titles: ['节约用水（说话·四季A卷）', '爱护小树苗（写话·三图）'] },
      { stageId: 'stage5', titles: ['要下雨了（说话）', '帽子伞（写话·两图）'] },
      { stageId: 'stage6', titles: ['下围棋（说话）', '小摄影师拍照（写话·细节反转）'] },
      { stageId: 'stage7', titles: ['公交车让座（说话）', '爱护益鸟（写话·四图压轴）'] }
    ]
  },
  {
    id: 'season2_shanghai',
    title: '第 2 季 · 上海魔都保卫战（肉鸽模式 × 蛋仔小队联动）',
    subtitle: '已拍板 10 大身边地标（不含东方明珠塔、磁悬浮）；每站解锁魔都限定皮肤蛋仔伙伴',
    status: 'planned_next',
    landmarks: [
      { id: 'sh_tower', name: '上海中心', writing: [] },
      { id: 'sh_xujiahui_lib', name: '徐家汇书院', writing: [] },
      { id: 'sh_haichang', name: '海昌海洋公园', writing: ['荷塘', '象鼻桥'] },
      { id: 'sh_century_park', name: '世纪公园', writing: ['春游', '郊游', '三人植树（四季B卷）'] },
      { id: 'sh_bund', name: '外滩万国钟楼与轮渡', writing: [] },
      { id: 'sh_yuyuan', name: '豫园九曲桥', writing: ['端午节', '中秋节吃月饼'] },
      { id: 'sh_natural_museum', name: '上海自然博物馆', writing: ['给小鸟疗伤'] },
      { id: 'sh_zoo', name: '上海动物园 / 野生动物园', writing: ['大熊猫', '逛动物园', '大象洗澡'] },
      { id: 'sh_astronomy', name: '上海天文馆', writing: ['看星星'] },
      { id: 'sh_disney', name: '上海迪士尼奇幻城堡', writing: [] }
    ],
    writingCount: 12,
    eliteMathPool: [
      '表内除法与余数应用进阶',
      '正方体/长方体框架余料拼搭',
      '周期问题与倍数差综合',
      '立体图形三视图与数图形'
    ]
  },
  {
    id: 'season3_city_tour',
    title: '第 3 季 · 神州城市巡礼（北京篇及更多城市）',
    subtitle: '把孩子寒暑假去玩过的城市陆续做成联动赛季地图 + 同期蛋仔萌趣看图写话包',
    status: 'blueprint',
    writingCount: 12,
    writingPool: [
      '小狗寄信',
      '小猫偷吃鱼',
      '神奇的鞋子',
      '过河',
      '猴妈妈分香蕉',
      '双人植树',
      '拍手歌',
      '拍皮球',
      '爱护草坪与小鸟',
      '奶牛挤奶对话',
      '动物园宣传画',
      '秋天（大雁与收麦子）'
    ],
    suggestedCities: ['北京篇（待补充孩子去过的景点清单）']
  }
];
