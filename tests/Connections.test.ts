import { afterEach, describe, expect, it } from 'vitest';
import { proxyRoleLabels } from '@/components/settings/connections/connectionRoles';
import { db } from '@/db';
import { connectionsDb, type StoredConnection } from '@/db/connections';
import { settingsDb } from '@/db/settings';
import { checkPreScrapeAllowance } from '@/scraper/rateLimiter';
import { exportBackupJson } from '@/services/backup/exportBackup';
import { importBackupJson } from '@/services/backup/importBackup';
import { checkAlwaysModeRule, NO_PROXY_AVAILABLE_MESSAGE, selectConnection } from '@/services/connections/connectionSelection';
import { addConnection, deleteConnection, reorderConnections, updateConnection } from '@/services/connections/connectionMutations';
import { createConnectionSchema, updateConnectionSchema } from '@/utils/validation';

const SOCKS_A = 'socks5://alice:secret-a@10.0.0.50:1080';
const HTTP_B = 'http://bob:secret-b@10.0.0.51:3128';

function stored(partial: Partial<StoredConnection> & { id: number }): StoredConnection {
  return { kind: 'proxy', name: `Proxy ${partial.id}`, proxyUrl: SOCKS_A, enabled: true, position: partial.id, ...partial };
}

afterEach(() => {
  db.prepare('DELETE FROM connections').run();
  settingsDb.setConnectionMode('proxy_when_blocked');
});

describe('v0.7.13 choosing a connection', () => {
  it('uses the direct connection when proxies are only backups', () => {
    const result = selectConnection('proxy_when_blocked', [stored({ id: 1 })]);
    expect(result).toEqual({ ok: true, connection: expect.objectContaining({ kind: 'direct' }) });
  });

  it('uses the first proxy that is on and readable, in list order', () => {
    const result = selectConnection('always_proxy', [
      stored({ id: 1, position: 2, proxyUrl: HTTP_B }),
      stored({ id: 2, position: 0, enabled: false }),
      stored({ id: 3, position: 1, proxyUrl: null }),
      stored({ id: 4, position: 3 }),
    ]);
    expect(result).toEqual({
      ok: true,
      connection: { kind: 'proxy', id: 1, name: 'Proxy 1', proxyUrl: HTTP_B },
    });
  });

  it('never falls back to direct when always using a proxy and none is on', () => {
    expect(selectConnection('always_proxy', [])).toEqual({ ok: false, reason: NO_PROXY_AVAILABLE_MESSAGE });
    expect(selectConnection('always_proxy', [stored({ id: 1, enabled: false })]).ok).toBe(false);
  });

  it('stops searches before they start when no proxy can be used', () => {
    db.prepare("UPDATE settings SET connectionMode = 'always_proxy' WHERE id = 1").run();
    const check = checkPreScrapeAllowance('google');
    expect(check).toMatchObject({ allowed: false, paused: true, reason: NO_PROXY_AVAILABLE_MESSAGE });
  });

  it('applies the always-mode safety rule only in always mode', () => {
    expect(checkAlwaysModeRule('always_proxy', [{ enabled: false }])).toMatch(/at least one proxy/);
    expect(checkAlwaysModeRule('always_proxy', [{ enabled: false }, { enabled: true }])).toBeNull();
    expect(checkAlwaysModeRule('proxy_when_blocked', [])).toBeNull();
  });
});

describe('v0.7.13 saved connections', () => {
  it('encrypts addresses at rest and hides logins from the browser', () => {
    connectionsDb.create({ name: 'Remote', proxyUrl: SOCKS_A });
    const raw = db.prepare('SELECT proxyUrl FROM connections').get() as { proxyUrl: string };
    expect(raw.proxyUrl.startsWith('v1:')).toBe(true);
    expect(connectionsDb.list()[0].proxyUrl).toBe(SOCKS_A);

    const [publicEntry] = settingsDb.getPublic().connections;
    expect(publicEntry).toMatchObject({ name: 'Remote', maskedUrl: 'socks5://****:****@10.0.0.50:1080', enabled: true, unreadable: false });
    expect(JSON.stringify(settingsDb.getPublic())).not.toContain('secret-a');
  });

  it('keeps positions in order through reordering and deleting', () => {
    const a = connectionsDb.create({ name: 'A', proxyUrl: SOCKS_A });
    const b = connectionsDb.create({ name: 'B', proxyUrl: HTTP_B });
    const c = connectionsDb.create({ name: 'C', proxyUrl: HTTP_B });

    expect(reorderConnections([c.id, a.id, b.id]).ok).toBe(true);
    expect(connectionsDb.list().map((x) => [x.name, x.position])).toEqual([['C', 0], ['A', 1], ['B', 2]]);

    expect(deleteConnection(a.id).ok).toBe(true);
    expect(connectionsDb.list().map((x) => [x.name, x.position])).toEqual([['C', 0], ['B', 1]]);
  });

  it('rejects an order that leaves out or repeats a proxy', () => {
    const a = connectionsDb.create({ name: 'A', proxyUrl: SOCKS_A });
    const b = connectionsDb.create({ name: 'B', proxyUrl: HTTP_B });
    expect(reorderConnections([a.id]).ok).toBe(false);
    expect(reorderConnections([a.id, a.id]).ok).toBe(false);
    expect(reorderConnections([b.id, a.id]).ok).toBe(true);
  });

  it('refuses to turn off or delete the last proxy that is on while always using a proxy', () => {
    const a = connectionsDb.create({ name: 'A', proxyUrl: SOCKS_A });
    const b = connectionsDb.create({ name: 'B', proxyUrl: HTTP_B, enabled: false });
    settingsDb.setConnectionMode('always_proxy');

    expect(updateConnection(a.id, { enabled: false })).toMatchObject({ ok: false, status: 400 });
    expect(deleteConnection(a.id)).toMatchObject({ ok: false, status: 400 });
    expect(deleteConnection(b.id).ok).toBe(true);

    settingsDb.setConnectionMode('proxy_when_blocked');
    expect(updateConnection(a.id, { enabled: false }).ok).toBe(true);
  });

  it('limits the list to 10 proxies', () => {
    for (let i = 0; i < 10; i += 1) {
      expect(addConnection({ name: `P${i}`, proxyUrl: HTTP_B }).ok).toBe(true);
    }
    expect(addConnection({ name: 'P11', proxyUrl: HTTP_B })).toMatchObject({ ok: false, status: 400 });
  });

  it('validates names and addresses', () => {
    expect(createConnectionSchema.safeParse({ name: 'Remote', proxyUrl: SOCKS_A }).success).toBe(true);
    expect(createConnectionSchema.safeParse({ name: '', proxyUrl: SOCKS_A }).success).toBe(false);
    expect(createConnectionSchema.safeParse({ name: 'x'.repeat(41), proxyUrl: SOCKS_A }).success).toBe(false);
    expect(createConnectionSchema.safeParse({ name: 'Local', proxyUrl: 'http://127.0.0.1:3128' }).success).toBe(false);
    expect(createConnectionSchema.safeParse({ name: 'A', proxyUrl: SOCKS_A, extra: 1 }).success).toBe(false);
    expect(updateConnectionSchema.safeParse({}).success).toBe(false);
    expect(updateConnectionSchema.safeParse({ enabled: false }).success).toBe(true);
  });
});

describe('v0.7.13 backups with connections', () => {
  it('exports the list in order with the mode, and restores it', () => {
    connectionsDb.create({ name: 'First', proxyUrl: SOCKS_A });
    connectionsDb.create({ name: 'Second', proxyUrl: HTTP_B, enabled: false });
    settingsDb.setConnectionMode('always_proxy');

    const backup = exportBackupJson({ settings: true, secrets: true, apiKeys: false, logs: false });
    expect(backup.settings?.connectionMode).toBe('always_proxy');
    expect(backup.secrets?.connections).toEqual([
      { name: 'First', proxyUrl: SOCKS_A, enabled: true },
      { name: 'Second', proxyUrl: HTTP_B, enabled: false },
    ]);

    db.prepare('DELETE FROM connections').run();
    settingsDb.setConnectionMode('proxy_when_blocked');

    const summary = importBackupJson(backup);
    expect(summary.secretsImported).toBe(2);
    expect(settingsDb.get().connectionMode).toBe('always_proxy');
    expect(connectionsDb.list().map((c) => [c.name, c.proxyUrl, c.enabled])).toEqual([
      ['First', SOCKS_A, true],
      ['Second', HTTP_B, false],
    ]);
  });

  it('restores a backup from before v0.7.13 as Proxy 1, always used', () => {
    const summary = importBackupJson({
      format: 'openfarescraper-backup',
      schemaVersion: 1,
      secrets: { proxyUrl: HTTP_B },
    });
    expect(summary.secretsImported).toBe(1);
    expect(settingsDb.get().connectionMode).toBe('always_proxy');
    expect(connectionsDb.list().map((c) => [c.name, c.proxyUrl])).toEqual([['Proxy 1', HTTP_B]]);
  });

  it('restores an old backup with no proxy as direct only', () => {
    connectionsDb.create({ name: 'Existing', proxyUrl: SOCKS_A });
    settingsDb.setConnectionMode('always_proxy');
    importBackupJson({ format: 'openfarescraper-backup', schemaVersion: 1, secrets: { proxyUrl: null } });
    expect(connectionsDb.count()).toBe(0);
    expect(settingsDb.get().connectionMode).toBe('proxy_when_blocked');
  });

  it('skips invalid proxies and warns when searches would be stopped', () => {
    const summary = importBackupJson({
      format: 'openfarescraper-backup',
      schemaVersion: 1,
      settings: { connectionMode: 'always_proxy' },
      secrets: { connections: [{ name: 'Bad', proxyUrl: 'ftp://10.0.0.1:21', enabled: true }] },
    });
    expect(connectionsDb.count()).toBe(0);
    expect(summary.warnings.some((w) => w.includes('invalid proxy'))).toBe(true);
    expect(summary.warnings.some((w) => w.startsWith('Searches are stopped.'))).toBe(true);
  });
});

describe('v0.7.13 connection role labels', () => {
  const on = { enabled: true, unreadable: false };
  const off = { enabled: false, unreadable: false };
  const unreadable = { enabled: true, unreadable: true };

  it('numbers only proxies that are on, skipping ones that are off or unreadable', () => {
    expect(proxyRoleLabels('always_proxy', [on, off, unreadable, on])).toEqual(['1st', null, null, '2nd']);
    expect(proxyRoleLabels('proxy_when_blocked', [off, on, on])).toEqual([null, 'Backup 1', 'Backup 2']);
  });
});
