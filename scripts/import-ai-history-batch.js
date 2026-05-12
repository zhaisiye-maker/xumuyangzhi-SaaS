const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [, , rawFilePath, envId = 'cloudbase-9gykb9ii5234d97c', collectionName = 'ai_bot_chat_history_5hobd2b'] = process.argv;

if (!rawFilePath) {
  fail('用法: node scripts/import-ai-history-batch.js <raw-file> [envId] [collectionName]');
}

const absoluteRawFilePath = path.resolve(rawFilePath);
if (!fs.existsSync(absoluteRawFilePath)) {
  fail(`找不到原始批次文件: ${absoluteRawFilePath}`);
}

const raw = fs.readFileSync(absoluteRawFilePath, 'utf8').trim();
if (!raw) {
  fail(`原始批次文件为空: ${absoluteRawFilePath}`);
}

let payload = raw;
try {
  payload = JSON.parse(payload);
} catch (error) {
  // 保持原值，兼容已经是对象字符串的情况
}

if (typeof payload === 'string') {
  payload = JSON.parse(payload);
}

const rawDocs = Array.isArray(payload.data) ? payload.data : [];
const documents = rawDocs.map((item) => (typeof item === 'string' ? JSON.parse(item) : item));

if (!documents.length) {
  console.log(`批次 ${path.basename(absoluteRawFilePath)} 没有可导入文档，跳过。`);
  process.exit(0);
}

const cliEntryPath = path.resolve(__dirname, '../node_modules/@cloudbase/cli/bin/tcb');
if (!fs.existsSync(cliEntryPath)) {
  fail(`找不到本地 CloudBase CLI 入口: ${cliEntryPath}`);
}

let importedCount = 0;
let skippedCount = 0;

for (const document of documents) {
  const commandPayload = [
    {
      TableName: collectionName,
      CommandType: 'INSERT',
      Command: JSON.stringify({
        insert: collectionName,
        documents: [document],
      }),
    },
  ];

  const cliArgs = [
    cliEntryPath,
    'db',
    'nosql',
    'execute',
    '--env-id',
    envId,
    '--json',
    '--command',
    JSON.stringify(commandPayload),
  ];

  const result = spawnSync(process.execPath, cliArgs, {
    cwd: process.cwd(),
    encoding: 'utf8',
    shell: false,
  });

  const stdout = result.stdout || '';
  const stderr = result.stderr || '';
  const combinedOutput = `${stdout}\n${stderr}`;

  if (stdout) {
    process.stdout.write(stdout);
  }
  if (stderr) {
    process.stderr.write(stderr);
  }

  if (result.error) {
    console.error(result.error);
    fail(`导入失败，进程启动异常: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const duplicateDetected = /E11000|duplicate key|Duplicated BSON Object ID|already exists/i.test(combinedOutput);
    if (duplicateDetected) {
      skippedCount += 1;
      console.log(`跳过已存在文档: ${document._id}`);
      continue;
    }

    fail(`导入失败，退出码: ${result.status}，文档: ${document._id}`);
  }

  importedCount += 1;
  console.log(`已导入文档: ${document._id}`);
}

console.log(`\n批次导入完成: ${path.basename(absoluteRawFilePath)}，新增 ${importedCount} 条，跳过 ${skippedCount} 条，总计 ${documents.length} 条`);


