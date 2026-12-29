import { type StarredItem, type StarredItemsSrv as StarredItemsSrvType } from '@grafana/runtime';
import { collectionsAPIv1alpha1 } from 'app/api/clients/collections/v1alpha1';
import { CORE_KINDS } from 'app/core/kinds/coreKinds';
import { getGrafanaSearcher } from 'app/features/search/service/searcher';
import { dispatch } from 'app/store/store';

import { setStarred } from './api';
import {
  getStarredItemsStorage,
  LINKS_KEY,
  loadStarredItemsState,
  setStarredItemsState,
  type StarredLink,
} from './starredItemsState';
import { canUseStars, findStarredNames, userStarsFieldSelector } from './utils';

export {
  _resetStarredItemsState,
  loadStarredItemsState,
  recordStarredAt,
  starredItemsState$,
  type StarredItemsState,
  type StarredLink,
} from './starredItemsState';

/** What analytics names as the origin of a star a plugin makes through this service */
const SERVICE_ORIGIN = 'StarredItemsSrv';

/**
 * Star or unstar a link. The Starred section reads the links from the state.
 */
const setStarredLink = async (item: StarredItem, isStarred: boolean) => {
  const state = await loadStarredItemsState();
  const links = state.links.filter((link) => link.id !== item.id);

  if (isStarred) {
    links.push({ id: item.id, title: item.title, url: item.url, starredAt: Date.now() });
  }

  await getStarredItemsStorage().setItem(LINKS_KEY, JSON.stringify(links));
  setStarredItemsState({ ...state, links });
};

/**
 * Update title and url of starred links keeping their order. The nav is synced from the state.
 */
const updateStarredLinks = async (items: StarredItem[]) => {
  const state = await loadStarredItemsState();
  const updates = new Map(items.filter((item) => item.kind === 'link').map((item) => [item.id, item]));
  let isChanged = false;

  const links = state.links.map((link) => {
    const item = updates.get(link.id);

    if (!item || (item.title === link.title && item.url === link.url)) {
      return link;
    }

    isChanged = true;
    return { ...link, title: item.title, url: item.url };
  });

  if (!isChanged) {
    return;
  }

  await getStarredItemsStorage().setItem(LINKS_KEY, JSON.stringify(links));
  setStarredItemsState({ ...state, links });
};

/**
 * Star or unstar a dashboard. The star mutation records the starred time and refreshes every starred view.
 */
const setStarredDashboard = async (item: StarredItem, isStarred: boolean) => {
  const { group, kind } = CORE_KINDS.dashboard;
  await dispatch(setStarred({ group, kind, name: item.id }, isStarred, SERVICE_ORIGIN));
};

const getStarredDashboardUids = async (): Promise<string[]> => {
  if (!canUseStars()) {
    return [];
  }

  const stars = await dispatch(
    collectionsAPIv1alpha1.endpoints.listStars.initiate(
      { fieldSelector: userStarsFieldSelector() },
      { subscribe: false, forceRefetch: true }
    )
  ).unwrap();
  return findStarredNames(stars, CORE_KINDS.dashboard.group, CORE_KINDS.dashboard.kind);
};

const collator = new Intl.Collator();

/**
 * Compare starred items by addition time, items without a known time go first alphabetically
 */
export const compareByStarredAt = (
  a: { starredAt?: number; title: string },
  b: { starredAt?: number; title: string }
) => (a.starredAt ?? 0) - (b.starredAt ?? 0) || collator.compare(a.title, b.title);

/**
 * Starred items service exposed to plugins
 */
export class StarredItemsSrv implements StarredItemsSrvType {
  async getStarredItems(): Promise<StarredItem[]> {
    const [state, dashboardUids] = await Promise.all([loadStarredItemsState(), getStarredDashboardUids()]);

    const titles = new Map<string, string>();
    if (dashboardUids.length) {
      const response = await getGrafanaSearcher().search({ name: dashboardUids, kind: ['dashboard'] });
      for (let i = 0; i < response.view.length; i++) {
        const row = response.view.get(i);
        titles.set(row.uid, row.name);
      }
    }

    return [
      ...dashboardUids.map((uid) => ({
        kind: 'dashboard' as const,
        id: uid,
        title: titles.get(uid) ?? uid,
        url: `/d/${uid}`,
        starredAt: state.starredAt[uid],
      })),
      ...state.links.map((link: StarredLink) => ({ kind: 'link' as const, ...link })),
    ]
      .sort(compareByStarredAt)
      .map(({ kind, id, title, url }) => ({ kind, id, title, url }));
  }

  async setStarred(item: StarredItem, isStarred: boolean): Promise<void> {
    if (item.kind === 'dashboard') {
      return setStarredDashboard(item, isStarred);
    }
    return setStarredLink(item, isStarred);
  }

  async updateStarredItems(items: StarredItem[]): Promise<void> {
    return updateStarredLinks(items);
  }
}
