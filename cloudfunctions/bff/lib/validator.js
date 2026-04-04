class AppError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = details || null;
  }
}

function assert(condition, code, message, details) {
  if (!condition) {
    throw new AppError(code, message, details);
  }
}

function requireFields(payload, fields) {
  const missing = fields.filter((field) => {
    const value = payload[field];
    return value === undefined || value === null || value === '';
  });

  assert(missing.length === 0, 'BAD_REQUEST', `缺少必要参数: ${missing.join(', ')}`);
}

function pickPagination(payload = {}) {
  const limit = Math.max(1, Math.min(Number(payload.limit) || 20, 100));
  const skip = Math.max(0, Number(payload.skip) || 0);
  return { limit, skip };
}

function pickSort(payload = {}, defaultField = 'updatedAt', defaultDirection = 'desc') {
  const rawDirection = payload.orderByDirection || payload.order || defaultDirection;
  const orderByDirection = rawDirection === 'asc' ? 'asc' : 'desc';
  return {
    orderByField: payload.orderByField || defaultField,
    orderByDirection,
  };
}

function normalizeDate(value, fallback = null) {
  if (!value) {
    return fallback;
  }

  const date = new Date(value);
  assert(!Number.isNaN(date.getTime()), 'BAD_REQUEST', `非法时间参数: ${value}`);
  return date.toISOString();
}

function normalizeArray(value) {
  if (Array.isArray(value)) {
    return value.filter(Boolean);
  }

  if (value === undefined || value === null || value === '') {
    return [];
  }

  return [value].filter(Boolean);
}

function normalizeRole(role) {
  const normalized = String(role || '').trim().toUpperCase();
  assert(
    ['OWNER', 'MANAGER', 'TECHNICIAN'].includes(normalized),
    'BAD_REQUEST',
    `非法角色: ${role}`,
  );
  return normalized;
}

function sanitizeText(value, fallback = '') {
  if (value === undefined || value === null) {
    return fallback;
  }

  return String(value).trim();
}

module.exports = {
  AppError,
  assert,
  requireFields,
  pickPagination,
  pickSort,
  normalizeDate,
  normalizeArray,
  normalizeRole,
  sanitizeText,
};
