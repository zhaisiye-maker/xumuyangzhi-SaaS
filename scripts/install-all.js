const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const workspaceDirs = [
  'web-admin',
  'cloudfunctions/authSession',
  'cloudfunctions/bff',
  'cloudfunctions/getOpenId',
  'cloudfunctions/scheduler',
  'cloudfunctions/seedTemplates',
];

function ensurePackageJson(targetDir) {
  const packageJsonPath = path.join(targetDir, 'package.json');
  if (!fs.existsSync(packageJsonPath)) {
    throw new Error(`未找到 package.json：${path.relative(rootDir, packageJsonPath)}`);
  }
}

function runInstall(relativeDir) {
  const cwd = path.join(rootDir, relativeDir);
  ensurePackageJson(cwd);

  console.log(`\n> Installing dependencies in ${relativeDir}`);
  const result = spawnSync(
    npmCommand,
    ['install', '--no-fund', '--no-audit', '--no-package-lock'],
    {
      cwd,
      stdio: 'inherit',
    },
  );

  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

function main() {
  workspaceDirs.forEach(runInstall);
  console.log(`\nInstalled dependencies for ${workspaceDirs.length} workspaces.`);
}

main();
