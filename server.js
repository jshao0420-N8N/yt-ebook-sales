const http = require('http');
const fs = require('fs');
const path = require('path');
const https = require('https');

const PORT = process.env.PORT || 3456;
const NOTION_TOKEN = process.env.NOTION_TOKEN || '';
let NOTION_DB_ID = null;

// Find or create Notion database
async function ensureNotionDB() {
  if (NOTION_DB_ID) return NOTION_DB_ID;
  // Search for existing db
  const searchRes = await notionAPI('POST', '/v1/search', {
    query: '電子書早鳥訂閱者', filter: { property: 'object', value: 'database' }
  });
  if (searchRes.results && searchRes.results.length > 0) {
    NOTION_DB_ID = searchRes.results[0].id;
    console.log(`Found Notion DB: ${NOTION_DB_ID}`);
    return NOTION_DB_ID;
  }
  // Create new db
  const createRes = await notionAPI('POST', '/v1/databases', {
    parent: { type: 'page_id', page_id: '' }, // Will use search
    title: [{ text: { content: '電子書早鳥訂閱者' } }],
    properties: {
      '姓名': { title: {} },
      'Email': { email: {} },
      '電話': { phone_number: {} },
      '訂閱時間': { created_time: {} },
    }
  });
  NOTION_DB_ID = createRes.id;
  return NOTION_DB_ID;
}

function notionAPI(method, endpoint, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = https.request({
      hostname: 'api.notion.com', path: endpoint, method,
      headers: {
        'Authorization': `Bearer ${NOTION_TOKEN}`,
        'Content-Type': 'application/json',
        'Notion-Version': '2022-06-28',
      }
    }, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve(JSON.parse(d)); } catch { resolve(d); }
      });
    });
    req.on('error', reject);
    if (body) req.write(data);
    req.end();
  });
}

async function addSubscriber(name, email, phone) {
  // Search for DB first
  const searchRes = await notionAPI('POST', '/v1/search', {
    query: '電子書早鳥訂閱者', filter: { property: 'object', value: 'database' }
  });
  let dbId;
  if (searchRes.results && searchRes.results.length > 0) {
    dbId = searchRes.results[0].id;
  } else {
    // Create in first available page
    const pages = await notionAPI('POST', '/v1/search', {
      filter: { property: 'object', value: 'page' }
    });
    if (!pages.results || pages.results.length === 0) {
      return { error: 'No Notion pages found' };
    }
    const parentId = pages.results[0].id;
    const createRes = await notionAPI('POST', '/v1/databases', {
      parent: { type: 'page_id', page_id: parentId },
      title: [{ text: { content: '電子書早鳥訂閱者' } }],
      properties: {
        '姓名': { title: {} }, 'Email': { email: {} },
        '電話': { phone_number: {} }, '訂閱時間': { created_time: {} },
      }
    });
    dbId = createRes.id;
  }
  return notionAPI('POST', '/v1/pages', {
    parent: { database_id: dbId },
    properties: {
      '姓名': { title: [{ text: { content: name } }] },
      'Email': { email: email },
      '電話': { phone_number: phone },
    }
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css',
  '.js': 'application/javascript', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {
  // API endpoint
  if (req.method === 'POST' && req.url === '/api/subscribe') {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', async () => {
      try {
        const { name, email, phone } = JSON.parse(body);
        if (!name || !email) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: '請填寫姓名和 Email' }));
        }
        const result = await addSubscriber(name, email, phone || '');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, id: result.id }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  // Static files
  let filePath = req.url === '/' ? '/index.html' : req.url;
  filePath = path.join(__dirname, filePath);

  // Also serve from parent dirs for images
  if (!fs.existsSync(filePath)) {
    const altPaths = [
      path.join(__dirname, '..', 'img_v4', path.basename(req.url)),
      path.join(__dirname, path.basename(req.url)),
    ];
    for (const alt of altPaths) {
      if (fs.existsSync(alt)) { filePath = alt; break; }
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
});

server.listen(PORT, () => console.log(`Sales page: http://localhost:${PORT}`));
