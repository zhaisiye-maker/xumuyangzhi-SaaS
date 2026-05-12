const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const nodeCommand = process.execPath;
const scriptDir = path.join(rootDir, 'scripts');
const explicitTargets = [
  path.join(rootDir, 'miniprogram', 'config', 'env.js'),
  path.join(rootDir, 'web-admin', 'src', 'config', 'runtime.js'),
  path.join(rootDir, 'web-admin', 'src', 'config', 'cloudbase.js'),
  path.join(rootDir, 'web-admin', 'vite.config.js'),
];

function collectJsFiles(targetDir) {
  return fs.readdirSync(targetDir, { withFileTypes: true })
    .filter((entry) => entry.name !== 'node_modules')
    .flatMap((entry) => {
      const fullPath = path.join(targetDir, entry.name);
      if (entry.isDirectory()) {
        return collectJsFiles(fullPath);
      }
      if (entry.isFile() && fullPath.endsWith('.js')) {
        return [fullPath];
      }
      return [];
    });
}

function checkFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`缺少待校验文件：${path.relative(rootDir, filePath)}`);
  }

  const result = spawnSync(nodeCommand, ['--check', filePath], { stdio: 'inherit' });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
  console.log(`checked: ${path.relative(rootDir, filePath)}`);
}

function main() {
  const targets = [...collectJsFiles(scriptDir), ...explicitTargets];
  targets.forEach(checkFile);
  console.log(`Script and generated config checks passed for ${targets.length} files.`);
}

main();
