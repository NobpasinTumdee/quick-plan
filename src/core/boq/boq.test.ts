import { describe, expect, it } from 'vitest';
import { boqFormulas, boqTable, electricalSchedule, furnitureSchedule, openingSchedule, roomQuantities, roomSchedule } from './index';
import { createFromTemplate } from '../templates';
import { createProject } from '../model/factory';
import { rect, room, wallProps } from '../templates/builder';
import { LevelCtx } from '../lint/context';
import { toCsv, csvBytes, BOM } from '../io/csv';

describe('BOQ formulas', () => {
  it('tiles, wallpaper, curtains', () => {
    expect(boqFormulas.tiles(10, 600, 600, 0.1)).toBe(31);
    expect(boqFormulas.tiles(10, 600, 600, 0.15)).toBe(32);
    expect(boqFormulas.wallpaperRolls(20, { wallpaperRollW: 530, wallpaperRollL: 10000, wallpaperEfficiency: 0.85 })).toBe(5);
    expect(boqFormulas.curtainFabric(1800, 150, 2.2)).toBe(4620);
  });

  it('room quantities: area, paint net of openings, skirting minus doors', () => {
    const p = createProject('x');
    const L = p.levels[0];
    const r = room(L, rect(0, 0, 3000, 4000), wallProps(p, 'brick-half'), 'R', 'bedroom')!;
    const q = roomQuantities(p, new LevelCtx(p, L), r);
    expect(q.areaM2).toBeCloseTo(12, 1);
    expect(q.faces.length).toBe(4);
    expect(q.paintM2).toBeCloseTo((14000 * r.ceiling.height) / 1e6, 1);
    expect(q.skirting).toBeCloseTo(14000, -1);
  });

  it('schedules build for the master suite', () => {
    const p = createFromTemplate('master-suite', 'm', 'th');
    expect(roomSchedule(p, 'th').rows.length).toBe(3);
    const op = openingSchedule(p, 'en');
    expect(op.rows.reduce((s, r) => s + Number(r[4]), 0)).toBe(p.levels[0].openings.length);
    expect(furnitureSchedule(p, 'en').rows.length).toBe(p.levels[0].items.length);
    const el = electricalSchedule(p, 'en', (k) => k);
    expect(el.rows.at(-1)![2]).toBe(p.levels[0].mep.length);
    const boq = boqTable(p, 'th');
    expect(boq.rows.some((r) => String(r[1]).startsWith('ผ้าม่าน'))).toBe(true);
    expect(boq.rows.some((r) => String(r[1]).startsWith('ราวแขวนผ้า'))).toBe(true);
  });
});

describe('CSV', () => {
  it('starts with a UTF-8 BOM and keeps Thai text', () => {
    const csv = toCsv(['ห้อง', 'พื้นที่'], [['ห้องนอนใหญ่', 18], ['a,"b"', 1]]);
    expect(csv.startsWith(BOM)).toBe(true);
    const bytes = csvBytes(csv);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toContain('ห้องนอนใหญ่,18');
    expect(csv).toContain('"a,""b"""');
    expect(csv.split('\r\n').length).toBe(4);
  });
});
