'use strict';

/**
 * scripts/queryLogs.js — Query IST JSON server logs by month, date, time & filters
 * ==============================================================================
 * Usage:
 *   node scripts/queryLogs.js --date 2026-12-04
 *   node scripts/queryLogs.js --month 2026-12 --type error
 *   node scripts/queryLogs.js --date today --from 17:50 --to 18:15
 *   node scripts/queryLogs.js --env prod --type access --status 5xx --tail 20
 */

const fs = require('fs');
const path = require('path');
const { getISTTimestamp, getLogFiles } = require('../src/utils/logger');

function parseArgs(argv) {
  const args = {
    env: 'dev',
    type: 'access',
    tail: 0,
    raw: false,
    summary: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    const next = argv[i + 1];

    switch (token) {
      case '--help':
      case '-h':
        args.help = true;
        break;
      case '--env':
      case '-e':
        args.env = next;
        i += 1;
        break;
      case '--type':
      case '-t':
        args.type = next;
        i += 1;
        break;
      case '--month':
      case '-m':
        args.month = next;
        i += 1;
        break;
      case '--date':
      case '-d':
        args.date = next;
        i += 1;
        break;
      case '--time':
        args.time = next;
        i += 1;
        break;
      case '--from':
        args.from = next;
        i += 1;
        break;
      case '--to':
        args.to = next;
        i += 1;
        break;
      case '--level':
      case '-l':
        args.level = next;
        i += 1;
        break;
      case '--status':
      case '-s':
        args.status = next;
        i += 1;
        break;
      case '--method':
        args.method = next;
        i += 1;
        break;
      case '--url':
      case '-u':
        args.url = next;
        i += 1;
        break;
      case '--search':
      case '-q':
        args.search = next;
        i += 1;
        break;
      case '--tail':
      case '-n':
        args.tail = Number(next) || 0;
        i += 1;
        break;
      case '--raw':
        args.raw = true;
        break;
      case '--summary':
        args.summary = true;
        break;
      default:
        break;
    }
  }

  return args;
}

function resolveDateShortcut(dateArg) {
  if (!dateArg) return null;
  if (dateArg === 'today') {
    return getISTTimestamp(new Date()).slice(0, 10);
  }
  if (dateArg === 'yesterday') {
    return getISTTimestamp(new Date(Date.now() - 24 * 60 * 60 * 1000)).slice(0, 10);
  }
  return dateArg;
}

function normalizeTimeBound(bound, isEnd) {
  if (!bound) return null;
  const trimmed = String(bound).trim();
  // Full date+time: YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(trimmed)) {
    const iso = trimmed.replace(' ', 'T');
    if (iso.length === 16) return `${iso}:${isEnd ? '59' : '00'}`;
    return iso.slice(0, 19);
  }
  // Time-only: HH or HH:mm or HH:mm:ss
  if (/^\d{2}$/.test(trimmed)) return `${trimmed}:${isEnd ? '59:59' : '00:00'}`;
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:${isEnd ? '59' : '00'}`;
  return trimmed.slice(0, 8);
}

function matchesTimeBounds(timestamp, from, to) {
  if (!timestamp || typeof timestamp !== 'string') return false;
  const dateTimePart = timestamp.slice(0, 19); // YYYY-MM-DDTHH:mm:ss
  const timePart = timestamp.slice(11, 19); // HH:mm:ss

  if (from) {
    const normFrom = normalizeTimeBound(from, false);
    const target = normFrom.length > 8 ? dateTimePart : timePart;
    if (target < normFrom) return false;
  }

  if (to) {
    const normTo = normalizeTimeBound(to, true);
    const target = normTo.length > 8 ? dateTimePart : timePart;
    if (target > normTo) return false;
  }

  return true;
}

function matchesStatus(statusCode, statusFilter) {
  if (!statusFilter) return true;
  const str = String(statusFilter).trim().toLowerCase();
  const code = Number(statusCode);
  if (!Number.isFinite(code)) return false;
  if (/^[1-5]xx$/.test(str)) {
    const classDigit = Number(str[0]);
    return Math.floor(code / 100) === classDigit;
  }
  return code === Number(str);
}

function resolveTargetFiles(env, type) {
  const envKey = env === 'prod' || env === 'production' ? 'production' : 'development';
  const files = getLogFiles(envKey);
  const baseFile = files[type] || files.access;
  const dir = path.dirname(baseFile);
  const baseName = path.basename(baseFile);

  if (!fs.existsSync(dir)) return [];

  // Include rotated files (<baseName>.1, <baseName>.2, ...) oldest-first, then active file
  const rotated = fs
    .readdirSync(dir)
    .filter((name) => name.startsWith(`${baseName}.`) && /\.\d+$/.test(name))
    .sort((a, b) => Number(b.split('.').pop()) - Number(a.split('.').pop()))
    .map((name) => path.join(dir, name));

  const result = [...rotated];
  if (fs.existsSync(baseFile)) {
    result.push(baseFile);
  }
  return result;
}

function queryLogFiles(filePaths, rawArgs) {
  const dateFilter = resolveDateShortcut(rawArgs.date);
  const searchLower = rawArgs.search ? rawArgs.search.toLowerCase() : null;
  const urlLower = rawArgs.url ? rawArgs.url.toLowerCase() : null;
  const methodUpper = rawArgs.method ? rawArgs.method.toUpperCase() : null;
  const levelLower = rawArgs.level ? rawArgs.level.toLowerCase() : null;

  const matches = [];

  for (const filePath of filePaths) {
    if (!fs.existsSync(filePath)) continue;
    const content = fs.readFileSync(filePath, 'utf8');
    if (!content) continue;

    for (const line of content.split(/\r?\n/)) {
      if (!line.trim()) continue;
      if (searchLower && !line.toLowerCase().includes(searchLower)) continue;

      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }

      const ts = entry.timestamp || '';
      if (rawArgs.month && !ts.startsWith(rawArgs.month)) continue;
      if (dateFilter && !ts.startsWith(dateFilter)) continue;
      if (rawArgs.time && !ts.slice(11, 19).startsWith(rawArgs.time)) continue;
      if ((rawArgs.from || rawArgs.to) && !matchesTimeBounds(ts, rawArgs.from, rawArgs.to)) continue;

      if (levelLower && String(entry.level || '').toLowerCase() !== levelLower) continue;
      if (rawArgs.status && !matchesStatus(entry.response?.statusCode, rawArgs.status)) continue;
      if (methodUpper && String(entry.request?.method || '').toUpperCase() !== methodUpper) continue;

      if (urlLower) {
        const hay = String(entry.request?.url || entry.message || '').toLowerCase();
        if (!hay.includes(urlLower)) continue;
      }

      matches.push(entry);
    }
  }

  if (rawArgs.tail > 0 && matches.length > rawArgs.tail) {
    return matches.slice(-rawArgs.tail);
  }
  return matches;
}

function formatSummaryLine(entry) {
  if (entry.type === 'http_access') {
    const user = entry.user?.email || entry.user?.role || 'anon';
    return `${entry.timestamp} | ${entry.request?.method} ${entry.request?.url} | ${entry.response?.statusCode} | ${entry.response?.durationMs}ms | user=${user} | reqId=${entry.requestId || '-'}`;
  }
  return `${entry.timestamp} | [${String(entry.level || 'info').toUpperCase()}] ${entry.message}`;
}

function printHelp() {
  console.log(`
Query IST JSON logs from terminal:
  node scripts/queryLogs.js [options]

Options:
  --env, -e      dev | prod                  (default: dev)
  --type, -t     access | combined | error   (default: access)
  --month, -m    YYYY-MM                     (e.g. 2026-12)
  --date, -d     YYYY-MM-DD | today | yesterday
  --time         HH or HH:mm or HH:mm:ss     (prefix match in IST)
  --from         HH:mm[:ss] or YYYY-MM-DDTHH:mm
  --to           HH:mm[:ss] or YYYY-MM-DDTHH:mm
  --status, -s   200 | 404 | 4xx | 5xx       (access logs)
  --method       GET | POST | PATCH | DELETE (access logs)
  --level, -l    debug | info | warn | error (combined/error logs)
  --url, -u      Substring in URL or message
  --search, -q   Case-insensitive text search across full JSON entry
  --tail, -n     Show only last N matching logs
  --summary      Compact 1-line view instead of full JSON
  --raw          Compact single-line JSON output

Examples:
  npm run logs -- --date today
  npm run logs -- --date 2026-12-04 --from 17:50 --to 18:10
  npm run logs -- --month 2026-12 --type error
  npm run logs -- --date 2026-12-04 --time 17:53 --status 401
  npm run logs -- --env prod --type access --status 5xx --tail 20
`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const files = resolveTargetFiles(args.env, args.type);
  if (files.length === 0) {
    console.error(`No ${args.env} ${args.type} log files found in logs/ yet.`);
    process.exitCode = 1;
    return;
  }

  const results = queryLogFiles(files, args);
  if (results.length === 0) {
    console.log('No matching log entries found.');
    return;
  }

  for (const entry of results) {
    if (args.summary) {
      console.log(formatSummaryLine(entry));
    } else if (args.raw) {
      console.log(JSON.stringify(entry));
    } else {
      console.log(JSON.stringify(entry, null, 2));
    }
  }

  if (!args.raw) {
    console.log(`\nMatched ${results.length} log entries (timezone: IST +05:30).`);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  parseArgs,
  resolveDateShortcut,
  normalizeTimeBound,
  matchesTimeBounds,
  matchesStatus,
  resolveTargetFiles,
  queryLogFiles,
  formatSummaryLine,
};
