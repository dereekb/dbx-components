import { computed, Injectable, type Signal, signal } from '@angular/core';
import { type Maybe } from '@dereekb/util';
import { type DbxListSectionId, type DbxListSectionInfo } from './list.section';

/**
 * Tracks which sections of a `dbx-list-section-view` are expanded.
 *
 * Supports a single open section (`multi: false`) or any number of open sections (`multi: true`, the default).
 */
@Injectable()
export class DbxListSectionExpansionState {
  private readonly _multi = signal<boolean>(true);
  private readonly _expandedIds = signal<ReadonlySet<DbxListSectionId>>(new Set());

  /**
   * Ids of every section that has been registered. A section's initial `expanded` value is only read the first time its id is seen.
   */
  private readonly _knownIds = new Set<DbxListSectionId>();

  readonly multiSignal: Signal<boolean> = this._multi.asReadonly();
  readonly expandedIdsSignal: Signal<ReadonlySet<DbxListSectionId>> = this._expandedIds.asReadonly();

  /**
   * Sets whether more than one section can be open at a time. Switching to single mode keeps only the first open section open.
   *
   * @param multi - Whether more than one section can be open at a time.
   */
  setMulti(multi: Maybe<boolean>): void {
    const nextMulti = multi ?? true;
    this._multi.set(nextMulti);

    if (!nextMulti) {
      const expanded = this._expandedIds();

      if (expanded.size > 1) {
        const first = expanded.values().next().value as DbxListSectionId;
        this._expandedIds.set(new Set([first]));
      }
    }
  }

  /**
   * Registers a section. The first time a section id is seen, the section is expanded when its `expanded` value is true.
   *
   * In single mode a section only starts expanded when no other section is open.
   *
   * @param section - The section to register.
   */
  registerSection(section: Pick<DbxListSectionInfo, 'id' | 'expanded'>): void {
    const { id } = section;

    if (!this._knownIds.has(id)) {
      this._knownIds.add(id);

      if (section.expanded && (this._multi() || this._expandedIds().size === 0)) {
        this.setExpanded(id, true);
      }
    }
  }

  /**
   * Returns a signal of whether the section is expanded.
   *
   * @param id - The section id.
   * @returns Signal that is true while the section is expanded.
   */
  isExpandedSignal(id: Signal<DbxListSectionId>): Signal<boolean> {
    return computed(() => this._expandedIds().has(id()));
  }

  /**
   * Whether the section is currently expanded.
   *
   * @param id - The section id.
   * @returns True when the section is expanded.
   */
  isExpanded(id: DbxListSectionId): boolean {
    return this._expandedIds().has(id);
  }

  /**
   * Expands or collapses a section. In single mode expanding a section collapses every other section.
   *
   * @param id - The section id.
   * @param expanded - Whether the section should be expanded.
   */
  setExpanded(id: DbxListSectionId, expanded: boolean): void {
    const current = this._expandedIds();

    if (current.has(id) !== expanded) {
      let next: Set<DbxListSectionId>;

      if (expanded) {
        next = this._multi() ? new Set(current) : new Set();
        next.add(id);
      } else {
        next = new Set(current);
        next.delete(id);
      }

      this._expandedIds.set(next);
    }
  }

  /**
   * Toggles a section.
   *
   * @param id - The section id.
   */
  toggle(id: DbxListSectionId): void {
    this.setExpanded(id, !this.isExpanded(id));
  }

  /**
   * Collapses every section.
   */
  collapseAll(): void {
    this._expandedIds.set(new Set());
  }
}
