import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const SCRIPT = path.join(__dirname, '..', 'check-release-tag.sh');

/** A throwaway repo root with the given root and package versions. */
function repo(rootVersion: string, pkgVersions: Record<string, string> = { flux: rootVersion }): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-tag-'));

  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'flux', version: rootVersion }));

  Object.entries(pkgVersions).forEach(([name, version]) => {
    fs.mkdirSync(path.join(dir, 'pkg', name), { recursive: true });
    fs.writeFileSync(path.join(dir, 'pkg', name, 'package.json'), JSON.stringify({ name, version }));
  });

  return dir;
}

const run = (tag: string, root: string) => spawnSync('bash', [SCRIPT, tag], { env: { ...process.env, ROOT: root }, encoding: 'utf8' });

describe('check-release-tag.sh', () => {
  it('accepts a v-prefixed tag that matches every package version, and prints the version', () => {
    const result = run('v0.1.10', repo('0.1.10'));

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('0.1.10');
  });

  it('rejects a tag without the v prefix', () => {
    const result = run('0.1.10', repo('0.1.10'));

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('must look like v<version>');
  });

  it('rejects a tag that does not match the root package version', () => {
    const result = run('v0.1.10', repo('0.1.9', { flux: '0.1.10' }));

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('package.json is 0.1.9');
  });

  it('rejects a tag that does not match a package under pkg/', () => {
    const result = run('v0.1.10', repo('0.1.10', { flux: '0.1.9' }));

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('pkg/flux/package.json is 0.1.9');
  });

  it('checks every package, not just the first', () => {
    const result = run('v0.1.10', repo('0.1.10', { aaa: '0.1.10', zzz: '0.1.9' }));

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('pkg/zzz/package.json is 0.1.9');
  });

  it('accepts a pre-release tag when the versions match', () => {
    const result = run('v0.1.10-rc.1', repo('0.1.10-rc.1'));

    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('0.1.10-rc.1');
  });
});
