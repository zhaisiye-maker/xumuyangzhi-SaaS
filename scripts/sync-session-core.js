const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sourcePath = path.join(root, 'cloudfunctions', '_shared', 'session-core.js');
const targetPaths = [
  path.join(root, 'cloudfunctions', 'bff', 'lib', 'session-core.js'),
  path.join(root, 'cloudfunctions', 'authSession', 'lib', 'session-core.js'),
];

const source = fs.readFileSync(sourcePath, 'utf8');
const banner = '// Generated from `cloudfunctions/_shared/session-core.js` by `node scripts/sync-session-core.js`.\r\n\r\n';

targetPaths.forEach((targetPath) => {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, `${banner}${source}`, 'utf8');
  console.log(`synced: ${path.relative(root, targetPath)}`);
});
