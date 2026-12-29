const fs = require('node:fs');
const path = require('node:path');
const ts = require('../../node_modules/typescript');
require.extensions['.ts'] = (module, filename) => {
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(output.outputText, filename);
};
const { doctors } = require('../../src/data/catalog.ts');
const { departments } = require('../../src/data/departments.ts');
const { dentalServices } = require('../../src/data/dental.ts');
const directory = path.join(__dirname, '../resources/catalog');
const check = process.argv.includes('--check');
if (!check) fs.mkdirSync(directory, { recursive: true });
for (const [name, entries] of [['doctors', doctors], ['departments', departments], ['services', dentalServices]]) {
  const target = path.join(directory, `${name}.json`);
  const content = JSON.stringify(entries, null, 2) + '\n';
  if (check) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') !== content) {
      throw new Error(`Catalog snapshot missing or outdated: ${name}.json. Run node backend/scripts/snapshot-catalog.cjs from the project root.`);
    }
  } else fs.writeFileSync(target, content);
  console.log(`${check ? 'Checked' : 'Saved'} ${name}.json (${entries.length} entries)`);
}
