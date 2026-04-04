const SPECIES_PRESETS = {
  pig: {
    speciesCode: 'pig',
    displayName: '生猪',
    indicators: [
      { indicatorCode: 'temperature', indicatorName: '圈舍温度', groupCode: 'environment', unit: '℃', threshold: { min: 18, max: 30 } },
      { indicatorCode: 'humidity', indicatorName: '圈舍湿度', groupCode: 'environment', unit: '%', threshold: { min: 45, max: 75 } },
      { indicatorCode: 'feed_ratio', indicatorName: '料肉比', groupCode: 'production', unit: '', threshold: { max: 3.2 } },
    ],
    stages: [
      { stageCode: 'piglet', stageName: '仔猪', sortOrder: 10 },
      { stageCode: 'growing', stageName: '育成猪', sortOrder: 20 },
      { stageCode: 'finishing', stageName: '育肥猪', sortOrder: 30 },
    ],
    rules: [
      { ruleCode: 'pig_temperature_high', ruleName: '生猪高温预警', indicatorCode: 'temperature', operator: 'GT', thresholdValue: 30, severity: 'HIGH', suggestion: '开启通风和水帘，检查饮水供给。' },
      { ruleCode: 'pig_humidity_high', ruleName: '生猪高湿预警', indicatorCode: 'humidity', operator: 'GT', thresholdValue: 75, severity: 'MEDIUM', suggestion: '加强除湿和垫料管理，降低氨气积聚。' },
    ],
  },
  cattle: {
    speciesCode: 'cattle',
    displayName: '牛',
    indicators: [
      { indicatorCode: 'rumination', indicatorName: '反刍次数', groupCode: 'sign', unit: '次/日', threshold: { min: 280 } },
      { indicatorCode: 'temperature', indicatorName: '牛舍温度', groupCode: 'environment', unit: '℃', threshold: { min: 10, max: 30 } },
      { indicatorCode: 'milk_output', indicatorName: '产奶量', groupCode: 'production', unit: 'kg', threshold: { min: 20 } },
    ],
    stages: [
      { stageCode: 'calf', stageName: '犊牛', sortOrder: 10 },
      { stageCode: 'heifer', stageName: '育成牛', sortOrder: 20 },
      { stageCode: 'adult', stageName: '成牛', sortOrder: 30 },
    ],
    rules: [
      { ruleCode: 'cattle_heat_stress', ruleName: '牛群热应激预警', indicatorCode: 'temperature', operator: 'GT', thresholdValue: 30, severity: 'HIGH', suggestion: '启动喷淋降温，复核密度与通风。' },
      { ruleCode: 'cattle_low_rumination', ruleName: '反刍异常预警', indicatorCode: 'rumination', operator: 'LT', thresholdValue: 280, severity: 'MEDIUM', suggestion: '检查采食状态，排查瘤胃异常。' },
    ],
  },
  sheep: {
    speciesCode: 'sheep',
    displayName: '羊',
    indicators: [
      { indicatorCode: 'temperature', indicatorName: '羊舍温度', groupCode: 'environment', unit: '℃', threshold: { min: 8, max: 28 } },
      { indicatorCode: 'weight', indicatorName: '平均体重', groupCode: 'sign', unit: 'kg', threshold: { min: 20 } },
      { indicatorCode: 'feed_intake', indicatorName: '采食量', groupCode: 'production', unit: 'kg', threshold: { min: 1.2 } },
    ],
    stages: [
      { stageCode: 'lamb', stageName: '羔羊', sortOrder: 10 },
      { stageCode: 'growing', stageName: '育成羊', sortOrder: 20 },
      { stageCode: 'adult', stageName: '成羊', sortOrder: 30 },
    ],
    rules: [
      { ruleCode: 'sheep_temperature_high', ruleName: '羊舍高温预警', indicatorCode: 'temperature', operator: 'GT', thresholdValue: 28, severity: 'HIGH', suggestion: '补充阴凉和饮水，避免热应激。' },
      { ruleCode: 'sheep_feed_low', ruleName: '采食不足预警', indicatorCode: 'feed_intake', operator: 'LT', thresholdValue: 1.2, severity: 'MEDIUM', suggestion: '检查饲料适口性和健康状态。' },
    ],
  },
  poultry: {
    speciesCode: 'poultry',
    displayName: '禽',
    indicators: [
      { indicatorCode: 'temperature', indicatorName: '禽舍温度', groupCode: 'environment', unit: '℃', threshold: { min: 18, max: 32 } },
      { indicatorCode: 'egg_rate', indicatorName: '产蛋率', groupCode: 'production', unit: '%', threshold: { min: 75 } },
      { indicatorCode: 'water_intake', indicatorName: '饮水量', groupCode: 'production', unit: 'L', threshold: { min: 80 } },
    ],
    stages: [
      { stageCode: 'brooding', stageName: '育雏', sortOrder: 10 },
      { stageCode: 'growing', stageName: '育成', sortOrder: 20 },
      { stageCode: 'laying', stageName: '产蛋', sortOrder: 30 },
    ],
    rules: [
      { ruleCode: 'poultry_temperature_high', ruleName: '禽舍高温预警', indicatorCode: 'temperature', operator: 'GT', thresholdValue: 32, severity: 'HIGH', suggestion: '加强通风与喷雾，防止热伤亡。' },
      { ruleCode: 'poultry_egg_rate_low', ruleName: '产蛋率下降预警', indicatorCode: 'egg_rate', operator: 'LT', thresholdValue: 75, severity: 'MEDIUM', suggestion: '检查光照、营养和应激因素。' },
    ],
  },
  bee: {
    speciesCode: 'bee',
    displayName: '蜜蜂',
    indicators: [
      { indicatorCode: 'temperature', indicatorName: '蜂箱温度', groupCode: 'environment', unit: '℃', threshold: { min: 18, max: 36 } },
      { indicatorCode: 'honey_output', indicatorName: '产蜜量', groupCode: 'production', unit: 'kg', threshold: { min: 5 } },
      { indicatorCode: 'swarm_risk', indicatorName: '分蜂风险', groupCode: 'sign', unit: '分', threshold: { max: 70 } },
    ],
    stages: [
      { stageCode: 'young', stageName: '幼蜂群', sortOrder: 10 },
      { stageCode: 'worker', stageName: '采集群', sortOrder: 20 },
      { stageCode: 'harvest', stageName: '摇蜜期', sortOrder: 30 },
    ],
    rules: [
      { ruleCode: 'bee_temperature_high', ruleName: '蜂箱高温预警', indicatorCode: 'temperature', operator: 'GT', thresholdValue: 36, severity: 'HIGH', suggestion: '立刻加强遮阴与通风，必要时转移蜂箱。' },
      { ruleCode: 'bee_swarm_risk_high', ruleName: '分蜂热预警', indicatorCode: 'swarm_risk', operator: 'GT', thresholdValue: 70, severity: 'MEDIUM', suggestion: '检查王台和群势，提前分蜂或扩巢。' },
    ],
  },
  aquaculture: {
    speciesCode: 'aquaculture',
    displayName: '水产',
    indicators: [
      { indicatorCode: 'oxygen', indicatorName: '溶氧量', groupCode: 'environment', unit: 'mg/L', threshold: { min: 5 } },
      { indicatorCode: 'temperature', indicatorName: '水温', groupCode: 'environment', unit: '℃', threshold: { min: 18, max: 32 } },
      { indicatorCode: 'ph', indicatorName: 'pH', groupCode: 'environment', unit: '', threshold: { min: 6.5, max: 8.5 } },
    ],
    stages: [
      { stageCode: 'seedling', stageName: '苗种期', sortOrder: 10 },
      { stageCode: 'growing', stageName: '育成期', sortOrder: 20 },
      { stageCode: 'harvest', stageName: '采收期', sortOrder: 30 },
    ],
    rules: [
      { ruleCode: 'aquaculture_oxygen_low', ruleName: '低溶氧预警', indicatorCode: 'oxygen', operator: 'LT', thresholdValue: 5, severity: 'HIGH', suggestion: '立即开启增氧机，排查水体负荷。' },
      { ruleCode: 'aquaculture_ph_abnormal', ruleName: 'pH 异常预警', indicatorCode: 'ph', operator: 'GT', thresholdValue: 8.5, severity: 'MEDIUM', suggestion: '检查水质波动，及时换水或调酸碱。' },
    ],
  },
};

function getSpeciesPreset(speciesCode) {
  return SPECIES_PRESETS[String(speciesCode || '').trim()];
}

module.exports = {
  SPECIES_PRESETS,
  getSpeciesPreset,
};
