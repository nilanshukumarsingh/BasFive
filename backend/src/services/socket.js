const { Server } = require('socket.io');

let ioInstance = null;

function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  ioInstance.on('connection', (socket) => {
    socket.on('shop:join', (shopId) => {
      if (shopId) {
        socket.join(`shop:${shopId}`);
      }
    });
    socket.on('shop:leave', (shopId) => {
      if (shopId) {
        socket.leave(`shop:${shopId}`);
      }
    });
  });

  console.log('[Socket.IO] Real-time queue server ready');
  return ioInstance;
}

function emitShopEvent(shopId, eventName, payload = {}) {
  if (!ioInstance || !shopId) return;
  ioInstance.to(`shop:${shopId}`).emit(eventName, {
    shopId,
    timestamp: new Date().toISOString(),
    ...payload,
  });
}

module.exports = { initSocket, emitShopEvent };
