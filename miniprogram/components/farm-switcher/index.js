Component({
  properties: {
    farms: {
      type: Array,
      value: [],
    },
    value: {
      type: String,
      value: '',
    },
  },
  data: {
    labels: [],
    currentIndex: 0,
  },
  observers: {
    'farms, value': function (farms, value) {
      const labels = (farms || []).map((item) => item.farmName || item.unitName || '未命名场区');
      const currentIndex = Math.max(0, (farms || []).findIndex((item) => item._id === value));
      this.setData({ labels, currentIndex: currentIndex === -1 ? 0 : currentIndex });
    },
  },
  methods: {
    handleChange(event) {
      const index = Number(event.detail.value || 0);
      const item = this.properties.farms[index];
      if (!item) return;
      this.triggerEvent('change', item);
    },
  },
});
