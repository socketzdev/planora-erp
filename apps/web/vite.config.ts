import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target: process.env.PLANORA_API_PROXY_TARGET || 'http://127.0.0.1:3000',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (proxyReq, req) => {
            // Never pass a client-supplied identity to the API as a proxy assertion.
            proxyReq.removeHeader('x-planora-client-ip');
            const peer = req.socket.remoteAddress;
            if (peer) proxyReq.setHeader('x-planora-client-ip', peer.startsWith('::ffff:') ? peer.slice(7) : peer);
          });
        },
      },
    },
  },
});
