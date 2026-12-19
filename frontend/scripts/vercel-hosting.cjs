const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const file = join(__dirname, '..', 'vercel.json');

function publicOrigin(value) {
  const url = URL.parse(value ?? '');
  if (!url || url.origin !== value || url.protocol !== 'https:' ||
      !url.hostname.includes('.') || /^\d+\./.test(url.hostname) || /\.(invalid|localhost|local|test|example)$/.test(url.hostname)) {
    throw new Error('Provide the HTTPS origin of the configured Render API, with no path or trailing slash.');
  }
  return url.origin;
}

function configure(origin) {
  const selected = publicOrigin(origin);
  const config = JSON.parse(readFileSync(file, 'utf8'));
  for (const kind of ['api', 'uploads']) {
    const rewrite = config.rewrites.find(entry => entry.source === `/${kind}/:path*`);
    rewrite.destination = `${selected}/${kind}/:path*`;
  }
  writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
}

function check() {
  const config = JSON.parse(readFileSync(file, 'utf8'));
  const origins = ['api', 'uploads'].map(kind => {
    const destination = config.rewrites.find(entry => entry.source === `/${kind}/:path*`)?.destination ?? '';
    if (!destination.endsWith(`/${kind}/:path*`)) throw new Error('Configure both API and image proxy rewrites.');
    return publicOrigin(destination.slice(0, -`/${kind}/:path*`.length));
  });
  if (origins[0] !== origins[1]) throw new Error('The API and upload rewrites must use the same backend origin.');
}

if (require.main === module) {
  try {
    if (process.argv[2] === '--check') check();
    else configure(process.argv[2]);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { publicOrigin };

