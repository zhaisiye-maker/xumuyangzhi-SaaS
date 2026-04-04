Component({
  properties: {
    title: String,
    subtitle: String,
    points: {
      type: Array,
      value: [],
    },
  },
  data: {
    computedPoints: [],
  },
  observers: {
    points: function (points) {
      const values = (points || []).map((item) => Number(item.value) || 0);
      const max = Math.max(...values, 1);
      const computedPoints = (points || []).map((item) => ({
        ...item,
        width: `${Math.max(14, Math.round(((Number(item.value) || 0) / max) * 100))}%`,
      }));
      this.setData({ computedPoints });
    },
  },
});
