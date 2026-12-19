import type { Item, Vec2 } from '../../core/model/types';
import type { PointerInfo, Tool } from '../types';
import { ctx } from '../ctx';
import { useUi } from '../../state/uiStore';
import { apply } from '../../state/docStore';
import { activeLevel } from '../../state/commands';
import { getCatalogDef } from '../../catalog';
import { computePlacement, createItem, nextItemTag } from '../../core/model/itemFactory';
import { itemFootprint } from '../../core/scene/solids';
import { itemWallDistances } from '../../core/geometry/items';
import { OvPoly, TempDim } from '../../render/overlay';
import { formatLength } from '../../core/units/format';
import { switchTool } from '../ToolManager';
import { t } from '../../i18n';

/** Places the catalog item chosen in the library (toolOptions.catalogId). R rotates 90°, Ctrl disables wall snap. */
export class FurnitureTool implements Tool {
  id = 'furniture' as const;
  cursor = 'crosshair';
  ghost: Item | null = null;
  rotation = 0;
  snapped = false;

  activate() {
    this.ghost = null;
    this.rotation = 0;
    if (!useUi.getState().toolOptions.catalogId) useUi.getState().set({ leftTab: 'library' });
  }
  deactivate() {
    this.ghost = null;
  }

  private def() {
    const id = useUi.getState().toolOptions.catalogId;
    return id ? getCatalogDef(id, ctx.doc()) : undefined;
  }

  update(p: Vec2, noSnap: boolean) {
    const def = this.def();
    if (!def) {
      this.ghost = null;
      return;
    }
    if (!this.ghost || this.ghost.catalogId !== def.id) this.ghost = createItem(def, p, this.rotation);
    this.ghost.rotation = this.rotation;
    const pl = computePlacement(ctx.level(), this.ghost, def, p, 300, noSnap);
    this.ghost = { ...this.ghost, x: pl.x, y: pl.y, z: pl.z, rotation: pl.rotation, hostId: pl.hostId };
    this.snapped = pl.snapped;
    ctx.tick();
  }

  move(e: PointerInfo) {
    this.update(e.p, e.ctrl);
    useUi.getState().set({ cursor: e.p });
  }

  down(e: PointerInfo) {
    if (e.button !== 0) return;
    this.update(e.p, e.ctrl);
    const def = this.def();
    if (!def || !this.ghost) return;
    const g = this.ghost;
    let newId = '';
    apply(`add ${def.id}`, (d) => {
      const it = { ...g, params: { ...g.params } };
      if (def.tagPrefix) it.tag = nextItemTag(d.levels, def.tagPrefix);
      activeLevel(d).items.push(it);
      newId = it.id;
    });
    this.ghost = null;
    useUi.getState().select([newId]);
    if (!e.shift) {
      switchTool('select');
    }
  }

  key(e: KeyboardEvent) {
    if (e.shiftKey && (e.key === 'r' || e.key === 'R')) {
      this.rotation = (this.rotation + 90) % 360;
      const c = useUi.getState().cursor;
      if (c) this.update(c, false);
      return true;
    }
    if (e.key === 'Escape') {
      switchTool('select');
      return true;
    }
    return false;
  }

  overlay() {
    const g = this.ghost;
    if (!g) {
      const c = useUi.getState().cursor;
      if (!c || this.def()) return null;
      return null;
    }
    const fp = itemFootprint(g);
    const unit = ctx.doc().settings.displayUnit;
    const dists = useUi.getState().altDown || this.snapped ? itemWallDistances(ctx.level(), g).filter((h) => h.dist < 3000) : [];
    return (
      <g pointerEvents="none">
        <OvPoly pts={fp} color="var(--accent)" w={1.5} fill="var(--accent)" fillOpacity={0.12} dash={this.snapped ? undefined : '4 3'} />
        {dists.map((h, i) => (
          <TempDim key={i} a={h.from} b={h.to} offsetPx={0} text={formatLength(h.dist, unit, undefined, true)} />
        ))}
      </g>
    );
  }

  hint() {
    return t('furniture.hint');
  }
}
