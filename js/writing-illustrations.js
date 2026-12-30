// ============================================================================
// writing-illustrations.js — 14 幅二年级「看图写句子 & 看图写话」高清 3D 绘本插画 (v36)
// - 全部切换为统一 3D 皮克斯绘本级 .webp（840x540），位于 assets/img/stories/
// - 画面清晰呈现时间天气、地点道具、人物动作与数量细节，便于孩子观察落笔
// ============================================================================

const WRITING_ART_VERSION = 'm1';

export const WRITING_ILLUSTRATION_META = {
  ws1_park_kite: { file: 'writing_ws1_park_kite', alt: '春天的草坪上两个小朋友兴高采烈地放蝴蝶风筝' },
  ws1_rain_umbrella: { file: 'writing_ws1_rain_umbrella', alt: '放学下雨了，两个小朋友在校门口共用一把粉色波点小花伞' },
  ws2_market_fruit: { file: 'writing_ws2_market_fruit', alt: '阳光明媚的水果摊前，妈妈带乐乐挑选红苹果和黄香蕉' },
  ws2_checkout_help: { file: 'writing_ws2_checkout_help', alt: '超市收银台旁，小男孩蹲下帮老奶奶捡起滚落的橘子' },
  ws3_desk_blocks: { file: 'writing_ws3_desk_blocks', alt: '明亮书房的木书桌上，小男孩把彩色积木整整齐齐搭成三排城堡' },
  ws3_bakery_share: { file: 'writing_ws3_bakery_share', alt: '外公、Haley和妈妈在餐桌旁分享3盘每盘2个共6个草莓纸杯蛋糕' },
  ws4_classroom_clean: { file: 'writing_ws4_classroom_clean', alt: '放学后教室里，男孩认真扫地，女孩踮脚擦拭干净的黑板' },
  ws4_home_dinner: { file: 'writing_ws4_home_dinner', alt: '晚饭前餐厅里，小男孩双手端碗帮忙摆碗筷，外公竖起大拇指' },
  ws5_trash_sort: { file: 'writing_ws5_trash_sort', alt: '小区绿篱旁，小女孩把透明塑料瓶投进蓝色可回收垃圾桶' },
  ws5_tidy_room: { file: 'writing_ws5_tidy_room', alt: '整理好的整洁书房里，书架书桌玩具箱整齐，小男孩自信叉腰微笑' },
  ws6_lantern_row: { file: 'writing_ws6_lantern_row', alt: '夜晚广场上按红黄蓝红黄蓝顺序挂着六盏发光圆灯笼' },
  ws6_library_borrow: { file: 'writing_ws6_library_borrow', alt: '安静图书馆的借阅服务台前，小男孩双手礼貌借阅恐龙绘本' },
  ws7_badminton_play: { file: 'writing_ws7_badminton_play', alt: '阳光下的公园球场，Haley跳起挥拍把羽毛球打过白色球网' },
  ws7_snow_victory: { file: 'writing_ws7_snow_victory', alt: '五彩极光冰雪广场上，Super Haley和Roxy在极光星钻下击掌庆祝' },
  v47_s2_mom_home: { file: 'v47_s2_mom_home', ver: 'm2', alt: '温馨客厅里妈妈拎菜进门，小男孩边迎接边把玩具小汽车收进蓝色收纳箱' },
  v47_s4_sapling: { file: 'v47_s4_sapling', ver: 'm2', alt: '三格连环画：把跳绳绑在小树上被劝阻，改绑在两张小凳子上开心跳，最后立爱护小树牌' },
  v47_s5_hat_umbrella: { file: 'v47_s5_hat_umbrella', ver: 'm2', alt: '两格漫画：下雨看见树枝淋湿的小鸟，小男孩把黄色鸭舌帽架在树枝给小鸟遮雨' },
  v47_s6_camera: { file: 'v47_s6_camera', ver: 'm2', alt: '客厅里小男孩举黄色相机眯眼给爸爸拍照，蓝色SD存储卡忘在了旁边圆桌上' },
  v47_s7_protect_birds: { file: 'v47_s7_protect_birds', ver: 'm2', alt: '四格漫画：劝阻弹弓打鸟、广场看航模、一起拼装航模飞机、草坪高高放飞航模' }
};

function escapeAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getWritingIllustrationMeta(sceneKey) {
  return WRITING_ILLUSTRATION_META[sceneKey] || WRITING_ILLUSTRATION_META.ws7_snow_victory;
}

export function renderWritingIllustrationSvg(sceneKey) {
  const meta = getWritingIllustrationMeta(sceneKey);
  const src = `assets/img/stories/${meta.file}.webp?mv=${meta.ver || WRITING_ART_VERSION}`;
  const alt = escapeAttr(meta.alt);
  return `<img class="story-hd-img" src="${src}" alt="${alt}" loading="eager" decoding="async" data-story-zoom-src="${src}" data-story-zoom-alt="${alt}" onerror="this.onerror=null;this.closest('.story-illustration-frame,.ww-scene-frame,.ww-card-thumb')?.classList.add('is-img-fallback');" /><span class="story-zoom-badge" aria-hidden="true">🔍 点图放大看细节</span>`;
}
