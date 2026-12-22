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
        actionLabel: '换性别',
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
    // headBox 为头像相对身体的 [左, 上, 边长]，hatY 为帽子和蝴蝶结的高度。
    avatars: [
      {
        id: 'bear', name: '暖暖熊', emoji: '🐻',
        headUrl: 'assets/heads/bear.png', headBox: [-44, -79, 88], hatY: -57,
        bodyColor: '#C47435', bellyColor: '#FFCF93', limbColor: '#B9612A',
      },
      {
        id: 'bunny', name: '奶昔兔', emoji: '🐰',
        headUrl: 'assets/heads/bunny.png', headBox: [-49, -100, 104], hatY: -53,
        bodyColor: '#FFF9F6', bellyColor: '#FFDADD', limbColor: '#FFF3EF',
      },
      {
        id: 'shiba', name: '元气柴', emoji: '🐶',
        headUrl: 'assets/heads/shiba.png', headBox: [-43, -78, 84], hatY: -55,
        bodyColor: '#FF922C', bellyColor: '#FFE9C7', limbColor: '#ED8024',
        runSheet: {
          url: 'assets/sprites/shiba-run.png', fps: 12, columns: 3, cell: 512, size: 118,
          // 每格内的头部中心 X、地面 Y、头顶 Y（像素），腾空帧沿用落地基线。
          anchors: [
            [266, 480, 75], [226, 473, 104], [225, 480, 56],
            [256, 448, 60], [226, 473, 86], [220, 480, 42],
          ],
        },
      },
      {
        id: 'croc', name: '青柠鳄', emoji: '🐊',
        headUrl: 'assets/heads/croc.png', headBox: [-50, -72, 86], hatY: -53,
        bodyColor: '#90CE45', bellyColor: '#FFE599', limbColor: '#78B93D',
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
