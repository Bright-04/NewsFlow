import type { Connection } from 'mysql2/promise';
import { parse, type HTMLElement } from 'node-html-parser';
import {
  SetupError,
  type Category,
  type Draft,
  type Newsroom,
  type Person,
  type Session,
  type Status,
} from '../newsroom.ts';
import { assertRunning, type State } from './state.ts';
import { CATEGORY_IDS, connect, PASSWORD, resetWorld } from './world.ts';

const DESK_TABS: Record<string, Status> = {
  waiting: 'waiting',
  'need-changes': 'needs_changes',
  archived: 'approved', // v1's name for an article with a publish date still ahead.
  published: 'approved',
};

const squeeze = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** v1 stores HTML, and its editor escapes what a writer types. */
const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const unique = (ids: string[]): string[] => [...new Set(ids)];

export class V1Newsroom implements Newsroom {
  readonly url: string;
  readonly publicPages = ['/homepage', '/homepage/cate?id=2', '/login', '/register'];
  readonly #utcOffset: number;
  readonly #db: Connection;

  private constructor(state: State, db: Connection) {
    this.url = state.url;
    this.#utcOffset = state.utcOffset;
    this.#db = db;
  }

  static async open(): Promise<V1Newsroom> {
    const state = await assertRunning();
    return new V1Newsroom(state, await connect(state.db));
  }

  async close(): Promise<void> {
    await this.#db.end();
  }

  async reset(): Promise<void> {
    try {
      await resetWorld(this.#db);
    } catch (cause) {
      throw new SetupError('v1 could not be reset', { cause });
    }
  }

  articlePath(id: string): string {
    return `/article/${id}`;
  }

  visitor(): Session {
    return new V1Session(this.url, this.#utcOffset, '');
  }

  async logIn(person: Person): Promise<Session | null> {
    const response = await request(this.url, '/login', {
      method: 'POST',
      body: new URLSearchParams({ email: person, password: PASSWORD }),
    });
    if (response.status === 400) return null;
    const target = response.headers.get('location');
    if (response.status !== 302 || target === '/500') {
      throw new SetupError(`Login of ${person} answered ${response.status} ${target ?? ''}`);
    }
    if (target === '/login') return null;
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    if (!cookie) throw new SetupError(`Login of ${person} gave no session`);
    return new V1Session(this.url, this.#utcOffset, cookie);
  }
}

async function request(url: string, path: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url + path, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      ...init,
    });
  } catch (cause) {
    throw new SetupError(`v1 did not answer ${path}`, { cause });
  }
}

class V1Session implements Session {
  readonly #url: string;
  readonly #utcOffset: number;
  readonly #cookie: string;

  constructor(url: string, utcOffset: number, cookie: string) {
    this.#url = url;
    this.#utcOffset = utcOffset;
    this.#cookie = cookie;
  }

  async submit(draft: Draft): Promise<string> {
    const response = await this.#post('/writer/new', this.#form(draft));
    if (response.headers.get('location') !== '/writer') {
      throw new SetupError(`Submitting an article answered ${response.status}`);
    }
    for await (const row of this.#desk('waiting')) {
      if (row.title === squeeze(draft.title)) return row.id;
    }
    throw new SetupError(`"${draft.title}" is not on the writer's desk`);
  }

  async revise(id: string, draft: Draft): Promise<void> {
    await this.#post(`/writer/edit?id=${id}`, this.#form(draft));
  }

  async approve(id: string, at: Date): Promise<void> {
    await this.#post(
      `/editor/approve?id=${id}`,
      new URLSearchParams({ comment: 'Approved.', publish_date: this.#localTime(at) }),
    );
  }

  async sendBack(id: string, note: string): Promise<void> {
    await this.#post('/editor/reject', new URLSearchParams({ articleId: id, reason: note }));
  }

  async read(id: string): Promise<string | null> {
    const response = await this.#get(`/article/${id}`);
    if (response.status !== 200) return null;
    // Only the article itself: the page also lists related articles.
    const article = parse(await response.text()).querySelector('.article-card');
    if (!article) throw new SetupError(`Article ${id} opened without an article on the page`);
    return squeeze(article.text);
  }

  async listed(category: Category): Promise<string[]> {
    const ids: string[] = [];
    for (let page = 1; ; page++) {
      const found = await this.#articleLinks(
        `/homepage/cate?id=${CATEGORY_IDS[category]}&page=${page}`,
      );
      if (found.length === 0) return unique(ids);
      ids.push(...found);
    }
  }

  async search(words: string): Promise<string[]> {
    return this.#articleLinks(`/homepage/search?q=${encodeURIComponent(words)}`);
  }

  async status(id: string): Promise<Status | null> {
    for (const [tab, status] of Object.entries(DESK_TABS)) {
      for await (const row of this.#desk(tab)) if (row.id === id) return status;
    }
    return null;
  }

  async views(id: string): Promise<number> {
    const views = /(\d+) views/.exec((await this.read(id)) ?? '')?.[1];
    if (views === undefined) throw new SetupError(`Article ${id} shows no view count`);
    return Number(views);
  }

  async requestPremium(): Promise<void> {
    await this.#get('/profile/upgrade');
  }

  async upload(name: string, type: string, body: string): Promise<string | null> {
    const form = new FormData();
    form.append('image', new Blob([body], { type }), name);
    const response = await this.#post('/api/images/upload', form);
    if (response.status !== 200) return null;
    return ((await response.json()) as { location: string }).location;
  }

  async *#desk(tab: string): AsyncGenerator<{ id: string; title: string }> {
    for (let page = 1; ; page++) {
      const html = await this.#page(`/writer?tab=${tab}&page=${page}`);
      const links = html.querySelectorAll('tbody a[href^="/writer/edit?id="]');
      if (links.length === 0) return;
      for (const link of links) {
        const id = link.getAttribute('href')!.split('id=')[1]!;
        yield { id, title: squeeze(link.text) };
      }
    }
  }

  async #articleLinks(path: string): Promise<string[]> {
    const main = (await this.#page(path)).querySelector('#main-content');
    const links = main?.querySelectorAll('a[href^="/article/"]') ?? [];
    return unique(links.map((link) => link.getAttribute('href')!.split('/')[2]!));
  }

  async #page(path: string): Promise<HTMLElement> {
    const response = await this.#get(path);
    if (response.status !== 200) throw new SetupError(`${path} answered ${response.status}`);
    return parse(await response.text());
  }

  #get(path: string): Promise<Response> {
    return request(this.#url, path, { headers: { cookie: this.#cookie } });
  }

  #post(path: string, body: FormData | URLSearchParams): Promise<Response> {
    return request(this.#url, path, { method: 'POST', body, headers: { cookie: this.#cookie } });
  }

  #form(draft: Draft): FormData {
    const form = new FormData();
    form.append('title', draft.title);
    form.append('summary', draft.summary);
    form.append('content', draft.markup ?? `<p>${escapeHtml(draft.text)}</p>`);
    form.append('category', String(CATEGORY_IDS[draft.category]));
    form.append('tags', draft.tags.join(','));
    if (draft.premium) form.append('premium', 'on');
    return form;
  }

  /** v1 reads times in its own time zone, as dd-MM-yyyy HH:mm. */
  #localTime(at: Date): string {
    const local = new Date(at.getTime() + this.#utcOffset * 3_600_000).toISOString();
    const [date, time] = local.split('T') as [string, string];
    return `${date.split('-').reverse().join('-')} ${time.slice(0, 5)}`;
  }
}
