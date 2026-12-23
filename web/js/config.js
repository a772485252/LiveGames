(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});

  LiveApp.CONFIG = {
    stage: {
      width: 1080,
      height: 1920,
    },
    // 镜头只决定视角，跑道数与人数上限统一以 gameplay 为准
    camera: {
      default: 'horizontal',
    },
    // 横向镜头：固定近景（领跑位 + 4 道前 7 排），后排可送礼花插队入镜或切椭圆看全员
    horizontal: {
      trackTop: 680,
      trackHeight: 704,
      leaderX: 112,
      formationStartX: 242,
      rightMargin: 84,
      visibleCols: 7,
      lapLengthPx: 2400,
    },
    // 椭圆镜头：带圆弧的矩形操场，全员逆时针绕圈
    oval: {
      cx: 540,
      cy: 1160,
      halfW: 512,
      halfH: 660,
      cornerR: 350,
      trackWidth: 296,
    },
    gameplay: {
      lanes: 4,
      maxRunners: 60,
      giftDurationSec: 120,
      lapDurationSec: 25,
      lapsPerRound: 5,
      lapMeters: 400,
      maxVisibleQueue: 5,
      bubbleDurationSec: 2.4,
      initialDemoRunners: 16,
    },
    // 音频配置：默认使用内置 Web Audio 治愈卡通音效；urls 填入已授权音频路径即可无缝替换
    audio: {
      enabledByDefault: true,
      bgmEnabledByDefault: false,
      masterVolume: 0.45,
      throttleMs: 120,
      urls: {
        bgm: '',
        whistle: '',
        join: '',
        find: '',
        jump: '',
        transform: '',
        firework: '',
        leader: '',
      },
    },
    gifts: {
      heart: {
        id: 'heart',
        sfx: 'join',
        name: '小心心',
        actionLabel: '加入',
        icon: '💗',
        score: 1,
      },
      rose: {
        id: 'rose',
        sfx: 'transform',
        name: '玫瑰',
        actionLabel: '换装扮',
        icon: '🌹',
        score: 2,
      },
      lollipop: {
        id: 'lollipop',
        sfx: 'transform',
        name: '棒棒糖',
        actionLabel: '换形象',
        icon: '🍭',
        score: 5,
      },
      firework: {
        id: 'firework',
        sfx: 'firework',
        name: '礼花',
        actionLabel: '插队',
        icon: '🎉',
        score: 10,
      },
      sunglasses: {
        id: 'sunglasses',
        sfx: 'leader',
        name: '墨镜',
        actionLabel: '抢领跑',
        icon: '🕶️',
        score: 20,
      },
    },
    outfits: [
      { id: 'plain', name: '原始款' },
      { id: 'band', name: '运动发带' },
      { id: 'scarf', name: '红领巾' },
      { id: 'cap', name: '鸭舌帽' },
      { id: 'frog', name: '青蛙帽' },
    ],
    // 三种动物共用裁剪框，各自按头型和姿态设置配饰位置。
    outfitSheet: {
      url: 'assets/sprites/outfits.png',
      band: [12, 86, 239, 77],
      scarf: [274, 66, 224, 123],
      cap: [520, 70, 240, 108],
      frog: [13, 290, 230, 172],
      shades: [267, 333, 235, 97],
    },
    avatars: [
      {
        id: 'shiba', name: '元气柴', emoji: '🐶',
        wardrobe: {
          // 绘制框相对头顶、领口或领队的双眼中心，单位为单帧像素。
          band: [-71, 1, 184, 40],
          scarf: [-38, -15, 118, 55],
          cap: [-66, -27, 114, 49],
          frog: [-89, -35, 178, 124],
          shades: [-59, -24, 118, 42],
          eyes: [102, 108],
          // 第 3、4 帧前爪从领巾前摆过。
          paws: {
            2: 'M125 141 C89 112 65 151 82 162 Q101 175 125 162Z',
            3: 'M137 148 C107 115 78 157 98 171 Q119 182 140 169Z',
          },
          // 每帧的头部倾角、领口 X/Y、领巾角度。
          poses: [
            [0.10, 130, 147, 0.04], [0.06, 107, 162, 0.08],
            [0.09, 109, 137, -0.09], [0.12, 126, 146, 0.03],
            [0.10, 106, 154, 0.08], [0.13, 105, 131, -0.09],
          ],
        },
        runSheet: {
          url: 'assets/sprites/shiba-run.png', fps: 9, columns: 3, cell: 256, size: 118,
          // 头顶相对地面的平均高度和上下起伏半径，单位为图集像素。
          crownHeight: 199, bob: 12,
          // 每格内的头部中心 X、地面 Y、头顶 Y（像素），腾空帧沿用落地基线。
          anchors: [
            [133, 240, 37.5], [113, 236.5, 52], [112.5, 240, 28],
            [128, 224, 30], [113, 236.5, 43], [110, 240, 21],
          ],
        },
      },
      {
        id: 'bunny', name: '蜜桃小兔', emoji: '🐰',
        wardrobe: {
          earsOutside: true,
          band: [-54, 2, 144, 32],
          scarf: [-33, -14, 104, 48],
          cap: [-55, -23, 98, 43],
          frog: [-71, -30, 142, 103],
          shades: [-50, -20, 100, 36],
          eyes: [91, 119],
          paws: {
            2: 'M104 151 C85 130 58 155 72 173 Q89 190 115 174 Q119 156 104 151Z',
            3: 'M115 153 C97 134 68 157 81 176 Q98 192 124 177 Q129 158 115 153Z',
          },
          poses: [
            [0.13, 111, 154, 0.05], [0.10, 101, 165, 0.07],
            [0.12, 105, 153, -0.08], [0.12, 112, 155, 0.03],
            [0.11, 98, 160, 0.07], [0.14, 97, 150, -0.08],
          ],
        },
        runSheet: {
          url: 'assets/sprites/bunny-run.png', fps: 9, columns: 3, cell: 256, size: 118,
          crownHeight: 182, bob: 8,
          // 头饰跟随两耳之间的额头，避开摆动的耳尖。
          anchors: [
            [111, 246, 62], [102.5, 240, 71.5], [99.5, 251, 59.5],
            [110.5, 240.5, 58.5], [99, 238.5, 64], [96.5, 249.5, 61],
          ],
        },
      },
      {
        id: 'cat', name: '奶白小猫', emoji: '🐱',
        wardrobe: {
          band: [-68, 1, 176, 39],
          scarf: [-37, -15, 114, 53],
          cap: [-64, -26, 110, 48],
          frog: [-87, -35, 174, 124],
          shades: [-57, -23, 114, 41],
          eyes: [98, 106],
          paws: {
            2: 'M108 140 C86 118 61 150 75 162 Q94 178 119 164 Q124 145 108 140Z',
            3: 'M128 149 C106 124 79 157 95 171 Q113 185 137 173 Q143 155 128 149Z',
          },
          poses: [
            [0.12, 126, 149, 0.04], [0.10, 107, 162, 0.08],
            [0.12, 109, 141, -0.09], [0.11, 124, 150, 0.03],
            [0.10, 106, 158, 0.08], [0.12, 105, 138, -0.09],
          ],
        },
        runSheet: {
          url: 'assets/sprites/cat-run.png', fps: 9, columns: 3, cell: 256, size: 118,
          crownHeight: 196, bob: 8,
          anchors: [
            [127.5, 243.5, 43], [110, 238.5, 52.5], [107.5, 245, 34],
            [125, 232, 39], [110.5, 238.5, 44], [109.5, 241.5, 31.5],
          ],
        },
      },
    ],
    demoNames: [
      '小小红', '微子', '团子不熬夜', '香香熊', '阿橘同学',
      '早八跑操王', '芒果冰沙', '云朵小熊', '豆沙包', '今天也在跑',
      '星野', '糯米糍', '可乐加冰', '小布丁', '开心麻花',
      '奶盖三分糖', '风吹麦浪', '糖炒栗子', '小桃子', '旺仔牛奶',
      '草莓奶昔', '西瓜太郎', '橘子汽水', '抹茶小方', '冰糖葫芦',
      '海盐芝士', '焦糖布蕾', '白桃乌龙', '烤红薯', '晴天小羊',
      '元气丸子', '晚风微凉',
    ],
  };
})(window);
