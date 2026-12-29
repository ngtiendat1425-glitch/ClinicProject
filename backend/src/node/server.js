import { createApp } from './app.js';

try {
  const runtime = await createApp({ startJobs: true });
  const server = runtime.app.listen(runtime.config.port, runtime.config.host, () => {
    console.log(`Nha khoa An Tâm API (Node.js) listening on ${runtime.config.host}:${server.address().port}`);
  });
  server.on('error', async error => { console.error(error.code === 'EADDRINUSE' ? 'Cổng API đang được sử dụng. Dừng máy chủ cũ trước khi chạy backend Node.js.' : 'Không thể mở cổng API.'); await runtime.close(); process.exitCode = 1; });
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    server.close(async () => { await runtime.close(); });
    server.closeIdleConnections();
  };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
} catch (error) { console.error(`Không thể khởi động API: ${error.message}`); process.exitCode = 1; }
