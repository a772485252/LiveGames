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
    // 横向镜头：与椭圆共用同一套跑道与全员队列
    horizontal: {
      trackTop: 680,
      trackHeight: 704,
      sideMargin: 85,
      lapLengthPx: 2400,
    },
    // 椭圆镜头：全员逆时针绕圈
    oval: {
      cx: 540,
      cy: 1070,
      outerRadius: 470,
      trackWidth: 248,
      straightLen: 120,
    },
    gameplay: {
      lanes: 4,
      maxRunners: 60,
      runnerDurationSec: 120,
      heartDurationSec: 120,
      lapDurationSec: 15,
      lapMeters: 400,
      maxVisibleQueue: 5,
      bubbleDurationSec: 2.4,
      initialDemoRunners: 16,
    },
    gifts: {
      heart: {
        id: 'heart',
        name: '小心心',
        actionLabel: '加入',
        icon: '💗',
        score: 1,
      },
      rose: {
        id: 'rose',
        name: '玫瑰',
        actionLabel: '换性别',
        icon: '🌹',
        score: 2,
      },
      lollipop: {
        id: 'lollipop',
        name: '棒棒糖',
        actionLabel: '换形象',
        icon: '🍭',
        score: 5,
      },
      firework: {
        id: 'firework',
        name: '礼花',
        actionLabel: '插队',
        icon: '🎉',
        score: 10,
      },
    },
    // 素材配置表：Phase 1 使用内置矢量绘制；Phase 2 填入 spriteUrl 即可无缝替换图片
    avatars: [
      {
        id: 'bear',
        name: '暖暖熊',
        emoji: '🐻',
        bodyColor: '#C5926B',
        bellyColor: '#E8C8AE',
        earInner: '#9C6C49',
        cheekColor: '#F39B8F',
        shape: 'bear',
        spriteUrl: '',
      },
      {
        id: 'panda',
        name: '团子熊',
        emoji: '🐼',
        bodyColor: '#FFFDF8',
        bellyColor: '#F4EFE6',
        earInner: '#5A463B',
        earOuter: '#5A463B',
        cheekColor: '#F7A8A0',
        shape: 'bear',
        spriteUrl: '',
      },
      {
        id: 'bunny',
        name: '奶昔兔',
        emoji: '🐰',
        bodyColor: '#FFF7EC',
        bellyColor: '#FCE6D4',
        earInner: '#F7B4B0',
        cheekColor: '#F7A8A0',
        shape: 'bunny',
        spriteUrl: '',
      },
      {
        id: 'shiba',
        name: '元气柴',
        emoji: '🐶',
        bodyColor: '#E5A85C',
        bellyColor: '#FFF3DC',
        earInner: '#B87B36',
        cheekColor: '#F39B8F',
        shape: 'shiba',
        spriteUrl: '',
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
