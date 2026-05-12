const fs = require('fs');
const path = require('path');

const EOL = '\r\n';
const rootDir = path.resolve(__dirname, '..');
const sourcePath = path.join(rootDir, 'config', 'runtime-env.json');
const miniprogramTargetPath = path.join(rootDir, 'miniprogram', 'config', 'env.js');
const webRuntimeTargetPath = path.join(rootDir, 'web-admin', 'src', 'config', 'runtime.js');

function readSourceConfig() {
  return JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
}

function invariant(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function buildRuntimeConfig(source) {
  const activeKey = source.activeEnvironment;
  const activeEnvironment = source.environments && source.environments[activeKey];
  invariant(activeKey, '缺少 activeEnvironment 配置。');
  invariant(activeEnvironment, `未找到环境 ${activeKey} 的配置。`);
  invariant(activeEnvironment.envId, `环境 ${activeKey} 缺少 envId。`);
  invariant(activeEnvironment.region, `环境 ${activeKey} 缺少 region。`);

  return {
    environmentKey: activeKey,
    environmentLabel: activeEnvironment.label || activeKey,
    core: {
      appName: source.app && source.app.name ? source.app.name : '未命名应用',
      envId: activeEnvironment.envId,
      clientId: activeEnvironment.clientId || activeEnvironment.envId,
      region: activeEnvironment.region,
      publishableKey: activeEnvironment.publishableKey || '',
    },
    display: {
      packageName: activeEnvironment.packageName || '',
      staticDomain: activeEnvironment.staticDomain || '',
      functions: Array.isArray(source.display && source.display.functions) ? source.display.functions : [],
    },
    catalog: Object.entries(source.environments || {}).map(([key, item]) => ({
      key,
      label: item.label || key,
      envId: item.envId || '',
      region: item.region || '',
      packageName: item.packageName || '',
      staticDomain: item.staticDomain || '',
    })),
  };
}

function toGeneratedBanner(sourceRelativePath) {
  return [
    '// AUTO-GENERATED FILE. DO NOT EDIT DIRECTLY.',
    `// Generated from ${sourceRelativePath} by scripts/sync-runtime-config.js.`,
    '',
  ].join(EOL);
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function buildMiniprogramModule(runtimeConfig) {
  const body = [
    'module.exports = ' + JSON.stringify({
      envKey: runtimeConfig.environmentKey,
      envLabel: runtimeConfig.environmentLabel,
      envId: runtimeConfig.core.envId,
      region: runtimeConfig.core.region,
      appName: runtimeConfig.core.appName,
    }, null, 2) + ';',
    '',
  ].join(EOL);

  return toGeneratedBanner('config/runtime-env.json') + body;
}

function buildWebRuntimeModule(runtimeConfig) {
  const body = [
    `export const runtimeConfig = ${JSON.stringify(runtimeConfig, null, 2)};`,
    '',
    'export const environmentCatalog = runtimeConfig.catalog;',
    'export const activeEnvironmentKey = runtimeConfig.environmentKey;',
    'export const activeEnvironmentLabel = runtimeConfig.environmentLabel;',
    'export const cloudbaseConfig = {',
    '  env: runtimeConfig.core.envId,',
    '  clientId: runtimeConfig.core.clientId,',
    '  region: runtimeConfig.core.region,',
    '  accessKey: runtimeConfig.core.publishableKey,',
    '};',
    '',
    'export const runtimeMeta = {',
    '  appName: runtimeConfig.core.appName,',
    '  envId: runtimeConfig.core.envId,',
    '  region: runtimeConfig.core.region,',
    '  packageName: runtimeConfig.display.packageName,',
    '  staticDomain: runtimeConfig.display.staticDomain,',
    '  functions: runtimeConfig.display.functions,',
    '  environmentKey: runtimeConfig.environmentKey,',
    '  environmentLabel: runtimeConfig.environmentLabel,',
    '};',
    '',
  ].join(EOL);

  return toGeneratedBanner('config/runtime-env.json') + body;
}

function main() {
  const source = readSourceConfig();
  const runtimeConfig = buildRuntimeConfig(source);

  writeFile(miniprogramTargetPath, buildMiniprogramModule(runtimeConfig));
  writeFile(webRuntimeTargetPath, buildWebRuntimeModule(runtimeConfig));

  console.log(`Synced runtime config for ${runtimeConfig.environmentKey} (${runtimeConfig.environmentLabel}).`);
}

main();
