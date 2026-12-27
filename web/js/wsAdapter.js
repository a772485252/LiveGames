(function (global) {
  'use strict';

  const LiveApp = global.LiveApp;

  function dispatchEvent(eventBus, event) {
    if (!['gift', 'comment', 'like'].includes(event?.type)) return;
    if (event.type === 'like' && (!Number.isSafeInteger(event.count) || event.count <= 0)) return;
    eventBus.emit('interaction', event);
  }

  LiveApp.connectSelfTest = function (eventBus) {
    function connect() {
      const socket = new WebSocket('ws://' + location.host + '/events');
      socket.onmessage = ({ data }) => {
        let event;
        try {
          event = JSON.parse(data);
        } catch {
          return;
        }
        dispatchEvent(eventBus, event);
      };
      socket.onclose = () => setTimeout(connect, 2000);
    }
    connect();
  };

  LiveApp.connectCloudEvents = function (eventBus, baseUrl) {
    const url = new URL(baseUrl);
    url.search = '';
    const token = window.prompt(`仅限自测，请确认服务地址后输入 EVENTS_TOKEN\n${url.origin}`)?.trim();
    if (!token) return;
    async function poll() {
      try {
        const res = await fetch(url, {
          cache: 'no-store',
          redirect: 'error',
          headers: { 'x-events-token': token },
          signal: AbortSignal.timeout(20000),
        });
        if (res.status === 401) {
          console.error('云端互动令牌无效，请刷新后重新输入');
          return;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (!Number.isSafeInteger(data?.seq) || data.seq < 0 || typeof data.stream !== 'string' ||
            !Array.isArray(data.events)) throw new Error('无效的云端事件响应');
        url.searchParams.set('since', String(data.seq));
        url.searchParams.set('stream', data.stream);
        for (const event of data.events) dispatchEvent(eventBus, event);
        setTimeout(poll, 100);
      } catch {
        setTimeout(poll, 2000);
      }
    }
    poll();
  };
})(window);
