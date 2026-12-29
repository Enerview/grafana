import { type NavModelItem } from '@grafana/data';
import { type StarredNavItem } from 'app/core/navtree/constants';
import { contextSrv } from 'app/core/services/context_srv';
import { getGrafanaSearcher } from 'app/features/search/service/searcher';
import { dispatch } from 'app/store/store';

import { setStarred } from './api';
import { _resetStarredItemsState, recordStarredAt, StarredItemsSrv, starredItemsState$ } from './starredItemsSrv';
import { applyStarredItemsState } from './starredItemsState';

const mockStorage = new Map<string, string>();

jest.mock('@grafana/runtime/internal', () => ({
  ...jest.requireActual('@grafana/runtime/internal'),
  UserStorage: jest.fn().mockImplementation(() => ({
    getItem: jest.fn(async (key: string) => mockStorage.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockStorage.set(key, value);
    }),
  })),
}));

jest.mock('app/store/store', () => ({
  dispatch: jest.fn(),
}));

jest.mock('app/features/search/service/searcher');

jest.mock('./api', () => ({
  setStarred: jest.fn((ref: unknown, starred: boolean, origin: string) => ({
    type: 'setStarred',
    ref,
    starred,
    origin,
  })),
}));

const mockedDispatch = jest.mocked(dispatch);
const mockedGetGrafanaSearcher = jest.mocked(getGrafanaSearcher);

const mockStarredDashboards = (uids: string[], names: Record<string, string> = {}) => {
  const stars = {
    items: [{ spec: { resource: [{ group: 'dashboard.grafana.app', kind: 'Dashboard', names: uids }] } }],
  };
  mockedDispatch.mockImplementation(() => ({ unwrap: () => Promise.resolve(stars) }));

  mockedGetGrafanaSearcher.mockReturnValue({
    search: jest.fn().mockResolvedValue({
      view: {
        length: uids.length,
        get: (index: number) => ({ uid: uids[index], name: names[uids[index]] ?? uids[index] }),
      },
    }),
  } as unknown as ReturnType<typeof getGrafanaSearcher>);
};

describe('StarredItemsSrv', () => {
  let now = 1000;

  beforeEach(() => {
    mockStorage.clear();
    mockedDispatch.mockReset();
    _resetStarredItemsState();
    now = 1000;
    jest.spyOn(Date, 'now').mockImplementation(() => now++);
    contextSrv.isSignedIn = true;
    contextSrv.user.uid = 'user-uid';
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('stars a link and persists it with the starred time', async () => {
    const srv = new StarredItemsSrv();

    await srv.setStarred({ kind: 'link', id: '/a/app/page', title: 'Page', url: '/a/app/page' }, true);

    expect(JSON.parse(mockStorage.get('links')!)).toEqual([
      { id: '/a/app/page', title: 'Page', url: '/a/app/page', starredAt: 1000 },
    ]);
    expect(starredItemsState$.getValue()?.links).toHaveLength(1);
    expect(mockedDispatch).not.toHaveBeenCalled();
  });

  it('unstars a link', async () => {
    const srv = new StarredItemsSrv();

    await srv.setStarred({ kind: 'link', id: '/a/app/page', title: 'Page', url: '/a/app/page' }, true);
    await srv.setStarred({ kind: 'link', id: '/a/app/page', title: 'Page', url: '/a/app/page' }, false);

    expect(JSON.parse(mockStorage.get('links')!)).toEqual([]);
    expect(starredItemsState$.getValue()?.links).toEqual([]);
  });

  it('stars a dashboard through the stars API', async () => {
    const srv = new StarredItemsSrv();

    await srv.setStarred({ kind: 'dashboard', id: 'dash-1', title: 'Dashboard', url: '' }, true);

    expect(setStarred).toHaveBeenCalledWith(
      { group: 'dashboard.grafana.app', kind: 'Dashboard', name: 'dash-1' },
      true,
      'StarredItemsSrv'
    );
    expect(mockedDispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'setStarred' }));
  });

  it('returns starred dashboards and links ordered by the starred time', async () => {
    mockStorage.set('starred-at', JSON.stringify({ 'dash-new': 3000 }));
    mockStorage.set(
      'links',
      JSON.stringify([
        { id: '/a/app/second', title: 'Second link', url: '/a/app/second', starredAt: 4000 },
        { id: '/a/app/first', title: 'First link', url: '/a/app/first', starredAt: 2000 },
      ])
    );
    mockStarredDashboards(['dash-new', 'dash-old'], { 'dash-new': 'New dashboard', 'dash-old': 'Old dashboard' });

    const items = await new StarredItemsSrv().getStarredItems();

    expect(items).toEqual([
      { kind: 'dashboard', id: 'dash-old', title: 'Old dashboard', url: '/d/dash-old' },
      { kind: 'link', id: '/a/app/first', title: 'First link', url: '/a/app/first' },
      { kind: 'dashboard', id: 'dash-new', title: 'New dashboard', url: '/d/dash-new' },
      { kind: 'link', id: '/a/app/second', title: 'Second link', url: '/a/app/second' },
    ]);
  });

  it('removes the starred time when a dashboard is unstarred', async () => {
    await recordStarredAt('dash-1', true);
    await recordStarredAt('dash-1', false);

    expect(JSON.parse(mockStorage.get('starred-at')!)).toEqual({});
  });

  it('updates title and url of starred links keeping the order', async () => {
    mockStorage.set(
      'links',
      JSON.stringify([
        { id: '/a/app/first', title: 'First', url: '/a/app/first', starredAt: 2000 },
        { id: '/a/app/second', title: 'Second', url: '/a/app/second', starredAt: 3000 },
      ])
    );

    await new StarredItemsSrv().updateStarredItems([
      { kind: 'link', id: '/a/app/first', title: 'First renamed', url: '/a/app/first' },
      { kind: 'link', id: '/a/app/not-starred', title: 'Not starred', url: '/a/app/not-starred' },
    ]);

    expect(JSON.parse(mockStorage.get('links')!)).toEqual([
      { id: '/a/app/first', title: 'First renamed', url: '/a/app/first', starredAt: 2000 },
      { id: '/a/app/second', title: 'Second', url: '/a/app/second', starredAt: 3000 },
    ]);
    expect(starredItemsState$.getValue()?.links[0].title).toEqual('First renamed');
  });

  it('does not save links when nothing changed', async () => {
    const links = JSON.stringify([{ id: '/a/app/first', title: 'First', url: '/a/app/first', starredAt: 2000 }]);
    mockStorage.set('links', links);

    await new StarredItemsSrv().updateStarredItems([
      { kind: 'link', id: '/a/app/first', title: 'First', url: '/a/app/first' },
    ]);

    expect(mockStorage.get('links')).toBe(links);
    expect(mockedDispatch).not.toHaveBeenCalled();
  });
});

describe('applyStarredItemsState', () => {
  const leaf = (kind: string, uid: string, text: string): StarredNavItem => ({
    id: `starred/${kind}/${uid}`,
    text,
    url: `/${kind}/${uid}`,
    starredKind: kind,
  });

  const navTree: NavModelItem[] = [
    { id: 'home', text: 'Home', url: '/' },
    {
      id: 'starred',
      text: 'Starred',
      url: '/dashboards?starred',
      children: [
        leaf('dashboard', 'dash-a', 'A dashboard'),
        leaf('dashboard', 'dash-b', 'B dashboard'),
        leaf('folder', 'folder-a', 'A folder'),
      ],
    },
  ];

  it('returns the tree as it is until the state is loaded', () => {
    expect(applyStarredItemsState(navTree, undefined)).toBe(navTree);
  });

  it('adds starred links and orders the Starred section by the starred time', () => {
    const tree = applyStarredItemsState(navTree, {
      links: [{ id: '/a/app/page', title: 'App page', url: '/a/app/page', starredAt: 2000 }],
      starredAt: { 'dash-a': 3000, 'folder-a': 1000 },
    });

    expect(tree[0]).toBe(navTree[0]);
    expect(tree[1].children?.map((child) => child.text)).toEqual([
      'B dashboard',
      'A folder',
      'App page',
      'A dashboard',
    ]);
    expect(tree[1].children?.[2]).toMatchObject({
      id: 'starred/link//a/app/page',
      url: '/a/app/page',
      icon: 'apps',
      starredKind: 'link',
    });
  });
});
