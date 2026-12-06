import { defineConfig } from 'vite';

const proxy = Object.fromEntries([['pycharm', 3000], ['webstorm', 3001]].map(([game, port]) => [
  `/${game}-socket`,
  {
    target: `http://127.0.0.1:${port}`,
    ws: true,
    rewrite: (path) => path.replace(`/${game}-socket`, '/socket.io'),
  },
]));

proxy['/intellij-socket'] = { target: 'http://127.0.0.1:3002', ws: true, rewrite: (path) => path.replace('/intellij-socket', '/socket.io') };
proxy['/intellij/'] = { target: 'http://127.0.0.1:3002', changeOrigin: true, rewrite: (path) => path.replace(/^\/intellij/, '') || '/' };

export default defineConfig({
  resolve: { dedupe: ['react', 'react-dom', 'qrcode.react', 'socket.io-client'] },
  server: { proxy, strictPort: true },
  preview: { proxy },
});
