import './styles/tokens.css';
import './styles/base.css';
import './styles/gallery.css';
import './styles/lightbox.css';
import './styles/auth.css';
import './styles/upload.css';
import './styles/pet-facts.css';

import { ALBUMS } from './data/albums';
import { STARTER_PET_FACTS } from './data/facts';
import { createFactDeck } from './services/factDeck';
import { fetchPetFacts } from './services/petFacts';
import { initAuthUI } from './ui/auth';
import { initGallery } from './ui/gallery';
import { initLightbox } from './ui/lightbox';
import { initPetFactsModal } from './ui/petFactsModal';
import { initUploadUI } from './ui/upload';

const factDeck = createFactDeck(STARTER_PET_FACTS);

let lightboxRef: ReturnType<typeof initLightbox> | null = null;
let uploadRef: ReturnType<typeof initUploadUI> | null = null;
let petFactsModalRef: ReturnType<typeof initPetFactsModal> | null = null;

const authUI = initAuthUI({
  initialFactEditorUnlocked: factDeck.isPetFactUnlocked(),
  onAddPhotoClick: () => {
    uploadRef?.open(gallery.getActiveAlbumId());
  },
  onAddFactClick: () => {
    petFactsModalRef?.open(gallery.getActiveAlbumId());
  },
});

const gallery = initGallery({
  onOpenPhoto: (photos, index, cardEl) => {
    lightboxRef?.open(photos, index, cardEl);
  },
  onRequestAddPhoto: (albumId, initialFile) => {
    uploadRef?.open(albumId, initialFile);
  },
});

uploadRef = initUploadUI({
  onPhotoUploaded: (photo) => {
    gallery.appendUploadedPhoto(photo);
    authUI.showToast(`Фото «${photo.title}» добавлено в альбом ✦`);
  },
});

petFactsModalRef = initPetFactsModal({
  isPetFactDiscovered: (petFactId) => factDeck.isPetFactDiscovered(petFactId),
  onPetFactCreated: (created) => {
    factDeck.markPetFactDiscovered(created.id);
  },
  onPetFactsChanged: (updatedItems) => {
    factDeck.setPetFacts(updatedItems);
  },
  onToast: (message) => {
    authUI.showToast(message);
  },
});

lightboxRef = initLightbox({
  factDeck,
  findCardByPhotoId: gallery.findCardByPhotoId,
  onPhotoDeleted: (photo) => {
    gallery.removePhoto(photo.id);
    authUI.showToast(`Фото «${photo.title}» удалено`);
  },
  onPhotoMoved: (photo) => {
    gallery.movePhoto(photo);
    const targetAlbum = ALBUMS.find((item) => item.id === photo.album);
    const albumName = targetAlbum?.name ?? photo.pet;
    authUI.showToast(`Карточка «${photo.title}» перенесена в альбом «${albumName}»`);
  },
  onFirstPetFactDiscovered: () => {
    authUI.unlockFactEditor();
  },
});

// Фоновая загрузка актуальных «Особенностей Гороха и Апельсина» из Supabase
void fetchPetFacts().then(({ items, isFallback }) => {
  factDeck.setPetFacts(items);
  petFactsModalRef?.setPetFacts(items, isFallback);
});
