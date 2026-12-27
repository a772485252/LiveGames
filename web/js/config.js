(function (global) {
  'use strict';

  const LiveApp = (global.LiveApp = global.LiveApp || {});
  const wandMultiplier = 1.4;

  LiveApp.CONFIG = {
    stage: {
      width: 1080,
      height: 1920,
    },
    // 镜头只决定视角，跑道数与人数上限统一以 gameplay 为准
    camera: {
      default: 'horizontal',
    },
    // 横向镜头：固定近景（领跑位 + 4 道前 7 排），切椭圆看全员
    horizontal: {
      trackTop: 624,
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
      halfW: 520,
      halfH: 725,
      cornerR: 350,
      trackWidth: 248,
      runnerScale: 0.77,
    },
    // 竞速大操场：超出单屏尺寸，供自动运镜俯视跟随、缩放与冲线切换
    raceTrack: {
      width: 2200,
      height: 3400,
      cx: 1100,
      cy: 1700,
      halfW: 860,
      halfH: 1420,
      cornerR: 560,
      trackWidth: 360,
      runnerScale: 0.78,
    },
    race: {
      triggerLikes: 200,
      countdownSec: 3,
      trackMeters: 800,
      baseSpeedMps: 6,
      rowPenaltyM: 0.4,
      maxStartGapM: 6,
      finishGraceSec: 3,
      podiumSec: 8,
      likesPerBoost: 10,
      likeGapSec: 3,
      cheerCooldownSec: 5,
      cheerDurationSec: 1,
      likeDurationSec: 1,
      freeMultiplier: 1.25,
      giftMultiplier: wandMultiplier,
    },
    gameplay: {
      lanes: 4,
      maxRunners: 60,
      inactiveSec: 300,
      lapDurationSec: 25,
      lapMeters: 400,
      likesToJoin: 10,
      maxVisibleQueue: 5,
      bubbleDurationSec: 2.4,
      initialDemoRunners: 16,
    },
    // 音频配置：默认使用内置 Web Audio 治愈卡通音效；urls 填入已授权音频路径即可无缝替换
    audio: {
      enabledByDefault: true,
      bgmEnabledByDefault: true,
      voiceEnabledByDefault: true,
      voiceIntervalSec: [25, 35],
      giftGuideIntervalSec: [90, 120],
      voices: {
        welcome: 'assets/audio/voice/welcome.mp3', // 欢迎来到爪爪运动会！今天，你想变成哪只小动物呀？
        first: 'assets/audio/voice/first.mp3', // 谁来当领队呀？第一个加入的小伙伴，可以跑在最前面哦！
        join: 'assets/audio/voice/join.mp3', // 快来快来！发弹幕，加入，跟小动物们一起跑呀！
        invite: 'assets/audio/voice/invite.mp3', // 一个人跑多没意思呀，发弹幕，加入，一起热闹热闹！
        likeJoin: 'assets/audio/voice/likeJoin.mp3', // 连续点赞，也能加入我们的跑操队伍哦！
        role: 'assets/audio/voice/role.mp3', // 想换个小动物吗？发弹幕，换角色，试试看！
        animal: 'assets/audio/voice/animal.mp3', // 喜欢小兔还是小猫呀？直接打出它的名字就可以啦！
        outfit: 'assets/audio/voice/outfit.mp3', // 给自己换个造型吧！发弹幕，换装扮，看看哪款最可爱！
        find: 'assets/audio/voice/find.mp3', // 找不到自己啦？发弹幕，找我，让你的小动物亮起来！
        jump: 'assets/audio/voice/jump.mp3', // 想蹦跶一下吗？发弹幕，跳，让我看看谁跳得高！
        walk: 'assets/audio/voice/walk.mp3', // 想下来跑两步？发弹幕，跑步，就能下车啦！
        meter: 'assets/audio/voice/meter.mp3', // 看到下面的进度条了吗？攒满了，咱们就开赛！
        likeRace: 'assets/audio/voice/likeRace.mp3', // 伸出你的小手，一起点点赞，准备比赛啦！
        almost: 'assets/audio/voice/almost.mp3', // 就差一点点啦！大家准备好比赛了吗？
        waiting: 'assets/audio/voice/waiting.mp3', // 赞已经攒够啦！谁来打头阵呀？发弹幕，加入，马上开赛！
        full: 'assets/audio/voice/full.mp3', // 跑道满员啦！发弹幕，加入，可以先排队等候哦！
        vehicles: 'assets/audio/voice/vehicles.mp3', // 黄色仙女棒可以骑自行车，蓝色仙女棒可以玩滑板哦！
        leader: 'assets/audio/voice/leader.mp3', // 跑在最前面的就是领队啦！能力药丸可以让你来带队哦！
        ready: 'assets/audio/voice/ready.mp3', // 各就各位，预备！
        go: 'assets/audio/voice/go.mp3', // 开跑啦！
        boost: 'assets/audio/voice/boost.mp3', // 发弹幕，加油，就能给自己的小动物加速哦！
        likes: 'assets/audio/voice/likes.mp3', // 连续点赞，就能让你的小动物跑得更快！
        chase: 'assets/audio/voice/chase.mp3', // 想超过前面的小伙伴吗？快试试连续点赞吧！
        cheer: 'assets/audio/voice/cheer.mp3', // 跟上节奏！发弹幕，加油，再冲一把！
        rank: 'assets/audio/voice/rank.mp3', // 跑到哪儿啦？发弹幕，找我，看看自己排第几！
        late: 'assets/audio/voice/late.mp3', // 现在加入还来得及！发弹幕，加入，一起追上去吧！
        lap: 'assets/audio/voice/lap.mp3', // 第一圈跑完啦！还有最后一圈！
        hold: 'assets/audio/voice/hold.mp3', // 还剩两百米，大家坚持住！
        sprint: 'assets/audio/voice/sprint.mp3', // 最后一百米，全力冲刺！
        close: 'assets/audio/voice/close.mp3', // 快到啦！冲呀！
        wand: 'assets/audio/voice/wand.mp3', // 比赛的时候，各种颜色的仙女棒都能加速哦！
        ride: 'assets/audio/voice/ride.mp3', // 滑板冲刺，自行车冲刺，冲呀！
        applause: 'assets/audio/voice/applause.mp3', // 掌声送给获奖的小伙伴们！
        encourage: 'assets/audio/voice/encourage.mp3', // 不管第几名，坚持跑下来的你们都很棒！
        next: 'assets/audio/voice/next.mp3', // 新的一轮开始啦，快来操场集合吧！
        thanks: 'assets/audio/voice/thanks.mp3', // 收到啦，谢谢你的礼物！
        crowd: 'assets/audio/voice/crowd.mp3', // 谢谢大家的礼物，都收到啦！
        combo: 'assets/audio/voice/combo.mp3', // 哇，谢谢你的连续支持！
        winner: 'assets/audio/voice/winner.mp3', // 冠军诞生啦！恭喜恭喜！
        record: 'assets/audio/voice/record.mp3', // 新的最快纪录诞生啦！太棒了！
      },
      masterVolume: 0.45,
      throttleMs: 120,
      urls: {
        bgm: 'assets/audio/run.ogg',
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
        name: '仙女棒',
        actionLabel: '插队前进1位',
        boostSec: 2,
        boostMult: wandMultiplier,
        iconUrl: 'assets/gifts/wand.png',
      },
      rose: {
        id: 'rose',
        sfx: 'transform',
        name: '紫色仙女棒',
        boostSec: 2,
        boostMult: wandMultiplier,
        iconUrl: 'assets/gifts/wand-purple.png',
      },
      lollipop: {
        id: 'lollipop',
        sfx: 'transform',
        name: '绿色仙女棒',
        boostSec: 2,
        boostMult: wandMultiplier,
        iconUrl: 'assets/gifts/wand-green.png',
      },
      firework: {
        id: 'firework',
        sfx: 'firework',
        name: '蓝色仙女棒',
        actionLabel: '滑板',
        vehicle: 'skate',
        boostSec: 2,
        boostMult: wandMultiplier,
        iconUrl: 'assets/gifts/wand-blue.png',
      },
      pinwheel: {
        id: 'pinwheel',
        sfx: 'transform',
        name: '黄色仙女棒',
        actionLabel: '自行车',
        vehicle: 'bike',
        boostSec: 2,
        boostMult: wandMultiplier,
        iconUrl: 'assets/gifts/wand-yellow.png',
      },
      sunglasses: {
        id: 'sunglasses',
        sfx: 'leader',
        name: '能力药丸',
        actionLabel: '抢领跑',
        iconUrl: 'assets/gifts/pill.png',
      },
      mirror: {
        id: 'mirror',
        sfx: 'transform',
        name: '魔法镜',
        boostSec: 4,
        boostMult: 1.75,
        boostVehicle: 'skate',
        boostLabel: '滑板',
        iconUrl: 'assets/gifts/mirror.png',
      },
      love: {
        id: 'love',
        sfx: 'transform',
        name: '爱的爆炸',
        boostSec: 12,
        boostMult: 2.2,
        boostVehicle: 'bike',
        boostLabel: '自行车',
        iconUrl: 'assets/gifts/love.png',
      },
    },
    vehicles: [
      { id: 'run', name: '跑步' },
      { id: 'bike', name: '自行车' },
      { id: 'skate', name: '滑板' },
    ],
    outfits: [
      { id: 'plain', name: '原始款' },
      { id: 'band', name: '运动发带' },
      { id: 'scarf', name: '红领巾' },
      { id: 'cap', name: '鸭舌帽' },
      { id: 'frog', name: '青蛙帽' },
      { id: 'shades', name: '墨镜' },
    ],
    // 三种动物共用裁剪框，各自按头型和姿态设置配饰位置。
    outfitSheet: {
      url: 'assets/sprites/outfits.webp',
      band: [12, 86, 239, 77],
      scarf: [274, 66, 224, 123],
      cap: [520, 70, 240, 108],
      frog: [13, 290, 230, 172],
      shades: [267, 333, 235, 97],
    },
    // 滑板前 16 帧蹬地收脚，末尾 4 帧在站板姿势上放松手臂。
    skating: { cycleSec: 4.2, pushSec: 1.45, glideFrames: 4 },
    cycling: { cycleSec: 1.32, frames: 16, columns: 4, origin: [128, 246], accessoryScale: 0.88, scale: 1.22 },
    avatars: [
      {
        id: 'shiba', name: '元气柴', command: '柴犬', emoji: '🐶',
        bikeSheet: { url: 'assets/sprites/shiba-bike.webp', pose: [139, 33, 0.21, 139, 126, 116, 80] },
        skateSheet: {
          url: 'assets/sprites/shiba-skate.webp', columns: 4,
          // 与跑步图集同格尺寸，按前脚对齐板面。每帧为头顶、倾角、领口和双眼中心。
          origin: [128, 214],
          poses: [
            [121, 31, 0.21, 123, 139, 94, 84],
            [118, 32, 0.20, 121, 140, 92, 85],
            [114, 34, 0.19, 118, 142, 88, 88],
            [108, 37, 0.18, 113, 145, 82, 91],
            [101, 42, 0.15, 109, 149, 77, 96],
            [95, 46, 0.13, 105, 153, 72, 101],
            [92, 48, 0.12, 104, 156, 70, 103],
            [93, 48, 0.12, 105, 156, 71, 103],
            [97, 46, 0.13, 107, 153, 74, 101],
            [102, 43, 0.15, 110, 150, 78, 97],
            [108, 38, 0.17, 114, 146, 83, 92],
            [113, 35, 0.19, 117, 143, 87, 89],
            [117, 33, 0.20, 120, 141, 90, 86],
            [118, 32, 0.20, 121, 140, 92, 85],
            [119, 32, 0.20, 122, 140, 93, 85],
            [121, 31, 0.21, 123, 139, 94, 84],
          ],
        },
        wardrobe: {
          // 绘制框相对头顶、领口或领队的双眼中心，单位为单帧像素。
          band: [-71, 1, 184, 40],
          scarf: [-38, -15, 118, 55],
          cap: [-66, -27, 114, 49],
          frog: [-89, -35, 178, 124],
          shades: [-59, -24, 118, 42],
          eyeOffset: [-12, 56],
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
          url: 'assets/sprites/shiba-run.webp', fps: 15, columns: 3, cell: 256, size: 118,
          // 头顶相对地面的平均高度和上下起伏半径，单位为图集像素。
          crownHeight: 199, bob: 6,
          // 每格内的头部中心 X、地面 Y、头顶 Y（像素），腾空帧沿用落地基线。
          anchors: [
            [133, 240, 37.5], [113, 236.5, 52], [112.5, 240, 28],
            [128, 224, 30], [113, 236.5, 43], [110, 240, 21],
          ],
        },
      },
      {
        id: 'bunny', name: '蜜桃小兔', command: '小兔', emoji: '🐰',
        bikeSheet: { url: 'assets/sprites/bunny-bike.webp', pose: [128, 49, 0.22, 135, 128, 119, 88] },
        skateSheet: {
          url: 'assets/sprites/bunny-skate.webp', columns: 4,
          origin: [128, 214],
          poses: [
            [111, 51, 0.22, 118, 140, 98, 93],
            [108, 52, 0.21, 116, 141, 96, 94],
            [104, 54, 0.20, 113, 143, 92, 97],
            [98, 58, 0.19, 108, 146, 87, 100],
            [92, 62, 0.16, 104, 151, 81, 105],
            [86, 67, 0.14, 100, 155, 76, 110],
            [84, 69, 0.13, 99, 157, 75, 112],
            [85, 69, 0.13, 100, 157, 76, 112],
            [88, 67, 0.14, 102, 155, 78, 110],
            [93, 63, 0.16, 105, 152, 83, 106],
            [99, 59, 0.18, 109, 147, 87, 101],
            [103, 55, 0.20, 112, 144, 91, 98],
            [107, 53, 0.21, 115, 142, 94, 95],
            [108, 52, 0.21, 116, 141, 96, 94],
            [109, 52, 0.21, 117, 141, 97, 94],
            [111, 51, 0.22, 118, 140, 98, 93],
          ],
        },
        wardrobe: {
          earsOutside: true,
          band: [-54, 2, 144, 32],
          scarf: [-33, -14, 104, 48],
          cap: [-55, -23, 98, 43],
          frog: [-71, -30, 142, 103],
          shades: [-50, -20, 100, 36],
          eyeOffset: [-12, 48],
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
          url: 'assets/sprites/bunny-run.webp', fps: 15, columns: 3, cell: 256, size: 118,
          crownHeight: 182, bob: 4,
          // 头饰跟随两耳之间的额头，避开摆动的耳尖。
          anchors: [
            [111, 246, 62], [102.5, 240, 71.5], [99.5, 251, 59.5],
            [110.5, 240.5, 58.5], [99, 238.5, 64], [96.5, 249.5, 61],
          ],
        },
      },
      {
        id: 'cat', name: '奶白小猫', command: '小猫', emoji: '🐱',
        bikeSheet: { url: 'assets/sprites/cat-bike.webp', pose: [137, 36, 0.18, 140, 130, 123, 84] },
        skateSheet: {
          url: 'assets/sprites/cat-skate.webp', columns: 4,
          origin: [128, 214],
          poses: [
            [121, 35, 0.18, 122, 143, 103, 89],
            [118, 36, 0.17, 120, 144, 101, 90],
            [114, 38, 0.16, 117, 146, 97, 92],
            [108, 41, 0.15, 112, 149, 91, 96],
            [101, 46, 0.12, 108, 153, 86, 101],
            [95, 50, 0.10, 104, 158, 81, 105],
            [92, 52, 0.09, 103, 160, 79, 108],
            [93, 52, 0.09, 104, 160, 80, 108],
            [97, 50, 0.10, 106, 158, 83, 105],
            [102, 47, 0.12, 110, 154, 87, 102],
            [108, 42, 0.14, 113, 150, 92, 97],
            [113, 39, 0.16, 117, 147, 96, 94],
            [117, 37, 0.17, 119, 145, 99, 91],
            [118, 36, 0.17, 120, 144, 101, 90],
            [119, 36, 0.17, 121, 144, 102, 90],
            [121, 35, 0.18, 122, 143, 103, 89],
          ],
        },
        wardrobe: {
          band: [-68, 1, 176, 39],
          scarf: [-37, -15, 114, 53],
          cap: [-64, -26, 110, 48],
          frog: [-87, -35, 174, 124],
          shades: [-57, -23, 114, 41],
          eyeOffset: [-12, 54],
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
          url: 'assets/sprites/cat-run.webp', fps: 15, columns: 3, cell: 256, size: 118,
          crownHeight: 196, bob: 4,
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
