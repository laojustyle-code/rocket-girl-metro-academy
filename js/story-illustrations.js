// ============================================================================
// story-illustrations.js — 14 幅二年级语文“看图说话 & 讲故事”高清 3D 绘本插画 (v36)
// - 全部切换为统一 3D 皮克斯绘本级 .webp（840x540），位于 assets/img/stories/
// - 同时提供全屏看图灯箱 openStoryArtLightbox / bindStoryArtZoom，方便孩子放大找细节
// ============================================================================

const STORY_ART_VERSION = 'm1';

export const STORY_ILLUSTRATION_META = {
  pond_tadpoles: { file: 'story_pond_tadpoles', alt: '春天荷塘里两只小蝌蚪游向荷叶上的青蛙妈妈' },
  autumn_leaves: { file: 'story_autumn_leaves', alt: '秋日公园里小男孩用一片金黄银杏叶搭小桥帮小蚂蚁过水洼' },
  mountain_waterfall: { file: 'story_mountain_waterfall', alt: '爸爸带小男孩站在观景台欣赏高山大瀑布与七色彩虹' },
  frog_jumps_out: { file: 'story_frog_jumps_out', alt: '小青蛙跳出古井看到蓝天白云、草地小溪和蓝色小鸟' },
  morning_fog_school: { file: 'story_morning_fog_school', alt: '晨雾中红日升起，背书包的小男孩开心走过石拱桥去上学' },
  snow_child_help: { file: 'story_snow_child_help', alt: '雪天里戴红围巾的雪人旁，小朋友递松果给可爱小松鼠' },
  metro_hero_cat: { file: 'story_metro_hero_cat', alt: '火箭女孩飞上大树枝救援橘猫，树下小女孩抬头张望' },
  water_cycle_talk: { file: 'story_water_cycle_talk', alt: '阳光让河水蒸发成白云落雨，透明小水滴精灵微笑挥手' },
  favorite_toy_talk: { file: 'story_favorite_toy_talk', alt: '明亮儿童房木桌上的彩色积木变形机器人玩具' },
  little_tour_guide: { file: 'story_little_tour_guide', alt: '戴小红帽拿小旗的小导游介绍弯弯红木桥和湖面三只白鹅' },
  persuade_bird_talk: { file: 'story_persuade_bird_talk', alt: '喜鹊站在树枝暖窝旁热心劝说石崖洞里睡觉的寒号鸟' },
  weather_reporter_talk: { file: 'story_weather_reporter_talk', alt: '小小气象播报员站在晴天多云小雨大屏前微笑播报天气' },
  polite_borrow_talk: { file: 'story_polite_borrow_talk', alt: '课桌旁两位小学生礼貌微笑着一起看绿色恐龙绘本' },
  superpower_speech: { file: 'story_superpower_speech', alt: 'Super Haley 站在星空大都会未来舞台上自信演讲' },
  v47_s2_trash: { file: 'v47_s2_trash', ver: 'm2', alt: '公园绿色垃圾桶旁，阿姨微笑提醒，小男孩红着脸弯腰捡起香蕉皮' },
  v47_s4_save_water: { file: 'v47_s4_save_water', ver: 'm2', alt: '左右两格对比漫画：左格忘关水龙头流水，右格看到水滴图标立刻拧紧节水' },
  v47_s5_rain_coming: { file: 'v47_s5_rain_coming', ver: 'm2', alt: '乌云压顶要下雨了，燕子低飞，小蚂蚁排成一队往高处土坡搬家' },
  v47_s6_play_go: { file: 'v47_s6_play_go', ver: 'm2', alt: '阳光书房木桌前，弟弟托腮认真下黑子，姐姐微笑执白子对弈围棋' },
  v47_s7_bus_seat: { file: 'v47_s7_bus_seat', ver: 'm2', alt: '公交车里叔叔睡着背包占座，拄拐杖爷爷站着，小男孩礼貌轻拍叔叔提醒让座' }
};

function escapeAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getStoryIllustrationMeta(sceneKey) {
  return STORY_ILLUSTRATION_META[sceneKey] || STORY_ILLUSTRATION_META.metro_hero_cat;
}

export function renderStoryIllustrationSvg(sceneKey) {
  const meta = getStoryIllustrationMeta(sceneKey);
  const src = `assets/img/stories/${meta.file}.webp?mv=${meta.ver || STORY_ART_VERSION}`;
  const alt = escapeAttr(meta.alt);
  return `<img class="story-hd-img" src="${src}" alt="${alt}" loading="eager" decoding="async" data-story-zoom-src="${src}" data-story-zoom-alt="${alt}" onerror="this.onerror=null;this.closest('.story-illustration-frame,.ww-scene-frame,.ww-card-thumb')?.classList.add('is-img-fallback');" /><span class="story-zoom-badge" aria-hidden="true">🔍 点图放大看细节</span>`;
}

let activeEscHandler = null;

export function closeStoryArtLightbox() {
  const modal = document.getElementById('story-art-lightbox');
  if (modal) modal.remove();
  if (activeEscHandler) {
    document.removeEventListener('keydown', activeEscHandler);
    activeEscHandler = null;
  }
}

export function openStoryArtLightbox(src, caption = '') {
  if (!src) return;
  closeStoryArtLightbox();

  const overlay = document.createElement('div');
  overlay.id = 'story-art-lightbox';
  overlay.className = 'story-art-lightbox';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', caption || '高清绘本插图放大查看');

  overlay.innerHTML = `
    <div class="story-lightbox-card">
      <button type="button" class="story-lightbox-close" aria-label="关闭大图">✕ 关闭</button>
      <img class="story-lightbox-img" src="${escapeAttr(src)}" alt="${escapeAttr(caption)}" />
      ${caption ? `<div class="story-lightbox-caption">${escapeAttr(caption)}</div>` : ''}
    </div>
  `;

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('.story-lightbox-close')) {
      closeStoryArtLightbox();
    }
  });

  activeEscHandler = (e) => {
    if (e.key === 'Escape') closeStoryArtLightbox();
  };
  document.addEventListener('keydown', activeEscHandler);
  document.body.appendChild(overlay);
}

export function bindStoryArtZoom(rootEl, fallbackCaption = '') {
  if (!rootEl) return;
  const targets = rootEl.querySelectorAll('.story-illustration-frame, .ww-scene-frame');
  targets.forEach((frame) => {
    if (frame.dataset.zoomBound === '1') return;
    frame.dataset.zoomBound = '1';
    const open = () => {
      const img = frame.querySelector('img.story-hd-img');
      if (!img) return;
      const src = img.getAttribute('data-story-zoom-src') || img.currentSrc || img.src;
      const caption = fallbackCaption || img.getAttribute('data-story-zoom-alt') || img.alt || '';
      openStoryArtLightbox(src, caption);
    };
    frame.addEventListener('click', open);
    frame.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });
}
