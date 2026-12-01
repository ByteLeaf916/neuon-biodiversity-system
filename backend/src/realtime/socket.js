const { Server } = require('socket.io');

function initializeSocket(httpServer, config) {
  const io = new Server(httpServer, {
    cors: { origin: config.corsOrigins },
    maxHttpBufferSize: 100 * 1024,
  });
  // Fail closed until Steve adds verified JWT/RBAC and room authorization.
  // CORS alone does not authenticate WebSocket clients.
  io.use((_socket, next) => next(new Error('Realtime authentication is not implemented')));
  return io;
}

function closeSocket(io) {
  return new Promise((resolve) => io.close(resolve));
}

module.exports = { initializeSocket, closeSocket };
