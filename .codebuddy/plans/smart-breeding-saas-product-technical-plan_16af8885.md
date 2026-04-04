---
name: smart-breeding-saas-product-technical-plan
overview: 为当前微信小程序 CloudBase 模板项目制定一份可落地的智慧养殖 SaaS 平台产品与技术方案，重点覆盖多租户、多物种、元数据驱动架构以及老板/场长/技术员三类角色的 MVP 路线，不进入代码实现。
design:
  architecture:
    component: tdesign
  styleKeywords:
    - 数字农业
    - 生态绿渐变
    - 玻璃拟态
    - 深色监控舱
    - 卡片化看板
    - 风险分级
  fontSystem:
    fontFamily: PingFang SC
    heading:
      size: 34rpx
      weight: 600
    subheading:
      size: 28rpx
      weight: 500
    body:
      size: 24rpx
      weight: 400
  colorSystem:
    primary:
      - "#1F8F55"
      - "#1FA37A"
      - "#2E7CF6"
    background:
      - "#081B1F"
      - "#10292E"
      - "#F4F8F6"
      - "#FFFFFF"
    text:
      - "#F7FAF9"
      - "#D7E4DF"
      - "#17302A"
      - "#4C6660"
    functional:
      - "#16A34A"
      - "#F59E0B"
      - "#DC2626"
      - "#2E7CF6"
todos:
  - id: refine-scope
    content: 用[subagent:code-explorer]细化路由、页面与函数改造点
    status: completed
  - id: model-security
    content: 用[mcp:CloudBase MCP]建立集合、索引与安全规则
    status: completed
    dependencies:
      - refine-scope
  - id: backend-core
    content: 实现authSession与bff云函数，落地租户角色权限
    status: completed
    dependencies:
      - refine-scope
      - model-security
  - id: frontend-pages
    content: 开发引导、工作台、监控、预警、分析、配置页面
    status: completed
    dependencies:
      - refine-scope
      - backend-core
  - id: async-integrations
    content: 实现汇总任务、天气行情同步与微信推送链路
    status: completed
    dependencies:
      - model-security
      - backend-core
  - id: docs-handoff
    content: 用[skill:documentation-writer]补齐README与运维手册
    status: completed
    dependencies:
      - frontend-pages
      - async-integrations
---

## User Requirements

- 当前阶段先输出完整产品与技术方案，不立即进入开发。
- 平台面向养殖企业与个体老板，支持猪、牛、羊、禽、蜂、水产等多物种统一管理，并允许一个租户管理多个养殖场、多个物种与多个养殖单元。
- 系统需严格进行租户隔离，租户拥有独立企业资料、业务参数、指标体系、阶段阈值与预警规则配置空间。
- 需支持标准物种模板与租户自定义：可新增、修改、删除监测指标，配置指标分组、生长阶段、阈值、药品类型、休药期等规则。

## Product Overview

该平台是一个面向老板、场长、技术员的智慧养殖管理系统，核心界面由租户工作台、实时监控、配置中心、预警任务、经营分析组成。页面应突出跨物种、多基地、风险分级和经营概览，视觉上以动态图表、状态卡片、风险横幅、任务流和趋势报表形成“远程看场、及时预警、经营可算”的使用体验。

## Core Features

- 多租户与多角色协同：老板全局查看与审批，场长负责单场运营，技术员负责巡查、录入与处理预警。
- 物种模板与元数据配置：支持物种选择向导、指标定义、指标分组、生长阶段配置、阈值管理、多物种混养隔离。
- 实时监控中心：展示环境、体征、生产、投入品与防疫数据，并按配置自动生成趋势图、仪表盘和重点指标卡。
- 预警与智能建议：支持环境超标、物种特异异常、任务提醒、处理闭环，并输出环境调控与生产决策建议。
- 经营分析：支持成本归集、市场价格录入或同步、利润预测、日报周报与多场对比。
- 微信消息体系：建立用户绑定关系，按角色推送日报、重大风险、审批提醒和待办通知。

## Tech Stack Selection

- 当前代码库已确认是微信小程序原生模板项目：
- `miniprogram/config/env.js` 统一维护 CloudBase 环境 `cloudbase-9gykb9ii5234d97c`，`miniprogram/app.js` 启动时自动读取该配置
- `miniprogram/app.json` 当前仅注册 `pages/index/index`
- `cloudfunctions/getOpenId/index.js` 是现有唯一云函数
- 首期推荐沿用现有技术基础，采用 CloudBase 中心化方案：
- 前端：微信小程序原生 JS/WXML/WXSS
- 图表：ECharts 小程序适配方案，封装为统一图表组件
- 后端：CloudBase 云函数为主，采用“小程序 BFF + 定时任务”模式
- 数据层：CloudBase 文档数据库作为 MVP 主存储
- 数据库推荐：
- MVP 不直接上双库，优先用 CloudBase 文档数据库承载租户、角色、农场、物种模板、指标定义、监测记录、告警、成本与利润快照
- 高频监测数据采用“原始记录 + 小时/天汇总快照”双层结构
- 当设备写入峰值、对账报表复杂度明显上升后，再演进到 CloudRun 接入层与 MySQL 补充报表库，避免首期过度设计

## Implementation Approach

采用“元数据中心 + 业务 BFF + 监测事实库 + 汇总快照”的方法落地。租户、物种、指标、阶段、阈值、角色、预警规则全部配置化，前端按元数据动态渲染页面；监测数据按追加写入保存，经营与告警看板优先读取汇总结果，而不是直接扫描全量原始数据。

关键技术决策：

1. **用文档数据库先跑通元数据驱动**

- 用户要求动态指标、动态阶段、跨物种扩展，文档模型更适合首期快速迭代。
- 避免一开始引入 MySQL + NoSQL 双写、同步、事务拆分带来的复杂度。

2. **所有租户业务读写统一走云函数**

- 小程序端不直接开放多租户集合写权限，避免越权访问。
- 在云函数内统一校验 `openid -> tenantId -> role -> farm scope`，把租户隔离做到服务层和安全规则双保险。

3. **监测数据按“事实表 + 聚合表”分层**

- 原始监测记录适合追加写入，复杂图表和日报适合读取小时/天汇总。
- 原始查询复杂度通常为 O(n)，汇总查询可降到 O(k)，k 为时间桶数量，能显著降低图表加载成本。

4. **外部接口与消息推送走异步任务**

- 天气、行情、日报推送不阻塞主业务请求。
- 先用定时云函数调度；若后续外部回调或设备并发明显增大，再升级 CloudRun 接入层。

## Implementation Notes

- 保留当前 `app.js` 的 CloudBase 初始化逻辑，避免在首轮改造中扩大启动风险。
- 现有 `pages/index/index` 适合作为启动页/登录引导/租户上下文恢复页，不建议直接删除。
- 热路径是监测看板、预警列表、工作台摘要：
- 监测图表避免按指标逐个请求，改为按农场/物种批量读取
- 元数据定义本地缓存，减少重复拉取
- 利润与经营摘要优先读快照集合，避免每次重算
- 日志应统一记录 `requestId、tenantId、userId、action、farmId`，不要打印手机号、微信标识明文或大体量原始载荷。
- 对旧模板的 blast radius 控制：
- 首期新增业务页面与新云函数，不强依赖改动 `getOpenId`
- 入口页先完成“会话恢复 + 角色跳转”，再逐步替换模板展示内容

## Architecture Design

### System Structure

- 小程序端
- 启动与租户引导
- 工作台与多场切换
- 监控看板与图表展示
- 配置中心
- 预警与经营分析
- 云函数层
- `authSession`：登录态、用户档案、租户成员关系、角色范围
- `bff`：租户、农场、物种配置、指标、监测、预警、分析统一业务入口
- `scheduler`：天气同步、行情同步、监测聚合、日报与消息推送
- `seedTemplates`：预置物种模板与初始化数据
- 数据层
- 元数据集合：物种模板、指标定义、阶段定义、角色关系、预警规则
- 业务集合：农场、养殖单元、监测记录、投入品、告警、任务、成本台账
- 汇总集合：监测小时汇总、监测日汇总、利润快照、日报快照

### Core Data Relationships

- 一个用户可属于多个租户，但首期可先聚焦一个主租户上下文
- 一个租户可拥有多个养殖场
- 一个养殖场可包含多个养殖单元
- 一个养殖单元绑定一个主物种与一套指标/阶段规则
- 原始监测记录引用指标编码与时间戳，页面通过指标元数据解释单位、分组、阈值与展示方式

### Recommended CloudBase Collections

- `user_profiles`
- `tenant_memberships`
- `tenants`
- `farms`
- `breeding_units`
- `species_templates`
- `tenant_species_configs`
- `indicator_definitions`
- `stage_definitions`
- `alert_rules`
- `metric_records`
- `metric_agg_hourly`
- `metric_agg_daily`
- `inventory_ledger`
- `cost_ledger`
- `market_prices`
- `profit_snapshots`
- `alerts`
- `tasks`
- `message_bindings`

## Directory Structure

### Directory Structure Summary

以下结构基于当前模板项目扩展，优先复用已存在的小程序与云函数目录，不引入与现有架构冲突的新工程模式。

```text
c:/Users/zhais/CodeBuddy/20260403112859/
├── README.md  # [MODIFY] 更新项目定位、环境准备、集合说明、函数部署与页面说明
├── docs/
│   ├── architecture.md  # [NEW] 架构、集合设计、租户隔离与分阶段演进说明
│   └── ops-runbook.md  # [NEW] 环境变量、索引、定时任务、外部接口与消息模板配置手册
├── miniprogram/
│   ├── app.js  # [MODIFY] 保留云开发初始化，增加会话恢复、全局租户上下文与角色缓存
│   ├── app.json  # [MODIFY] 注册业务页面、底部导航顺序、页面标题与路由
│   ├── app.wxss  # [MODIFY] 增加全局主题变量、卡片/状态色/表单规范
│   ├── libs/
│   │   └── echarts.min.js  # [NEW] 图表库适配文件，供监控与经营分析页面复用
│   ├── services/
│   │   ├── cloud.js  # [NEW] 云函数调用、错误映射、请求封装
│   │   ├── session.js  # [NEW] 用户会话、租户上下文、角色信息获取与缓存
│   │   ├── metadata.js  # [NEW] 物种模板、指标、阶段、阈值相关接口封装
│   │   ├── monitor.js  # [NEW] 监测数据、图表、汇总接口封装
│   │   ├── alerts.js  # [NEW] 告警、任务、闭环处理接口封装
│   │   └── analysis.js  # [NEW] 成本、价格、利润快照接口封装
│   ├── utils/
│   │   ├── permission.js  # [NEW] 角色能力判断、页面可见性与按钮权限控制
│   │   ├── tenant-context.js  # [NEW] 当前租户/农场/物种上下文切换与持久化
│   │   ├── format.js  # [NEW] 数值、单位、时间、状态文本格式化
│   │   └── chart-option.js  # [NEW] 折线图、仪表盘、成本结构图的配置生成器
│   ├── components/
│   │   ├── farm-switcher/
│   │   │   ├── index.js  # [NEW] 农场与养殖单元切换组件
│   │   │   ├── index.json  # [NEW] 组件配置
│   │   │   ├── index.wxml  # [NEW] 下拉切换与状态展示
│   │   │   └── index.wxss  # [NEW] 组件样式
│   │   ├── metric-card/
│   │   │   ├── index.js  # [NEW] 通用指标卡组件，支持数值、单位、趋势、告警态
│   │   │   ├── index.json  # [NEW] 组件配置
│   │   │   ├── index.wxml  # [NEW] 指标卡结构
│   │   │   └── index.wxss  # [NEW] 组件样式
│   │   ├── alert-card/
│   │   │   ├── index.js  # [NEW] 告警卡组件，支持严重级别、建议与处理按钮
│   │   │   ├── index.json  # [NEW] 组件配置
│   │   │   ├── index.wxml  # [NEW] 告警卡结构
│   │   │   └── index.wxss  # [NEW] 组件样式
│   │   └── chart-panel/
│   │       ├── index.js  # [NEW] 图表容器组件，统一初始化、更新与空态处理
│   │       ├── index.json  # [NEW] 组件配置
│   │       ├── index.wxml  # [NEW] 图表面板结构
│   │       └── index.wxss  # [NEW] 组件样式
│   └── pages/
│       ├── index/
│       │   ├── index.js  # [MODIFY] 从模板首页改为启动页，处理登录、租户恢复与跳转
│       │   ├── index.json  # [MODIFY] 页面标题与组件依赖
│       │   ├── index.wxml  # [MODIFY] 改为品牌启动与身份引导界面
│       │   └── index.wxss  # [MODIFY] 改为平台启动页样式
│       ├── onboarding/
│       │   ├── index.js  # [NEW] 物种模板向导、企业初始化、多物种选择
│       │   ├── index.json  # [NEW]
│       │   ├── index.wxml  # [NEW]
│       │   └── index.wxss  # [NEW]
│       ├── workbench/
│       │   ├── index.js  # [NEW] 老板/场长/技术员工作台与摘要卡
│       │   ├── index.json  # [NEW]
│       │   ├── index.wxml  # [NEW]
│       │   └── index.wxss  # [NEW]
│       ├── monitor/
│       │   ├── index.js  # [NEW] 实时监控、指标筛选、图表联动
│       │   ├── index.json  # [NEW]
│       │   ├── index.wxml  # [NEW]
│       │   └── index.wxss  # [NEW]
│       ├── alerts/
│       │   ├── index.js  # [NEW] 告警列表、任务闭环、处理记录
│       │   ├── index.json  # [NEW]
│       │   ├── index.wxml  # [NEW]
│       │   └── index.wxss  # [NEW]
│       ├── analysis/
│       │   ├── index.js  # [NEW] 成本收益、市场价格、利润预测
│       │   ├── index.json  # [NEW]
│       │   ├── index.wxml  # [NEW]
│       │   └── index.wxss  # [NEW]
│       └── config-center/
│           ├── index.js  # [NEW] 物种配置、指标管理、阶段阈值、规则维护
│           ├── index.json  # [NEW]
│           ├── index.wxml  # [NEW]
│           └── index.wxss  # [NEW]
└── cloudfunctions/
    ├── authSession/
    │   ├── index.js  # [NEW] 获取 openid、用户档案、主租户、角色、场区范围
    │   └── package.json  # [NEW] 云函数依赖声明
    ├── bff/
    │   ├── index.js  # [NEW] 统一业务入口，按 action 分发各领域操作
    │   ├── package.json  # [NEW] 云函数依赖声明
    │   ├── lib/
    │   │   ├── db.js  # [NEW] 集合访问封装与公共查询方法
    │   │   ├── auth.js  # [NEW] 用户身份与成员关系解析
    │   │   ├── tenant-guard.js  # [NEW] tenantId、farm scope、角色校验
    │   │   └── validator.js  # [NEW] 请求参数、指标类型、规则结构校验
    │   └── handlers/
    │       ├── tenant.js  # [NEW] 租户、成员、企业资料相关操作
    │       ├── species.js  # [NEW] 模板、指标、阶段、阈值配置
    │       ├── farm.js  # [NEW] 农场、分场、养殖单元管理
    │       ├── metrics.js  # [NEW] 监测数据写入、查询、汇总读取
    │       ├── alerts.js  # [NEW] 告警生成、查询、处理闭环
    │       └── analysis.js  # [NEW] 成本、行情、利润快照查询
    ├── scheduler/
    │   ├── index.js  # [NEW] 定时任务入口
    │   ├── package.json  # [NEW] 云函数依赖声明
    │   └── jobs/
    │       ├── weather-sync.js  # [NEW] 天气数据同步与环境风险预判
    │       ├── market-sync.js  # [NEW] 市场价格同步
    │       ├── aggregate-metrics.js  # [NEW] 监测数据小时/天聚合
    │       └── push-daily-report.js  # [NEW] 经营日报与预警消息推送
    └── seedTemplates/
        ├── index.js  # [NEW] 初始化标准物种模板、指标与阶段数据
        └── package.json  # [NEW] 云函数依赖声明
```

## Key Data Structure Notes

- `species_templates`：平台级标准模板，包含物种编码、默认指标、默认阶段、默认分组
- `tenant_species_configs`：租户级物种启用配置，允许覆盖模板指标、阈值与规则
- `metric_records`：核心字段建议包含 `tenantId、farmId、unitId、speciesCode、indicatorCode、ts、value、source、stageId`
- `alerts`：核心字段建议包含 `tenantId、farmId、unitId、ruleId、severity、status、suggestion、createdAt、closedAt`
- `profit_snapshots`：按租户/农场/物种/日期保存预估收入、成本、净利润，避免前端实时重算

## Design Approach

采用“数字农业指挥舱”风格，面向移动端单手操作。整体以生态绿、湖蓝、深夜蓝为主，突出风险分级、跨场切换和动态图表。页面结构采用“顶部全局上下文 + 中部关键卡片 + 下部趋势/任务流 + 固定底部导航”的体系，底部导航建议为“工作台 / 监控 / 预警 / 分析 / 配置”。

## Page Planning

### 1. 启动与租户引导页

- 顶部品牌区：展示平台名称、企业欢迎语与视觉插画。
- 物种选择区：用大卡片呈现猪、牛、羊、禽、蜂、水产模板。
- 模板预览区：展示默认指标、阶段与业务特征摘要。
- 企业初始化区：填写企业名、首个农场、主营物种并确认进入。

### 2. 工作台页

- 顶部切换区：显示租户、农场、养殖单元和天气摘要。
- 核心经营卡：展示存栏、告警数、今日产出、预估利润。
- 风险横幅区：高亮重大风险、审批事项与处理入口。
- 今日任务区：按角色展示巡检、录入、审批和待办闭环。

### 3. 实时监控页

- 筛选工具栏：支持物种、农场、阶段、时间范围切换。
- 指标概览区：用指标卡展示环境、体征、生产核心数据。
- 趋势图表区：折线图、仪表盘、对比图联动展示。
- 异常洞察区：突出超阈值趋势、异常波动与建议动作。

### 4. 配置中心页

- 物种模板区：展示当前启用物种与模板来源。
- 指标管理区：按环境类、体征类、生产类、投入品类分组编辑。
- 阶段阈值区：可视化配置生长阶段、阈值和预警级别。
- 规则维护区：配置药品休药期、通知对象与处理流程。

### 5. 预警与任务页

- 风险筛选区：按等级、状态、农场、物种快速筛选。
- 告警流区：卡片化展示告警详情、影响范围与发生时间。
- 处理建议区：展示推荐操作、责任人和截止时间。
- 闭环记录区：保留确认、处理、复核与备注轨迹。

### 6. 经营分析页

- 利润总览区：展示预估收入、总成本、净利润与同比趋势。
- 成本结构区：用环图和条形图展示饲料、药品、人工等占比。
- 行情趋势区：展示市场价格、销售单价与波动提醒。
- 报表出口区：提供日报、周报、单场对比与导出入口。

## Interaction Notes

- 重要风险使用高对比色条与悬浮感卡片，增强即时可见性。
- 图表卡片支持点击下钻到指标明细或处理动作。
- 角色差异通过首页摘要和按钮权限直接体现，减少学习成本。
- 页面转场采用轻量滑动与淡入动效，保证流畅而不过度花哨。

## Agent Extensions

### MCP

- **CloudBase MCP**
- Purpose: 读取并配置云开发环境、集合结构、索引、安全规则、云函数与定时任务。
- Expected outcome: 云端资源规划与本地代码结构一致，减少手工配置偏差。

### SubAgent

- **code-explorer**
- Purpose: 在执行阶段继续扫描现有模板入口、页面依赖和新增模块影响范围。
- Expected outcome: 精确锁定改造点，避免遗漏模板默认逻辑或误改现有入口。

### Skill

- **documentation-writer**
- Purpose: 整理架构说明、部署步骤、运维手册与角色使用说明。
- Expected outcome: 形成可交付、可交接、可复用的项目文档体系。