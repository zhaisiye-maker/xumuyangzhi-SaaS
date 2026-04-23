Component({
  properties: {
    showText: {
      type: Boolean,
      value: false,
    },
    size: {
      type: String,
      value: 'normal',
    },
  },

  methods: {
    onTapBadge() {
      wx.showToast({
        title: '牧云智养',
        icon: 'none',
      });
    },
  },
});
