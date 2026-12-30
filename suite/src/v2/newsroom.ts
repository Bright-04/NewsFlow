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
import { V2_URL } from '../target.ts';

const squeeze = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** v2 reads Markdown. A writer who wants a character as it is puts a backslash before it. */
const escapeMarkdown = (text: string): string =>
  text.replace(/[!-/:-@[-`{-~]/g, (character) => `\\${character}`);

async function request(path: string, cookie: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(V2_URL + path, {
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      ...init,
      headers: { cookie, origin: V2_URL },
    });
  } catch (cause) {
    throw new SetupError(`v2 did not answer ${path}`, { cause });
  }
}

/** Comes in as someone. With the cookie of a session, into the same workspace. */
async function come(person: string, cookie = ''): Promise<string | null> {
  const body = new URLSearchParams({ person });
  const response = await request('/enter', cookie, { method: 'POST', body });
  if (response.status === 403) return null;
  const session = response.headers.get('set-cookie')?.split(';')[0];
  if (response.status !== 303 || !session) {
    throw new SetupError(`Coming in as ${person} answered ${response.status}`);
  }
  return session;
}

/** Each one is a workspace of its own, so tests can run at the same time. */
export class V2Newsroom implements Newsroom {
  readonly url = V2_URL;
  readonly publicPages = ['/', '/category/economy', '/search?q=newspaper', '/enter', '/results'];
  #visitor = '';

  async reset(): Promise<void> {
    this.#visitor = (await come('visitor'))!;
  }

  async close(): Promise<void> {}

  articlePath(id: string): string {
    return `/articles/${id}`;
  }

  /** Someone who is not signed in, looking at this workspace's newspaper. */
  visitor(): V2Session {
    return new V2Session(this.#visitor);
  }

  async logIn(person: Person): Promise<V2Session | null> {
    const cookie = await come(person, this.#visitor);
    return cookie ? new V2Session(cookie) : null;
  }
}

export class V2Session implements Session {
  readonly cookie: string;

  constructor(cookie: string) {
    this.cookie = cookie;
  }

  async submit(draft: Draft): Promise<string> {
    const response = await this.post('/desk/writing', this.#form(draft));
    const id = /^\/desk\/writing\/(\d+)\?did=submitted$/.exec(
      response.headers.get('location') ?? '',
    )?.[1];
    if (!id) throw new SetupError(`Submitting an article answered ${response.status}`);
    return id;
  }

  async revise(id: string, draft: Draft): Promise<void> {
    await this.post(`/desk/writing/${id}`, this.#form(draft));
  }

  async approve(id: string, at: Date): Promise<void> {
    await this.#decide(id, { decision: 'approve', at: at.toISOString().slice(0, 16) });
  }

  async sendBack(id: string, note: string): Promise<void> {
    await this.#decide(id, { decision: 'sendBack', note });
  }

  async read(id: string): Promise<string | null> {
    const response = await this.get(`/articles/${id}`);
    if (response.status === 404) return null;
    const article = (await this.#parse(response)).querySelector('main [data-article]');
    if (!article) throw new SetupError(`Article ${id} opened without an article on the page`);
    return squeeze(article.text);
  }

  async listed(category: Category): Promise<string[]> {
    return this.#articleLinks(`/category/${category}`);
  }

  async search(words: string): Promise<string[]> {
    return this.#articleLinks(`/search?q=${encodeURIComponent(words)}`);
  }

  async status(id: string): Promise<Status | null> {
    const row = (await this.page('/desk')).querySelector(`main li[data-article="${id}"]`);
    return (row?.getAttribute('data-status') as Status | undefined) ?? null;
  }

  async views(id: string): Promise<number> {
    const shown = (await this.page(`/articles/${id}`)).querySelector('[data-views]');
    if (!shown) throw new SetupError(`Article ${id} shows no view count`);
    return Number(shown.getAttribute('data-views'));
  }

  async requestPremium(): Promise<void> {
    await this.post('/desk/premium', new URLSearchParams());
  }

  /** v2 has nowhere to upload to. The address v1 used is tried all the same. */
  async upload(name: string, type: string, body: string): Promise<string | null> {
    const form = new FormData();
    form.append('image', new Blob([body], { type }), name);
    const response = await this.post('/api/images/upload', form);
    if (response.status === 404) return null;
    throw new SetupError(`v2 answered an upload with ${response.status}`);
  }

  async page(path: string): Promise<HTMLElement> {
    return this.#parse(await this.get(path));
  }

  get(path: string): Promise<Response> {
    return request(path, this.cookie);
  }

  post(path: string, body: FormData | URLSearchParams): Promise<Response> {
    return request(path, this.cookie, { method: 'POST', body });
  }

  async #parse(response: Response): Promise<HTMLElement> {
    if (response.status !== 200) {
      throw new SetupError(`${new URL(response.url).pathname} answered ${response.status}`);
    }
    return parse(await response.text());
  }

  async #decide(id: string, fields: Record<string, string>): Promise<void> {
    await this.post(`/desk/editing/${id}`, new URLSearchParams(fields));
  }

  async #articleLinks(path: string): Promise<string[]> {
    const links = (await this.page(path)).querySelectorAll('main a[href^="/articles/"]');
    return [...new Set(links.map((link) => link.getAttribute('href')!.split('/')[2]!))];
  }

  #form(draft: Draft): URLSearchParams {
    return new URLSearchParams({
      title: draft.title,
      summary: draft.summary,
      text: draft.markup ?? escapeMarkdown(draft.text),
      category: draft.category,
      tags: draft.tags.join(','),
      ...(draft.premium && { premium: 'yes' }),
      then: 'submit',
    });
  }
}
