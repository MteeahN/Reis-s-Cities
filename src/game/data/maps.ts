import { tr } from '../../i18n';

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
  { id: 'river', name: tr('Nehir vadisi'), description: tr('Ortadan kıvrılarak geçen bir nehir, kıyısında bir göl, kenarlarda tepeler.'), tags: [tr('Nehir'), tr('Göl'), tr('Dengeli')], river: 'normal', lakes: 1, sea: 'none', hills: 1, plains: 1 },
  { id: 'plains', name: tr('Geniş ova'), description: tr('Düz ve geniş bir ova, tek bir göl. Büyük şehir için en kolay arazi.'), tags: [tr('Düz'), tr('Göl'), tr('Kolay')], river: 'none', lakes: 1, sea: 'none', hills: 0.35, plains: 1.6 },
  { id: 'lakes', name: tr('Göller diyarı'), description: tr('Nehir yok; ova boyunca serpilmiş dört göl. Kıyılar değerli, yollar dolambaçlı.'), tags: [tr('Göller'), tr('Orta')], river: 'none', lakes: 4, sea: 'none', hills: 0.8, plains: 1.1 },
  { id: 'coast', name: tr('Sahil'), description: tr('Bir yanı deniz: uzun bir kıyı şeridi ve denize dökülen nehir.'), tags: [tr('Deniz'), tr('Nehir'), tr('Kıyı')], river: 'normal', lakes: 0, sea: 'coast', hills: 0.9, plains: 1 },
  { id: 'bay', name: tr('Körfez'), description: tr('Denizin karaya sokulduğu derin bir körfez; şehir onun çevresinde kurulur.'), tags: [tr('Deniz'), tr('Körfez'), tr('Zor')], river: 'normal', lakes: 0, sea: 'bay', hills: 1, plains: 1 },
  { id: 'delta', name: 'Delta', description: tr('Denize varmadan ikiye ayrılan nehir; kollarının arasında alçak bir ada.'), tags: [tr('Deniz'), tr('İki kol'), tr('Köprü')], river: 'delta', lakes: 0, sea: 'coast', hills: 0.6, plains: 1.2 },
  { id: 'highlands', name: tr('Yayla'), description: tr('Yüksek tepelerle çevrili bir düzlük ve ince bir dere. Eğimli, zorlu arazi.'), tags: [tr('Tepeler'), tr('Dere'), tr('Zor')], river: 'narrow', lakes: 1, sea: 'none', hills: 1.25, plains: 1 },
];

export const COVERS: readonly { id: CoverKind; name: string; description: string }[] = [
  { id: 'natural', name: tr('doğal çayır ve korular'), description: tr('Çayırlar, kenarlarda ormanlar, tek tük ağaçlar') },
  { id: 'clear', name: tr('boş tarla'), description: tr('Harita içinde ağaç yok: hemen kurmaya hazır') },
  { id: 'forest', name: tr('sık orman'), description: tr('Her yer ağaçlık; yol ve bina açtıkça temizlenir') },
];

export const getMap = (id: string | undefined): MapDef => MAPS.find((m) => m.id === id) ?? MAPS[0];
export const isMapKind = (id: unknown): id is MapKind => MAPS.some((m) => m.id === id);
export const isCoverKind = (id: unknown): id is CoverKind => COVERS.some((c) => c.id === id);
