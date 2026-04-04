export const runtimeMeta = {
  appName: '牧云智养',
  envId: 'cloudbase-9gykb9ii5234d97c',
  packageName: 'CloudBase 个人版',
  region: 'ap-shanghai',
  staticDomain: 'https://cloudbase-9gykb9ii5234d97c-1418983597.tcloudbaseapp.com',
  functions: [
    { name: 'authSession', status: 'Active' },
    { name: 'bff', status: 'Active' },
    { name: 'scheduler', status: 'Active' },
    { name: 'seedTemplates', status: 'Active' },
    { name: 'getOpenId', status: 'Active' },
  ],
};

export const navItems = [
  { key: 'dashboard', label: '工作台', description: '总览与待办' },
  { key: 'monitoring', label: '监控中心', description: '监测与补录' },
  { key: 'alerts', label: '预警中心', description: '风险闭环' },
  { key: 'analysis', label: '经营分析', description: '成本、行情、利润' },
  { key: 'config', label: '配置中心', description: '主数据与规则' },
  { key: 'organization', label: '组织权限', description: '成员、租户、授权' },
  { key: 'system', label: '系统任务', description: '调度与环境状态' },
];

export const contextOptions = {
  tenants: ['牧云智养示范场', '沪北繁育基地'],
  farms: ['崇明一场', '崇明二场', '金山育肥区'],
  species: ['生猪', '蛋鸡', '肉牛'],
};

export const pageData = {
  dashboard: {
    eyebrow: 'OPERATIONS CONSOLE',
    title: '把小程序的五大能力沉淀为 PC 管理驾驶舱',
    description: '面向场长与运营管理者，统一查看租户概况、待办任务、风险状态、利润快照与环境联调信息。',
    primaryAction: '查看今日待办',
    secondaryAction: '进入配置中心',
    heroMetrics: [
      { label: '场区数量', value: '3', delta: '较昨日 +1' },
      { label: '在养单元', value: '11', delta: '稳定运行' },
      { label: '开放预警', value: '6', delta: '高风险 2 条' },
      { label: '预计利润', value: '¥ 128,600', delta: '最新快照 08:30' },
    ],
    featureCards: [
      { title: '工作台联动', body: '我的任务、预警摘要、利润快照三线合流，适合做管理首页。' },
      { title: '跨端上下文一致', body: '沿用租户、场区、单元、物种四层上下文，降低管理切换成本。' },
      { title: '云开发环境已就绪', body: '当前 CloudBase 环境和 5 个核心云函数均已处于 Active 状态。' },
    ],
    table: {
      title: '我的待办闭环',
      columns: ['任务', '来源', '负责场区', '状态', '截止时间'],
      rows: [
        ['补录早班温度', '监控补录', '崇明一场', '进行中', '09:40'],
        ['处理采食异常预警', '预警中心', '崇明二场', '待处理', '10:15'],
        ['更新今日玉米价格', '经营分析', '金山育肥区', '待确认', '14:00'],
      ],
    },
    panels: [
      {
        title: '实时风险看板',
        items: ['高风险：2 条，集中在崇明二场保育区', '24 小时内新增预警：4 条', '待闭环预警来源以体温与采食量为主'],
      },
      {
        title: '利润快照提示',
        items: ['生猪品类毛利率 18.6%', '最近一次行情同步时间 08:00', '今日成本台账已录入 7 笔'],
      },
    ],
  },
  monitoring: {
    eyebrow: 'MONITORING CENTER',
    title: '把单元监测、趋势波动与补录动作放在同一张工作面板上',
    description: '适合值班兽医和现场主管快速判断哪里异常、哪些指标正在偏离、补录后会不会继续触发预警。',
    primaryAction: '新建监测记录',
    secondaryAction: '查看预警联动',
    heroMetrics: [
      { label: '监测单元', value: '11', delta: '活跃' },
      { label: '存栏规模', value: '8,460', delta: '头/羽合计' },
      { label: '异常指标', value: '4', delta: '需人工复核' },
      { label: '今日补录', value: '17', delta: '09:20 更新' },
    ],
    featureCards: [
      { title: '单元健康热区', body: '优先展示高频补录单元，帮助现场减少来回切页。' },
      { title: '趋势判读', body: '保留小程序的 pulseRows 心智，但改成更适合 PC 的折线与明细列表。' },
      { title: '预警自动触发', body: '录入监测值后，规则命中会直接创建或刷新 alert 和 task。' },
    ],
    table: {
      title: '最近监测记录',
      columns: ['时间', '场区 / 单元', '指标', '值', '状态'],
      rows: [
        ['09:18', '崇明一场 / A-06', '体温', '39.8℃', '偏高'],
        ['09:07', '崇明二场 / B-12', '采食量', '86kg', '偏低'],
        ['08:55', '金山育肥区 / C-03', '湿度', '62%', '正常'],
      ],
    },
    panels: [
      {
        title: '推荐复核单元',
        items: ['A-06：体温连续 2 次高于阈值', 'B-12：采食量下降 12%', 'C-08：近 4 小时湿度波动过大'],
      },
      {
        title: '补录动作建议',
        items: ['优先补录高风险单元的核心指标', '补录后立即观察预警是否自动闭环', '必要时同步新建现场说明'],
      },
    ],
  },
  alerts: {
    eyebrow: 'ALERT OPERATIONS',
    title: '预警从“看到”到“处置完成”必须在一屏内闭环',
    description: '延续小程序的预警逻辑，强化等级过滤、处置责任人、关单动作和闭环台账。',
    primaryAction: '筛选高风险',
    secondaryAction: '查看历史闭环',
    heroMetrics: [
      { label: '开放预警', value: '6', delta: '本日新增 4 条' },
      { label: '高风险', value: '2', delta: '需 30 分钟内跟进' },
      { label: '已闭环', value: '18', delta: '7 日累计' },
      { label: '任务联动', value: '100%', delta: '预警已生成任务' },
    ],
    featureCards: [
      { title: '等级即优先级', body: '按严重等级直接切换责任队列，减少人工筛选。' },
      { title: '预警-任务一体化', body: '关闭预警时同步完成关联任务，适合管理端监督执行。' },
      { title: '人工创建入口', body: '用于记录非传感器来源的人工巡场异常。' },
    ],
    table: {
      title: '待处理预警',
      columns: ['等级', '来源指标', '场区 / 单元', '最新值', '责任人'],
      rows: [
        ['高', '体温', '崇明二场 / B-12', '40.1℃', '张蕾'],
        ['高', '采食量', '崇明一场 / A-06', '86kg', '李沐'],
        ['中', '饮水量', '金山育肥区 / C-02', '下降 9%', '周航'],
      ],
    },
    panels: [
      {
        title: '闭环动作建议',
        items: ['先补录复核值，再决定是否关单', '保留现场备注，便于复盘', '高风险预警默认追加责任人提醒'],
      },
      {
        title: '台账视角',
        items: ['可扩展为导出周报', '支持按场区、物种、规则来源筛选', '适合运营复盘与考核'],
      },
    ],
  },
  analysis: {
    eyebrow: 'BUSINESS ANALYTICS',
    title: '把成本、行情与存栏量拼成同一张经营判断图',
    description: '用于做每日经营复盘，快速识别价格变化、成本上浮和预估利润波动。',
    primaryAction: '生成利润快照',
    secondaryAction: '录入市场价格',
    heroMetrics: [
      { label: '今日成本', value: '¥ 37,420', delta: '7 笔台账' },
      { label: '最新行情', value: '¥ 18.2/kg', delta: '玉米 2.68/kg' },
      { label: '预计营收', value: '¥ 166,020', delta: '按最新库存测算' },
      { label: '预计利润', value: '¥ 128,600', delta: '环比 +6.4%' },
    ],
    featureCards: [
      { title: '利润快照中心化', body: '从“手动算账”升级为一键生成与历史对比。' },
      { title: '成本台账规范', body: '饲料、药品、能耗、人工都可独立录入并汇总。' },
      { title: '行情与库存联算', body: '取最新价格并结合 active 单元库存估算当日收益。' },
    ],
    table: {
      title: '经营记录摘要',
      columns: ['记录类型', '日期', '对象', '金额 / 单价', '备注'],
      rows: [
        ['成本', '2026-04-03', '饲料采购', '¥ 18,000', '崇明一场'],
        ['成本', '2026-04-03', '防疫耗材', '¥ 4,200', '保育区'],
        ['行情', '2026-04-03', '生猪出栏价', '¥ 18.2/kg', '华东均价'],
      ],
    },
    panels: [
      {
        title: '建议关注',
        items: ['玉米价格连涨 3 天，建议关注饲料成本', '崇明二场库存下降，利润快照需重算', '可以补充按物种维度的利润排名'],
      },
      {
        title: '下一步可扩展',
        items: ['接入更多价格源', '增加按周 / 按月快照', '做场区经营对比排行'],
      },
    ],
  },
  config: {
    eyebrow: 'MASTER DATA & RULES',
    title: '把主数据、能力包与规则配置集中到一套可审视的后台界面',
    description: '当前小程序的配置中心已经是后台雏形，Web 端在此基础上扩成列表、详情与批量维护。',
    primaryAction: '新增场区',
    secondaryAction: '导入物种能力包',
    heroMetrics: [
      { label: '场区', value: '3', delta: '默认场区已设定' },
      { label: '养殖单元', value: '11', delta: '8 个 active' },
      { label: '指标定义', value: '14', delta: '4 个高优规则' },
      { label: '预警规则', value: '9', delta: '已覆盖 3 个物种' },
    ],
    featureCards: [
      { title: '能力包导入', body: '一键引入物种模板、指标、阶段与规则，适合新租户冷启动。' },
      { title: '规则配置分层', body: '指标、阶段、预警规则拆开维护，更适合 PC 管理。' },
      { title: '场区与单元治理', body: '可扩展成编辑、禁用、删除与批量导入。' },
    ],
    table: {
      title: '核心配置资产',
      columns: ['资产类型', '名称', '适用物种', '状态', '更新时间'],
      rows: [
        ['场区', '崇明一场', '生猪', '启用', '09:12'],
        ['指标', '体温', '生猪', '启用', '08:47'],
        ['规则', '高温告警阈值', '生猪', '启用', '08:40'],
      ],
    },
    panels: [
      {
        title: '优先补齐的后台能力',
        items: ['更新场区与单元信息', '租户物种配置切换', '规则批量启停'],
      },
      {
        title: '管理建议',
        items: ['把高频编辑项放在列表行内操作', '把能力包导入做成向导模式', '预警规则新增来源说明字段'],
      },
    ],
  },
  organization: {
    eyebrow: 'ORG & ACCESS',
    title: '组织权限是 Web 管理后台最该补上的一层能力',
    description: '小程序服务层已经具备租户切换、成员管理与角色分配能力，Web 端可以把它做成更完整的权限后台。',
    primaryAction: '新增成员',
    secondaryAction: '切换租户',
    heroMetrics: [
      { label: '租户数量', value: '2', delta: '当前展示可切换租户' },
      { label: '成员数量', value: '12', delta: '活跃成员 10 人' },
      { label: '角色类型', value: '3', delta: 'OWNER / MANAGER / TECHNICIAN' },
      { label: '授权范围', value: '18', delta: 'farm + unit' },
    ],
    featureCards: [
      { title: '租户切换', body: '管理多个养殖主体时，可快速切换上下文查看数据。' },
      { title: '成员授权', body: '针对场区与单元做精细化授权，更适合 PC 管理。' },
      { title: '角色责任明确', body: 'OWNER 看经营，MANAGER 管执行，TECHNICIAN 负责现场录入。' },
    ],
    table: {
      title: '成员与角色',
      columns: ['姓名', '角色', '所属租户', '授权场区', '状态'],
      rows: [
        ['李沐', 'OWNER', '牧云智养示范场', '全部场区', 'ACTIVE'],
        ['张蕾', 'MANAGER', '牧云智养示范场', '崇明二场', 'ACTIVE'],
        ['周航', 'TECHNICIAN', '沪北繁育基地', '金山育肥区', 'ACTIVE'],
      ],
    },
    panels: [
      {
        title: '建议新增能力',
        items: ['成员邀请记录', '按场区批量授权', '角色变更审批记录'],
      },
      {
        title: '与小程序协同',
        items: ['后台负责建人与授权', '小程序负责现场执行', '两端共用同一租户上下文'],
      },
    ],
  },
  system: {
    eyebrow: 'SYSTEM TASKS',
    title: '把环境状态、调度任务和模板初始化留给后台处理',
    description: '相比小程序，Web 更适合承载环境信息、系统任务与运维动作。',
    primaryAction: '查看云函数状态',
    secondaryAction: '查看静态域名',
    heroMetrics: [
      { label: '环境', value: 'NORMAL', delta: 'CloudBase 就绪' },
      { label: '云函数', value: '5', delta: '全部 Active' },
      { label: '静态域名', value: '1', delta: '可承载管理端发布' },
      { label: '调度任务', value: '4', delta: '聚合 / 行情 / 天气 / 日报' },
    ],
    featureCards: [
      { title: '聚合任务', body: '为监控趋势图和报表提供按小时、按日汇总基础。' },
      { title: '模板初始化', body: '适合在后台做一键初始化或补齐能力包。' },
      { title: '发布入口', body: 'CloudBase 静态托管域名已存在，后续可直接挂 Web 管理端。' },
    ],
    table: {
      title: '环境与函数状态',
      columns: ['对象', '状态', '区域', '说明', '更新时间'],
      rows: [
        ['CloudBase 环境', 'NORMAL', 'ap-shanghai', '个人版', '2026-04-03'],
        ['authSession', 'Active', 'ap-shanghai', '会话初始化', '2026-04-03'],
        ['bff', 'Active', 'ap-shanghai', '业务动作分发', '2026-04-03'],
      ],
    },
    panels: [
      {
        title: '后续落地顺序',
        items: ['先开通 Web 认证方式', '再适配 authSession / bff 的 Web 身份读取', '最后接入 CloudBase 静态托管发布'],
      },
      {
        title: '当前静态域名',
        items: ['cloudbase-9gykb9ii5234d97c-1418983597.tcloudbaseapp.com', '可作为管理端发布落点', '建议发布到子目录避免与其他站点冲突'],
      },
    ],
  },
};
