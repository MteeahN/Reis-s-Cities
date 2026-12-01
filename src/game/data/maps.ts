/**
 * Ready-made maps for a new city: each is a way of shaping the land (rivers,
 * lakes, sea, hills) that the terrain generator follows; the seed still varies
 * the details. Plus the ground cover the city starts on.
 */
export type MapKind = 'river' | 'plains' | 'lakes' | 'coast' | 'bay' | 'delta' | 'highlands';
export type CoverKind = 'natural' | 'clear' | 'forest';

export interface MapDef {
  id: MapKind;
  name: string;
  description: string;
  tags: string[];
  /** River across the map. */
  river: 'none' | 'normal' | 'narrow' | 'delta';
  /** Lakes on the map. */
  lakes: number;
  /** Sea along one side: none, a straight coast or a bay reaching in. */
  sea: 'none' | 'coast' | 'bay';
  /** Hills (1: as usual). */
  hills: number;
  /** How far the flat, buildable middle reaches (1: as usual). */
  plains: number;
}

export const MAPS: readonly MapDef[] = [
  { id: 'river', name: 'Nehir vadisi', description: 'Ortadan kıvrılarak geçen bir nehir, kıyısında bir göl, kenarlarda tepeler.', tags: ['Nehir', 'Göl', 'Dengeli'], river: 'normal', lakes: 1, sea: 'none', hills: 1, plains: 1 },
  { id: 'plains', name: 'Geniş ova', description: 'Düz ve geniş bir ova, tek bir göl. Büyük şehir için en kolay arazi.', tags: ['Düz', 'Göl', 'Kolay'], river: 'none', lakes: 1, sea: 'none', hills: 0.35, plains: 1.6 },
  { id: 'lakes', name: 'Göller diyarı', description: 'Nehir yok; ova boyunca serpilmiş dört göl. Kıyılar değerli, yollar dolambaçlı.', tags: ['Göller', 'Orta'], river: 'none', lakes: 4, sea: 'none', hills: 0.8, plains: 1.1 },
  { id: 'coast', name: 'Sahil', description: 'Bir yanı deniz: uzun bir kıyı şeridi ve denize dökülen nehir.', tags: ['Deniz', 'Nehir', 'Kıyı'], river: 'normal', lakes: 0, sea: 'coast', hills: 0.9, plains: 1 },
  { id: 'bay', name: 'Körfez', description: 'Denizin karaya sokulduğu derin bir körfez; şehir onun çevresinde kurulur.', tags: ['Deniz', 'Körfez', 'Zor'], river: 'normal', lakes: 0, sea: 'bay', hills: 1, plains: 1 },
  { id: 'delta', name: 'Delta', description: 'Denize varmadan ikiye ayrılan nehir; kollarının arasında alçak bir ada.', tags: ['Deniz', 'İki kol', 'Köprü'], river: 'delta', lakes: 0, sea: 'coast', hills: 0.6, plains: 1.2 },
  { id: 'highlands', name: 'Yayla', description: 'Yüksek tepelerle çevrili bir düzlük ve ince bir dere. Eğimli, zorlu arazi.', tags: ['Tepeler', 'Dere', 'Zor'], river: 'narrow', lakes: 1, sea: 'none', hills: 1.25, plains: 1 },
];

export const COVERS: readonly { id: CoverKind; name: string; description: string }[] = [
  { id: 'natural', name: 'doğal çayır ve korular', description: 'Çayırlar, kenarlarda ormanlar, tek tük ağaçlar' },
  { id: 'clear', name: 'boş tarla', description: 'Harita içinde ağaç yok: hemen kurmaya hazır' },
  { id: 'forest', name: 'sık orman', description: 'Her yer ağaçlık; yol ve bina açtıkça temizlenir' },
];

export const getMap = (id: string | undefined): MapDef => MAPS.find((m) => m.id === id) ?? MAPS[0];
export const isMapKind = (id: unknown): id is MapKind => MAPS.some((m) => m.id === id);
export const isCoverKind = (id: unknown): id is CoverKind => COVERS.some((c) => c.id === id);
