function formatNumber(value, digits = 0) {
  const num = Number(value || 0);
  return num.toFixed(digits);
}

function formatPercent(value) {
  return `${formatNumber(Number(value || 0) * 100, 1)}%`;
}

function formatDate(value) {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  const hours = `${date.getHours()}`.padStart(2, '0');
  const minutes = `${date.getMinutes()}`.padStart(2, '0');
  return `${month}-${day} ${hours}:${minutes}`;
}

function severityLabel(level) {
  const map = {
    HIGH: '高风险',
    MEDIUM: '中风险',
    LOW: '低风险',
  };
  return map[level] || '待评估';
}

module.exports = {
  formatNumber,
  formatPercent,
  formatDate,
  severityLabel,
};
