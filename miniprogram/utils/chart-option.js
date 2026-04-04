function buildTrendPoints(records = [], indicatorCode = '') {
  const filtered = indicatorCode
    ? records.filter((item) => item.indicatorCode === indicatorCode)
    : records;

  return filtered.slice(0, 7).reverse().map((item) => ({
    label: `${new Date(item.ts).getMonth() + 1}/${new Date(item.ts).getDate()}`,
    value: Number(item.value) || 0,
  }));
}

module.exports = {
  buildTrendPoints,
};
