import { DOCUMENT, DestroyRef, Injector, inject } from '@angular/core';
import type { ActivatedRouteSnapshot, CanDeactivateFn, GuardResult, MaybeAsync, RouterStateSnapshot } from '@angular/router';

/** Anything that knows whether there are unsaved changes, such as a tracker. */
export interface UnsavedChangesSource {
  hasChanges(): boolean;
  readonly destroyed?: boolean;
}

export interface UnsavedChangesContext<C> {
  readonly component: C;
  readonly route: ActivatedRouteSnapshot;
  readonly nextState: RouterStateSnapshot;
}

/** An error means that the changes cannot be determined. Then it is safer to ask. */
function isDirty(source: UnsavedChangesSource | null | undefined): boolean {
  if (!source || source.destroyed) return false;
  try {
    return source.hasChanges();
  } catch {
    return true;
  }
}

/**
 * Route guard that calls `confirm` only when values really differ. `confirm`
 * runs in an injection context and returns what a CanDeactivateFn returns.
 */
export function createUnsavedChangesGuard<C>(
  select: (component: C) => UnsavedChangesSource | null | undefined,
  confirm: (context: UnsavedChangesContext<C>) => MaybeAsync<GuardResult>,
): CanDeactivateFn<C> {
  return (component, route, _state, nextState) => {
    // The router passes null when the component was never created.
    const source = (component as C | null) ? select(component) : null;
    return isDirty(source) ? confirm({ component, route, nextState }) : true;
  };
}

/**
 * Lets the browser ask before the page is closed or reloaded with unsaved
 * changes. Does nothing on the server. Call it in an injection context or pass
 * an injector. Returns a function that removes the listener.
 */
export function warnBeforeUnload(source: UnsavedChangesSource, options: { readonly injector?: Injector } = {}): () => void {
  const injector = options.injector ?? inject(Injector);
  const view = injector.get(DOCUMENT).defaultView;
  const listener = (event: BeforeUnloadEvent): void => {
    if (isDirty(source)) event.preventDefault();
  };
  view?.addEventListener?.('beforeunload', listener);
  const stop = (): void => view?.removeEventListener?.('beforeunload', listener);
  const off = injector.get(DestroyRef).onDestroy(stop);
  return () => {
    off();
    stop();
  };
}
