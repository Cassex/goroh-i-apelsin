export type AlbumId = 'goroh' | 'apelsin' | 'both';

export type FactCategoryId =
  | 'ginger'
  | 'tufts'
  | 'affection'
  | 'sleep'
  | 'body-language'
  | 'superpowers'
  | 'quirks'
  | 'myths';

export type FactTopicSelection = 'random' | FactCategoryId | 'favorites';

export type FactAccent =
  | 'peach'
  | 'sky'
  | 'pink'
  | 'lavender'
  | 'mint'
  | 'periwinkle'
  | 'butter'
  | 'coral'
  | 'special';

export interface FactCategoryMeta {
  readonly id: FactCategoryId;
  readonly label: string;
  readonly shortLabel: string;
  readonly accent: Exclude<FactAccent, 'special'>;
}

export interface CatFact {
  readonly id: string;
  readonly category: FactCategoryId;
  readonly title: string;
  readonly text: string;
}

export interface PetFact {
  readonly id: string;
  readonly petScope: AlbumId;
  readonly title: string;
  readonly text: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type DisplayFact =
  | { readonly kind: 'general'; readonly fact: CatFact }
  | { readonly kind: 'pet'; readonly fact: PetFact };

export interface Album {
  readonly id: AlbumId;
  readonly name: string;
  readonly badge: string;
  readonly subtitle: string;
  readonly themeClass: `theme-${AlbumId}`;
}

export interface PhotoItem {
  readonly id: string;
  readonly slug: string;
  readonly album: AlbumId;
  readonly storagePath: string;
  readonly src: string;
  readonly pet: string;
  readonly title: string;
  readonly caption: string;
  readonly factIndex: number;
  readonly sortOrder: number;
  readonly createdAt: string;
}
