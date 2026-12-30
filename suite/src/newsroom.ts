/** What every version of the newspaper must offer. Rules are written only against this. */

export type Person =
  | 'reader'
  | 'subscriber'
  | 'lapsed'
  | 'writer'
  | 'otherWriter'
  | 'editor'
  | 'otherEditor'
  | 'admin'
  | 'deactivated';

/** Finance is inside economy. `editor` manages economy, `otherEditor` manages sport. */
export type Category = 'economy' | 'finance' | 'sport';

export type Status = 'waiting' | 'needs_changes' | 'approved';

export interface Draft {
  title: string;
  summary: string;
  /** Plain text, as typed into the editor. */
  text: string;
  /** Sent as the article's text exactly as given, the way a request without a browser could. */
  markup?: string;
  category: Category;
  tags: string[];
  premium: boolean;
}

export interface Newsroom {
  readonly url: string;
  readonly publicPages: string[];
  /** Puts the newsroom back to its starting state. */
  reset(): Promise<void>;
  visitor(): Session;
  /** Null when the newsroom refuses the person. */
  logIn(person: Person): Promise<Session | null>;
  articlePath(id: string): string;
  close(): Promise<void>;
}

/** Actions the newsroom refuses resolve normally. Rules look at what changed. */
export interface Session {
  /** Writes an article and hands it to the editors. Returns its id. */
  submit(draft: Draft): Promise<string>;
  /** Changes an article and hands it to the editors again. */
  revise(id: string, draft: Draft): Promise<void>;
  approve(id: string, at: Date): Promise<void>;
  sendBack(id: string, note: string): Promise<void>;
  /** The article as this person sees it, or null when it does not open. */
  read(id: string): Promise<string | null>;
  listed(category: Category): Promise<string[]>;
  search(words: string): Promise<string[]>;
  /** From the writer's own desk. Null when the article is not on it. */
  status(id: string): Promise<Status | null>;
  views(id: string): Promise<number>;
  requestPremium(): Promise<void>;
  /** The address of the stored file, or null when it was refused. */
  upload(name: string, type: string, body: string): Promise<string | null>;
}

/** The test could not be set up, which says nothing about the rule it was about to check. */
export class SetupError extends Error {
  override name = 'SetupError';
}

/** The newspaper broke the rule. Used where no single `expect` can say so. */
export class BrokenRule extends Error {
  override name = 'BrokenRule';
}
