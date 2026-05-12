const path = require('path');

function loadWithMocks(modulePath, mockMap = {}) {
  const resolvedModulePath = require.resolve(modulePath);
  const moduleDir = path.dirname(resolvedModulePath);
  const originalCache = new Map();

  Object.entries(mockMap).forEach(([request, exports]) => {
    const resolvedDependencyPath = require.resolve(request, { paths: [moduleDir] });
    originalCache.set(resolvedDependencyPath, require.cache[resolvedDependencyPath]);
    require.cache[resolvedDependencyPath] = {
      id: resolvedDependencyPath,
      filename: resolvedDependencyPath,
      loaded: true,
      exports,
    };
  });

  delete require.cache[resolvedModulePath];
  const loadedModule = require(resolvedModulePath);

  return {
    module: loadedModule,
    restore() {
      delete require.cache[resolvedModulePath];
      Object.entries(mockMap).forEach(([request]) => {
        const resolvedDependencyPath = require.resolve(request, { paths: [moduleDir] });
        const original = originalCache.get(resolvedDependencyPath);
        if (original) {
          require.cache[resolvedDependencyPath] = original;
        } else {
          delete require.cache[resolvedDependencyPath];
        }
      });
    },
  };
}

module.exports = {
  loadWithMocks,
};
