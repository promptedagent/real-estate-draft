import type { ProjectConfig } from '../types.ts';
import { blockA, blockB } from './building.ts';
import { cornerTour } from './tour.ts';

export const akacan: ProjectConfig = {
  id: 'akacan',
  brand: {
    name: 'Akacan Premium',
    wordmark: 'AKACAN',
    gate: 'AKACAN PREMIUM',
    agency: { name: 'Prompted Agency', url: null },
  },
  languages: ['en', 'tr'],
  defaultLanguage: 'en',
  // Both stay null in the demonstration. See README, "Contact".
  contact: { whatsapp: null, endpoint: null },
  buildings: [blockA, blockB],
  mainBuilding: 'a',
  tours: [cornerTour],
  cameras: [
    { id: 'corner', label: { en: 'Corner', tr: 'Köşe' }, azimuth: 33, elevation: 7, distance: 92, target: [2, 16.5, -6] },
    { id: 'street', label: { en: 'Street', tr: 'Sokak' }, azimuth: -13, elevation: -13.5, distance: 50, target: [4, 14.5, 0], fov: 46 },
    { id: 'front', label: { en: 'Front', tr: 'Ön cephe' }, azimuth: 0, elevation: 9, distance: 96, target: [0, 17, 0] },
    { id: 'courtyard', label: { en: 'Pool side', tr: 'Havuz tarafı' }, azimuth: 78, elevation: 12, distance: 92, target: [8, 12, -9] },
    { id: 'above', label: { en: 'From above', tr: 'Yukarıdan' }, azimuth: 42, elevation: 38, distance: 104, target: [0, 13, -6] },
    { id: 'arrival', label: { en: 'Arrival', tr: 'Varış' }, azimuth: 21, elevation: -6.4, distance: 104, target: [2, 17.5, -6], hidden: true },
    { id: 'pool', label: { en: 'Pool', tr: 'Havuz' }, azimuth: 38, elevation: 19, distance: 38, target: [43, 1.5, -18], fov: 40, hidden: true, textRight: true },
    { id: 'gate', label: { en: 'Gate', tr: 'Giriş' }, azimuth: -16, elevation: 5, distance: 30, target: [6, 4, 17], fov: 40, hidden: true, textRight: true },
    { id: 'ground', label: { en: 'Ground floor', tr: 'Zemin kat' }, azimuth: 58, elevation: 7, distance: 17, target: [15, 2.6, 1], fov: 46, hidden: true, textRight: true },
  ],
  scenes: { hero: 'arrival', heroNarrow: 'corner', floors: 'corner', grounds: 'pool' },
  // Services and distances come from the same published advertisement as the sample price.
  amenities: [
    {
      id: 'pool',
      title: { en: 'Outdoor pool', tr: 'Açık yüzme havuzu' },
      text: { en: 'Beside the building, on the sunny side.', tr: 'Binanın yanında, güneşli tarafta.' },
      camera: 'pool',
    },
    {
      id: 'security',
      title: { en: '24-hour security', tr: '24 saat güvenlik' },
      text: { en: 'One gate from the street, watched day and night.', tr: 'Sokaktan tek giriş, gece gündüz görevli.' },
      camera: 'gate',
    },
    {
      id: 'gym',
      title: { en: 'Gym', tr: 'Spor salonu' },
      text: { en: 'On the ground floor, behind the front glazing.', tr: 'Zemin katta, ön camların arkasında.' },
      camera: 'ground',
    },
    {
      id: 'parking',
      title: { en: 'Indoor and outdoor parking', tr: 'Kapalı ve açık otopark' },
      text: { en: 'For residents and their guests.', tr: 'Sakinler ve misafirleri için.' },
    },
    {
      id: 'management',
      title: { en: 'Site management', tr: 'Site yönetimi' },
      text: { en: 'With cleaning and technical staff on site.', tr: 'Temizlik ve teknik personel sitede.' },
    },
  ],
  nearby: [
    { id: 'port', name: { en: 'Kyrenia port', tr: 'Girne Limanı' }, distance: { en: 'Walking distance', tr: 'Yürüme mesafesi' } },
    { id: 'gau', name: { en: 'Girne American University', tr: 'Girne Amerikan Üniversitesi' }, distance: { en: '5 minutes', tr: '5 dakika' } },
    { id: 'hospital', name: { en: 'Hospital and hotels', tr: 'Hastane ve oteller' }, distance: { en: '5 minutes', tr: '5 dakika' } },
  ],
};
