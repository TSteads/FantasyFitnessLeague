import next from 'eslint-config-next';

const config = [{ ignores: ['.next/**', '.next-e2e/**', 'test-results/**', 'node_modules/**', 'public/sw.js', 'next-env.d.ts'] }, ...next];
export default config;
