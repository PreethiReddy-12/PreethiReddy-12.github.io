// Copies the finished website into ./public for Vercel, leaving out source code and tooling.
import { cpSync, rmSync, mkdirSync, readdirSync } from 'node:fs';

const skip = new Set(['.git', '.gitattributes', '.gitignore', 'node_modules', 'src', 'scripts', 'public', 'certificates',
  'package.json', 'package-lock.json', 'vercel.json', 'README.md', '.vercel']);
rmSync('public', { recursive: true, force: true });
mkdirSync('public');
for (const name of readdirSync('.')) if (!skip.has(name)) cpSync(name, `public/${name}`, { recursive: true });
console.log('Website copied to public/:', readdirSync('public').join(', '));
