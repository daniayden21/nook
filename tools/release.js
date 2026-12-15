// Build a release installer:  npm run release -- 1.2.3
// Output in dist/: Nook-Setup-1.2.3.exe, Nook-Setup-1.2.3.exe.blockmap and latest.yml.
// Attach all three to a GitHub release tagged v1.2.3; installed copies of Nook
// find it through the in-app updater ("nookUpdateUrl" in package.json).
//
// Optional second argument overrides the update source for test builds:
//   none                      online updates off
//   http://127.0.0.1:8765/    a plain web folder (used for local update tests)
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const [version, override] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('usage: npm run release -- 1.2.3 [none|http://host/folder/]');
  process.exit(1);
}

const root = path.join(__dirname, '..');
const file = path.join(root, 'package.json');
const original = fs.readFileSync(file, 'utf8');
const pkg = JSON.parse(original);
pkg.version = version;
if (override !== undefined) {
  pkg.nookUpdateUrl = override === 'none' ? '' : override;
  pkg.build.publish = [{ provider: 'generic', url: pkg.nookUpdateUrl || 'https://localhost.invalid/' }];
}
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
console.log(`version ${version}, update source: ${pkg.nookUpdateUrl || '(none)'}`);
try {
  execSync('npx electron-builder --win nsis --publish never', { stdio: 'inherit', cwd: root });
} finally {
  // Test overrides never stick: only the version bump is kept.
  if (override !== undefined) {
    const restored = JSON.parse(original);
    restored.version = version;
    fs.writeFileSync(file, JSON.stringify(restored, null, 2) + '\n');
  }
}
