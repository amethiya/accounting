import type { DashboardTileKey } from '@books/shared';
import type { DashboardCaller, VisibleTiles } from './dashboard.types.js';
import { type PermissionKey } from '../../db/seeds/permission-matrix.js';
export declare const TILE_ACCESS: Record<DashboardTileKey, PermissionKey[]>;
/** Fail-closed: a tile with no row, or any missing key, is not visible. */
export declare function canSeeTile(caller: DashboardCaller, tile: DashboardTileKey): boolean;
export declare function visibleTiles(caller: DashboardCaller): VisibleTiles;
