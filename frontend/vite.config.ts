// 파일 용도: 역할별 독립 진입점의 manifest와 해시 자산을 생성한다.
import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => {
  if (mode !== 'ops' && mode !== 'client') throw new Error('Expected an ops or client build');
  return {
    base: './',
    envDir: false,
    publicDir: false,
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      outDir: `dist/${mode}`,
      manifest: true,
      target: 'es2022',
      rolldownOptions: {
        input: `src/${mode}.tsx`,
        output: { postBanner: '/*! 파일 용도: 제품 화면의 키보드 탐색을 제공하는 역할별 번들. */' }
      }
    }
  };
});
