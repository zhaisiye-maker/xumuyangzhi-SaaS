Component({
  properties: {
    active: {
      type: String,
      value: 'workbench',
    },
  },
  data: {
    items: [
      { key: 'workbench', label: '工作台', path: '/pages/workbench/index' },
      { key: 'monitor', label: '监控', path: '/pages/monitor/index' },
      { key: 'alerts', label: '预警', path: '/pages/alerts/index' },
      { key: 'analysis', label: '分析', path: '/pages/analysis/index' },
      { key: 'config', label: '配置', path: '/pages/config-center/index' },
    ],
  },
  methods: {
    navigate(event) {
      const { path, key } = event.currentTarget.dataset;
      if (!path || key === this.properties.active) {
        return;
      }
      wx.reLaunch({ url: path });
    },
  },
});
