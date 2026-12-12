export type AlbumId = 'goroh' | 'apelsin' | 'both';

export type FactCategoryId = 'ginger' | 'tufts' | 'affection';

export type FactTopicFilter = 'all' | FactCategoryId;

export type FactAccent = 'peach' | 'sky' | 'pink';

export interface FactCategoryMeta {
  readonly id: FactCategoryId;
  readonly label: string;
  readonly shortLabel: string;
  readonly accent: FactAccent;
}

export interface CatFact {
  readonly id: string;
  readonly category: FactCategoryId;
  readonly title: string;
  readonly text: string;
}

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
