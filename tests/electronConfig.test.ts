import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

describe('Electron macOS app configuration', () => {
  it('configures package.json main entrypoint and macOS electron-builder settings', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    expect(pkg.main).toBe('electron/main.cjs');
    expect(pkg.scripts['mac:build']).toBeDefined();
    expect(pkg.build?.appId).toBe('com.blitzpitch.game');
    expect(pkg.build?.productName).toBe('BLITZ PITCH');
    expect(pkg.build?.mac?.icon).toBe('build/icon.icns');
  });

  it('uses relative base "./" in vite.config.ts so Electron file:// loads bundled assets', () => {
    const viteCfg = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
    expect(viteCfg).toMatch(/base:\s*['"]\.\/['"]/);
  });

  it('provides a hardened electron/main.cjs and preload loading dist/index.html', () => {
    const mainSrc = fs.readFileSync(path.join(root, 'electron/main.cjs'), 'utf8');
    expect(mainSrc).toContain('contextIsolation: true');
    expect(mainSrc).toContain('nodeIntegration: false');
    expect(mainSrc).toContain("loadFile(path.join(__dirname, '../dist/index.html'))");
    expect(fs.existsSync(path.join(root, 'electron/preload.cjs'))).toBe(true);
  });

  it('ships both 1024x1024 build/icon.png and native Apple build/icon.icns', () => {
    const iconPath = path.join(root, 'build/icon.png');
    const icnsPath = path.join(root, 'build/icon.icns');
    expect(fs.existsSync(iconPath)).toBe(true);
    expect(fs.existsSync(icnsPath)).toBe(true);
    const buf = fs.readFileSync(iconPath);
    expect(buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    expect(buf.readUInt32BE(16)).toBe(1024);
    expect(buf.readUInt32BE(20)).toBe(1024);
    const icnsBuf = fs.readFileSync(icnsPath);
    expect(icnsBuf.subarray(0, 4).toString('ascii')).toBe('icns');
  });
});
