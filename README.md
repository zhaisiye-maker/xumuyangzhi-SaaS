# 牧云智养

本项目是一个基于微信小程序 + CloudBase 云开发构建的智慧养殖 SaaS 应用，面向养殖企业与个体老板，支持多租户、多场区、多物种与多角色协同管理，覆盖工作台、实时监控、预警闭环、经营分析、报表、消息与 AI 研判等核心业务场景。

[![Powered by CloudBase](https://7463-tcb-advanced-a656fc-1257967285.tcb.qcloud.la/mcp/powered-by-cloudbase-badge.svg)](https://github.com/TencentCloudBase/CloudBase-AI-ToolKit)  

> 本项目基于 [**CloudBase AI ToolKit**](https://github.com/TencentCloudBase/CloudBase-AI-ToolKit) 开发，采用 CloudBase 小程序能力、云函数、定时任务与 MCP 协同模式，提供从业务配置、数据处理到部署运维的一体化开发基础。

## 项目特点

- 多租户与多角色协同：支持老板、场长、技术员等角色在统一租户模型下协作。
- 多物种配置化：支持猪、牛、羊、禽、蜂、水产等物种模板与租户自定义配置。
- 监控与预警闭环：支持监测录入、规则判断、预警生成、任务处理与闭环追踪。
- 经营分析与报表：支持成本、行情、利润快照、日报周报与经营概览。
- 消息与 AI 能力：支持消息绑定、规则推送、AI 研判建议与辅助决策。
- 小程序 + Web 管理台：包含业务小程序端与 `web-admin` 管理后台。

## 项目架构

### 云函数
- `authSession`：恢复登录态、读取用户档案、租户关系与角色上下文。
- `bff`：统一业务入口，处理租户、场区、监控、预警、分析、报表、消息与 AI 相关请求。
- `scheduler`：执行天气/行情同步、指标聚合、报表快照与消息推送等定时任务。
- `seedTemplates`：初始化标准物种模板、指标、阶段与规则数据。
- `getOpenId`：获取用户的 `openid`、`appid` 和 `unionid`，用于基础云能力验证。

### 小程序页面
- `index`：启动页，会话恢复与路由跳转。
- `onboarding`：企业初始化与物种模板引导。
- `workbench`：工作台摘要与任务入口。
- `monitor`：实时监控与指标趋势。
- `alerts`：预警列表与闭环处理。
- `analysis`：成本、行情与利润分析。
- `config-center`：场区、物种、指标、阶段与规则配置。
- `reporting`：日报/周报快照与经营总览。
- `ai-advisor`：AI 研判与建议输出。
- `messages`：消息绑定、推送规则与消息记录。

### 自定义组件
- `cloudbase-badge`：CloudBase 品牌标识组件。

## 开始使用

### 前提条件
- 安装微信开发者工具。
- 拥有腾讯云开发账号，并可访问目标环境。

### 安装依赖
当前项目包含多个云函数目录，建议分别为以下目录安装依赖并上传部署：
- `cloudfunctions/authSession`
- `cloudfunctions/bff`
- `cloudfunctions/scheduler`
- `cloudfunctions/seedTemplates`
- `cloudfunctions/getOpenId`

### 配置云开发环境
当前项目通过 `miniprogram/config/env.js` 统一维护环境 ID，`miniprogram/app.js` 会自动读取该配置并注入 `wx.cloud.init`。

请修改如下文件：
```javascript
module.exports = {
  envId: 'cloudbase-9gykb9ii5234d97c',
  appName: '牧云智养',
};
```
如需切换环境，只需更新 `envId`，无需直接修改 `miniprogram/app.js`。

### 本地开发
1. 打开微信开发者工具并导入本项目。
2. 确认 `miniprogram/config/env.js` 中的 `envId` 指向目标环境。
3. 上传并部署 `authSession`、`bff`、`scheduler`、`seedTemplates`，必要时同步部署 `getOpenId`。
4. 在微信开发者工具中重新编译并预览小程序。

## 目录结构
```
├── cloudfunctions/
│   ├── authSession/      # 会话恢复、用户与租户上下文
│   ├── bff/              # 统一业务入口
│   ├── scheduler/        # 定时任务与消息推送
│   ├── seedTemplates/    # 模板与初始化数据
│   └── getOpenId/        # 基础云能力验证
├── miniprogram/
│   ├── app.js
│   ├── app.json
│   ├── config/
│   │   └── env.js        # 当前环境配置
│   ├── services/         # 云函数调用与业务接口封装
│   ├── pages/
│   │   ├── index/
│   │   ├── onboarding/
│   │   ├── workbench/
│   │   ├── monitor/
│   │   ├── alerts/
│   │   ├── analysis/
│   │   ├── config-center/
│   │   ├── reporting/
│   │   ├── ai-advisor/
│   │   └── messages/
│   └── sitemap.json
├── web-admin/            # Web 管理后台
├── project.config.json
└── project.private.config.json
```

## 云开发使用示例

当前项目主要通过 `miniprogram/services/*` 封装调用 `authSession` 与 `bff` 云函数，不建议在前端直接读写多租户业务集合。

```javascript
const sessionService = require('../../services/session');
const farmService = require('../../services/farm');
const monitorService = require('../../services/monitor');

async function loadMonitorPage() {
  const session = await sessionService.fetchSession();
  const context = sessionService.getContext();
  const tenantId = context.tenantId || session.currentTenantId;

  const farmsResult = await farmService.listFarms(tenantId, 'ACTIVE');
  const farms = farmsResult.data.items || [];
  const farmId = context.farmId || (farms[0] && farms[0]._id) || '';

  const overviewResult = await monitorService.getMonitorOverview({
    tenantId,
    farmId,
  });

  return overviewResult.data;
}
```

如需直接调用云函数，可复用 `miniprogram/services/cloud.js` 中的封装：

```javascript
const { callBff } = require('../../services/cloud');

const result = await callBff('getProfitOverview', {
  tenantId: 'your-tenant-id',
  farmId: 'your-farm-id',
});
```

建议优先复用已有 `services` 层，统一处理鉴权、错误抛出与多租户上下文。

## 扩展开发
您可以根据项目需求，添加新的云函数和页面，实现更多的云开发功能。

## 当前部署信息
- 部署环境：`cloudbase-9gykb9ii5234d97c`
- 部署时间：`2026-04-03`
- 小程序当前环境配置：`miniprogram/config/env.js`

### 已部署云函数
- `authSession`
- `bff`
- `scheduler`
- `seedTemplates`
- `getOpenId`

### CloudBase 控制台入口
- 环境概览：`https://tcb.cloud.tencent.com/dev?envId=cloudbase-9gykb9ii5234d97c#/overview`
- 云函数列表：`https://tcb.cloud.tencent.com/dev?envId=cloudbase-9gykb9ii5234d97c#/scf`
- 环境配置：`https://tcb.cloud.tencent.com/dev?envId=cloudbase-9gykb9ii5234d97c#/env`

### 说明
- 当前项目是微信小程序 + 云函数项目，不涉及 CloudBase 静态网站托管发布地址。
- 小程序端调用云函数时，需在微信开发者工具中使用同一 CloudBase 环境并重新编译。
