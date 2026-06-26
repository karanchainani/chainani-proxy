/**
 * Chainani Family Site — Notion Proxy
 * Deployed on Vercel (free tier)
 *
 * Receives a { prompt, datasource } from the site,
 * calls Anthropic API with Notion MCP attached,
 * returns JSON data to the browser.
 *
 * Environment variables required (set in Vercel dashboard):
 *   ANTHROPIC_API_KEY   — your Anthropic API key
 *   NOTION_TOKEN        — your Notion integration token
 *
 * Allowed origins are hardcoded below (chainanifamily.com + www).
 * No ALLOWED_ORIGIN env var needed anymore.
 */

// Domains allowed to call this proxy.
// Accepts both the root and www variants of the family domain.
const ALLOWED_ORIGINS = [
  'https://chainanifamily.com',
  'https://www.chainanifamily.com'
];

export default async function handler(req, res) {
  // ── CORS ────────────────────────────────────────────────
  // Echo back the request's origin only if it's on the allow-list.
  const origin = req.headers.origin || '';
  if (ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else {
    // Fallback for previews/testing — first allowed origin
    res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGINS[0]);
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // ── Validate request ────────────────────────────────────
  const { prompt, section } = req.body || {};
  if (!prompt || !section) {
    return res.status(400).json({ error: 'Missing prompt or section' });
  }

  // Whitelist valid sections — prevents abuse
  const validSections = [
    'wisdom', 'journal', 'letters',
    'contacts', 'households', 'trips'
  ];
  if (!validSections.includes(section)) {
    return res.status(400).json({ error: 'Invalid section' });
  }

  // ── Call Anthropic API with Notion MCP ─────────────────
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'mcp-client-2025-04-04'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 4000,
        system: 'Return ONLY valid JSON — no explanation, no markdown, no backticks. Just the raw JSON array or object.',
        messages: [{ role: 'user', content: prompt }],
        mcp_servers: [
          {
            type: 'url',
            url: 'https://mcp.notion.com/mcp',
            name: 'notion',
            authorization_token: process.env.NOTION_TOKEN
          }
        ]
      })
    });

    if (!response.ok) {
      const err = await response.text();
      console.error('Anthropic error:', err);
      return res.status(502).json({ error: 'Upstream API error', detail: err });
    }

    const data = await response.json();

    // Extract text content from response
    const text = (data.content || [])
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('');

    // Parse JSON from the text
    const clean = text.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(clean);

    return res.status(200).json({ data: parsed });

  } catch (err) {
    console.error('Proxy error:', err.message);
    return res.status(500).json({ error: 'Proxy error', detail: err.message });
  }
}
