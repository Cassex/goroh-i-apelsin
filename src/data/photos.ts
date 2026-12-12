import type { AlbumId, PhotoItem } from '../types/album';

export const PHOTOS: readonly PhotoItem[] = [
  // ==================== ГОРОХ (11 фото) ====================
  {
    id: 'goroh-01',
    album: 'goroh',
    src: 'images/goroh-01.jpg',
    pet: 'Горох',
    title: 'Максимальное растяжение',
    caption:
      'Горох вытянулся во всю длину, чтобы занять ровно половину кровати и сладко выспаться.',
    factIndex: 16,
  },
  {
    id: 'goroh-02',
    album: 'goroh',
    src: 'images/goroh-02.jpg',
    pet: 'Горох',
    title: 'Важные банные процедуры',
    caption:
      'Умываем лапку с максимально серьёзным видом — а какие аккуратные кисточки на ушках!',
    factIndex: 6,
  },
  {
    id: 'goroh-03',
    album: 'goroh',
    src: 'images/goroh-03.jpg',
    pet: 'Горох',
    title: 'Кошачья йога на диване',
    caption:
      'Мастер-класс по гибкости и демонстрация розовых подушечек на самой верхушке дивана.',
    factIndex: 7,
  },
  {
    id: 'goroh-04',
    album: 'goroh',
    src: 'images/goroh-04.jpg',
    pet: 'Горох',
    title: 'Ночной страж с фонариками',
    caption:
      'Ровная осанка, лапки вместе, глазки включены на дальний свет — дом под надёжной охраной.',
    factIndex: 8,
  },
  {
    id: 'goroh-05',
    album: 'goroh',
    src: 'images/goroh-05.jpg',
    pet: 'Горох',
    title: 'Глазки-пуговки и лапки-растопырки',
    caption:
      'Огромные круглые глаза и расправленные лапки: кажется, кто-то настроился на игру.',
    factIndex: 9,
  },
  {
    id: 'goroh-06',
    album: 'goroh',
    src: 'images/goroh-06.jpg',
    pet: 'Горох',
    title: 'Мечтательный портрет',
    caption:
      'Мягкий свет, пушистые щёчки и задумчивый взгляд настоящего домашнего аристократа.',
    factIndex: 10,
  },
  {
    id: 'goroh-07',
    album: 'goroh',
    src: 'images/goroh-07.jpg',
    pet: 'Горох',
    title: 'Царь дивана на приёме',
    caption:
      'Уверенная поза на узорчатом троне: Горох принимает комплименты и вкусняшки.',
    factIndex: 1,
  },
  {
    id: 'goroh-08',
    album: 'goroh',
    src: 'images/goroh-08.jpg',
    pet: 'Горох',
    title: 'Селфи с пола вверх ногами',
    caption: 'Самый милый ракурс дня: пушистые усики, розовый носик и полнейший уют.',
    factIndex: 3,
  },
  {
    id: 'goroh-09',
    album: 'goroh',
    src: 'images/goroh-09.jpg',
    pet: 'Горох',
    title: 'Райские почесушки пузика',
    caption:
      'Мурлыкающий режим включён на максимум: доверчиво подставил мягкий животик руке.',
    factIndex: 14,
  },
  {
    id: 'goroh-10',
    album: 'goroh',
    src: 'images/goroh-10.jpg',
    pet: 'Горох',
    title: 'Лапки вверх: требую обнимашек!',
    caption:
      'Тянет обе лапки к небу на розовом пледе — невозможно пройти мимо и не потискать.',
    factIndex: 13,
  },
  {
    id: 'goroh-11',
    album: 'goroh',
    src: 'images/goroh-11.jpg',
    pet: 'Горох',
    title: 'Сладкий сон носиком в лапку',
    caption:
      'Нежнейший крупный план: уткнулся тёплым носиком в собственную мягкую подушечку.',
    factIndex: 17,
  },

  // ==================== АПЕЛЬСИН (6 фото) ====================
  {
    id: 'apelsin-01',
    album: 'apelsin',
    src: 'images/apelsin-01.jpg',
    pet: 'Апельсин',
    title: 'Пузико-ловушка на полу',
    caption:
      'Апельсин поджал передние лапки и смотрит глазами-бусинками: «Ну погладь же меня!»',
    factIndex: 0,
  },
  {
    id: 'apelsin-02',
    album: 'apelsin',
    src: 'images/apelsin-02.jpg',
    pet: 'Апельсин',
    title: 'Держу за руку даже во сне',
    caption:
      'Даже засыпая, Апельсин тянет лапку к своему человеку, чтобы чувствовать тепло рядом.',
    factIndex: 12,
  },
  {
    id: 'apelsin-03',
    album: 'apelsin',
    src: 'images/apelsin-03.jpg',
    pet: 'Апельсин',
    title: 'Деловой сфинкс на розовом пледе',
    caption: 'Вытянул стройные лапки вперёд и внимательно слушает все новости за день.',
    factIndex: 4,
  },
  {
    id: 'apelsin-04',
    album: 'apelsin',
    src: 'images/apelsin-04.jpg',
    pet: 'Апельсин',
    title: 'Лапка в ладошке и веснушки',
    caption:
      'Нежное объятие мягкой лапкой — а на розовом носике видны фирменные рыжие веснушки!',
    factIndex: 2,
  },
  {
    id: 'apelsin-05',
    album: 'apelsin',
    src: 'images/apelsin-05.jpg',
    pet: 'Апельсин',
    title: 'Король нежности на розовом',
    caption:
      'Довольный взгляд с лёгким прищуром и аккуратно согнутые лапки — само очарование.',
    factIndex: 11,
  },
  {
    id: 'apelsin-06',
    album: 'apelsin',
    src: 'images/apelsin-06.jpg',
    pet: 'Апельсин',
    title: 'Сладкий рогалик в стране снов',
    caption:
      'Свернулся пушистым полумесяцем кверху животиком и видит сны про вкусные лакомства.',
    factIndex: 5,
  },

  // ==================== ГОРОХ И АПЕЛЬСИН (7 фото) ====================
  {
    id: 'both-01',
    album: 'both',
    src: 'images/both-01.jpg',
    pet: 'Горох и Апельсин',
    title: 'Секретный штаб в шкафу',
    caption:
      'Два рыжих разведчика нашли самое уютное гнёздышко на свете — полку с мягкой одеждой.',
    factIndex: 12,
  },
  {
    id: 'both-02',
    album: 'both',
    src: 'images/both-02.jpg',
    pet: 'Горох и Апельсин',
    title: 'Затишье перед тыгыдыком',
    caption:
      'Горох безмятежно отдыхает на спине, а Апельсин из-за угла уже готовит внезапный кусь.',
    factIndex: 3,
  },
  {
    id: 'both-03',
    album: 'both',
    src: 'images/both-03.jpg',
    pet: 'Горох и Апельсин',
    title: 'Лапко-поединок века!',
    caption:
      'Шуточная рыжая борьба с зажмуренными глазами и мягкими пушистыми ударами.',
    factIndex: 13,
  },
  {
    id: 'both-04',
    album: 'both',
    src: 'images/both-04.jpg',
    pet: 'Горох и Апельсин',
    title: 'Раунд второй: защита кулачком',
    caption:
      'Горох держит оборону лёжа, потому что вставать ради спарринга слишком лень.',
    factIndex: 15,
  },
  {
    id: 'both-05',
    album: 'both',
    src: 'images/both-05.jpg',
    pet: 'Горох и Апельсин',
    title: 'Хвост-причёска для брата',
    caption:
      'Апельсин совершенно невозмутимо уложил свой пушистый хвост прямо на голову Гороху.',
    factIndex: 14,
  },
  {
    id: 'both-06',
    album: 'both',
    src: 'images/both-06.jpg',
    pet: 'Горох и Апельсин',
    title: '«Ты это серьёзно сейчас?..»',
    caption:
      'Апельсин обернулся проверить, оценил ли Горох новую модную причёску из хвоста.',
    factIndex: 11,
  },
  {
    id: 'both-07',
    album: 'both',
    src: 'images/both-07.jpg',
    pet: 'Горох и Апельсин',
    title: 'Лапка к лапке',
    caption:
      'Два солнечных котика держатся за лапки на полу — самый тёплый кадр братской дружбы.',
    factIndex: 16,
  },
];

export function getPhotosByAlbum(albumId: AlbumId): PhotoItem[] {
  return PHOTOS.filter((photo) => photo.album === albumId);
}
