function buildCollectionQuery(db, collectionName, where = {}, options = {}) {
  let query = db.collection(collectionName);

  if (where && Object.keys(where).length) {
    query = query.where(where);
  }

  if (options.orderByField) {
    query = query.orderBy(
      options.orderByField,
      options.orderByDirection === 'asc' ? 'asc' : 'desc',
    );
  }

  if (Number.isFinite(options.skip) && options.skip > 0) {
    query = query.skip(options.skip);
  }

  if (Number.isFinite(options.limit) && options.limit > 0) {
    query = query.limit(options.limit);
  }

  return query;
}

async function listAllDocs(db, collectionName, where = {}, options = {}) {
  const batchSize = Math.max(1, Math.min(Number(options.batchSize) || Number(options.limit) || 100, 100));
  const maxItems = Number.isFinite(options.maxItems) && options.maxItems > 0
    ? Math.floor(options.maxItems)
    : Infinity;
  const items = [];
  let skip = Number.isFinite(options.skip) && options.skip > 0 ? Math.floor(options.skip) : 0;

  while (items.length < maxItems) {
    const remaining = Number.isFinite(maxItems) ? Math.max(maxItems - items.length, 0) : batchSize;
    const limit = Number.isFinite(maxItems) ? Math.min(batchSize, remaining) : batchSize;
    if (limit <= 0) {
      break;
    }

    const result = await buildCollectionQuery(db, collectionName, where, {
      ...options,
      skip,
      limit,
    }).get();
    const batch = result.data || [];
    items.push(...batch);

    if (batch.length < limit) {
      break;
    }
    skip += batch.length;
  }

  return items;
}

module.exports = {
  listAllDocs,
};
