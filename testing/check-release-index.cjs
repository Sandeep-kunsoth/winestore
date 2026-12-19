const { execFileSync } = require('node:child_process');
const { basename } = require('node:path');

const maxFileBytes = 100 * 1024 * 1024;
const scanChunkBytes = 16 * 1024 * 1024;
const excludedDirectories = new Set([
  '.git', 'node_modules', '.venv', 'venv', '.npm-cache', '.pip-cache', 'backups', 'logs',
  '.angular', 'dist', 'out-tsc', 'coverage', 'test-results', 'playwright-report',
  '.pytest_cache', '__pycache__', '.aws', '.ssh', '.vercel', '.codex',
]);
const signatures = [
  ['private key', /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----/],
  ['access credential', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|(?:AKIA|ASIA)[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{15,})\b/],
  ['environment credential', /^\s*(?:JWT_(?:ACCESS|REFRESH)_SECRET|AI_SERVICE_TOKEN|CLOUDINARY_API_SECRET|SMTP_PASSWORD|ADMIN_PASSWORD)\s*=(?![=>])[ \t]*[^\s#]/],
  ['Cloudinary connection string', /\bcloudinary:\/\/\d+:[^\s@]+@/i],
];
const mongoCredential = /mongodb(?:\+srv)?:\/\/([^/\s:@]+):([^/\s@]+)@([a-z0-9.-]+)/gi;

function git(args, input) {
  return execFileSync('git', args, { input, maxBuffer: 256 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
}

function excludedFile(path) {
  const parts = path.split('/');
  const name = basename(path);
  if (parts.some(part => excludedDirectories.has(part))) return true;
  if ((name === '.env' || name.startsWith('.env.')) && name !== '.env.example') return true;
  if (/\.(?:pem|key|pfx|p12|ppk|bson|ejson|dump|log|tmp)$/i.test(name)) return true;
  if (/^(?:secrets|credentials)\.json$/i.test(name)) return true;
  if (/^backend\/uploads\/(?:products|banners|profiles|store)\//.test(path) && name !== 'placeholder.svg') return true;
  return path.startsWith('ai-services/models/embeddings/');
}

function mongoFinding(line, path) {
  return [...line.matchAll(mongoCredential)].some(([, user, password, host]) => {
    if (path.startsWith('documentation/') && user === 'USERNAME' && password === 'ENCODED_PASSWORD') return false;
    return !(path === 'backend/tests/phase9.test.js' && user === 'fixture' && password === 'secret' && host === 'fixture.mongodb.net');
  });
}

function findingsFor(path, body) {
  if (body.includes(0)) return [];
  return body.toString('utf8').split(/\r?\n/).flatMap((line, index) => {
    const families = signatures.filter(([, pattern]) => pattern.test(line)).map(([name]) => name);
    if (mongoFinding(line, path)) families.push('MongoDB credentials');
    return families.map(name => path + ':' + (index + 1) + ' ' + name);
  });
}

function readIndex() {
  const entries = git(['ls-files', '--stage', '-z']).toString('utf8').split('\0').filter(Boolean).map(line => {
    const match = /^(100644|100755) ([a-f0-9]+) 0\t([^\0]+)$/.exec(line);
    if (!match) throw new Error('Review unresolved index entries, symlinks, or submodules before publication.');
    return { oid: match[2], path: match[3] };
  });
  if (!entries.length) throw new Error('Stage the intended release files first.');
  const sizes = git(['cat-file', '--batch-check=%(objectsize)'], entries.map(entry => entry.oid).join('\n') + '\n')
    .toString('utf8').trim().split('\n').map(Number);
  if (sizes.length !== entries.length || sizes.some(size => !Number.isSafeInteger(size))) throw new Error('Failed to verify staged file sizes.');
  return entries.map((entry, index) => ({ ...entry, size: sizes[index] }));
}

function scanChunk(entries) {
  const output = git(['cat-file', '--batch'], entries.map(entry => entry.oid).join('\n') + '\n');
  let offset = 0;
  return entries.flatMap(({ oid, path, size }) => {
    const headerEnd = output.indexOf(10, offset);
    if (output.subarray(offset, headerEnd).toString() !== oid + ' blob ' + size) throw new Error('Unexpected Git blob response.');
    offset = headerEnd + 1 + size + 1;
    return findingsFor(path, output.subarray(headerEnd + 1, offset - 1));
  });
}

function main() {
  const entries = readIndex();
  const findings = [];
  let chunk = [], bytes = 0;
  for (const entry of entries) {
    if (excludedFile(entry.path)) {
      findings.push(entry.path + ' excluded release file');
      continue;
    }
    if (entry.size >= maxFileBytes) {
      findings.push(entry.path + ' exceeds the release file size limit');
      continue;
    }
    if (bytes + entry.size > scanChunkBytes && chunk.length) {
      findings.push(...scanChunk(chunk));
      chunk = [];
      bytes = 0;
    }
    chunk.push(entry);
    bytes += entry.size;
  }
  if (chunk.length) findings.push(...scanChunk(chunk));
  const largest = entries.reduce((a, b) => a.size >= b.size ? a : b);
  console.log('Checked ' + entries.length + ' staged files. Largest: ' + largest.path + ' (' + largest.size + ' bytes).');
  if (findings.length) {
    for (const finding of findings) console.error(finding);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  try { main(); } catch (error) {
    console.error('Release index verification failed. Stage files in a Git repository and rerun the command.',
      error.code ? '' : error.message);
    process.exitCode = 1;
  }
}

module.exports = { excludedFile, findingsFor };
