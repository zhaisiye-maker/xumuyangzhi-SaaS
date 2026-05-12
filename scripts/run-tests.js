const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const testsRoot = path.join(root, 'tests');

function collectTestFiles(directory) {
  if (!fs.existsSync(directory)) {
    return [];
  }

  const entries = fs.readdirSync(directory, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return collectTestFiles(fullPath);
    }
    if (entry.isFile() && entry.name.endsWith('.test.js')) {
      return [fullPath];
    }
    return [];
  });
}

const testFiles = collectTestFiles(testsRoot).sort();

if (!testFiles.length) {
  console.error('未找到任何测试文件（tests/**/*.test.js）。');
  process.exit(1);
}

const result = spawnSync(process.execPath, ['--test', ...testFiles], {
  cwd: root,
  stdio: 'inherit',
});

if (result.error) {
  throw result.error;
}

process.exit(result.status || 0);
