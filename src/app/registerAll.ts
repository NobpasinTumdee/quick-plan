// Side-effect imports that register tools, inspectors, panels and plan layers for each feature.
import '../tools/openingSupport';
import '../ui/editor/OpeningInspector';
import '../ui/editor/RoomInspector';
import '../ui/editor/LayersPanel';
import '../ui/editor/OpeningToolOptions';
import '../tools/furniture/support';
import '../ui/editor/LibraryPanel';
import '../ui/editor/ItemInspector';
import '../ui/editor/editorCommands';
import '../tools/annotate/support';
import '../ui/editor/AnnotationInspector';
import '../ui/editor/FilePanel';
import '../tools/views/viewSupport';
import '../views/ViewsPage';
import '../tools/mep/support';
import '../ui/editor/ChecksPanel';
import '../ui/editor/TablesPanel';
import '../tools/stairs/support';
import '../ui/editor/StoreyUnderlay';
import '../ui/editor/CadExport';
import '../views/SheetsPage';
import { setActiveCustomCatalog } from '../catalog';
import { useDoc } from '../state/docStore';

// the document's custom furniture feeds catalog lookups that have no project at hand
useDoc.subscribe((s) => setActiveCustomCatalog(s.doc?.customCatalog ?? []));
