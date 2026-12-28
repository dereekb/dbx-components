/**
 * Areas of `dbx_search`: a catalog, or a group of catalogs with the same start.
 */
import { type CatalogName } from './catalog-entry.js';

/**
 * Whether an area covers a catalog. `css` covers `css-token` and `css-utility`,
 * and `model` covers `model` itself and every `model-…` catalog.
 *
 * @param area - The area, in the form of {@link normalizeCatalogArea}.
 * @param name - The name of the catalog.
 * @returns `true` when the area is the catalog or the start of its name.
 */
export function isCatalogInArea(area: string, name: CatalogName): boolean {
  return name === area || name.startsWith(`${area}-`);
}

/**
 * Accepts an area as the tool clusters write it, e.g. `semantic_type`.
 *
 * @param area - The area as given.
 * @returns The area as the catalogs write it.
 */
export function normalizeCatalogArea(area: string): string {
  return area.trim().toLowerCase().replaceAll('_', '-');
}

/**
 * Lists the areas worth naming: each catalog, and each group of two or more.
 *
 * @param names - The names of the catalogs.
 * @returns The areas, sorted.
 */
export function listCatalogAreas(names: readonly CatalogName[]): readonly string[] {
  const groups = names.map((name) => name.split('-', 1)[0]).filter((group) => names.filter((name) => isCatalogInArea(group, name)).length > 1);
  return Array.from(new Set<string>([...names, ...groups])).sort((a, b) => a.localeCompare(b));
}
