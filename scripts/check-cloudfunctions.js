const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const nodeCommand = process.execPath;
const cloudfunctionsDir = path.join(rootDir, 'cloudfunctions');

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
  const result = spawnSync(nodeCommand, ['--check', filePath], { stdio: 'inherit' });
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
  console.log(`checked: ${path.relative(rootDir, filePath)}`);
}

function main() {
  const targets = collectJsFiles(cloudfunctionsDir);
  if (!targets.length) {
    throw new Error('未找到可校验的云函数 JS 文件。');
  }

  targets.forEach(checkFile);
  console.log(`Cloudfunctions syntax checks passed for ${targets.length} files.`);
}

main();
