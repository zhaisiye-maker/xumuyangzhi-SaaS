const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [, , envId = 'cloudbase-9gykb9ii5234d97c', collectionName = 'ai_bot_chat_history_5hobd2b', limitArg = '20', offsetArg = '0'] = process.argv;
const limit = Number(limitArg);
const offset = Number(offsetArg);

if (!Number.isFinite(limit) || !Number.isFinite(offset)) {
  fail('limit 和 offset 必须是数字');
}

const cliEntryPath = path.resolve(__dirname, '../node_modules/@cloudbase/cli/bin/tcb');
if (!fs.existsSync(cliEntryPath)) {
  fail(`找不到本地 CloudBase CLI 入口: ${cliEntryPath}`);
}

const commandPayload = [
  {
    TableName: collectionName,
    CommandType: 'FIND',
    Command: JSON.stringify({
      find: collectionName,
      filter: {},
      projection: { _id: 1, createdAt: 1, record_id: 1 },
      sort: { createdAt: 1 },
      limit,
      skip: offset,
    }),
  },
];

const result = spawnSync(process.execPath, [
  cliEntryPath,
  'db',
  'nosql',
  'execute',
  '--env-id',
  envId,
  '--json',
  '--command',
  JSON.stringify(commandPayload),
], {
  cwd: process.cwd(),
  encoding: 'utf8',
  shell: false,
});

if (result.stdout) {
  process.stdout.write(result.stdout);
}
if (result.stderr) {
  process.stderr.write(result.stderr);
}
if (result.error) {
  fail(`查询失败，进程启动异常: ${result.error.message}`);
}
if (result.status !== 0) {
  fail(`查询失败，退出码: ${result.status}`);
}
