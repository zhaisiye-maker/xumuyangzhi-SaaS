## Web 后台开发部署登录说明

- **文档定位**：How-to + Reference
- **目标读者**：需要启动、联调、构建、预览或交接 `web-admin` 的开发与测试人员
- **文档目标**：用一份文档说清楚 Web 后台当前怎么启动、怎么登录、怎么构建、怎么预览，以及当前仓库对“部署”的支持边界

---

## 1. 先理解当前 Web 后台是什么

当前 `web-admin` 不是独立后端系统，而是一个通过 CloudBase Web SDK + 云函数 BFF 访问业务能力的管理后台。

它当前已经具备这些真实业务页面：

- `dashboard`
- `monitoring`
- `alerts`
- `analysis`
- `config`
- `organization`
- `platform`
- `system`

其中：

- `platform` 只在平台权限会话下可见
- `system` 已经是**真实接线页**，但不是实时运维页

---

## 2. 开发前准备

### 2.1 必要前提

- 本机已安装 Node.js
- 已有可用的 CloudBase 环境
- 已能访问当前项目所用环境
- 若要登录 Web 后台，环境侧必须先启用 **用户名/邮箱 + 密码登录**

### 2.2 依赖安装

推荐直接在仓库根目录执行：

```bash
npm run install:all
```

如果只想补装 Web 端依赖，也可以单独进入 `web-admin`：

```bash
cd web-admin
npm install
```

### 2.3 环境配置同步

项目通过根目录 `config/runtime-env.json` 统一维护多端环境配置，Web 端生成文件为：

- `web-admin/src/config/runtime.js`

修改环境配置后，先回到仓库根目录执行：

```bash
npm run sync:runtime
```

不要直接手改 `web-admin/src/config/runtime.js`。

---

## 3. 本地启动 Web 后台

### 3.1 推荐顺序

1. 在仓库根目录执行 `npm run sync:runtime`
2. 确认 `authSession`、`bff`、`scheduler`、`seedTemplates` 已部署到目标环境
3. 进入 `web-admin`
4. 执行 `npm run dev`

```bash
cd web-admin
npm run dev
```

### 3.2 相关脚本说明

`web-admin/package.json` 当前提供以下脚本：

- `npm run dev`：启动 Vite 本地开发服务器
- `npm run build`：构建生产产物到 `web-admin/dist`
- `npm run check`：当前等价于 `npm run build`
- `npm run preview`：本地预览构建产物，默认带 `--host`

### 3.3 根目录与子项目命令如何配合

- **根目录命令**：适合做全项目校检、统一配置同步、统一测试
- **`web-admin` 子目录命令**：适合只处理 Web 页面开发、构建与预览

常见组合：

- 改完配置后：`npm run sync:runtime`
- 只验证 Web 能否构建：`npm run check:web`
- 做整仓回归：`npm run check`

---

## 4. 当前登录方式

### 4.1 正式主路径

当前 Web 后台已经切到 **CloudBase 账号密码登录主路径**。

前端封装位于：

- `web-admin/src/services/cloudbase.js`

当前登录规则：

- 输入带 `@` 的账号时，按邮箱登录
- 不带 `@` 时，按用户名登录
- 登录成功后会继续恢复业务会话与租户上下文

### 4.2 登录前置条件

如果登录页始终无法成功，优先检查：

- CloudBase 环境是否启用了用户名密码登录
- 当前环境的 `clientId / publishableKey / envId` 是否已经通过统一配置同步
- 登录账号是否已经在环境侧创建

### 4.3 首次登录后的可能路径

登录成功后，系统会继续判断会话上下文，可能进入三种状态：

#### 1）已有租户上下文
直接进入租户后台工作区。

#### 2）已登录但尚无租户
进入 `onboarding`，创建首个租户、首个场区与首个物种能力包。

#### 3）平台账号
若会话带 `platformAccess.enabled`，会进入平台总台模式，并可在需要时附带租户上下文下钻。

---

## 5. 当前页面访问模式

### 5.1 租户后台模式

用于日常业务配置与数据处理，主要页面包括：

- `dashboard`
- `monitoring`
- `alerts`
- `analysis`
- `config`
- `organization`
- `system`

### 5.2 平台总台模式

仅在平台权限会话下开启，当前重点覆盖：

- 跨租户总览
- 平台治理摘要
- 附带租户下钻
- 跨租户审计核对

如果当前账号没有平台权限，就不会看到 `platform` 视图。

---

## 6. 构建、预览与部署边界

### 6.1 本地构建

```bash
cd web-admin
npm run build
```

构建产物输出到：

- `web-admin/dist`

### 6.2 本地预览

```bash
cd web-admin
npm run preview
```

适合在本地确认生产构建后的静态资源是否可访问。

### 6.3 当前仓库对“部署”的支持边界

当前仓库已经提供：

- 可用的构建入口
- 统一环境配置同步
- 静态产物输出目录

当前仓库**尚未提供**：

- 一键发布 Web 静态站点的脚本
- 独立的 Web 发布流水线文档
- 自动同步静态托管/CDN 的仓库内命令

因此当前更准确的表述是：

- **仓库已支持构建与本地预览**
- **远端静态托管发布仍需结合实际环境流程执行**

---

## 7. 联调建议顺序

如果你要同时联调小程序、Web 与云函数，建议按下面顺序：

1. 修改 `config/runtime-env.json`
2. 执行 `npm run sync:runtime`
3. 部署/更新 `authSession`、`bff`、`scheduler`、`seedTemplates`
4. 先验证 Web 登录是否成功
5. 再验证租户初始化、组织建档、预警闭环、系统页接线状态
6. 最后做小程序与 Web 的跨端行为回归

这样能先把最容易卡住的 **会话、配置、环境一致性** 问题排掉。

---

## 8. 校检与测试现状

### 8.1 推荐校检命令

在仓库根目录：

```bash
npm run check
```

这会串联：

- `npm run sync:runtime`
- `npm run sync:session-core`
- `npm run check:scripts`
- `npm run test`
- `npm run check:miniprogram`
- `npm run check:web`
- `npm run check:cloudfunctions`

### 8.2 当前测试边界

根目录 `npm run test` 由 `scripts/run-tests.js` 驱动，当前只会扫描：

- `tests/**/*.test.js`

这意味着：

- 当前已有 Node 侧单测基线
- `web-admin` 已补最小 smoke test，当前覆盖 `dashboard / platform / system / organization / alerts / config` 六个关键页面
- Web 页面已不再只靠构建通过兜底，但**仍没有** Playwright 级浏览器回归，复杂交互仍建议保留人工联调

---

## 9. 常见误解与纠偏

### 9.1 “`system` 是实时运维页吗？”
不是。当前它是 **真实接线状态页**，重点是：

- 哪些链路已经真实接通
- 哪些能力仍未接通实时探针
- 平台/租户视角下各自能看到什么

### 9.2 “README 里写了 Web 后台，是不是已经有完整发布体系？”
不是。当前是 **构建与联调体系已成型**，但 **远端部署流程还没有在仓库内彻底产品化**。

### 9.3 “为什么有的成员在组织页搜不到？”
通常是因为对方还没有登录过一次系统，导致用户档案未自动建好。让对方先登录一次 Web 或小程序，再回来搜索。

---

## 10. 建议配套阅读

- `README.md`
- `docs/web-admin-页面接线与能力边界.md`
- `docs/全项目整改任务清单-20260508.md`
