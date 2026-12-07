import { readFileSync, writeFileSync } from 'node:fs';

const pkgPath = 'package.json';
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
pkg.version = '1.1.6';
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

const readmePath = 'README.md';
let readme = readFileSync(readmePath, 'utf8');
const anchor = '| 1.1.5 |';
const row =
  '| 1.1.6 | **动画房间的行 = 一页里的第 N 步**：点第 N 行显示「播到第 N 步」的状态（前 N 个元素可见、其后的保持未出场），不再请 deck 自己播——1.1.5 用 `__playSlide` 驱动，cascade 页点第一行会把整页播完。`Play slide` 仍然整页按 deck 的节奏播一遍。 |\n';
if (!readme.includes('| 1.1.6 |')) readme = readme.replace(anchor, row + anchor);
writeFileSync(readmePath, readme);
console.log('version', pkg.version);
