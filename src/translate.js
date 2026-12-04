// Auto translation backed by the free MyMemory API.
// Markdown structure is protected: code fences, inline code, images, video embeds,
// link URLs, HTML tags and bare URLs are swapped for tokens before text is translated.

const ENDPOINT = 'https://api.mymemory.translated.net/get';
const MAX_CHUNK = 450;
const TOKEN_RE = /ZXQ\s*(\d+)\s*QXZ/g;

function cleanTranslation(value) {
  // MyMemory occasionally wraps words in <g id="..."> markers; keep the inner text only.
  return String(value).replace(/<\/?g[^>]*>/gi, '');
}

function decodeEntities(value) {
  return String(value)
    .replace(/&#(\d+);/g, (match, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (match, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function splitChunks(text, limit) {
  if (text.length <= limit) return [text];
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + limit, text.length);
    if (end < text.length) {
      const newline = text.lastIndexOf('\n', end);
      const space = text.lastIndexOf(' ', end);
      const cut = Math.max(newline, space);
      if (cut > start + limit * 0.4) end = cut + 1;
    }
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

async function requestChunk(chunk) {
  const url = `${ENDPOINT}?q=${encodeURIComponent(chunk)}&langpair=zh-CN|en-US&mt=1`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    headers: { 'User-Agent': 'bageblog-translate/1.0' }
  });
  if (!response.ok) throw new Error('翻译服务暂时不可用，请稍后重试。');

  const data = await response.json();
  if (data.quotaFinished) throw new Error('今日翻译免费额度已用完，请明天再试。');

  const translated = data && data.responseData && data.responseData.translatedText;
  if (data.responseStatus !== 200 || !translated) {
    throw new Error(data.responseDetails || '翻译服务返回异常，请稍后重试。');
  }
  return cleanTranslation(decodeEntities(translated));
}

async function translateText(text) {
  const value = String(text == null ? '' : text);
  if (!value.trim()) return '';
  const chunks = splitChunks(value, MAX_CHUNK);
  const results = [];
  for (const chunk of chunks) results.push(await requestChunk(chunk));
  return results.join('');
}

// Protect one line and return its Markdown prefix (heading / list / quote marker).
function protectLine(line) {
  const tokens = [];
  const keep = (value) => {
    const index = tokens.push(value) - 1;
    return `ZXQ${index}QXZ`;
  };

  let text = line;
  text = text.replace(/`[^`\n]*`/g, keep);                 // inline code
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, keep);       // images
  text = text.replace(/@\[video\]\([^)]*\)/g, keep);        // video embeds
  text = text.replace(/\]\(([^)\s]+)\)/g, (match, url) => `]${keep(`(${url})`)}`); // link target
  text = text.replace(/<[^>]+>/g, keep);                   // inline HTML
  text = text.replace(/https?:\/\/[^\s<)]+/g, keep);       // bare URLs

  const prefixMatch = text.match(/^(\s*(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)?)/);
  const prefix = prefixMatch ? prefixMatch[1] : '';
  return { prefix, body: text.slice(prefix.length), tokens };
}

function restoreTokens(text, tokens) {
  return String(text).replace(TOKEN_RE, (match, index) => {
    const value = tokens[Number(index)];
    return value == null ? match : value;
  });
}

function tokensIntact(lines, prepared) {
  return prepared.every((item, index) => item.tokens.every((value, tokenIndex) => {
    const re = new RegExp(`ZXQ\\s*${tokenIndex}\\s*QXZ`);
    return re.test(lines[index] || '');
  }));
}

async function translateMarkdown(markdown) {
  const lines = String(markdown == null ? '' : markdown).split('\n');
  const output = [];
  let inFence = false;
  let buffer = [];

  async function flush() {
    if (!buffer.length) return;
    const prepared = buffer.map(protectLine);
    const joined = prepared.map((item) => item.body).join('\n');

    let translatedLines;
    if (!joined.trim()) {
      translatedLines = prepared.map(() => '');
    } else {
      const translated = await translateText(joined);
      translatedLines = translated.split('\n');
      if (translatedLines.length !== prepared.length || !tokensIntact(translatedLines, prepared)) {
        translatedLines = [];
        for (const item of prepared) {
          translatedLines.push(item.body.trim() ? await translateText(item.body) : '');
        }
      }
    }

    prepared.forEach((item, index) => {
      output.push(item.prefix + restoreTokens(translatedLines[index] || '', item.tokens));
    });
    buffer = [];
  }

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      await flush();
      output.push(line);
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      output.push(line);
      continue;
    }
    if (!line.trim()) {
      await flush();
      output.push('');
      continue;
    }
    if (/^\s*\|/.test(line)) {
      await flush();
      output.push(line);
      continue;
    }
    buffer.push(line);
  }
  await flush();
  return output.join('\n');
}

module.exports = { translateText, translateMarkdown };
