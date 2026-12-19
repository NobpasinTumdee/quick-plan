import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { repo } from './persistence';
import { createFromTemplate } from '../core/templates';
import { packQplan, unpackProjectFile } from '../core/io/qplan';

describe('IndexedDB repository', () => {
  it('survives a "reload": what is saved is what is read back', async () => {
    const p = createFromTemplate('bedroom', 'ห้องนอน');
    await repo.save(p);
    expect(await repo.get(p.id)).toEqual(p);
    expect((await repo.list()).map((m) => m.id)).toContain(p.id);
  });

  it('export → delete project → import restores every value', async () => {
    const p = createFromTemplate('master-suite', 'Master');
    p.levels[0].items[0].params.size = '6ft';
    await repo.save(p);
    await repo.putAsset(p.id, 'ast_x', 'image/png', new Blob([new Uint8Array([1, 2, 3])]));
    p.assets.push({ id: 'ast_x', name: 'x.png', mime: 'image/png' });
    await repo.save(p);
    const stored = (await repo.get(p.id))!;
    const assets = await Promise.all((await repo.assetsOf(p.id)).map(async (a) => ({ id: a.id, mime: a.mime, bytes: new Uint8Array(await a.blob.arrayBuffer()) })));
    const file = packQplan(stored, assets);
    await repo.addSnapshot(stored, 'v1', false);
    await repo.remove(p.id);
    expect(await repo.get(p.id)).toBeUndefined();
    expect(await repo.snapshots(p.id)).toEqual([]);
    expect(await repo.assetsOf(p.id)).toEqual([]);
    const back = unpackProjectFile(file);
    await repo.save(back.project);
    for (const a of back.assets) await repo.putAsset(back.project.id, a.id, a.mime, new Blob([a.bytes as BlobPart]));
    expect(await repo.get(p.id)).toEqual(stored);
    const restored = await repo.assetsOf(p.id);
    expect(new Uint8Array(await restored[0].blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('keeps only the latest 20 automatic snapshots; duplicate and rename work', async () => {
    const p = createFromTemplate('blank', 'snap');
    await repo.save(p);
    for (let i = 0; i < 23; i++) await repo.addSnapshot({ ...p, updatedAt: String(i) }, `a${i}`, true);
    await repo.addSnapshot(p, 'manual', false);
    const s = await repo.snapshots(p.id);
    expect(s.filter((x) => x.auto)).toHaveLength(20);
    expect(s.some((x) => x.label === 'manual')).toBe(true);
    const id = await repo.duplicate(p.id, 'copy');
    expect((await repo.get(id!))!.name).toBe('copy');
    await repo.rename(p.id, 'renamed');
    expect((await repo.meta(p.id))!.name).toBe('renamed');
  });
});
