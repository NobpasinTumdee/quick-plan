import type { Vec2 } from '../core/model/types';
import type { WallProps } from '../core/geometry/wallGraph';
import { apply } from '../state/docStore';
import { activeLevel } from '../state/commands';
import { addRectRoom } from '../core/model/roomBuilder';
import { t } from '../i18n';

/** Create 4 walls around a clear rectangle (reusing existing walls whose faces lie on its sides) + a Room. */
export function createRoomFromRect(a: Vec2, b: Vec2, props: WallProps, name?: string): void {
  apply('room', (d) => {
    const lvl = activeLevel(d);
    const n = lvl.rooms.length + 1;
    addRectRoom(lvl, Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y), props, name ?? `${t('room.defaultName')} ${n}`, 'bedroom', d.settings.splitOnCross);
  });
}
