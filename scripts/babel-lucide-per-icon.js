/**
 * Babel plugin (web builds only, see babel.config.js): rewrites
 *   import { Bell, Search } from 'lucide-react-native';
 * into one import per icon,
 *   import Bell from 'lucide-react-native/icons/bell';
 *   import Search from 'lucide-react-native/icons/search';
 *
 * Why: Metro doesn't tree-shake, so the barrel import pulls every Lucide icon (~2,000) into the browser bundle (~1.9 MB
 * of ~4.9 MB) although the app uses about 80. The per-icon paths are the package's own public exports
 * ("./icons/*" in its package.json), and the name → file table is read from the package's index, so aliases
 * (e.g. XIcon, LucideX, renamed icons) resolve exactly as they do through the barrel. Anything that isn't an icon
 * (createLucideIcon, Icon, LucideProvider, types) is left on the original import. Source files don't change.
 */
const fs = require('fs');
const path = require('path');

let table;
function icons() {
  if (table) return table;
  table = new Map();
  // The package's "exports" hides package.json, so find it from the project's node_modules.
  const index = path.join(__dirname, '..', 'node_modules', 'lucide-react-native', 'dist', 'esm', 'lucide-react-native.mjs');
  for (const line of fs.readFileSync(index, 'utf8').split('\n')) {
    const file = line.match(/from '\.\/icons\/([^']+)\.mjs'/);
    if (!file) continue;
    for (const name of line.matchAll(/default as (\w+)/g)) table.set(name[1], file[1]);
  }
  return table;
}

module.exports = function lucidePerIcon({ types: t }) {
  return {
    name: 'lucide-per-icon',
    visitor: {
      ImportDeclaration(p) {
        const node = p.node;
        if (node.source.value !== 'lucide-react-native' || node.importKind === 'type') return;
        const map = icons();
        const keep = [];
        const perIcon = [];
        for (const s of node.specifiers) {
          if (t.isImportSpecifier(s) && s.importKind !== 'type') {
            const name = t.isIdentifier(s.imported) ? s.imported.name : s.imported.value;
            const file = map.get(name);
            if (file) {
              perIcon.push(t.importDeclaration([t.importDefaultSpecifier(t.identifier(s.local.name))], t.stringLiteral(`lucide-react-native/icons/${file}`)));
              continue;
            }
          }
          keep.push(s);
        }
        if (!perIcon.length) return;
        if (keep.length) { node.specifiers = keep; p.insertAfter(perIcon); }
        else p.replaceWithMultiple(perIcon);
      },
    },
  };
};
