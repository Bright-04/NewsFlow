import type { Category, Draft, Newsroom, Person, Session, Status } from '../src/newsroom.ts';

export type Fault =
  | 'drafts leak'
  | 'anyone can revise'
  | 'any editor can act'
  | 'lapsed subscribers read premium'
  | 'asking for premium ends it';

interface Article extends Draft {
  by: string;
  status: Status;
  at: Date;
}

const MANAGES: Partial<Record<Person, Category[]>> = {
  editor: ['economy', 'finance'],
  otherEditor: ['sport'],
};

/** A newsroom that keeps every rule, except for one planted fault. */
export class MemoryNewsroom implements Newsroom {
  readonly url = 'memory:';
  readonly publicPages = [];
  readonly #fault: Fault | undefined;
  #articles: Article[] = [];
  #subscribers = new Set<string>();

  constructor(fault?: Fault) {
    this.#fault = fault;
  }

  async reset(): Promise<void> {
    this.#articles = [];
    this.#subscribers = new Set(['subscriber']);
    if (this.#fault === 'lapsed subscribers read premium') this.#subscribers.add('lapsed');
  }

  async close(): Promise<void> {}

  articlePath(id: string): string {
    return `/article/${id}`;
  }

  visitor(): Session {
    return this.#session('visitor');
  }

  async logIn(person: Person): Promise<Session | null> {
    return person === 'deactivated' ? null : this.#session(person);
  }

  #session(person: Person | 'visitor'): Session {
    const find = (id: string): Article => this.#articles[Number(id)]!;
    const manages = (article: Article): boolean =>
      this.#fault === 'any editor can act' ||
      (MANAGES[person as Person] ?? []).includes(article.category);
    const isPublic = ({ status, at }: Article): boolean => status === 'approved' && at < new Date();
    const visible = (article: Article): boolean => {
      if (article.by === person) return true;
      if (!isPublic(article)) return this.#fault === 'drafts leak';
      return !article.premium || this.#subscribers.has(person);
    };
    const ids = (keep: (article: Article) => boolean): string[] =>
      this.#articles.flatMap((article, index) =>
        isPublic(article) && keep(article) ? [String(index)] : [],
      );

    return {
      submit: async (draft) => {
        const article: Article = { ...draft, by: person, status: 'waiting', at: new Date(0) };
        return String(this.#articles.push(article) - 1);
      },
      revise: async (id, draft) => {
        const article = find(id);
        const own = article.by === person && article.status === 'needs_changes';
        if (own || this.#fault === 'anyone can revise') {
          Object.assign(article, draft, { status: 'waiting' });
        }
      },
      approve: async (id, at) => {
        const article = find(id);
        if (manages(article) && article.status === 'waiting') {
          Object.assign(article, { status: 'approved', at });
        }
      },
      sendBack: async (id) => {
        const article = find(id);
        if (manages(article) && article.status === 'waiting') article.status = 'needs_changes';
      },
      read: async (id) => (visible(find(id)) ? find(id).text : null),
      listed: async (category) => ids((article) => article.category === category),
      search: async (words) => ids((article) => article.title.includes(words)),
      status: async (id) => (find(id).by === person ? find(id).status : null),
      views: async () => 0,
      requestPremium: async () => {
        if (this.#fault === 'asking for premium ends it') this.#subscribers.delete(person);
      },
      upload: async () => null,
    };
  }
}
