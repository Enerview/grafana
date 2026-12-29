import { BehaviorSubject } from 'rxjs';

import { locationUtil, type NavModelItem } from '@grafana/data';
import { UserStorage } from '@grafana/runtime/internal';
import { isStarredNavItem, NavID, STARRED_ID_PREFIX, type StarredNavItem } from 'app/core/navtree/constants';

/**
 * Starred non-dashboard page (e.g. an app plugin page)
 */
export interface StarredLink {
  id: string;
  title: string;
  url: string;
  starredAt: number;
}

/**
 * Starred items data kept in the user storage
 */
export interface StarredItemsState {
  links: StarredLink[];
  /** Time when dashboards/folders were starred, keyed by uid. Items starred before tracking have no entry. */
  starredAt: Record<string, number>;
}

const STORAGE_SERVICE = 'grafana-starred-items';
export const LINKS_KEY = 'links';
export const STARRED_AT_KEY = 'starred-at';

/**
 * Kind the Starred section's leaves of starred links carry
 */
export const STARRED_LINK_KIND = 'link';

/**
 * Icon of starred links in the Starred section, the same as the icon of dashboards
 */
const STARRED_LINK_ICON = 'apps';

const parse = <T>(value: string | null, fallback: T): T => {
  if (!value) {
    return fallback;
  }
  try {
    return JSON.parse(value) ?? fallback;
  } catch {
    return fallback;
  }
};

let storage: UserStorage | undefined;
export const getStarredItemsStorage = () => {
  if (!storage) {
    storage = new UserStorage(STORAGE_SERVICE);
  }
  return storage;
};

/**
 * Starred items state, undefined until loaded
 */
export const starredItemsState$ = new BehaviorSubject<StarredItemsState | undefined>(undefined);

let loadPromise: Promise<StarredItemsState> | undefined;

/**
 * Resets the starred items state. Used for testing purposes.
 * @internal
 */
export const _resetStarredItemsState = () => {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('_resetStarredItemsState() function can only be called from tests.');
  }
  loadPromise = undefined;
  storage = undefined;
  starredItemsState$.next(undefined);
};

/**
 * Load starred items state once per session
 */
export const loadStarredItemsState = (): Promise<StarredItemsState> => {
  if (!loadPromise) {
    loadPromise = (async () => {
      const [links, starredAt] = await Promise.all([
        getStarredItemsStorage().getItem(LINKS_KEY),
        getStarredItemsStorage().getItem(STARRED_AT_KEY),
      ]);
      const state: StarredItemsState = {
        links: parse<StarredLink[]>(links, []),
        starredAt: parse<Record<string, number>>(starredAt, {}),
      };
      starredItemsState$.next(state);
      return state;
    })().catch((error) => {
      loadPromise = undefined;
      throw error;
    });
  }
  return loadPromise;
};

/**
 * Publish a changed state so the next load and every subscriber read it
 */
export const setStarredItemsState = (state: StarredItemsState) => {
  starredItemsState$.next(state);
  loadPromise = Promise.resolve(state);
};

/**
 * Remember when a dashboard or folder was starred so the nav can order items by addition time.
 * Returns the stored time.
 */
export const recordStarredAt = async (uid: string, isStarred: boolean): Promise<number | undefined> => {
  const state = await loadStarredItemsState().catch(() => undefined);
  if (!state) {
    return undefined;
  }

  const starredAt = { ...state.starredAt };
  if (isStarred) {
    starredAt[uid] = Date.now();
  } else {
    delete starredAt[uid];
  }

  setStarredItemsState({ ...state, starredAt });
  await getStarredItemsStorage().setItem(STARRED_AT_KEY, JSON.stringify(starredAt));

  return starredAt[uid];
};

/**
 * The starred time of a Starred section leaf: of the link, or of the starred object its id names
 */
const getLeafStarredAt = (item: NavModelItem, state: StarredItemsState, linkTimes: Map<string, number>) => {
  if (!isStarredNavItem(item) || !item.id) {
    return undefined;
  }
  if (item.starredKind === STARRED_LINK_KIND) {
    return linkTimes.get(item.id);
  }
  return state.starredAt[item.id.slice(`${STARRED_ID_PREFIX}${item.starredKind}/`.length)];
};

/**
 * Adds the starred links to the Starred section and orders its children by the time they were starred.
 * Items starred before tracking keep their order (by kind, then title) and go first.
 */
export const applyStarredItemsState = (
  navTree: NavModelItem[],
  state: StarredItemsState | undefined
): NavModelItem[] => {
  if (!state) {
    return navTree;
  }

  return navTree.map((item) => {
    if (item.id !== NavID.starred) {
      return item;
    }

    const linkTimes = new Map<string, number>();
    const links = state.links.map((link): StarredNavItem => {
      const id = `${STARRED_ID_PREFIX}${STARRED_LINK_KIND}/${link.id}`;
      linkTimes.set(id, link.starredAt);
      return {
        id,
        text: link.title,
        url: locationUtil.assureBaseUrl(link.url),
        icon: STARRED_LINK_ICON,
        starredKind: STARRED_LINK_KIND,
      };
    });

    /** Array sort is stable, so items with the same time keep their order */
    const children = [...(item.children ?? []), ...links].sort(
      (a, b) => (getLeafStarredAt(a, state, linkTimes) ?? 0) - (getLeafStarredAt(b, state, linkTimes) ?? 0)
    );

    return { ...item, children };
  });
};
