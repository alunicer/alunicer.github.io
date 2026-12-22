# 性能测试与图片加载优化记录

测试日期：2026-12-22  
测试对象：`https://alun666.top`（当前线上版本）以及本仓库优化前/后的本地构建

## 结论

1. 图片加载**还能优化，而且主要浪费不在“是否用了 AVIF”，而在“给浏览器派了多大的变体”**。
   线上版本已经使用 Astro 的 AVIF/WebP 响应式图片，但详情页桌面端会为约 204px 宽的缩略图下载
   960w 的图片，灯箱在 1440×900 屏幕上也会统一下载 1600w 的大图。
2. 中国大陆到该站点的实际瓶颈还包括 **Cloudflare 边缘到 GitHub Pages 的回源**与**运营商国际路由**。
   线上 HTML 目前是 `cf-cache-status: DYNAMIC`，每次访问都要回源；Cloudflare 免费套餐在大陆没有
   正式节点，探针会落到香港、洛杉矶、圣何塞甚至伦敦。这部分需要在 Cloudflare 后台配置缓存规则，
   代码本身无法改 GitHub Pages 的响应头。

## 1. 线上网络测试

DNS（AliDNS / DNSPod DoH，解析结果一致）：

```text
alun666.top  A  104.21.62.142   172.67.136.167   TTL 300s
```

这两个地址属于 Cloudflare；响应头同时出现 `server: cloudflare`、`x-served-by: cache-...-HKG/LAX/LHR`
以及 `x-github-edge-region` / `x-cache`，说明链路是：

```text
访客 → Cloudflare 边缘 → GitHub Pages（Fastly 缓存/源站）
```

线上响应头（修改前，2026-12-22）：

| 资源 | 关键响应头 / 现象 |
| --- | --- |
| `/months/04/` HTML | `cache-control: max-age=600`，`cf-cache-status: DYNAMIC`（Cloudflare 不缓存 HTML） |
| `/_astro/*.avif` | `cache-control: max-age=14400`（4 小时），`cf-cache-status` 有 `HIT` 也有 `MISS`；首次落到某个边缘节点或缓存过期后要回源 |
| 编码 | HTML 为 Brotli，图片已是 AVIF/WebP，无需再靠“换格式”节省主要字节 |

使用 Globalping 公共探针做的一次 HTTP 实测（单次、社区节点，只代表这些节点当时的网络）：

| 资源 | 大陆节点 | 落地 Cloudflare 边缘 | 总耗时 | 首字节 |
| --- | --- | --- | ---: | ---: |
| 4 月页面 HTML | 上海联通 | 香港 HKG | 463 ms | 367 ms |
| 4 月页面 HTML | 成都阿里云 | 洛杉矶 LAX | 972 ms | 312 ms |
| 4 月页面 HTML | 北京移动 | 圣何塞 SJC | 1406 ms | 561 ms |
| 锦绣杜鹃 1600w AVIF（约 331 KB） | 北京 / 成都 / 上海 | HKG / LAX / LHR 均有 | 658–1347 ms | 226–386 ms |
| 锦绣杜鹃 640w AVIF（约 157 KB） | 北京 / 成都 / 上海 | LHR / LAX / LHR | 779–2481 ms | 243–337 ms |

同一张 1600w 图片从香港、新加坡、德国、美国的探针访问，总耗时约为 385 / 446 / 244 / 58 ms。
这组对比主要说明：**从大陆访问时，结果随运营商路由剧烈波动**；其中北京移动 / 上海联通曾落到伦敦
机房，单是建连和 TLS 就明显变慢。Cloudflare 的 `server-timing` 里回源耗时约 84–280 ms，
HTML 改为边缘缓存后可以省掉这部分。

源站图片本身：仓库里共有 65 张原始照片、125.8 MB，其中 8 张超过 5 MB（最大 15.3 MB）。
现代浏览器并不会直接下载这些原图（会选中 AVIF 变体），但未压缩原图作为兜底资源被打进了构建产物：
优化前 `dist` 有 115.9 MB，其中一批 3072/4096px 的 JPG 兜底文件单个 2–2.5 MB。

## 2. 本地前后对照（确定性测试）

方法：Microsoft Edge 159 无头浏览器，禁用缓存，通过 DevTools 协议限速；对比的是同一个本地构建
（优化前的 `dist` 已保留用于测试）。所有图片均成功解码、无控制台错误、无横向溢出。

- 手机：390×844，DPR 3，模拟 2 Mbps 下行 / 150 ms RTT（慢速 4G）
- 桌面：1440×900 @2x（5 Mbps / 40 ms）、1366×768 @1x（5 Mbps / 40 ms）
- 测试页面：`/months/04/锦绣杜鹃/`（6 张图）、`/months/04/`、`/months/`、`/plants/春飞蓬/`

### 首屏流量

| 场景 | 优化前总流量 / 其中图片 | 优化后总流量 / 其中图片 | 变化 |
| --- | --- | --- | --- |
| 详情页 · 桌面 1440×900 @2x | 925 KB / 705 KB | 492 KB / 271 KB | 总 −47%，图片 −62% |
| 详情页 · 桌面 1366×768 @1x | 490 KB / 271 KB | 378 KB / 157 KB | 总 −23%，图片 −42% |
| 详情页 · 手机 390×844 @3x，慢速 4G | 634 KB / 410 KB | 492 KB / 271 KB | 总 −22%，图片 −34% |
| 月份封面总览 · 桌面 @1x | 602 KB / 388 KB | 351 KB / 126 KB | 总 −42%，图片 −68% |
| 月份封面总览 · 桌面 @2x | 602 KB / 388 KB | 554 KB / 330 KB | 总 −8%，图片 −15% |
| 月份封面总览 · 手机 @3x，慢速 4G | 606 KB / 388 KB | 450 KB / 221 KB | 总 −26%，图片 −43% |
| 植物汇总页 · 手机 @3x，慢速 4G | 356 KB / 140 KB | 319 KB / 102 KB | 总 −10%，图片 −27% |
| 4 月植物页 · 手机 @3x，慢速 4G | 554 KB / 322 KB | 557 KB / 322 KB | 基本不变（本来已选到小图） |

### 灯箱与 LCP

- 详情页点击第 3 张照片打开灯箱（桌面 1440×900 @1x）：实际下载的大图从 1600w 的 **335 KB**
  变为 640w 的 **88 KB**（−74%），显示尺寸仍是 594×792，画面清晰度足够。
  连同前面加载的缩略图，整页累计传输量从 830 KB 降到 471 KB（−43%）。
- 手机详情页（慢速 4G）LCP：3 次重复的中位数从 **2672 ms** 降到 **2424 ms**（约 −9%），
  FCP 中位数 1736 ms → 1756 ms（在噪声范围内，基本不变）。
- 月份封面总览手机慢速 4G：LCP 2504 ms → 1828 ms（−27%）。

### 构建产物

| 指标 | 优化前 | 优化后 |
| --- | ---: | ---: |
| `dist` 总大小 | 115.9 MB / 996 个文件 | 63.4 MB / 1018 个文件 |
| 单个最大文件 | 2.51 MB（4096px JPG） | 0.35 MB（AVIF） |
| 构建时生成的 `.jpg/.webp/.avif` 图片总量 | 115.5 MB | 62.9 MB |

## 3. 已做的代码改动

- `src/pages/months/[month]/[plant].astro`、`src/pages/plants/[plant].astro`
  - 用与 `.photo-grid-full` 实际 CSS 宽度一致的 `sizes`（最大约 204px），桌面 @2x 不再下载 960w。
  - 缩略图候选宽度收紧为 320/480w：3x 手机上 480w 已经是实际显示像素的约 2.7 倍，肉眼差异很小，
    但少约三分之一字节。
  - 灯箱从“只有一张 1600w”改为 640/960/1280/1600w 的 `srcset`，`sizes` 同时考虑 92vw 与 88vh
    限制（竖图不会再去下载 1600w）。灯箱打开前在 `pointerdown` / `focus` 时预取所选大图。
  - 现代浏览器走 AVIF；无 JS 时点击链接仍可直接打开原图查看（渐进增强）。
- `src/pages/months/[month].astro`
  - 同上接入灯箱响应式 `srcset`、预取；给 `Picture` 指定 `width={640}`，兜底图不再是原始大图。
- `src/pages/months/index.astro`
  - 封面从固定 600px 的 `<img>` 改为 `Picture`：240/360/480/600w 响应式，首张封面高优先级，
    其余保持懒加载。
- 所有 `Picture` 都显式传入最大候选宽度，Astro 不再额外生成 3072/4096px 的原始尺寸 JPG 兜底。
- 没有删除或覆盖任何原始照片内容；`git diff` 只涉及以上 4 个页面文件和本说明。

## 4. 建议在 Cloudflare 后台做的设置（尚未自动修改）

GitHub Pages（Actions 部署）不支持 `_headers` 文件，所以以下规则要在 Cloudflare 控制台操作。
本次没有改动你的 Cloudflare 账号。进入域名 → **Caching → Cache Rules → Create rule**：

### 规则 A：Astro 带哈希的静态资源（高优先级）

匹配表达式：

```text
(http.host eq "alun666.top" or http.host eq "www.alun666.top")
and starts_with(http.request.uri.path, "/_astro/")
```

建议设置：

- Cache eligibility：**Eligible for cache**
- Edge TTL：**Ignore cache-control header and use this TTL** → `1 year`
- Browser TTL：**Override origin** → `1 year`

原因：`/_astro/` 下文件名带内容哈希，内容变了 URL 也会变，可以安全地缓存一年；目前只有 4 小时。
这会让回访用户和高 DPI 设备后续打开图片直接命中浏览器/边缘缓存，不再回 GitHub Pages。

### 规则 B：HTML 页面在边缘短暂缓存

匹配表达式：

```text
(http.host eq "alun666.top" or http.host eq "www.alun666.top")
and (
  http.request.uri.path eq "/"
  or starts_with(http.request.uri.path, "/months/")
  or starts_with(http.request.uri.path, "/plants/")
)
```

建议设置：

- Cache eligibility：**Eligible for cache**
- Edge TTL：覆盖并使用 **10 minutes**（与现有 `max-age=600` 一致）
- 可选：Tiered Cache → 打开 **Smart Tiered Cache**（Cloudflare 免费套餐可用）

原因：这些页面完全静态，但目前 `cf-cache-status` 是 `DYNAMIC`，每次都要回源。HTML 边缘缓存后
可以省掉 `cfOrigin` 的 84–280 ms；发布新内容后最多 10 分钟自动更新，急的话在 Deploy 后
Purge Cache 对应 URL。Cloudflare 默认确实不缓存 HTML，必须创建规则使其“Eligible for cache”。

验证：规则生效后再次请求

```text
curl.exe -sI https://alun666.top/_astro/<任意图片文件>
curl.exe -sI https://alun666.top/months/04/
```

观察 `cache-control` 是否变为一年、HTML 是否出现 `cf-cache-status: HIT`。

### 国内访问的长期选项

Cloudflare 全球版（Free/Pro/Business）在中国大陆没有正式的 Anycast 节点，大陆运营商到
HKG/LAX/SJC/LHR 的路由由运营商决定，免费缓存规则无法改变这条路径。
Cloudflare 官方 **China Network** 需要 Enterprise 套餐并单独订阅，且要求主域名完成 ICP 备案；
如果多数访客在中国大陆且对速度要求高，需要评估国内云 CDN/对象存储（同样需要 ICP 备案）
或带大陆优化线路的香港/新加坡节点。

参考：[Cloudflare Cache 概览](https://developers.cloudflare.com/cache/get-started/)、
[China Network 概述](https://developers.cloudflare.com/china-network/)。

## 5. 状态

以上代码修改已经通过本地 `npm run build`（73 个页面）和浏览器实测，**尚未提交、也尚未推送到
GitHub，因此线上 `alun666.top` 仍是优化前版本**。推送到 `master` 后 `.github/workflows/deploy.yml`
会自动重新部署。
