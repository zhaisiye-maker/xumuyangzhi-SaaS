Component({
  properties: {
    item: {
      type: Object,
      value: {},
    },
  },
  methods: {
    handleTap() {
      this.triggerEvent('close', this.properties.item);
    },
  },
});
