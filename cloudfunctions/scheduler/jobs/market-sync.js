const { createJobResult } = require('../lib/job-runner');
const { listAllDocs } = require('../lib/query');

function nowIso() {
  return new Date().toISOString();
}

function normalizeSpeciesCodes(items = []) {
  return Array.from(new Set((items || [])
    .map((item) => String((item && item.speciesCode) || '').trim())
    .filter(Boolean)));
}

function buildFallbackPrice(speciesCode = '', index = 0) {
  const priceMap = {
    pig: 18.6,
    cattle: 28.3,
    sheep: 24.8,
    poultry: 12.4,
    bee: 36.5,
    aquaculture: 16.2,
  };
  if (priceMap[speciesCode] !== undefined) {
    return priceMap[speciesCode];
  }
  return Number((12 + ((index % 7) * 1.6)).toFixed(1));
}

async function listTemplateSpeciesCodes(db) {
  const items = await listAllDocs(db, 'species_templates', { status: 'ACTIVE' }, { batchSize: 100 });
  const speciesCodes = normalizeSpeciesCodes(items);

  if (speciesCodes.length) {
    return speciesCodes;
  }
  return ['pig', 'cattle', 'sheep', 'poultry', 'bee', 'aquaculture'];
}

module.exports = async function marketSync(db) {
  const today = new Date().toISOString().slice(0, 10);
  const speciesCodes = await listTemplateSpeciesCodes(db);

  for (let index = 0; index < speciesCodes.length; index += 1) {
    const speciesCode = speciesCodes[index];
    const docId = `market__${speciesCode}__${today}`;
    await db.collection('market_prices').doc(docId).set({
      data: {
        tenantId: 'system',
        speciesCode,
        priceDate: today,
        price: buildFallbackPrice(speciesCode, index),
        source: 'system-market-fallback',
        createdAt: nowIso(),
        updatedAt: nowIso(),
      },
    });
  }

  return createJobResult({
    stats: {
      scannedCount: speciesCodes.length,
      processedCount: speciesCodes.length,
      successCount: speciesCodes.length,
      failureCount: 0,
      skippedCount: 0,
    },
    steps: [
      {
        name: 'load-template-species',
        scannedCount: speciesCodes.length,
        processedCount: speciesCodes.length,
        successCount: speciesCodes.length,
        note: '读取启用物种模板并准备行情兜底。',
      },
      {
        name: 'upsert-market-price-fallback',
        scannedCount: speciesCodes.length,
        processedCount: speciesCodes.length,
        successCount: speciesCodes.length,
        note: `date=${today}`,
      },
    ],
    metadata: {
      dateKey: today,
      source: 'system-market-fallback',
      speciesCodes,
    },
  });
};
