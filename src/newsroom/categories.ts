export const CATEGORIES = [
  { id: 'world', name: 'World' },
  { id: 'politics', name: 'Politics' },
  { id: 'economy', name: 'Economy' },
  { id: 'finance', name: 'Finance', within: 'economy' },
  { id: 'culture', name: 'Culture' },
  { id: 'science', name: 'Science' },
  { id: 'sport', name: 'Sport' },
] as const satisfies { id: string; name: string; within?: string }[];

export type CategoryId = (typeof CATEGORIES)[number]['id'];

const parentOf = (id: CategoryId): CategoryId | undefined => {
  const category = CATEGORIES.find((one) => one.id === id);
  return category && 'within' in category ? category.within : undefined;
};

export const isCategory = (id: string): id is CategoryId => CATEGORIES.some((one) => one.id === id);

export const categoryName = (id: CategoryId): string =>
  CATEGORIES.find((one) => one.id === id)!.name;

/** The category and those inside it. */
export const familyOf = (id: CategoryId): CategoryId[] =>
  CATEGORIES.filter((one) => one.id === id || parentOf(one.id) === id).map((one) => one.id);
