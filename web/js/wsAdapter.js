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
    let since = null;
    async function poll() {
      const url = new URL(baseUrl);
      if (since !== null) url.searchParams.set('since', String(since));
      try {
        const res = await fetch(url.toString(), { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (Number.isSafeInteger(data?.seq) && data.seq >= 0) since = data.seq;
        if (Array.isArray(data?.events)) {
          for (const event of data.events) dispatchEvent(eventBus, event);
        }
        setTimeout(poll, 100);
      } catch {
        setTimeout(poll, 2000);
      }
    }
    poll();
  };
})(window);
