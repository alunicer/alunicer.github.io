import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://alun666.top', // 替换为你的实际域名
  // 如果你绑定了根域名（比如 yourdomain.com），base 留空或写 '/'
  // 如果部署在子路径下（比如 github.io/仓库名），才需要写 base: '/仓库名'
});