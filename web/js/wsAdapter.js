(function (global) {
  'use strict';

  const LiveApp = global.LiveApp;

  LiveApp.connectSelfTest = function (eventBus) {
    function connect() {
      const socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/events');
      socket.onmessage = ({ data }) => {
        let event;
        try {
          event = JSON.parse(data);
        } catch {
          return;
        }
        if (!['gift', 'comment', 'like'].includes(event?.type)) return;
        if (event.type === 'like' && (!Number.isSafeInteger(event.count) || event.count <= 0)) return;
        eventBus.emit('interaction', event);
      };
      socket.onclose = () => setTimeout(connect, 2000);
    }
    connect();
  };
})(window);
