const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { URL } = require('url');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');

const USERNAME_SITES = [
  { name: 'GitHub', url: (u) => `https://github.com/${u}` },
  { name: 'Reddit', url: (u) => `https://www.reddit.com/user/${u}` },
  { name: 'Medium', url: (u) => `https://medium.com/@${u}` },
  { name: 'Dev.to', url: (u) => `https://dev.to/${u}` },
  { name: 'Pinterest', url: (u) => `https://www.pinterest.com/${u}/` }
];

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  '10minutemail.com',
  'guerrillamail.com',
  'tempmail.com',
  'yopmail.com'
]);

function isEmail(input) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input);
}

function normalizeInput(input) {
  return input.trim().replace(/^@/, '');
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function contentType(filePath) {
  if (filePath.endsWith('.html')) return 'text/html; charset=utf-8';
  if (filePath.endsWith('.css')) return 'text/css; charset=utf-8';
  if (filePath.endsWith('.js')) return 'application/javascript; charset=utf-8';
  return 'application/octet-stream';
}

async function checkUrlPresence(url) {
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { 'User-Agent': 'DigitalFootprintScore/1.0' },
      redirect: 'manual'
    });
    return response.status >= 200 && response.status < 400;
  } catch (_error) {
    return false;
  }
}

async function checkUsernamePresence(username) {
  return Promise.all(
    USERNAME_SITES.map(async (site) => {
      const url = site.url(username);
      const found = await checkUrlPresence(url);
      return { site: site.name, url, found };
    })
  );
}

async function checkGravatar(email) {
  const hash = crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
  const url = `https://gravatar.com/${hash}.json`;
  const found = await checkUrlPresence(url);
  return { found, url };
}

async function checkHIBP(email) {
  const apiKey = process.env.HIBP_API_KEY;
  if (!apiKey) {
    return {
      checked: false,
      reason: 'HIBP_API_KEY is not configured. Breach check skipped.',
      breaches: []
    };
  }

  try {
    const endpoint = new URL(`https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(email)}`);
    endpoint.searchParams.set('truncateResponse', 'false');

    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'hibp-api-key': apiKey,
        'user-agent': 'DigitalFootprintScore/1.0'
      }
    });

    if (response.status === 404) return { checked: true, breaches: [] };
    if (response.ok) {
      const data = await response.json();
      return { checked: true, breaches: Array.isArray(data) ? data : [] };
    }

    return { checked: false, breaches: [], reason: `HIBP returned status ${response.status}.` };
  } catch (error) {
    return { checked: false, breaches: [], reason: `HIBP request failed: ${error.message}` };
  }
}

function computeScore({ breachCount, socialFoundCount, metadataIndicators }) {
  let score = 0;
  score += Math.min(40, breachCount * 12);
  score += Math.min(40, socialFoundCount * 8);
  score += Math.min(20, metadataIndicators * 10);
  score = Math.max(0, Math.min(100, score));

  if (score >= 81) return { score, tier: 'Very high footprint', riskLevel: 'High' };
  if (score >= 51) return { score, tier: 'High footprint', riskLevel: 'High' };
  if (score >= 21) return { score, tier: 'Moderate footprint', riskLevel: 'Medium' };
  return { score, tier: 'Minimal footprint', riskLevel: 'Low' };
}

async function processFootprint(input) {
  const clean = normalizeInput(input);
  const emailMode = isEmail(clean);
  const username = emailMode ? clean.split('@')[0] : clean;

  const [socialProfiles, breachResult, gravatarResult] = await Promise.all([
    checkUsernamePresence(username),
    emailMode ? checkHIBP(clean) : Promise.resolve({ checked: false, breaches: [] }),
    emailMode ? checkGravatar(clean) : Promise.resolve({ found: false, url: null })
  ]);

  const foundProfiles = socialProfiles.filter((p) => p.found);
  const breachCount = (breachResult.breaches || []).length;

  const metadataSignals = [];
  if (emailMode) {
    const domain = clean.split('@')[1]?.toLowerCase();
    if (domain && DISPOSABLE_DOMAINS.has(domain)) {
      metadataSignals.push({ type: 'Disposable email domain', detail: `${domain} is commonly used as a throwaway email provider.` });
    }
    if (gravatarResult.found) {
      metadataSignals.push({ type: 'Public avatar/profile', detail: 'A public Gravatar profile endpoint appears to exist.' });
    }
  }

  const { score, tier, riskLevel } = computeScore({
    breachCount,
    socialFoundCount: foundProfiles.length,
    metadataIndicators: metadataSignals.length
  });

  return {
    input: clean,
    score,
    tier,
    privacyRiskLevel: riskLevel,
    breakdown: {
      breaches: {
        checked: breachResult.checked,
        count: breachCount,
        note: breachResult.reason || null,
        items: (breachResult.breaches || []).map((b) => ({
          name: b.Name,
          domain: b.Domain,
          breachDate: b.BreachDate,
          dataClasses: b.DataClasses
        }))
      },
      socialProfiles: {
        checkedUser: username,
        foundCount: foundProfiles.length,
        items: socialProfiles
      },
      metadataIndicators: {
        count: metadataSignals.length,
        items: metadataSignals
      }
    }
  };
}

function serveStatic(req, res) {
  const reqPath = req.url === '/' ? '/index.html' : req.url;
  const safePath = path.normalize(reqPath).replace(/^\.\.(\/|\\|$)/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType(filePath) });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  if (!req.url) return sendJson(res, 400, { error: 'Bad request' });

  if (req.method === 'GET' && req.url === '/health') {
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'POST' && req.url === '/api/check-footprint') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) req.socket.destroy();
    });

    req.on('end', async () => {
      try {
        const parsed = JSON.parse(body || '{}');
        if (!parsed.input || typeof parsed.input !== 'string') {
          return sendJson(res, 400, { error: 'Please provide a valid email or username.' });
        }

        const result = await processFootprint(parsed.input);
        return sendJson(res, 200, result);
      } catch (_error) {
        return sendJson(res, 400, { error: 'Invalid JSON body.' });
      }
    });

    return;
  }

  if (req.method === 'GET') return serveStatic(req, res);

  return sendJson(res, 405, { error: 'Method not allowed' });
});

server.listen(PORT, () => {
  console.log(`Digital Footprint server running on http://localhost:${PORT}`);
});
