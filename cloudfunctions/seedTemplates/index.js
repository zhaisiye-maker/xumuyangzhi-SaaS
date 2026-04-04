const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const templates = [
  {
    _id: 'species__pig',
    speciesCode: 'pig',
    displayName: '生猪',
    category: 'livestock',
    status: 'ACTIVE',
    defaultIndicators: ['temperature', 'humidity', 'feed_ratio'],
    defaultStages: ['piglet', 'growing', 'finishing'],
  },
  {
    _id: 'species__cattle',
    speciesCode: 'cattle',
    displayName: '牛',
    category: 'livestock',
    status: 'ACTIVE',
    defaultIndicators: ['rumination', 'temperature', 'milk_output'],
    defaultStages: ['calf', 'heifer', 'adult'],
  },
  {
    _id: 'species__sheep',
    speciesCode: 'sheep',
    displayName: '羊',
    category: 'livestock',
    status: 'ACTIVE',
    defaultIndicators: ['temperature', 'weight', 'feed_intake'],
    defaultStages: ['lamb', 'growing', 'adult'],
  },
  {
    _id: 'species__poultry',
    speciesCode: 'poultry',
    displayName: '禽',
    category: 'poultry',
    status: 'ACTIVE',
    defaultIndicators: ['temperature', 'egg_rate', 'water_intake'],
    defaultStages: ['brooding', 'growing', 'laying'],
  },
  {
    _id: 'species__bee',
    speciesCode: 'bee',
    displayName: '蜜蜂',
    category: 'special',
    status: 'ACTIVE',
    defaultIndicators: ['temperature', 'honey_output', 'swarm_risk'],
    defaultStages: ['young', 'worker', 'harvest'],
  },
  {
    _id: 'species__aquaculture',
    speciesCode: 'aquaculture',
    displayName: '水产',
    category: 'aquatic',
    status: 'ACTIVE',
    defaultIndicators: ['oxygen', 'temperature', 'ph'],
    defaultStages: ['seedling', 'growing', 'harvest'],
  }
];

async function upsert(item) {
  const { _id, ...data } = item;
  try {
    await db.collection('species_templates').doc(_id).update({
      data: {
        ...data,
        updatedAt: new Date().toISOString(),
      },
    });
  } catch (error) {
    await db.collection('species_templates').doc(_id).set({
      data: {
        ...data,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  }
}

exports.main = async () => {
  for (const item of templates) {
    await upsert(item);
  }

  return {
    success: true,
    seeded: templates.length,
    speciesCodes: templates.map((item) => item.speciesCode),
  };
};
