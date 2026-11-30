'use strict';
// Dev helper: read/write lib/bank/<cat>.js (one JSON row per line).
const fs = require('fs');
const path = require('path');
const DIR = path.join(__dirname, '..', 'lib', 'bank');
const HEAD = "'use strict';\n// [text with ____, answer, accepted alternatives, house lies, source (Wikipedia title or URL), evidence keywords]\nmodule.exports = [\n";
function read(cat) { delete require.cache[require.resolve(path.join(DIR, cat + '.js'))]; return require(path.join(DIR, cat + '.js')).map(r => r.slice()); }
function write(cat, rows) { fs.writeFileSync(path.join(DIR, cat + '.js'), HEAD + rows.map(r => '  ' + JSON.stringify(r) + ',').join('\n') + '\n];\n'); }
function cats() { return fs.readdirSync(DIR).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)); }
module.exports = { read, write, cats };
