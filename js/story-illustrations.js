// ============================================================================
// story-illustrations.js — 二年级语文“看图说话 & 讲故事”7幅彩色儿童绘本 SVG 插画
// 特点：时间天气、地点道具、人物/动物动作与表情细节清晰，便于孩子抓四要素开口表达
// ============================================================================

export function renderStoryIllustrationSvg(sceneKey) {
  switch (sceneKey) {
    case 'pond_tadpoles':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="sky1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#81d4fa"/><stop offset="100%" stop-color="#e1f5fe"/></linearGradient>
          <linearGradient id="water1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4dd0e1"/><stop offset="100%" stop-color="#00838f"/></linearGradient>
        </defs>
        <rect width="420" height="145" fill="url(#sky1)"/>
        <rect y="140" width="420" height="130" fill="url(#water1)"/>
        <!-- 春天太阳与白云 -->
        <circle cx="62" cy="48" r="26" fill="#ffeb3b" stroke="#ffb300" stroke-width="3"/>
        <g stroke="#ffb300" stroke-width="3" stroke-linecap="round">
          <line x1="62" y1="12" x2="62" y2="18"/><line x1="62" y1="78" x2="62" y2="84"/>
          <line x1="26" y1="48" x2="32" y2="48"/><line x1="92" y1="48" x2="98" y2="48"/>
        </g>
        <ellipse cx="195" cy="46" rx="34" ry="14" fill="#ffffff" opacity="0.92"/>
        <ellipse cx="216" cy="40" rx="22" ry="12" fill="#ffffff" opacity="0.92"/>
        <!-- 远山与柳条 -->
        <path d="M0 142 Q90 92 180 142 T360 142 L420 142 L420 150 L0 150 Z" fill="#81c784"/>
        <path d="M360 0 Q345 62 332 108" stroke="#43a047" stroke-width="4" fill="none"/>
        <path d="M384 0 Q374 58 364 115" stroke="#66bb6a" stroke-width="3.5" fill="none"/>
        <!-- 碧绿大荷叶与粉荷花 -->
        <ellipse cx="282" cy="196" rx="76" ry="28" fill="#2e7d32"/>
        <ellipse cx="282" cy="193" rx="68" ry="23" fill="#4caf50"/>
        <polygon points="282,193 346,184 352,202" fill="#26a69a"/>
        <g transform="translate(342,158)">
          <ellipse cx="-10" cy="6" rx="10" ry="16" fill="#f48fb1" transform="rotate(-24)"/>
          <ellipse cx="10" cy="6" rx="10" ry="16" fill="#f48fb1" transform="rotate(24)"/>
          <ellipse cx="0" cy="2" rx="10" ry="18" fill="#f06292"/>
          <circle cx="0" cy="10" r="6" fill="#ffd54f"/>
        </g>
        <!-- 青蛙妈妈 -->
        <g transform="translate(275,168)">
          <ellipse cx="0" cy="12" rx="28" ry="20" fill="#43a047"/>
          <ellipse cx="0" cy="16" rx="18" ry="12" fill="#c8e6c9"/>
          <circle cx="-13" cy="-8" r="10" fill="#43a047"/><circle cx="13" cy="-8" r="10" fill="#43a047"/>
          <circle cx="-13" cy="-9" r="6" fill="#ffffff"/><circle cx="13" cy="-9" r="6" fill="#ffffff"/>
          <circle cx="-14" cy="-9" r="3" fill="#1a237e"/><circle cx="12" cy="-9" r="3" fill="#1a237e"/>
          <path d="M-12 5 Q0 15 12 5" stroke="#1b5e20" stroke-width="3" fill="none" stroke-linecap="round"/>
        </g>
        <!-- 两只开心的游动小蝌蚪 -->
        <g transform="translate(110,206)">
          <path d="M-24 2 Q-12 -6 -4 0" stroke="#263238" stroke-width="4" fill="none" stroke-linecap="round"/>
          <ellipse cx="4" cy="0" rx="13" ry="9" fill="#263238"/>
          <circle cx="9" cy="-2" r="2.5" fill="#ffffff"/><circle cx="10" cy="-2" r="1.2" fill="#000"/>
        </g>
        <g transform="translate(158,224)">
          <path d="M-22 3 Q-10 -5 -3 0" stroke="#263238" stroke-width="4" fill="none" stroke-linecap="round"/>
          <ellipse cx="4" cy="0" rx="12" ry="8.5" fill="#263238"/>
          <circle cx="9" cy="-2" r="2.5" fill="#ffffff"/><circle cx="10" cy="-2" r="1.2" fill="#000"/>
        </g>
        <!-- 水波纹 -->
        <path d="M72 242 Q96 236 120 242 M210 248 Q240 242 270 248" stroke="#b2ebf2" stroke-width="2.5" fill="none" opacity="0.7"/>
      </svg>`;

    case 'autumn_leaves':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffe0b2"/><stop offset="100%" stop-color="#fff8e1"/></linearGradient>
        </defs>
        <rect width="420" height="150" fill="url(#sky2)"/>
        <rect y="145" width="420" height="125" fill="#d7ccc8"/>
        <path d="M0 145 Q210 128 420 145 L420 175 L0 175 Z" fill="#a5d6a7"/>
        <!-- 秋天银杏树与红枫树 -->
        <rect x="44" y="68" width="18" height="86" fill="#6d4c41"/>
        <circle cx="53" cy="64" r="38" fill="#ffb300"/><circle cx="80" cy="74" r="26" fill="#ffca28"/>
        <rect x="348" y="72" width="18" height="82" fill="#5d4037"/>
        <circle cx="356" cy="66" r="36" fill="#ef5350"/><circle cx="328" cy="78" r="24" fill="#ff7043"/>
        <!-- 飘落的叶子 -->
        <polygon points="150,48 162,56 154,66 144,58" fill="#ffb300"/>
        <polygon points="262,54 274,60 266,72 256,64" fill="#ef5350"/>
        <!-- 水洼 -->
        <ellipse cx="242" cy="222" rx="88" ry="26" fill="#4fc3f7" stroke="#29b6f6" stroke-width="3"/>
        <!-- 金黄银杏叶小桥 -->
        <path d="M180 220 Q242 198 298 220 Q242 238 180 220 Z" fill="#ffca28" stroke="#f57f17" stroke-width="2.5"/>
        <!-- 排队过桥的小蚂蚁 -->
        <g transform="translate(228,214)">
          <circle cx="-8" cy="0" r="4" fill="#3e2723"/><circle cx="0" cy="0" r="3.5" fill="#3e2723"/><circle cx="7" cy="-1" r="4" fill="#3e2723"/>
          <path d="M9 -4 L13 -8 M9 -2 L14 -3" stroke="#3e2723" stroke-width="1.5"/>
        </g>
        <g transform="translate(174,228)">
          <circle cx="-7" cy="0" r="3.5" fill="#3e2723"/><circle cx="0" cy="0" r="3" fill="#3e2723"/><circle cx="6" cy="-1" r="3.5" fill="#3e2723"/>
        </g>
        <!-- 蹲着搭桥的善良小男孩 -->
        <g transform="translate(125,184)">
          <circle cx="0" cy="-26" r="20" fill="#ffccbc"/>
          <path d="M-20 -28 Q0 -52 20 -28 Q10 -38 -20 -28 Z" fill="#3e2723"/>
          <circle cx="-6" cy="-26" r="2.5" fill="#212121"/><circle cx="6" cy="-26" r="2.5" fill="#212121"/>
          <path d="M-5 -18 Q0 -13 6 -18" stroke="#bf360c" stroke-width="2" fill="none"/>
          <rect x="-16" y="-6" width="32" height="34" rx="10" fill="#1e88e5"/>
          <path d="M14 4 L48 26" stroke="#ffccbc" stroke-width="8" stroke-linecap="round"/>
          <rect x="-14" y="24" width="28" height="18" rx="6" fill="#37474f"/>
        </g>
      </svg>`;

    case 'mountain_waterfall':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="sky3" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#29b6f6"/><stop offset="100%" stop-color="#b3e5fc"/></linearGradient>
        </defs>
        <rect width="420" height="270" fill="url(#sky3)"/>
        <circle cx="356" cy="46" r="24" fill="#ffeb3b"/>
        <!-- 壮丽高山 -->
        <polygon points="0,270 115,62 248,270" fill="#546e7a"/>
        <polygon points="150,270 288,46 420,270" fill="#455a64"/>
        <polygon points="225,270 288,46 346,270" fill="#607d8b"/>
        <!-- 飞流直下的瀑布 -->
        <rect x="266" y="76" width="38" height="156" rx="12" fill="#e1f5fe"/>
        <line x1="276" y1="84" x2="276" y2="220" stroke="#81d4fa" stroke-width="4" stroke-dasharray="14 8"/>
        <line x1="292" y1="92" x2="292" y2="224" stroke="#4fc3f7" stroke-width="4" stroke-dasharray="12 10"/>
        <!-- 底部洁白水花 -->
        <circle cx="268" cy="228" r="14" fill="#ffffff" opacity="0.92"/>
        <circle cx="288" cy="232" r="18" fill="#ffffff" opacity="0.95"/>
        <circle cx="308" cy="228" r="14" fill="#ffffff" opacity="0.92"/>
        <!-- 五彩彩虹 -->
        <path d="M180 190 A90 90 0 0 1 348 166" fill="none" stroke="#ff5252" stroke-width="5" opacity="0.8"/>
        <path d="M185 194 A85 85 0 0 1 344 171" fill="none" stroke="#ffca28" stroke-width="5" opacity="0.8"/>
        <path d="M190 198 A80 80 0 0 1 340 176" fill="none" stroke="#66bb6a" stroke-width="5" opacity="0.8"/>
        <path d="M195 202 A75 75 0 0 1 336 181" fill="none" stroke="#42a5f5" stroke-width="5" opacity="0.8"/>
        <!-- 观景台栏杆 -->
        <rect x="0" y="218" width="210" height="52" fill="#8d6e63"/>
        <rect x="0" y="210" width="214" height="10" rx="4" fill="#5d4037"/>
        <!-- 爸爸与欢呼的乐乐 -->
        <g transform="translate(66,180)">
          <circle cx="0" cy="-22" r="16" fill="#ffccbc"/>
          <rect x="-14" y="-6" width="28" height="40" rx="8" fill="#1565c0"/>
          <path d="M12 2 L32 -12" stroke="#ffccbc" stroke-width="6" stroke-linecap="round"/>
        </g>
        <g transform="translate(128,194)">
          <circle cx="0" cy="-18" r="13" fill="#ffccbc"/>
          <rect x="-11" y="-5" width="22" height="28" rx="7" fill="#ff7043"/>
          <path d="M-10 -2 L-24 -22 M10 -2 L28 -22" stroke="#ffccbc" stroke-width="5" stroke-linecap="round"/>
        </g>
      </svg>`;

    case 'frog_jumps_out':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="sky4" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#42a5f5"/><stop offset="100%" stop-color="#e3f2fd"/></linearGradient>
        </defs>
        <rect width="420" height="162" fill="url(#sky4)"/>
        <rect y="158" width="420" height="112" fill="#81c784"/>
        <!-- 无边无际蓝天白云与太阳 -->
        <circle cx="348" cy="48" r="24" fill="#ffd54f"/>
        <ellipse cx="96" cy="48" rx="38" ry="14" fill="#fff" opacity="0.95"/>
        <ellipse cx="220" cy="38" rx="46" ry="16" fill="#fff" opacity="0.92"/>
        <!-- 蜿蜒小河与鲜花 -->
        <path d="M270 158 Q310 198 286 270 L345 270 Q360 200 326 158 Z" fill="#4fc3f7"/>
        <circle cx="52" cy="216" r="7" fill="#f06292"/><circle cx="78" cy="236" r="6" fill="#ffeb3b"/><circle cx="372" cy="222" r="7" fill="#ff7043"/>
        <!-- 石头古井 -->
        <ellipse cx="164" cy="186" rx="58" ry="18" fill="#546e7a"/>
        <rect x="106" y="186" width="116" height="62" fill="#78909c"/>
        <ellipse cx="164" cy="186" rx="44" ry="12" fill="#1c313a"/>
        <!-- 跳到井沿吃惊抬头看天的小青蛙 -->
        <g transform="translate(164,158)">
          <ellipse cx="0" cy="8" rx="22" ry="16" fill="#43a047"/>
          <ellipse cx="0" cy="12" rx="14" ry="10" fill="#dcedc8"/>
          <circle cx="-10" cy="-10" r="9" fill="#43a047"/><circle cx="10" cy="-10" r="9" fill="#43a047"/>
          <circle cx="-10" cy="-11" r="6" fill="#fff"/><circle cx="10" cy="-11" r="6" fill="#fff"/>
          <circle cx="-10" cy="-13" r="3" fill="#000"/><circle cx="10" cy="-13" r="3" fill="#000"/>
          <circle cx="0" cy="4" r="5" fill="#b71c1c"/>
        </g>
        <!-- 枝头欢唱的蓝色小鸟 -->
        <g transform="translate(274,104)">
          <ellipse cx="0" cy="0" rx="18" ry="12" fill="#29b6f6"/>
          <circle cx="-12" cy="-6" r="10" fill="#29b6f6"/>
          <polygon points="-22,-6 -31,-3 -22,0" fill="#ffb300"/>
          <circle cx="-14" cy="-8" r="2.2" fill="#000"/>
          <path d="M6 -6 L24 -18 L18 0 Z" fill="#0288d1"/>
        </g>
      </svg>`;

    case 'morning_fog_school':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="sky5" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#cfd8dc"/><stop offset="100%" stop-color="#81d4fa"/></linearGradient>
        </defs>
        <rect width="420" height="170" fill="url(#sky5)"/>
        <rect y="168" width="420" height="102" fill="#a5d6a7"/>
        <rect y="206" width="420" height="46" fill="#90a4ae"/>
        <!-- 右边升起的红太阳 -->
        <circle cx="348" cy="60" r="28" fill="#ff7043"/>
        <circle cx="348" cy="60" r="22" fill="#ffca28"/>
        <!-- 拱形石桥 -->
        <path d="M126 206 Q204 148 282 206 Z" fill="#b0bec5" stroke="#607d8b" stroke-width="4"/>
        <path d="M156 206 Q204 176 252 206 Z" fill="#4fc3f7"/>
        <!-- 绿树与学校教学楼 -->
        <rect x="314" y="114" width="84" height="60" rx="6" fill="#ffe082" stroke="#f57f17" stroke-width="2"/>
        <polygon points="306,116 356,84 406,116" fill="#ef5350"/>
        <rect x="346" y="144" width="20" height="30" fill="#8d6e63"/>
        <!-- 左侧渐渐散开的白茫茫晨雾 -->
        <g fill="#ffffff" opacity="0.72">
          <ellipse cx="64" cy="116" rx="62" ry="26"/><ellipse cx="112" cy="134" rx="54" ry="22"/>
          <ellipse cx="54" cy="160" rx="58" ry="20"/>
        </g>
        <!-- 背着书包开心上学的小朋友 -->
        <g transform="translate(226,192)">
          <rect x="-20" y="-12" width="14" height="22" rx="4" fill="#ffca28"/>
          <circle cx="0" cy="-24" r="14" fill="#ffccbc"/>
          <rect x="-11" y="-10" width="22" height="28" rx="6" fill="#42a5f5"/>
          <line x1="-5" y1="18" x2="-9" y2="34" stroke="#37474f" stroke-width="5" stroke-linecap="round"/>
          <line x1="6" y1="18" x2="12" y2="34" stroke="#37474f" stroke-width="5" stroke-linecap="round"/>
        </g>
      </svg>`;

    case 'snow_child_help':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="170" fill="#5c6bc0"/>
        <rect y="164" width="420" height="106" fill="#eceff1"/>
        <path d="M0 170 Q120 150 240 172 T420 164 L420 270 L0 270 Z" fill="#ffffff"/>
        <!-- 鹅毛大雪点点 -->
        <g fill="#ffffff" opacity="0.88">
          <circle cx="46" cy="36" r="4"/><circle cx="114" cy="58" r="3"/><circle cx="192" cy="28" r="4.5"/>
          <circle cx="272" cy="48" r="3.5"/><circle cx="352" cy="34" r="4"/><circle cx="88" cy="102" r="3"/>
          <circle cx="322" cy="96" r="4"/>
        </g>
        <!-- 戴红围巾的可爱雪人 -->
        <g transform="translate(150,180)">
          <circle cx="0" cy="24" r="32" fill="#e3f2fd" stroke="#b0bec5" stroke-width="2"/>
          <circle cx="0" cy="-18" r="22" fill="#ffffff" stroke="#b0bec5" stroke-width="2"/>
          <circle cx="-7" cy="-22" r="2.8" fill="#212121"/><circle cx="7" cy="-22" r="2.8" fill="#212121"/>
          <polygon points="0,-16 14,-13 0,-10" fill="#ff7043"/>
          <rect x="-20" y="-2" width="40" height="10" rx="5" fill="#e53935"/>
          <rect x="8" y="4" width="10" height="22" rx="4" fill="#e53935"/>
          <rect x="-18" y="-44" width="36" height="8" rx="3" fill="#3949ab"/>
          <rect x="-12" y="-58" width="24" height="16" rx="3" fill="#3949ab"/>
        </g>
        <!-- 雪松树与怕冷的小松鼠 -->
        <rect x="334" y="138" width="16" height="58" fill="#5d4037"/>
        <polygon points="342,42 296,120 388,120" fill="#2e7d32"/>
        <polygon points="342,84 288,154 396,154" fill="#388e3c"/>
        <g transform="translate(310,206)">
          <ellipse cx="14" cy="-6" rx="12" ry="18" fill="#8d6e63" transform="rotate(28)"/>
          <ellipse cx="0" cy="0" rx="12" ry="10" fill="#a1887f"/>
          <circle cx="-8" cy="-8" r="8" fill="#a1887f"/>
          <circle cx="-11" cy="-9" r="2" fill="#000"/>
        </g>
        <!-- 送松果的热心小朋友 -->
        <g transform="translate(242,190)">
          <circle cx="0" cy="-22" r="14" fill="#ffccbc"/>
          <path d="M-15 -26 Q0 -44 15 -26 Z" fill="#ef5350"/>
          <rect x="-12" y="-8" width="24" height="32" rx="8" fill="#ffb300"/>
          <path d="M12 2 L36 10" stroke="#ffccbc" stroke-width="6" stroke-linecap="round"/>
          <circle cx="40" cy="10" r="6" fill="#6d4c41"/>
        </g>
      </svg>`;

    case 'metro_hero_cat':
    default:
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="sky7" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#29b6f6"/><stop offset="100%" stop-color="#e1f5fe"/></linearGradient>
        </defs>
        <rect width="420" height="184" fill="url(#sky7)"/>
        <rect y="180" width="420" height="90" fill="#66bb6a"/>
        <!-- 远景大都会天际线 -->
        <rect x="24" y="106" width="32" height="76" fill="#90a4ae" opacity="0.65"/>
        <rect x="64" y="84" width="38" height="98" fill="#78909c" opacity="0.65"/>
        <rect x="336" y="96" width="44" height="86" fill="#78909c" opacity="0.65"/>
        <!-- 高高的大树与树杈 -->
        <rect x="226" y="88" width="30" height="122" fill="#6d4c41"/>
        <path d="M242 126 L168 98" stroke="#6d4c41" stroke-width="14" stroke-linecap="round"/>
        <circle cx="242" cy="76" r="56" fill="#2e7d32"/>
        <circle cx="192" cy="84" r="40" fill="#43a047"/>
        <circle cx="288" cy="92" r="42" fill="#388e3c"/>
        <!-- 树杈上的小橘猫 -->
        <g transform="translate(178,94)">
          <ellipse cx="0" cy="4" rx="14" ry="10" fill="#ff9800"/>
          <circle cx="-10" cy="-4" r="9" fill="#ff9800"/>
          <polygon points="-16,-10 -12,-19 -7,-11" fill="#ff9800"/>
          <polygon points="-7,-11 -3,-19 0,-10" fill="#ff9800"/>
          <circle cx="-13" cy="-5" r="2" fill="#000"/><circle cx="-7" cy="-5" r="2" fill="#000"/>
        </g>
        <!-- 飞上天空救援的火箭女孩 -->
        <g transform="translate(116,96) rotate(-14)">
          <path d="M-24 14 L-52 28 L-34 4 Z" fill="#ffd54f" opacity="0.88"/>
          <path d="M-10 -2 L-38 -10 L-22 14 Z" fill="#ff2e55"/>
          <rect x="-12" y="-8" width="32" height="16" rx="8" fill="#1565c0"/>
          <circle cx="24" cy="0" r="12" fill="#ffccbc"/>
          <path d="M24 -12 Q36 -10 34 4 L16 4 Z" fill="#5d4037"/>
          <path d="M16 4 L38 6" stroke="#ffccbc" stroke-width="6" stroke-linecap="round"/>
        </g>
        <!-- 树下焦急仰望的小女孩 -->
        <g transform="translate(154,210)">
          <circle cx="0" cy="-22" r="13" fill="#ffccbc"/>
          <polygon points="-14,16 0,-10 14,16" fill="#ec407a"/>
          <path d="M-8 -4 L-18 -20 M8 -4 L20 -18" stroke="#ffccbc" stroke-width="5" stroke-linecap="round"/>
        </g>
      </svg>`;

    case 'water_cycle_talk':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="190" fill="#81d4fa"/>
        <rect y="186" width="420" height="84" fill="#4caf50"/>
        <path d="M0 218 Q120 198 220 222 T420 212 L420 270 L0 270 Z" fill="#0288d1"/>
        <circle cx="72" cy="54" r="28" fill="#ffeb3b" stroke="#ffb300" stroke-width="3"/>
        <path d="M96 184 Q106 142 128 112" stroke="#ffffff" stroke-width="4" stroke-dasharray="7 6" fill="none"/>
        <polygon points="128,104 120,118 136,118" fill="#ffffff"/>
        <g fill="#ffffff"><ellipse cx="204" cy="76" rx="46" ry="22"/><ellipse cx="242" cy="72" rx="34" ry="20"/><ellipse cx="170" cy="82" rx="28" ry="16"/></g>
        <g stroke="#29b6f6" stroke-width="4" stroke-linecap="round">
          <line x1="184" y1="108" x2="176" y2="128"/><line x1="212" y1="112" x2="204" y2="132"/><line x1="240" y1="108" x2="232" y2="128"/>
        </g>
        <g transform="translate(328,154)">
          <path d="M0 -24 Q20 4 0 22 Q-20 4 0 -24 Z" fill="#29b6f6" stroke="#ffffff" stroke-width="3"/>
          <circle cx="-6" cy="2" r="2.6" fill="#0d1b38"/><circle cx="6" cy="2" r="2.6" fill="#0d1b38"/>
          <path d="M-5 10 Q0 15 5 10" stroke="#0d1b38" stroke-width="2" fill="none"/>
        </g>
      </svg>`;

    case 'favorite_toy_talk':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="270" fill="#fff3e0"/>
        <rect y="198" width="420" height="72" fill="#d7ccc8"/>
        <!-- 积木变形机器人 -->
        <g transform="translate(210,136)">
          <line x1="0" y1="-84" x2="0" y2="-66" stroke="#ff2e55" stroke-width="5"/>
          <circle cx="0" cy="-88" r="8" fill="#ffd54f"/>
          <rect x="-38" y="-66" width="76" height="52" rx="14" fill="#1e88e5" stroke="#fff" stroke-width="3"/>
          <circle cx="-16" cy="-40" r="10" fill="#fff"/><circle cx="16" cy="-40" r="10" fill="#fff"/>
          <circle cx="-16" cy="-40" r="5" fill="#1a237e"/><circle cx="16" cy="-40" r="5" fill="#1a237e"/>
          <rect x="-46" y="-8" width="92" height="72" rx="14" fill="#ff7043" stroke="#fff" stroke-width="3"/>
          <polygon points="0,8 8,24 24,24 11,34 16,50 0,40 -16,50 -11,34 -24,24 -8,24" fill="#ffd54f"/>
          <rect x="-78" y="2" width="28" height="18" rx="8" fill="#29b6f6"/>
          <rect x="50" y="2" width="28" height="18" rx="8" fill="#29b6f6"/>
          <rect x="-34" y="64" width="24" height="30" rx="6" fill="#3949ab"/>
          <rect x="10" y="64" width="24" height="30" rx="6" fill="#3949ab"/>
        </g>
        <rect x="46" y="176" width="42" height="42" rx="6" fill="#66bb6a" stroke="#fff" stroke-width="2"/>
        <polygon points="348,166 382,218 314,218" fill="#ab47bc" stroke="#fff" stroke-width="2"/>
      </svg>`;

    case 'little_tour_guide':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="145" fill="#81d4fa"/>
        <path d="M0 145 Q90 80 185 145 T420 145 Z" fill="#66bb6a"/>
        <rect y="142" width="420" height="128" fill="#29b6f6"/>
        <!-- 弯弯红木桥 -->
        <path d="M126 196 Q220 128 314 196" fill="none" stroke="#e53935" stroke-width="14" stroke-linecap="round"/>
        <path d="M138 182 Q220 122 302 182" fill="none" stroke="#ffcdd2" stroke-width="4"/>
        <!-- 湖面白鹅 -->
        <g transform="translate(274,224)">
          <ellipse cx="0" cy="8" rx="22" ry="12" fill="#ffffff"/>
          <path d="M-14 4 Q-20 -18 -10 -20" stroke="#ffffff" stroke-width="7" fill="none" stroke-linecap="round"/>
          <polygon points="-8,-22 -1,-18 -8,-16" fill="#ff9800"/>
        </g>
        <!-- 拿小旗子的小导游 -->
        <g transform="translate(76,196)">
          <circle cx="0" cy="-28" r="16" fill="#ffccbc"/>
          <rect x="-13" y="-12" width="26" height="36" rx="8" fill="#ffd54f"/>
          <line x1="18" y1="2" x2="26" y2="-48" stroke="#5d4037" stroke-width="3"/>
          <polygon points="26,-48 56,-38 24,-28" fill="#ff2e55"/>
        </g>
      </svg>`;

    case 'persuade_bird_talk':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="270" fill="#b3e5fc"/>
        <circle cx="64" cy="48" r="24" fill="#ffca28"/>
        <!-- 崖壁树洞与喜鹊暖窝 -->
        <path d="M250 40 L420 40 L420 270 L230 270 Q260 160 250 40 Z" fill="#8d6e63"/>
        <ellipse cx="326" cy="176" rx="46" ry="26" fill="#4e342e"/>
        <!-- 睡觉的寒号鸟 -->
        <g transform="translate(322,178)">
          <ellipse cx="0" cy="2" rx="20" ry="12" fill="#ffb74d"/>
          <circle cx="-14" cy="-2" r="10" fill="#ffb74d"/>
          <path d="M-18 -2 L-11 -2" stroke="#3e2723" stroke-width="2"/>
          <text x="12" y="-18" fill="#ffffff" font-size="14" font-weight="900">Zzz</text>
        </g>
        <!-- 树枝上热心劝说的喜鹊 -->
        <path d="M0 164 L196 142" stroke="#5d4037" stroke-width="14" stroke-linecap="round"/>
        <ellipse cx="118" cy="138" rx="34" ry="16" fill="#a1887f"/>
        <g transform="translate(154,118)">
          <ellipse cx="0" cy="0" rx="20" ry="13" fill="#263238"/>
          <ellipse cx="2" cy="5" rx="12" ry="7" fill="#ffffff"/>
          <circle cx="14" cy="-8" r="10" fill="#263238"/>
          <polygon points="24,-8 34,-5 24,-2" fill="#ffb300"/>
          <circle cx="16" cy="-10" r="2.2" fill="#fff"/>
        </g>
      </svg>`;

    case 'weather_reporter_talk':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="270" fill="#152c5b"/>
        <!-- 电视台气象大屏 -->
        <rect x="26" y="24" width="234" height="156" rx="14" fill="#0d47a1" stroke="#ffd54f" stroke-width="3"/>
        <path d="M56 106 H124 A18 18 0 0 0 124 72 A22 22 0 0 0 82 68 A18 18 0 0 0 56 106 Z" fill="#eceff1"/>
        <line x1="70" y1="120" x2="62" y2="140" stroke="#4fc3f7" stroke-width="4" stroke-linecap="round"/>
        <line x1="94" y1="120" x2="86" y2="140" stroke="#4fc3f7" stroke-width="4" stroke-linecap="round"/>
        <line x1="118" y1="120" x2="110" y2="140" stroke="#4fc3f7" stroke-width="4" stroke-linecap="round"/>
        <circle cx="204" cy="84" r="22" fill="#ffd54f"/>
        <rect x="164" y="128" width="76" height="24" rx="8" fill="#ff2e55"/>
        <text x="202" y="145" text-anchor="middle" fill="#fff" font-size="12" font-weight="900">LIVE 播报</text>
        <!-- 小小气象播报员 -->
        <g transform="translate(328,166)">
          <circle cx="0" cy="-34" r="24" fill="#ffccbc"/>
          <path d="M-24 -38 Q0 -66 24 -38 Z" fill="#3e2723"/>
          <rect x="-24" y="-10" width="48" height="58" rx="14" fill="#ffca28"/>
          <rect x="-36" y="48" width="72" height="56" rx="8" fill="#29b6f6"/>
          <line x1="-18" y1="16" x2="-44" y2="-4" stroke="#ffccbc" stroke-width="8" stroke-linecap="round"/>
        </g>
      </svg>`;

    case 'polite_borrow_talk':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <rect width="420" height="270" fill="#e8f5e9"/>
        <rect x="46" y="182" width="328" height="22" rx="6" fill="#8d6e63"/>
        <rect x="66" y="204" width="18" height="66" fill="#6d4c41"/>
        <rect x="336" y="204" width="18" height="66" fill="#6d4c41"/>
        <!-- 恐龙绘本 -->
        <rect x="168" y="114" width="84" height="64" rx="8" fill="#29b6f6" stroke="#ffffff" stroke-width="3"/>
        <circle cx="210" cy="142" r="16" fill="#66bb6a"/>
        <text x="210" y="170" text-anchor="middle" fill="#fff" font-size="11" font-weight="900">恐龙大百科</text>
        <!-- 两位礼貌微笑的小同学 -->
        <g transform="translate(108,142)">
          <circle cx="0" cy="-28" r="22" fill="#ffccbc"/>
          <circle cx="-7" cy="-30" r="2.5" fill="#212121"/><circle cx="7" cy="-30" r="2.5" fill="#212121"/>
          <path d="M-6 -20 Q0 -14 6 -20" stroke="#c62828" stroke-width="2.5" fill="none"/>
          <rect x="-20" y="-6" width="40" height="46" rx="12" fill="#42a5f5"/>
        </g>
        <g transform="translate(312,142)">
          <circle cx="0" cy="-28" r="22" fill="#ffccbc"/>
          <circle cx="-7" cy="-30" r="2.5" fill="#212121"/><circle cx="7" cy="-30" r="2.5" fill="#212121"/>
          <path d="M-6 -20 Q0 -14 6 -20" stroke="#c62828" stroke-width="2.5" fill="none"/>
          <rect x="-20" y="-6" width="40" height="46" rx="12" fill="#ec407a"/>
        </g>
        <path d="M168 62 Q210 38 252 62 Q210 86 168 62 Z" fill="#ffffff" stroke="#ffb300" stroke-width="2.5"/>
        <text x="210" y="67" text-anchor="middle" fill="#e65100" font-size="13" font-weight="900">请问 · 谢谢</text>
      </svg>`;

    case 'superpower_speech':
      return `<svg viewBox="0 0 420 270" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="skyHero" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1a237e"/><stop offset="100%" stop-color="#3949ab"/></linearGradient>
        </defs>
        <rect width="420" height="270" fill="url(#skyHero)"/>
        <!-- 星空与星光聚光灯 -->
        <polygon points="210,16 220,42 248,44 226,62 234,88 210,72 186,88 194,62 172,44 200,42" fill="#ffd54f"/>
        <circle cx="72" cy="56" r="4" fill="#fff"/><circle cx="352" cy="48" r="5" fill="#80d8ff"/><circle cx="116" cy="112" r="3" fill="#ffd54f"/>
        <!-- 披风小超人演讲台 -->
        <g transform="translate(210,174)">
          <path d="M-30 -6 L-64 56 L64 56 L30 -6 Z" fill="#ff2e55"/>
          <circle cx="0" cy="-34" r="22" fill="#ffccbc"/>
          <rect x="-20" y="-12" width="40" height="50" rx="12" fill="#29b6f6"/>
          <polygon points="0,-2 6,10 18,10 8,18 12,30 0,22 -12,30 -8,18 -18,10 -6,10" fill="#ffd54f"/>
        </g>
        <rect x="134" y="216" width="152" height="54" rx="10" fill="#0d47a1" stroke="#ffd54f" stroke-width="3"/>
        <text x="210" y="248" text-anchor="middle" fill="#ffd54f" font-size="16" font-weight="900">SUPERHERO STAGE</text>
      </svg>`;
  }
}
