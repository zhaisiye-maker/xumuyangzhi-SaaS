const fs = require('fs');
const path = require('path');

const [, , brokenFilePath, outputFilePath, mode] = process.argv;
const sanitizeAngles = mode === 'sanitize-angles';

if (!brokenFilePath || !outputFilePath) {
  console.error('用法: node scripts/repair-ai-history-record.js <broken-file> <output-file> [sanitize-angles]');
  process.exit(1);
}


const brokenAbsolutePath = path.resolve(brokenFilePath);
const outputAbsolutePath = path.resolve(outputFilePath);

const raw = fs.readFileSync(brokenAbsolutePath, 'utf8').trim();
const decoded = JSON.parse(raw);
const marker = '\\"content\\":\\"';
const markerIndex = decoded.indexOf(marker);

if (markerIndex === -1) {
  console.error('未找到 content 字段，无法修复。');
  process.exit(1);
}

const escapedContentTail = decoded.slice(markerIndex + marker.length);
let content = '';

try {
  content = JSON.parse(`"${escapedContentTail}"`);
} catch (error) {
  console.error(`恢复 content 失败: ${error.message}`);
  process.exit(1);
}

if (sanitizeAngles) {
  content = content.replace(/</g, '＜').replace(/>/g, '＞');
}

const repairedDocument = {

  _id: 'db2c55f968ca3204010085923a88ebac',
  _openid: '1936355735408238593',
  async_reply: '',
  bot_id: 'bot-reactbot',
  content,
  conversation: 'conversation-vsIjczpX',
  createBy: '1936355735408238593',
  createdAt: 1758081540655,
  image: '',
  need_async_reply: false,
  origin_msg: '{}',
  owner: '1936355735408238593',
  record_id: 'record-3dfaa4ab',
  reply: 'record-3dfaa4ab',
  role: 'assistant',
  sender: '100027756053',
  status: 'done',
  trace_id: '9a6fa01b-5e62-4c9c-bc12-afd34921d024',
  trigger_src: 'TCB',
  type: 'text',
  updateBy: '1936355735408238593',
  updatedAt: 1758082686041,
};

const payload = {
  success: true,
  requestId: 'repaired-local-db2c55f968ca3204010085923a88ebac',
  data: [JSON.stringify(repairedDocument)],
  pager: {
    Offset: 0,
    Limit: 1,
    Total: 1,
  },
  message: '文档查询成功',
};

fs.writeFileSync(outputAbsolutePath, JSON.stringify(JSON.stringify(payload)));
console.log(`已输出修复批次: ${outputAbsolutePath}`);
console.log(`恢复 content 长度: ${content.length}`);
