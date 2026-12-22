// Optional portable edition. Only Node's built-in modules are required.
const fs = require('node:fs');
const path = require('node:path');
const { encode, decode } = require('../link.js');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const data = (mime, file) => 'data:' + mime + ';base64,' +
  fs.readFileSync(path.join(root, file)).toString('base64');

function pack(input) {
  let html = read('index.html');
  if (input !== undefined) {
    const score = decode(input.trim().split('#').pop());
    if (!score) throw new Error('Supply a complete Cove code or link from Share.');
    // The input may be a private URL. Only embed the validated music.
    html = html.replace('<html ', '<html data-postcard="' + encode(score) + '" ');
  }
  const css = read('cove.css').replace(/url\('(fonts\/[^']+\.woff2)'\)/g,
    (_, file) => 'url("' + data('font/woff2', file) + '")');
  const mark = data('image/svg+xml', 'cove.svg');
  const scripts = [];
  html = html.replaceAll('"cove.svg"', '"' + mark + '"')
    .replace('<link rel="stylesheet" href="cove.css">', () => '<style>\n' + css + '</style>')
    .replace(/ *<script defer src="([^"]+)"><\/script>\s*\n/g, (_, file) => {
      scripts.push('<script>\n' + read(file) + '\n</script>');
      return '';
    });
  const notices = ['LICENSE', 'fonts/dm-sans-OFL.txt', 'fonts/fraunces-OFL.txt']
    .map(read).join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  const credits = '<template id="licenses"><pre>' + notices + '</pre></template>';
  return html.replace('</body>', () => [credits, ...scripts, '</body>'].join('\n'));
}

if (require.main === module) {
  const input = process.argv[2];
  const file = path.join(root, 'dist', input === undefined ? 'Cove.html' : 'Cove-Postcard.html');
  const content = pack(input);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  console.log('Created ' + file);
}

module.exports = { pack };
