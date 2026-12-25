// ============================================================================
// writing-illustrations.js — 14 幅二年级「看图写句子 & 看图写话」彩色绘本 SVG 插画
// - 每幅图均明确呈现时间/天气、地点、人物动作、表情与关键道具，帮助孩子抓准四要素落笔
// ============================================================================

export function renderWritingIllustrationSvg(sceneKey) {
  switch (sceneKey) {
    case 'ws1_park_kite':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="wk1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#64b5f6"/><stop offset="100%" stop-color="#e3f2fd"/></linearGradient></defs>
        <rect width="420" height="158" fill="url(#wk1)"/>
        <circle cx="58" cy="48" r="24" fill="#ffeb3b" stroke="#ffb300" stroke-width="3"/>
        <ellipse cx="210" cy="46" rx="34" ry="13" fill="#fff" opacity="0.9"/><ellipse cx="232" cy="40" rx="22" ry="11" fill="#fff" opacity="0.9"/>
        <rect y="156" width="420" height="114" fill="#66bb6a"/>
        <path d="M0 166 Q160 144 420 164 L420 190 L0 190 Z" fill="#81c784"/>
        <!-- 蝴蝶风筝与长尾巴 -->
        <path d="M138 190 Q218 140 318 68" stroke="#f5f5f5" stroke-width="2" fill="none" stroke-dasharray="5 3"/>
        <g transform="translate(322,62) rotate(-18)">
          <ellipse cx="-14" cy="-8" rx="14" ry="10" fill="#ff4081"/><ellipse cx="14" cy="-8" rx="14" ry="10" fill="#ff4081"/>
          <ellipse cx="-10" cy="9" rx="10" ry="7" fill="#ffd54f"/><ellipse cx="10" cy="9" rx="10" ry="7" fill="#ffd54f"/>
          <rect x="-3" y="-14" width="6" height="28" rx="3" fill="#4a148c"/>
          <path d="M0 14 Q14 34 6 52 Q-4 66 8 78" stroke="#ffd54f" stroke-width="3" fill="none"/>
        </g>
        <!-- 小男孩跑着拉线 -->
        <g transform="translate(120,192)">
          <circle cx="0" cy="-28" r="16" fill="#ffccbc"/><path d="M-16 -30 Q0 -48 16 -30 Z" fill="#212121"/>
          <circle cx="-5" cy="-28" r="2.2" fill="#000"/><circle cx="5" cy="-28" r="2.2" fill="#000"/>
          <path d="M-5 -21 Q0 -16 5 -21" stroke="#bf360c" stroke-width="2" fill="none"/>
          <rect x="-12" y="-12" width="24" height="30" rx="8" fill="#1e88e5"/>
          <path d="M10 -4 L24 -10" stroke="#ffccbc" stroke-width="6" stroke-linecap="round"/>
          <path d="M-6 18 L-16 40 M6 18 L18 36" stroke="#37474f" stroke-width="7" stroke-linecap="round"/>
        </g>
        <!-- 小女孩开心欢呼 -->
        <g transform="translate(198,200)">
          <circle cx="0" cy="-24" r="15" fill="#ffccbc"/><circle cx="-15" cy="-24" r="7" fill="#4e342e"/><circle cx="15" cy="-24" r="7" fill="#4e342e"/>
          <path d="M-15 -26 Q0 -42 15 -26 Z" fill="#4e342e"/>
          <circle cx="-5" cy="-24" r="2" fill="#000"/><circle cx="5" cy="-24" r="2" fill="#000"/>
          <path d="M-4 -18 Q0 -13 4 -18" stroke="#c62828" stroke-width="2" fill="none"/>
          <polygon points="-14,18 14,18 10,-10 -10,-10" fill="#ff7043"/>
          <path d="M-10 -6 L-22 -20 M10 -6 L22 -20" stroke="#ffccbc" stroke-width="5.5" stroke-linecap="round"/>
          <path d="M-5 18 L-5 36 M5 18 L5 36" stroke="#ffccbc" stroke-width="5.5" stroke-linecap="round"/>
        </g>
        <circle cx="62" cy="232" r="5" fill="#ff4081"/><circle cx="348" cy="226" r="5" fill="#ffeb3b"/><circle cx="288" cy="242" r="5" fill="#fff"/>
      </svg>`;

    case 'ws1_rain_umbrella':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="175" fill="#546e7a"/><rect y="175" width="420" height="95" fill="#78909c"/>
        <!-- 乌云与雨线 -->
        <ellipse cx="110" cy="40" rx="70" ry="26" fill="#37474f"/><ellipse cx="270" cy="36" rx="86" ry="28" fill="#455a64"/>
        <g stroke="#b3e5fc" stroke-width="2" stroke-linecap="round" opacity="0.75">
          <line x1="40" y1="74" x2="28" y2="110"/><line x1="88" y1="88" x2="76" y2="124"/><line x1="150" y1="68" x2="138" y2="104"/>
          <line x1="210" y1="78" x2="198" y2="114"/><line x1="280" y1="68" x2="268" y2="104"/><line x1="340" y1="84" x2="328" y2="120"/>
          <line x1="382" y1="70" x2="370" y2="106"/><line x1="62" y1="138" x2="50" y2="170"/><line x1="322" y1="142" x2="310" y2="174"/>
        </g>
        <!-- 校门柱 -->
        <rect x="26" y="110" width="26" height="82" fill="#ffe082" stroke="#ffb300" stroke-width="2"/>
        <rect x="20" y="102" width="38" height="14" rx="4" fill="#ef5350"/>
        <!-- 小花伞 -->
        <path d="M132 128 Q210 56 288 128 Z" fill="#ff4081" stroke="#c2185b" stroke-width="3"/>
        <circle cx="176" cy="108" r="8" fill="#ffeb3b"/><circle cx="212" cy="94" r="9" fill="#fff"/><circle cx="248" cy="109" r="8" fill="#80d8ff"/>
        <line x1="210" y1="128" x2="210" y2="194" stroke="#5d4037" stroke-width="4"/>
        <!-- 小红与小明并肩 -->
        <g transform="translate(178,194)">
          <circle cx="0" cy="-24" r="15" fill="#ffccbc"/><path d="M-15 -26 Q0 -42 15 -26 Z" fill="#212121"/>
          <circle cx="-4" cy="-24" r="2" fill="#000"/><circle cx="5" cy="-24" r="2" fill="#000"/>
          <path d="M-4 -17 Q1 -13 5 -17" stroke="#bf360c" stroke-width="2" fill="none"/>
          <rect x="-12" y="-9" width="24" height="30" rx="8" fill="#1e88e5"/>
          <rect x="-10" y="21" width="8" height="22" fill="#37474f"/><rect x="2" y="21" width="8" height="22" fill="#37474f"/>
        </g>
        <g transform="translate(232,196)">
          <circle cx="0" cy="-24" r="15" fill="#ffccbc"/><circle cx="-14" cy="-24" r="6" fill="#4e342e"/><circle cx="14" cy="-24" r="6" fill="#4e342e"/>
          <path d="M-15 -26 Q0 -42 15 -26 Z" fill="#4e342e"/>
          <circle cx="-5" cy="-24" r="2" fill="#000"/><circle cx="5" cy="-24" r="2" fill="#000"/>
          <path d="M-5 -17 Q0 -12 5 -17" stroke="#c62828" stroke-width="2" fill="none"/>
          <polygon points="-14,20 14,20 10,-9 -10,-9" fill="#ffca28"/>
          <line x1="-10" y1="0" x2="-22" y2="-4" stroke="#ffccbc" stroke-width="5" stroke-linecap="round"/>
          <rect x="-8" y="20" width="6" height="20" fill="#ef5350"/><rect x="2" y="20" width="6" height="20" fill="#ef5350"/>
        </g>
        <ellipse cx="320" cy="238" rx="44" ry="12" fill="#81d4fa" opacity="0.65"/>
      </svg>`;

    case 'ws2_market_fruit':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="270" fill="#fff8e1"/><rect y="188" width="420" height="82" fill="#d7ccc8"/>
        <!-- 彩色遮阳棚 -->
        <rect x="34" y="42" width="352" height="148" fill="#ffe0b2" stroke="#8d6e63" stroke-width="3"/>
        <polygon points="24,42 396,42 376,78 44,78" fill="#ef5350"/>
        <rect x="74" y="42" width="38" height="36" fill="#fff"/><rect x="150" y="42" width="38" height="36" fill="#fff"/>
        <rect x="226" y="42" width="38" height="36" fill="#fff"/><rect x="302" y="42" width="38" height="36" fill="#fff"/>
        <!-- 水果筐：红苹果与黄香蕉 -->
        <rect x="58" y="138" width="102" height="52" rx="8" fill="#8d6e63"/>
        <circle cx="80" cy="134" r="14" fill="#e53935"/><circle cx="108" cy="132" r="14" fill="#ef5350"/><circle cx="136" cy="135" r="14" fill="#e53935"/>
        <circle cx="94" cy="118" r="12" fill="#f44336"/><circle cx="122" cy="119" r="12" fill="#ef5350"/>
        <rect x="180" y="138" width="104" height="52" rx="8" fill="#795548"/>
        <path d="M196 138 Q210 112 238 122 Q216 126 206 142 Z" fill="#fdd835" stroke="#f9a825" stroke-width="2"/>
        <path d="M222 138 Q238 110 268 122 Q244 126 234 142 Z" fill="#ffeb3b" stroke="#f9a825" stroke-width="2"/>
        <!-- 妈妈和乐乐 -->
        <g transform="translate(154,200)">
          <circle cx="0" cy="-34" r="18" fill="#ffccbc"/><path d="M-18 -36 Q0 -58 18 -36 Z" fill="#4e342e"/>
          <circle cx="-6" cy="-34" r="2.2" fill="#000"/><circle cx="6" cy="-34" r="2.2" fill="#000"/>
          <path d="M-6 -26 Q0 -21 6 -26" stroke="#c62828" stroke-width="2" fill="none"/>
          <rect x="-18" y="-16" width="36" height="54" rx="12" fill="#ab47bc"/>
        </g>
        <g transform="translate(216,214)">
          <circle cx="0" cy="-22" r="14" fill="#ffccbc"/><path d="M-14 -24 Q0 -40 14 -24 Z" fill="#212121"/>
          <circle cx="-4" cy="-22" r="2" fill="#000"/><circle cx="5" cy="-22" r="2" fill="#000"/>
          <path d="M-4 -16 Q0 -12 5 -16" stroke="#bf360c" stroke-width="2" fill="none"/>
          <rect x="-12" y="-8" width="24" height="32" rx="8" fill="#29b6f6"/>
        </g>
        <g transform="translate(332,124)">
          <circle cx="0" cy="-16" r="15" fill="#ffccbc"/><path d="M-15 -18 Q0 -34 15 -18 Z" fill="#5d4037"/>
          <rect x="-16" y="0" width="32" height="44" rx="8" fill="#43a047"/>
        </g>
      </svg>`;

    case 'ws2_checkout_help':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="190" fill="#e8f5e9"/><rect y="190" width="420" height="80" fill="#eceff1"/>
        <rect x="26" y="102" width="136" height="90" rx="10" fill="#90a4ae" stroke="#455a64" stroke-width="3"/>
        <rect x="44" y="76" width="52" height="28" rx="4" fill="#263238"/><rect x="52" y="82" width="36" height="14" fill="#80d8ff"/>
        <!-- 滚落的橘子 -->
        <circle cx="206" cy="222" r="12" fill="#ff9800" stroke="#e65100" stroke-width="2"/>
        <circle cx="238" cy="236" r="12" fill="#ffa726" stroke="#e65100" stroke-width="2"/>
        <circle cx="286" cy="224" r="12" fill="#fb8c00" stroke="#e65100" stroke-width="2"/>
        <!-- 蹲下捡橘子的小男孩 -->
        <g transform="translate(216,184)">
          <circle cx="0" cy="-18" r="16" fill="#ffccbc"/><path d="M-16 -20 Q0 -38 16 -20 Z" fill="#212121"/>
          <circle cx="-5" cy="-18" r="2.2" fill="#000"/><circle cx="5" cy="-18" r="2.2" fill="#000"/>
          <path d="M-4 -11 Q0 -7 5 -11" stroke="#bf360c" stroke-width="2" fill="none"/>
          <rect x="-14" y="-2" width="28" height="26" rx="8" fill="#1e88e5"/>
          <path d="M12 10 L26 24" stroke="#ffccbc" stroke-width="6" stroke-linecap="round"/>
        </g>
        <!-- 微笑的老奶奶 -->
        <g transform="translate(322,162)">
          <circle cx="0" cy="-26" r="18" fill="#ffccbc"/><circle cx="0" cy="-42" r="10" fill="#cfd8dc"/>
          <path d="M-18 -26 Q0 -46 18 -26 Z" fill="#b0bec5"/>
          <circle cx="-6" cy="-26" r="2.2" fill="#263238"/><circle cx="6" cy="-26" r="2.2" fill="#263238"/>
          <path d="M-6 -18 Q0 -12 6 -18" stroke="#c62828" stroke-width="2" fill="none"/>
          <rect x="-18" y="-8" width="36" height="58" rx="12" fill="#ff7043"/>
        </g>
        <!-- 购物袋（牛奶面包） -->
        <rect x="276" y="160" width="28" height="34" rx="4" fill="#ffe082" stroke="#ffa000" stroke-width="2"/>
      </svg>`;

    case 'ws3_desk_blocks':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="270" fill="#e8eaf6"/>
        <rect x="28" y="24" width="120" height="90" rx="8" fill="#90caf9" stroke="#fff" stroke-width="5"/>
        <rect x="40" y="164" width="340" height="22" rx="6" fill="#8d6e63"/><rect x="64" y="186" width="18" height="84" fill="#6d4c41"/><rect x="338" y="186" width="18" height="84" fill="#6d4c41"/>
        <!-- 整齐的 3 排积木阵 -->
        <g>
          <rect x="92" y="138" width="28" height="26" rx="4" fill="#ef5350"/><rect x="128" y="138" width="28" height="26" rx="4" fill="#ffca28"/><rect x="164" y="138" width="28" height="26" rx="4" fill="#29b6f6"/><rect x="200" y="138" width="28" height="26" rx="4" fill="#66bb6a"/>
          <rect x="92" y="106" width="28" height="26" rx="4" fill="#ab47bc"/><rect x="128" y="106" width="28" height="26" rx="4" fill="#ef5350"/><rect x="164" y="106" width="28" height="26" rx="4" fill="#ffca28"/><rect x="200" y="106" width="28" height="26" rx="4" fill="#29b6f6"/>
          <polygon points="106,82 92,106 120,106" fill="#ffd54f"/><polygon points="214,82 200,106 228,106" fill="#ef5350"/>
        </g>
        <!-- 小男孩专心搭积木 -->
        <g transform="translate(304,132)">
          <circle cx="0" cy="-24" r="20" fill="#ffccbc"/><path d="M-20 -26 Q0 -50 20 -26 Z" fill="#212121"/>
          <circle cx="-6" cy="-24" r="2.5" fill="#000"/><circle cx="6" cy="-24" r="2.5" fill="#000"/>
          <path d="M-6 -15 Q0 -10 6 -15" stroke="#bf360c" stroke-width="2" fill="none"/>
          <rect x="-18" y="-4" width="36" height="36" rx="10" fill="#1e88e5"/>
          <path d="M-16 10 L-56 4" stroke="#ffccbc" stroke-width="7" stroke-linecap="round"/>
        </g>
      </svg>`;

    case 'ws3_bakery_share':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="270" fill="#fff3e0"/>
        <ellipse cx="210" cy="212" rx="176" ry="44" fill="#a1887f" stroke="#5d4037" stroke-width="4"/>
        <!-- 3 盘每盘 2 个草莓纸杯蛋糕 -->
        <g transform="translate(118,186)">
          <ellipse cx="0" cy="8" rx="42" ry="14" fill="#fff" stroke="#cfd8dc" stroke-width="2"/>
          <polygon points="-24,6 -10,6 -14,-12 -20,-12" fill="#f48fb1"/><circle cx="-17" cy="-14" r="8" fill="#fff3e0"/><circle cx="-17" cy="-20" r="4" fill="#e53935"/>
          <polygon points="10,6 24,6 20,-12 14,-12" fill="#f48fb1"/><circle cx="17" cy="-14" r="8" fill="#fff3e0"/><circle cx="17" cy="-20" r="4" fill="#e53935"/>
        </g>
        <g transform="translate(210,196)">
          <ellipse cx="0" cy="8" rx="42" ry="14" fill="#fff" stroke="#cfd8dc" stroke-width="2"/>
          <polygon points="-24,6 -10,6 -14,-12 -20,-12" fill="#ffca28"/><circle cx="-17" cy="-14" r="8" fill="#fff3e0"/><circle cx="-17" cy="-20" r="4" fill="#e53935"/>
          <polygon points="10,6 24,6 20,-12 14,-12" fill="#ffca28"/><circle cx="17" cy="-14" r="8" fill="#fff3e0"/><circle cx="17" cy="-20" r="4" fill="#e53935"/>
        </g>
        <g transform="translate(302,186)">
          <ellipse cx="0" cy="8" rx="42" ry="14" fill="#fff" stroke="#cfd8dc" stroke-width="2"/>
          <polygon points="-24,6 -10,6 -14,-12 -20,-12" fill="#90caf9"/><circle cx="-17" cy="-14" r="8" fill="#fff3e0"/><circle cx="-17" cy="-20" r="4" fill="#e53935"/>
          <polygon points="10,6 24,6 20,-12 14,-12" fill="#90caf9"/><circle cx="17" cy="-14" r="8" fill="#fff3e0"/><circle cx="17" cy="-20" r="4" fill="#e53935"/>
        </g>
        <!-- 外公 / 孩子 / 妈妈 -->
        <g transform="translate(116,118)"><circle cx="0" cy="-12" r="22" fill="#ffccbc"/><path d="M-22 -14 Q0 -40 22 -14 Z" fill="#cfd8dc"/><rect x="-20" y="10" width="40" height="44" rx="12" fill="#546e7a"/><circle cx="-7" cy="-12" r="2.5" fill="#000"/><circle cx="7" cy="-12" r="2.5" fill="#000"/><path d="M-7 -3 Q0 3 7 -3" stroke="#bf360c" stroke-width="2.5" fill="none"/></g>
        <g transform="translate(210,126)"><circle cx="0" cy="-10" r="19" fill="#ffccbc"/><path d="M-19 -12 Q0 -34 19 -12 Z" fill="#212121"/><rect x="-18" y="9" width="36" height="42" rx="10" fill="#1e88e5"/><circle cx="-6" cy="-10" r="2.3" fill="#000"/><circle cx="6" cy="-10" r="2.3" fill="#000"/><path d="M-6 -2 Q0 4 6 -2" stroke="#c62828" stroke-width="2" fill="none"/></g>
        <g transform="translate(304,118)"><circle cx="0" cy="-12" r="21" fill="#ffccbc"/><path d="M-21 -14 Q0 -38 21 -14 Z" fill="#4e342e"/><rect x="-20" y="10" width="40" height="44" rx="12" fill="#ec407a"/><circle cx="-7" cy="-12" r="2.3" fill="#000"/><circle cx="7" cy="-12" r="2.3" fill="#000"/><path d="M-6 -3 Q0 3 6 -3" stroke="#c62828" stroke-width="2" fill="none"/></g>
      </svg>`;

    case 'ws4_classroom_clean':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="196" fill="#fffde7"/><rect y="196" width="420" height="74" fill="#ffe0b2"/>
        <!-- 大黑板 -->
        <rect x="78" y="28" width="264" height="114" rx="8" fill="#1b5e20" stroke="#795548" stroke-width="8"/>
        <text x="210" y="88" font-size="22" font-weight="bold" fill="#e8f5e9" text-anchor="middle">值日生真棒！</text>
        <!-- 女孩踮脚擦黑板 -->
        <g transform="translate(278,162)">
          <circle cx="0" cy="-22" r="15" fill="#ffccbc"/><circle cx="-14" cy="-22" r="6" fill="#4e342e"/><circle cx="14" cy="-22" r="6" fill="#4e342e"/>
          <path d="M-15 -24 Q0 -40 15 -24 Z" fill="#4e342e"/>
          <polygon points="-14,22 14,22 10,-8 -10,-8" fill="#ff7043"/>
          <path d="M-10 -2 L-24 -28" stroke="#ffccbc" stroke-width="5.5" stroke-linecap="round"/>
          <rect x="-34" y="-36" width="18" height="10" rx="2" fill="#ffd54f"/>
          <rect x="-8" y="22" width="6" height="22" fill="#ffccbc"/><rect x="2" y="22" width="6" height="22" fill="#ffccbc"/>
        </g>
        <!-- 男孩认真扫地 -->
        <g transform="translate(148,184)">
          <circle cx="0" cy="-24" r="16" fill="#ffccbc"/><path d="M-16 -26 Q0 -44 16 -26 Z" fill="#212121"/>
          <circle cx="-5" cy="-24" r="2" fill="#000"/><circle cx="5" cy="-24" r="2" fill="#000"/>
          <rect x="-13" y="-8" width="26" height="30" rx="8" fill="#29b6f6"/>
          <rect x="-9" y="22" width="7" height="20" fill="#37474f"/><rect x="2" y="22" width="7" height="20" fill="#37474f"/>
          <line x1="-18" y1="-16" x2="22" y2="38" stroke="#8d6e63" stroke-width="4.5" stroke-linecap="round"/>
          <polygon points="16,34 38,34 42,50 12,50" fill="#ffd54f"/>
        </g>
      </svg>`;

    case 'ws4_home_dinner':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="270" fill="#fff8e1"/>
        <circle cx="210" cy="40" r="22" fill="#ffe082"/><line x1="210" y1="0" x2="210" y2="20" stroke="#795548" stroke-width="4"/>
        <rect x="64" y="168" width="292" height="24" rx="8" fill="#8d6e63"/><rect x="92" y="192" width="18" height="78" fill="#6d4c41"/><rect x="310" y="192" width="18" height="78" fill="#6d4c41"/>
        <!-- 热气腾腾饭菜与碗筷 -->
        <ellipse cx="164" cy="166" rx="34" ry="11" fill="#fff" stroke="#cfd8dc" stroke-width="2"/><ellipse cx="164" cy="163" rx="24" ry="7" fill="#66bb6a"/>
        <ellipse cx="266" cy="166" rx="30" ry="10" fill="#fff" stroke="#cfd8dc" stroke-width="2"/><ellipse cx="266" cy="163" rx="20" ry="6" fill="#ff7043"/>
        <path d="M158 148 Q152 134 160 120 M174 148 Q168 134 176 120" stroke="#bdbdbd" stroke-width="2.5" fill="none"/>
        <!-- Haley 端碗 -->
        <g transform="translate(210,126)">
          <circle cx="0" cy="-16" r="19" fill="#ffccbc"/><path d="M-19 -18 Q0 -40 19 -18 Z" fill="#212121"/>
          <circle cx="-6" cy="-16" r="2.3" fill="#000"/><circle cx="6" cy="-16" r="2.3" fill="#000"/>
          <path d="M-5 -8 Q0 -2 5 -8" stroke="#c62828" stroke-width="2.2" fill="none"/>
          <rect x="-18" y="3" width="36" height="40" rx="10" fill="#1e88e5"/>
          <rect x="-24" y="18" width="48" height="12" rx="6" fill="#ffd54f"/>
        </g>
        <!-- 外公竖大拇指 -->
        <g transform="translate(106,120)">
          <circle cx="0" cy="-14" r="20" fill="#ffccbc"/><path d="M-20 -16 Q0 -38 20 -16 Z" fill="#cfd8dc"/>
          <circle cx="-6" cy="-14" r="2.3" fill="#000"/><circle cx="6" cy="-14" r="2.3" fill="#000"/>
          <path d="M-6 -5 Q0 1 6 -5" stroke="#bf360c" stroke-width="2" fill="none"/>
          <rect x="-19" y="6" width="38" height="44" rx="10" fill="#00897b"/>
          <text x="34" y="18" font-size="24">👍</text>
        </g>
      </svg>`;

    case 'ws5_trash_sort':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="184" fill="#e1f5fe"/><rect y="184" width="420" height="86" fill="#a5d6a7"/>
        <!-- 蓝色可回收桶 & 绿色厨余桶 -->
        <rect x="192" y="118" width="74" height="106" rx="10" fill="#1976d2" stroke="#0d47a1" stroke-width="3"/>
        <rect x="184" y="108" width="90" height="18" rx="6" fill="#42a5f5"/>
        <text x="229" y="168" font-size="14" font-weight="bold" fill="#fff" text-anchor="middle">可回收</text>
        <rect x="288" y="124" width="74" height="100" rx="10" fill="#388e3c" stroke="#1b5e20" stroke-width="3"/>
        <rect x="280" y="114" width="90" height="18" rx="6" fill="#66bb6a"/>
        <text x="325" y="170" font-size="14" font-weight="bold" fill="#fff" text-anchor="middle">厨余</text>
        <!-- 小女孩把塑料瓶放进蓝色桶 -->
        <g transform="translate(116,164)">
          <circle cx="0" cy="-26" r="18" fill="#ffccbc"/><circle cx="-17" cy="-26" r="7" fill="#4e342e"/><circle cx="17" cy="-26" r="7" fill="#4e342e"/>
          <path d="M-18 -28 Q0 -46 18 -28 Z" fill="#4e342e"/>
          <circle cx="-6" cy="-26" r="2.2" fill="#000"/><circle cx="6" cy="-26" r="2.2" fill="#000"/>
          <path d="M-5 -18 Q0 -13 5 -18" stroke="#c62828" stroke-width="2" fill="none"/>
          <polygon points="-18,30 18,30 12,-8 -12,-8" fill="#ff7043"/>
          <path d="M12 -2 L82 -44" stroke="#ffccbc" stroke-width="7" stroke-linecap="round"/>
          <rect x="82" y="-58" width="14" height="24" rx="4" fill="#b3e5fc" stroke="#0288d1" stroke-width="2"/>
          <rect x="-10" y="30" width="8" height="26" fill="#ffccbc"/><rect x="2" y="30" width="8" height="26" fill="#ffccbc"/>
        </g>
      </svg>`;

    case 'ws5_tidy_room':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="270" fill="#f3e5f5"/>
        <!-- 书架整齐叠放 -->
        <rect x="34" y="42" width="110" height="162" rx="8" fill="#8d6e63" stroke="#5d4037" stroke-width="3"/>
        <rect x="44" y="68" width="16" height="44" fill="#ef5350"/><rect x="64" y="64" width="16" height="48" fill="#29b6f6"/><rect x="84" y="70" width="16" height="42" fill="#ffca28"/><rect x="104" y="62" width="18" height="50" fill="#66bb6a"/>
        <!-- 书桌与笔筒 -->
        <rect x="164" y="152" width="222" height="18" rx="5" fill="#a1887f"/>
        <rect x="190" y="116" width="34" height="36" rx="5" fill="#ffca28"/><line x1="198" y1="96" x2="202" y2="116" stroke="#ef5350" stroke-width="5"/><line x1="212" y1="94" x2="210" y2="116" stroke="#1e88e5" stroke-width="5"/>
        <!-- 蓝色收纳箱装玩具 -->
        <rect x="292" y="178" width="90" height="54" rx="8" fill="#42a5f5" stroke="#1565c0" stroke-width="3"/>
        <text x="337" y="210" font-size="14" font-weight="bold" fill="#fff" text-anchor="middle">玩具箱</text>
        <!-- 神气的小男孩 -->
        <g transform="translate(242,108)">
          <circle cx="0" cy="-22" r="19" fill="#ffccbc"/><path d="M-19 -24 Q0 -44 19 -24 Z" fill="#212121"/>
          <circle cx="-6" cy="-22" r="2.3" fill="#000"/><circle cx="6" cy="-22" r="2.3" fill="#000"/>
          <path d="M-6 -14 Q0 -8 6 -14" stroke="#bf360c" stroke-width="2" fill="none"/>
          <rect x="-16" y="-2" width="32" height="42" rx="10" fill="#00acc1"/>
        </g>
      </svg>`;

    case 'ws6_lantern_row':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="wn6" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1a237e"/><stop offset="100%" stop-color="#3949ab"/></linearGradient></defs>
        <rect width="420" height="270" fill="url(#wn6)"/>
        <circle cx="66" cy="40" r="20" fill="#fff59d"/><circle cx="360" cy="34" r="3" fill="#fff"/><circle cx="290" cy="52" r="2.5" fill="#fff"/><circle cx="160" cy="28" r="2.5" fill="#fff"/>
        <rect y="196" width="420" height="74" fill="#263238"/>
        <path d="M0 98 Q210 128 420 98" stroke="#ffd54f" stroke-width="3" fill="none"/>
        <!-- 红 黄 蓝 红 黄 蓝 规律灯笼 -->
        <g>
          <ellipse cx="48" cy="132" rx="22" ry="26" fill="#ef5350" stroke="#ffd54f" stroke-width="2.5"/>
          <ellipse cx="114" cy="140" rx="22" ry="26" fill="#ffca28" stroke="#fff" stroke-width="2.5"/>
          <ellipse cx="180" cy="144" rx="22" ry="26" fill="#29b6f6" stroke="#ffd54f" stroke-width="2.5"/>
          <ellipse cx="246" cy="144" rx="22" ry="26" fill="#ef5350" stroke="#ffd54f" stroke-width="2.5"/>
          <ellipse cx="312" cy="140" rx="22" ry="26" fill="#ffca28" stroke="#fff" stroke-width="2.5"/>
          <ellipse cx="378" cy="132" rx="22" ry="26" fill="#29b6f6" stroke="#ffd54f" stroke-width="2.5"/>
        </g>
        <g stroke="#ffd54f" stroke-width="3">
          <line x1="48" y1="158" x2="48" y2="176"/><line x1="114" y1="166" x2="114" y2="184"/><line x1="180" y1="170" x2="180" y2="188"/>
          <line x1="246" y1="170" x2="246" y2="188"/><line x1="312" y1="166" x2="312" y2="184"/><line x1="378" y1="158" x2="378" y2="176"/>
        </g>
        <circle cx="148" cy="232" r="14" fill="#ffccbc"/><circle cx="272" cy="234" r="13" fill="#ffccbc"/>
      </svg>`;

    case 'ws6_library_borrow':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="270" fill="#e8f5e9"/>
        <rect x="26" y="34" width="120" height="160" rx="6" fill="#8d6e63"/>
        <rect x="38" y="54" width="96" height="28" fill="#5d4037"/><rect x="38" y="102" width="96" height="28" fill="#5d4037"/>
        <rect x="44" y="58" width="14" height="24" fill="#ef5350"/><rect x="62" y="58" width="14" height="24" fill="#29b6f6"/><rect x="80" y="58" width="14" height="24" fill="#ffca28"/>
        <!-- 服务台与阿姨 -->
        <rect x="190" y="148" width="198" height="76" rx="8" fill="#a1887f" stroke="#5d4037" stroke-width="3"/>
        <text x="289" y="192" font-size="16" font-weight="bold" fill="#fffde7" text-anchor="middle">借阅服务台</text>
        <g transform="translate(310,114)">
          <circle cx="0" cy="-14" r="19" fill="#ffccbc"/><path d="M-19 -16 Q0 -38 19 -16 Z" fill="#4e342e"/>
          <circle cx="-6" cy="-14" r="2.2" fill="#000"/><circle cx="6" cy="-14" r="2.2" fill="#000"/>
          <path d="M-6 -6 Q0 0 6 -6" stroke="#c62828" stroke-width="2" fill="none"/>
          <rect x="-18" y="5" width="36" height="29" rx="8" fill="#43a047"/>
        </g>
        <!-- 小明双手捧恐龙书 -->
        <g transform="translate(216,128)">
          <circle cx="0" cy="-14" r="17" fill="#ffccbc"/><path d="M-17 -16 Q0 -34 17 -16 Z" fill="#212121"/>
          <circle cx="-5" cy="-14" r="2" fill="#000"/><circle cx="5" cy="-14" r="2" fill="#000"/>
          <rect x="-14" y="3" width="28" height="26" rx="8" fill="#1e88e5"/>
          <rect x="10" y="0" width="28" height="22" rx="3" fill="#ffca28" stroke="#f57f17" stroke-width="2"/>
        </g>
      </svg>`;

    case 'ws7_badminton_play':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="wb7" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffb74d"/><stop offset="100%" stop-color="#fff3e0"/></linearGradient></defs>
        <rect width="420" height="176" fill="url(#wb7)"/><rect y="176" width="420" height="94" fill="#4caf50"/>
        <!-- 球网 -->
        <line x1="252" y1="146" x2="252" y2="232" stroke="#fff" stroke-width="4"/>
        <rect x="252" y="150" width="142" height="28" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="6 4"/>
        <!-- 飞起的白色羽毛球 -->
        <g transform="translate(228,80) rotate(-32)">
          <circle cx="0" cy="0" r="7" fill="#fff" stroke="#d32f2f" stroke-width="2"/>
          <polygon points="0,-6 24,-14 24,14 0,6" fill="#ffffff" stroke="#b0bec5" stroke-width="1.5"/>
        </g>
        <!-- Haley 帅气跳起挥拍 -->
        <g transform="translate(132,162)">
          <circle cx="0" cy="-28" r="19" fill="#ffccbc"/><path d="M-19 -30 Q0 -50 19 -30 Z" fill="#212121"/>
          <circle cx="-6" cy="-28" r="2.4" fill="#000"/><circle cx="6" cy="-28" r="2.4" fill="#000"/>
          <path d="M-6 -19 Q0 -14 6 -19" stroke="#bf360c" stroke-width="2" fill="none"/>
          <rect x="-15" y="-9" width="30" height="36" rx="9" fill="#e53935"/>
          <path d="M-8 27 L-18 52 M8 27 L20 48" stroke="#1e88e5" stroke-width="8" stroke-linecap="round"/>
          <!-- 球拍 -->
          <line x1="14" y1="-2" x2="62" y2="-48" stroke="#37474f" stroke-width="4" stroke-linecap="round"/>
          <ellipse cx="74" cy="-60" rx="18" ry="22" transform="rotate(42 74 -60)" fill="none" stroke="#00b0ff" stroke-width="4"/>
        </g>
      </svg>`;

    case 'ws7_snow_victory':
    default:
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="wa7" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#0d1b2a"/><stop offset="55%" stop-color="#1b3b6f"/><stop offset="100%" stop-color="#4fc3f7"/></linearGradient></defs>
        <rect width="420" height="196" fill="url(#wa7)"/><rect y="196" width="420" height="74" fill="#e0f7fa"/>
        <!-- 五彩极光 -->
        <path d="M0 78 Q120 18 220 68 T420 40 L420 96 Q240 120 0 110 Z" fill="#00e676" opacity="0.34"/>
        <path d="M0 54 Q140 8 280 58 T420 26 L420 66 Q260 96 0 78 Z" fill="#7c4dff" opacity="0.28"/>
        <!-- 发光极光星钻 -->
        <polygon points="210,82 232,112 210,142 188,112" fill="#80d8ff" stroke="#fff" stroke-width="3"/>
        <circle cx="210" cy="112" r="32" fill="#e0f7fa" opacity="0.28"/>
        <!-- Super Haley & Roxy 击掌庆祝 -->
        <g transform="translate(148,176)">
          <circle cx="0" cy="-26" r="19" fill="#ffccbc"/><path d="M-19 -28 Q0 -48 19 -28 Z" fill="#212121"/>
          <circle cx="-6" cy="-26" r="2.4" fill="#000"/><circle cx="6" cy="-26" r="2.4" fill="#000"/>
          <path d="M-6 -18 Q0 -12 6 -18" stroke="#bf360c" stroke-width="2" fill="none"/>
          <rect x="-16" y="-7" width="32" height="38" rx="9" fill="#1565c0"/>
          <polygon points="0,-2 10,6 0,18 -10,6" fill="#ffd54f"/>
          <path d="M16 -2 L56 -32" stroke="#e53935" stroke-width="7" stroke-linecap="round"/>
        </g>
        <g transform="translate(272,178)">
          <circle cx="0" cy="-24" r="18" fill="#ffccbc"/><rect x="-18" y="-31" width="36" height="10" rx="5" fill="#263238"/>
          <circle cx="-6" cy="-26" r="2.4" fill="#fff"/><circle cx="6" cy="-26" r="2.4" fill="#fff"/>
          <polygon points="-18,32 18,32 12,-7 -12,-7" fill="#29b6f6"/>
          <path d="M-12 -2 L-56 -34" stroke="#ef5350" stroke-width="7" stroke-linecap="round"/>
        </g>
        <circle cx="210" cy="142" r="14" fill="#ffea00" opacity="0.85"/>
      </svg>`;
  }
}
