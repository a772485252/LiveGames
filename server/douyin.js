import { createHash, timingSafeEqual } from 'node:crypto';

const giftIds = new Map([
  ['n1/Dg1905sj1FyoBlQBvmbaDZFBNaKuKZH6zxHkv8Lg5x2cRfrKUTb8gzMs=', 'heart'],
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
