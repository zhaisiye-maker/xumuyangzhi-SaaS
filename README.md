# 牧云智养

`牧云智养` 是一个基于 **微信小程序 + Web 管理后台 + CloudBase 云函数** 的智慧养殖 SaaS 项目，面向养殖企业与个体老板，覆盖多租户、多场区、多物种、多角色协同管理场景。

[![Powered by CloudBase](https://7463-tcb-advanced-a656fc-1257967285.tcb.qcloud.la/mcp/powered-by-cloudbase-badge.svg)](https://github.com/TencentCloudBase/CloudBase-AI-ToolKit)

> 本项目基于 [CloudBase AI ToolKit](https://github.com/TencentCloudBase/CloudBase-AI-ToolKit) 开发，当前主链路已经从早期 mock 逐步收敛为真实业务实现；但整体定位仍更适合 **联调、内部演示、小范围试运行**，尚未宣称为低运维风险的完全生产化系统。

## 当前仓库状态

- **小程序主链路已闭环**：初始化、监控录数、预警闭环、经营分析、报表、消息与 AI 研判已形成完整业务骨架。
- **Web 后台已接入真实业务页**：`dashboard / monitoring / alerts / analysis / config / organization / platform / system` 已具有明确页面分工。
- **`/system` 当前是“真实接线页”**：用于展示真实会话、真实业务摘要、真实治理链路与未接通能力边界；**它不是实时运维监控页**。
- **统一工程校检已可执行**：根目录 `npm run check` 会串联配置同步、测试、三端语法/构建检查。

## 三端结构概览

### 小程序端 `miniprogram/`

面向租户现场业务使用，当前核心页面包括：

- `index`：启动页，会话恢复与路由跳转
- `onboarding`：企业初始化与物种模板引导
- `workbench`：工作台摘要与任务入口
- `monitor`：实时监控与指标趋势
- `alerts`：预警列表与闭环处理
- `analysis`：成本、行情与利润分析
- `config-center`：场区、物种、指标、阶段与规则配置
- `reporting`：日报/周报快照与经营总览
- `ai-advisor`：AI 研判与建议输出
- `messages`：消息绑定、推送规则与消息记录

### Web 管理后台 `web-admin/`

面向管理、配置、治理与平台视角使用，当前页面矩阵如下：

- `dashboard`：租户工作台总览与待办
- `monitoring`：监测数据录入、补录与趋势查看
- `alerts`：预警中心，支持真实来源/规则筛选与闭环动作
- `analysis`：成本、行情、利润与经营判断
- `config`：场区、物种、指标、阶段、规则与能力包导入
- `organization`：成员治理、Owner 搜索加人、权限与审计
- `platform`：平台总台，提供跨租户概览与治理下钻
- `system`：系统接线状态与能力边界说明页，非实时运维看板

### 云函数 `cloudfunctions/`

- `authSession`：恢复登录态、读取用户档案、租户关系与角色上下文
- `bff`：统一业务入口，处理租户、场区、监控、预警、分析、报表、消息与 AI 请求
- `scheduler`：执行天气/行情同步、指标聚合、报表快照与消息推送等定时任务
- `seedTemplates`：初始化标准物种模板、指标、阶段与规则数据
- `getOpenId`：基础云能力验证

## 配置与环境同步

当前项目通过根目录 `config/runtime-env.json` 统一维护多端环境参数：

- 小程序生成配置：`miniprogram/config/env.js`
- Web 生成配置：`web-admin/src/config/runtime.js`

### 推荐修改方式

1. 先修改 `config/runtime-env.json`
2. 执行 `npm run sync:runtime`
3. 再重新编译小程序或重构建 Web 后台

请不要直接手改生成文件。

### 示例

```json
{
  "activeEnvironment": "integration",
  "environments": {
    "integration": {
      "label": "联调",
      "envId": "cloudbase-9gykb9ii5234d97c",
      "region": "ap-shanghai"
    },
    "testing": {
      "label": "测试",
      "envId": "cloudbase-9gykb9ii5234d97c"
    },
    "production": {
      "label": "生产",
      "envId": "cloudbase-9gykb9ii5234d97c"
    }
  }
}
```

## 开始使用

### 1. 前提条件

- 已安装 Node.js
- 已安装微信开发者工具
- 已具备目标 CloudBase 环境访问权限
- 若要使用 Web 后台登录，请先在环境侧开启 **CloudBase 用户名/邮箱 + 密码登录**

### 2. 安装依赖

优先执行根目录统一安装：

```bash
npm run install:all
```

如需手动处理，至少需要关注这些目录：

- `web-admin`
- `cloudfunctions/authSession`
- `cloudfunctions/bff`
- `cloudfunctions/scheduler`
- `cloudfunctions/seedTemplates`
- `cloudfunctions/getOpenId`

### 3. 部署基础云函数

本地联调前，至少应先上传并部署：

- `authSession`
- `bff`
- `scheduler`
- `seedTemplates`

`getOpenId` 主要用于基础能力验证，可按需部署。

### 4. 本地开发顺序

#### 小程序

1. 打开微信开发者工具并导入项目
2. 确认 `config/runtime-env.json` 的 `activeEnvironment`
3. 执行 `npm run sync:runtime`
4. 重新编译并预览小程序

#### Web 后台

1. 执行 `npm run sync:runtime`
2. 进入 `web-admin`
3. 启动本地开发服务器：`npm run dev`
4. 需要构建验证时执行：`npm run build`
5. 需要本地预览构建产物时执行：`npm run preview`

## Web 后台登录与初始化

### 当前登录主路径

当前 Web 后台已切换为 **CloudBase 账号密码登录主路径**：

- 用户名或邮箱 + 密码登录
- 前端登录封装位于 `web-admin/src/services/cloudbase.js`
- 当前不再把匿名登录作为 README 中推荐的正式入口

### 首次进入可能看到的状态

- **已存在有效会话**：直接恢复后台会话并进入工作区
- **无有效会话**：进入登录页，输入用户名/邮箱与密码
- **已登录但无租户**：进入 `onboarding`，创建首个租户、首个场区并选择物种模板
- **平台账号**：若会话带 `platformAccess.enabled`，可进入 `platform` 视角，并按需附带租户上下文下钻

### 成员建档说明

成员搜索与加入租户依赖 `user_profiles` 等用户档案数据；如果某个用户在组织页里搜不到，通常需要对方 **先登录一次 Web 后台或小程序**，让档案自动建好。

## 工程校检与测试

### 根目录命令

- `npm run install:all`：安装多目录依赖
- `npm run sync:runtime`：同步多端运行时配置
- `npm run sync:session-core`：同步共享会话核心实现
- `npm run test`：运行 `tests/**/*.test.js`
- `npm run check:web`：执行 Web 构建校验
- `npm run check`：执行统一校检入口

### 当前 `npm run check` 会串联

- 运行时配置同步
- 会话核心同步
- 根脚本与生成配置语法检查
- `node:test` 自动化测试
- 小程序脚本批量检查
- `web-admin` 构建
- 云函数脚本批量检查

### 当前测试边界

- `npm run test` 目前会扫描 `tests/**/*.test.js`，覆盖 Node 侧核心逻辑
- `npm run check` 已会串起 `web-admin` 的 `test:smoke + build`，当前最小测试基线覆盖：**会话核心、权限守卫、`alerts` handler 契约、scheduler 摘要归一化，以及 `dashboard / platform / system / organization / alerts / config` 六个关键 Web 页面 smoke**

- 仓库 **已内置最小 Web UI smoke test**，但**仍未接入 Playwright 级浏览器回归**


## Web 后台的真实页与边界说明

### 已接通真实数据的主页面

- `dashboard`
- `monitoring`
- `alerts`
- `analysis`
- `config`
- `organization`
- `platform`
- `system`

### 需要特别注意的边界

- `system` 是 **真实接线状态页**，会展示真实会话、租户摘要、治理总览、审计链路等；但它**不会伪装成实时云函数健康探针页**。
- `analysis` 仍可能读取到系统行情兜底数据，页面与接口会逐步补充来源/可信度表达。
- Web 后台构建当前可通过，但仍有拆包与首屏体积优化空间。

## 目录结构

```text
├── cloudfunctions/
│   ├── authSession/
│   ├── bff/
│   ├── scheduler/
│   ├── seedTemplates/
│   └── getOpenId/
├── config/
│   └── runtime-env.json
├── docs/
│   ├── 全项目检查复核报告-20260508.md
│   ├── 全项目整改任务清单-20260508.md
│   ├── web-admin-开发部署登录说明.md
│   └── web-admin-页面接线与能力边界.md
├── miniprogram/
├── web-admin/
├── scripts/
├── tests/
├── package.json
├── project.config.json
└── project.private.config.json
```

## 推荐先读的文档

- `docs/全项目整改任务清单-20260508.md`：当前项目整改路线与优先级
- `docs/web-admin-开发部署登录说明.md`：Web 后台开发、登录、构建、预览与部署说明
- `docs/web-admin-页面接线与能力边界.md`：Web 页面数据来源、模式差异与能力边界
- `docs/小程序交互逻辑与前后端联动审查报告.md`：小程序主链与前后端联动说明

## 当前部署信息

- 当前激活环境：`integration（联调）`
- 当前部署环境：`cloudbase-9gykb9ii5234d97c`
- 当前区域：`ap-shanghai`
- 统一配置源：`config/runtime-env.json`
- 小程序生成配置：`miniprogram/config/env.js`
- Web 生成配置：`web-admin/src/config/runtime.js`

### CloudBase 控制台入口

- 环境概览：`https://tcb.cloud.tencent.com/dev?envId=cloudbase-9gykb9ii5234d97c#/overview`
- 云函数列表：`https://tcb.cloud.tencent.com/dev?envId=cloudbase-9gykb9ii5234d97c#/scf`
- 环境配置：`https://tcb.cloud.tencent.com/dev?envId=cloudbase-9gykb9ii5234d97c#/env`

### 说明

- 切换联调 / 测试 / 生产环境时，只改 `config/runtime-env.json` 的 `activeEnvironment` 与对应环境参数，然后执行 `npm run sync:runtime`
- 当前 `integration / testing / production` 三个槽位已统一指向 `cloudbase-9gykb9ii5234d97c`，后续如要分环境，再分别替换对应槽位参数
- 小程序与 Web 在切环境后，都应使用同步后的同一 CloudBase 环境重新编译或重构建
