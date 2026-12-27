import { createHash, timingSafeEqual } from 'node:crypto';

const giftIds = new Map([
  ['gx7pmjQfhBaDOG2XkWI2peZ66YFWkCWRjZXpTqb23O/epru+sxWyTV/3Ufs=', 'love'],
  ['fJs8HKQ0xlPRixn8JAUiL2gFRiLD9S6IFCFdvZODSnhyo9YN8q7xUuVVyZI=', 'mirror'],
  ['n1/Dg1905sj1FyoBlQBvmbaDZFBNaKuKZH6zxHkv8Lg5x2cRfrKUTb8gzMs=', 'heart'],
  ['gs+95ujNzXXSCtLTv97fWgbApTQi0sqz1BULB+7w62g+v4sFxINvxOIrXCw=', 'rose'],
  ['XHS+QR5Cv0b9ydsZZ5mLkrhPtMTTdrLsgfWNU/QX2IfUy2P6dmDaRHJT+0U=', 'lollipop'],
  ['eplFUy7i0B0fiv0Iym1MpOZa5XmUE8g/WUAyJ6Tc+UJJDpcs7pzclNOz/WM=', 'pinwheel'],
  ['4I66OIE1HKWfM7PNvAHtAgYUSNlggSEgcpo3ai8GYQXAWqjrDuH8NtjsWEQ=', 'firework'],
  ['28rYzVFNyXEXFC8HI+f/WG+I7a6lfl3OyZZjUS+CVuwCgYZrPrUdytGHu0c=', 'sunglasses'],
]);
const signedHeaders = ['x-msg-type', 'x-nonce-str', 'x-roomid', 'x-timestamp'];

export function verify(headers, raw, secret) {
  if (!signedHeaders.every(key => headers[key])) return false;
  const prefix = signedHeaders.map(key => key + '=' + headers[key]).join('&');
  // 抖音要求按原始请求体验签，不能重新序列化 JSON。
  const expected = createHash('md5').update(prefix).update(raw).update(secret).digest('base64');
  const actual = Buffer.from(headers['x-signature'] || '');
  return actual.length === expected.length && timingSafeEqual(actual, Buffer.from(expected));
}

const validText = value => typeof value === 'string' && value.trim().length > 0;
const validCount = value => Number.isSafeInteger(value) && value > 0;

export function interaction(type, item, timestamp) {
  if (!validText(item?.msg_id) || !validText(item.sec_openid)) return;
  const user = { id: item.sec_openid };
  if (validText(item.nickname)) user.nickname = item.nickname;
  const event = { user, timestamp };
  if (type === 'live_comment' && validText(item.content)) {
    return { ...event, type: 'comment', content: item.content };
  }
  if (type === 'live_like' && validCount(item.like_num)) {
    return { ...event, type: 'like', count: item.like_num };
  }
  // 自测工具可能省略 test，拒绝明确标记为正式的礼物。
  if (type === 'live_gift' && (item.test === undefined || item.test === true)) {
    const giftId = giftIds.get(item.sec_gift_id);
    if (giftId && validCount(item.gift_num)) {
      return { ...event, type: 'gift', giftId, count: item.gift_num };
    }
  }
}
