module.exports = async function marketSync(db) {
  const today = new Date().toISOString().slice(0, 10);
  const demoItems = [
    { speciesCode: 'pig', price: 18.6 },
    { speciesCode: 'cattle', price: 28.3 },
    { speciesCode: 'aquaculture', price: 16.2 },
  ];

  for (const item of demoItems) {
    const docId = `market__${item.speciesCode}__${today}`;
    await db.collection('market_prices').doc(docId).set({
      data: {
        tenantId: 'system',
        speciesCode: item.speciesCode,
        priceDate: today,
        price: item.price,
        source: 'demo-market',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  }

  return {
    upserted: demoItems.length,
    date: today,
  };
};
