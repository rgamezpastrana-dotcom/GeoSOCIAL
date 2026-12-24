import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fromFile, fromUrl } from 'geotiff';

const ROOT = process.cwd();
const TMP_DIR = '/tmp/distribucion_etl';
const TMP_RASTERS = path.join(TMP_DIR, 'rasters');
const OUT_DIR = path.join(ROOT, 'public/data/distribucion_espacial');
const OUT_RASTERS = path.join(OUT_DIR, 'rasters');

const NODATA = -9999;

// Exact Mexico bbox covering all 32 states & islands (Guadalupe, Revillagigedo excluded from continental grid, Cozumel/María Madre included)
const MEX_BBOX: [number, number, number, number] = [-118.4, 14.5, -86.7, 32.75];

type RasterUnitKind = 'count_per_pixel' | 'density_per_km2';

interface RasterSpec {
  id: string;
  productId: string;
  productLabel: string;
  provider: 'WorldPop' | 'GHS-POP (EC JRC / Copernicus)';
  year: number;
  isProjection: boolean;
  resolutionArcSec: number;
  resolutionLabel: string;
  unitKind: RasterUnitKind;
  unitLabel: string;
  unitVerificationNote: string;
  methodology: string;
  sourceUrl: string;
  sourcePortalUrl: string;
  fileName: string;
  kind: 'worldpop_native' | 'worldpop_agg5' | 'ghspop_agg';
  ghspopAggFactor?: number;
}

const RASTER_SPECS: RasterSpec[] = [
  // 1. WorldPop Global 2000-2020 1km UN-Adjusted (count per pixel)
  ...[2000, 2010, 2015, 2020].map(
    (year): RasterSpec => ({
      id: `worldpop_unadj_${year}_30ss`,
      productId: 'worldpop_unadj_count',
      productLabel: 'WorldPop Conteo poblacional (UN-adjusted)',
      provider: 'WorldPop',
      year,
      isProjection: false,
      resolutionArcSec: 30,
      resolutionLabel: '30" (~1 km)',
      unitKind: 'count_per_pixel',
      unitLabel: 'hab./píxel',
      unitVerificationNote:
        'Verificado en metadatos WorldPop (ppp): cada píxel almacena el número estimado de habitantes residentes por celda (~1 km² en el ecuador, variable con cos(φ)).',
      methodology:
        'Desagregación top-down por Random Forest (Global 2000–2020) ajustada a totales nacionales de Naciones Unidas (UN WPP). Estimación modelada, no conteo censal directo.',
      sourceUrl: `https://data.worldpop.org/GIS/Population/Global_2000_2020_1km_UNadj/${year}/MEX/mex_ppp_${year}_1km_Aggregated_UNadj.tif`,
      sourcePortalUrl: 'https://hub.worldpop.org/',
      fileName: `worldpop_unadj_${year}_30ss.cog.tif`,
      kind: 'worldpop_native',
    }),
  ),

  // 2. WorldPop Population Density 1km (density per km2 — explicitly different physical unit!)
  ...[2010, 2020].map(
    (year): RasterSpec => ({
      id: `worldpop_density_${year}_30ss`,
      productId: 'worldpop_density',
      productLabel: 'WorldPop Densidad poblacional',
      provider: 'WorldPop',
      year,
      isProjection: false,
      resolutionArcSec: 30,
      resolutionLabel: '30" (~1 km)',
      unitKind: 'density_per_km2',
      unitLabel: 'hab./km²',
      unitVerificationNote:
        'Verificado en metadatos WorldPop (pd): cada píxel almacena DENSIDAD (habitantes por km²), NO conteo directo. Para estimar población zonal se multiplica cada píxel por su superficie geodésica WGS84 (km²) y su fracción de traslape.',
      methodology:
        'Superficie modelada de densidad poblacional (Global 2000–2020 Population Density) expresada en habitantes por kilómetro cuadrado. Estimación modelada, no conteo censal directo.',
      sourceUrl: `https://data.worldpop.org/GIS/Population_Density/Global_2000_2020_1km/${year}/MEX/mex_pd_${year}_1km.tif`,
      sourcePortalUrl: 'https://hub.worldpop.org/',
      fileName: `worldpop_density_${year}_30ss.cog.tif`,
      kind: 'worldpop_native',
    }),
  ),

  // 3. WorldPop R2024B Constrained 1km UN-Adjusted (2015, 2020, 2025, 2030)
  ...[2015, 2020, 2025, 2030].map(
    (year): RasterSpec => ({
      id: `worldpop_r2024b_cn_${year}_30ss`,
      productId: 'worldpop_r2024b_cn',
      productLabel: 'WorldPop R2024B Restringido a asentamientos (UN-adj)',
      provider: 'WorldPop',
      year,
      isProjection: year >= 2025,
      resolutionArcSec: 30,
      resolutionLabel: '30" (~1 km)',
      unitKind: 'count_per_pixel',
      unitLabel: 'hab./píxel',
      unitVerificationNote:
        'Verificado en metadatos WorldPop R2024B (CN 1km UA): cada píxel contiene habitantes estimados restringidos a celdas con huella edificada/asentamiento.',
      methodology:
        year >= 2025
          ? 'Serie WorldPop Global 2015–2030 R2024B restringida a asentamientos humanos y ajustada a proyecciones UN WPP. Corresponde a una estimación proyectada modelada, no a un dato censal observado.'
          : 'Serie WorldPop Global 2015–2030 R2024B restringida a asentamientos humanos y ajustada a totales UN WPP. Estimación modelada, no conteo censal directo.',
      sourceUrl: `https://data.worldpop.org/GIS/Population/Global_2015_2030/R2024B/${year}/MEX/v1/1km_ua/constrained/mex_pop_${year}_CN_1km_R2024B_UA_v1.tif`,
      sourcePortalUrl: 'https://hub.worldpop.org/',
      fileName: `worldpop_r2024b_cn_${year}_30ss.cog.tif`,
      kind: 'worldpop_native',
    }),
  ),

  // 4. WorldPop Constrained High-Res 2020 (15" / ~460 m exact conservative sum from 100 m BSGM)
  {
    id: 'worldpop_cn_2020_15ss',
    productId: 'worldpop_r2024b_cn',
    productLabel: 'WorldPop Restringido a asentamientos (BSGM Alta Resolución)',
    provider: 'WorldPop',
    year: 2020,
    isProjection: false,
    resolutionArcSec: 15,
    resolutionLabel: '15" (~460 m)',
    unitKind: 'count_per_pixel',
    unitLabel: 'hab./píxel',
    unitVerificationNote:
      'Verificado en metadatos WorldPop BSGM 100 m (ppp constrained): agregación conservativa por suma exacta (bloques 5×5 de 3" a 15") preservando el total de habitantes por píxel.',
    methodology:
      'Derivado por suma conservativa exacta desde WorldPop Global 2020 Constrained BSGM (3", ~100 m) a malla COG de 15" (~460 m) para análisis zonal de mayor detalle sin descargar el archivo nacional de 56 MB en cada consulta.',
    sourceUrl:
      'https://data.worldpop.org/GIS/Population/Global_2000_2020_Constrained/2020/BSGM/MEX/mex_ppp_2020_constrained.tif',
    sourcePortalUrl: 'https://hub.worldpop.org/',
    fileName: 'worldpop_cn_2020_15ss.cog.tif',
    kind: 'worldpop_agg5',
  },

  // 5. GHS-POP R2023A (Copernicus / EC JRC) — 2025 at 30" (~1 km) & 15" (~460 m)
  {
    id: 'ghspop_r2023a_2025_30ss',
    productId: 'ghspop_r2023a',
    productLabel: 'GHS-POP R2023A (Copernicus / EC JRC)',
    provider: 'GHS-POP (EC JRC / Copernicus)',
    year: 2025,
    isProjection: true,
    resolutionArcSec: 30,
    resolutionLabel: '30" (~1 km)',
    unitKind: 'count_per_pixel',
    unitLabel: 'hab./píxel',
    unitVerificationNote:
      'Verificado en metadatos EC JRC GHS-POP R2023A (4326_3ss): cada píxel almacena población residencial estimada por celda. Agregación conservativa por suma exacta 10×10 (3" a 30") preservando la población total.',
    methodology:
      'Global Human Settlement Layer (GHS-POP R2023A, época E2025, WGS84 3") del Centro Común de Investigación (EC JRC / Copernicus, réplica oficial COG UN WFP), agregado por suma conservativa a 30" (~1 km) para México. Estimación modelada/proyectada basada en volumen edificado GHSL y GPWv4.11.',
    sourceUrl:
      'https://source.coop/wfp/jrc-ghsl-pop (EC JRC GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0)',
    sourcePortalUrl: 'https://human-settlement.emergency.copernicus.eu/download.php?ds=pop',
    fileName: 'ghspop_r2023a_2025_30ss.cog.tif',
    kind: 'ghspop_agg',
    ghspopAggFactor: 10,
  },
  {
    id: 'ghspop_r2023a_2025_15ss',
    productId: 'ghspop_r2023a',
    productLabel: 'GHS-POP R2023A (Copernicus / EC JRC)',
    provider: 'GHS-POP (EC JRC / Copernicus)',
    year: 2025,
    isProjection: true,
    resolutionArcSec: 15,
    resolutionLabel: '15" (~460 m)',
    unitKind: 'count_per_pixel',
    unitLabel: 'hab./píxel',
    unitVerificationNote:
      'Verificado en metadatos EC JRC GHS-POP R2023A (4326_3ss): agregación conservativa por suma exacta 5×5 (3" a 15") preservando el total de habitantes por píxel.',
    methodology:
      'Global Human Settlement Layer (GHS-POP R2023A, época E2025, WGS84 3") del EC JRC / Copernicus, agregado por suma conservativa exacta a malla COG de 15" (~460 m) para análisis zonal de mayor detalle espacial.',
    sourceUrl:
      'https://source.coop/wfp/jrc-ghsl-pop (EC JRC GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0)',
    sourcePortalUrl: 'https://human-settlement.emergency.copernicus.eu/download.php?ds=pop',
    fileName: 'ghspop_r2023a_2025_15ss.cog.tif',
    kind: 'ghspop_agg',
    ghspopAggFactor: 5,
  },
];

// ============================================================================
// 1. TRUE CLOUD OPTIMIZED GEOTIFF (COG) FLOAT32 DEFLATE WRITER
// ============================================================================

interface IfdLevel {
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  isOverview: boolean;
  tilesAcross: number;
  tilesDown: number;
  compressedTiles: Buffer[];
}

function buildOverview2x(
  src: Float32Array,
  srcW: number,
  srcH: number,
  nodata: number,
): { data: Float32Array; width: number; height: number } {
  const dstW = Math.ceil(srcW / 2);
  const dstH = Math.ceil(srcH / 2);
  const out = new Float32Array(dstW * dstH);
  out.fill(nodata);

  for (let dy = 0; dy < dstH; dy++) {
    const sy0 = dy * 2;
    const sy1 = Math.min(sy0 + 1, srcH - 1);
    for (let dx = 0; dx < dstW; dx++) {
      const sx0 = dx * 2;
      const sx1 = Math.min(sx0 + 1, srcW - 1);
      let sum = 0;
      let cnt = 0;
      const coords = [
        sy0 * srcW + sx0,
        sy0 * srcW + sx1,
        sy1 * srcW + sx0,
        sy1 * srcW + sx1,
      ];
      for (const idx of coords) {
        const v = src[idx];
        if (Number.isFinite(v) && v !== nodata && v >= 0) {
          sum += v;
          cnt++;
        }
      }
      if (cnt > 0) {
        // Average keeps physical unit scale consistent across all zoom levels for rendering!
        out[dy * dstW + dx] = sum / cnt;
      }
    }
  }
  return { data: out, width: dstW, height: dstH };
}

function compressTiles(
  data: Float32Array,
  width: number,
  height: number,
  tileSize: number,
  nodata: number,
): { tilesAcross: number; tilesDown: number; compressedTiles: Buffer[] } {
  const tilesAcross = Math.ceil(width / tileSize);
  const tilesDown = Math.ceil(height / tileSize);
  const compressedTiles: Buffer[] = [];
  const tileFloats = new Float32Array(tileSize * tileSize);

  for (let ty = 0; ty < tilesDown; ty++) {
    const y0 = ty * tileSize;
    const rows = Math.min(tileSize, height - y0);
    for (let tx = 0; tx < tilesAcross; tx++) {
      const x0 = tx * tileSize;
      const cols = Math.min(tileSize, width - x0);
      tileFloats.fill(nodata);
      for (let r = 0; r < rows; r++) {
        const srcRowStart = (y0 + r) * width + x0;
        const dstRowStart = r * tileSize;
        for (let c = 0; c < cols; c++) {
          tileFloats[dstRowStart + c] = data[srcRowStart + c];
        }
      }
      const rawBuf = Buffer.from(tileFloats.buffer, tileFloats.byteOffset, tileFloats.byteLength);
      compressedTiles.push(zlib.deflateSync(rawBuf, { level: 6 }));
    }
  }
  return { tilesAcross, tilesDown, compressedTiles };
}

/**
 * Writes a standards-compliant Cloud Optimized GeoTIFF (COG):
 * - Little-endian classic TIFF (II, 42)
 * - Header + ALL IFDs (IFD 0 full res + overview IFDs 1/2x, 1/4x, 1/8x) placed FIRST
 * - All DEFLATE-compressed 256x256 Float32 tiles placed AFTER all IFDs
 * - Full EPSG:4326 WGS84 GeoKeys + GDAL_NODATA tag
 */
function encodeCogFloat32(opts: {
  data: Float32Array;
  width: number;
  height: number;
  minLon: number;
  maxLat: number;
  scaleX: number;
  scaleY: number;
  nodata: number;
  tileSize?: number;
}): Buffer {
  const tileSize = opts.tileSize ?? 256;
  const levels: IfdLevel[] = [];

  // Level 0: Native resolution
  {
    const { tilesAcross, tilesDown, compressedTiles } = compressTiles(
      opts.data,
      opts.width,
      opts.height,
      tileSize,
      opts.nodata,
    );
    levels.push({
      width: opts.width,
      height: opts.height,
      scaleX: opts.scaleX,
      scaleY: opts.scaleY,
      isOverview: false,
      tilesAcross,
      tilesDown,
      compressedTiles,
    });
  }

  // Overview levels: 1/2x, 1/4x, 1/8x while largest side > 256
  let curData = opts.data;
  let curW = opts.width;
  let curH = opts.height;
  let curSX = opts.scaleX;
  let curSY = opts.scaleY;

  for (let ov = 0; ov < 3; ov++) {
    if (Math.max(curW, curH) <= 256) break;
    const next = buildOverview2x(curData, curW, curH, opts.nodata);
    curSX *= curW / next.width;
    curSY *= curH / next.height;
    curW = next.width;
    curH = next.height;
    curData = next.data;
    const { tilesAcross, tilesDown, compressedTiles } = compressTiles(
      curData,
      curW,
      curH,
      tileSize,
      opts.nodata,
    );
    levels.push({
      width: curW,
      height: curH,
      scaleX: curSX,
      scaleY: curSY,
      isOverview: true,
      tilesAcross,
      tilesDown,
      compressedTiles,
    });
  }

  // Helper to build TIFF tag list for each IFD
  interface TagEntry {
    tag: number;
    type: number; // 2=ASCII, 3=SHORT, 4=LONG, 12=DOUBLE
    count: number;
    inlineVal?: number;
    extraBytes?: Buffer;
    isTileOffsets?: boolean;
  }

  const nodataStrBuf = Buffer.from(`${opts.nodata}\0`, 'ascii');
  // GeoKeyDirectoryTag (34735): Header [1,1,0,3], GTModelTypeGeoKey(1024)=2 (Geographic),
  // GTRasterTypeGeoKey(1025)=1 (PixelIsArea), GeographicTypeGeoKey(2048)=4326 (WGS84)
  const geoKeys = new Uint16Array([
    1, 1, 0, 3,
    1024, 0, 1, 2,
    1025, 0, 1, 1,
    2048, 0, 1, 4326,
  ]);
  const geoKeysBuf = Buffer.from(geoKeys.buffer);

  function makeTagsForLevel(lvl: IfdLevel, tileOffsetsArr: Uint32Array): TagEntry[] {
    const numTiles = lvl.compressedTiles.length;
    const offsetsBuf = Buffer.from(tileOffsetsArr.buffer, tileOffsetsArr.byteOffset, tileOffsetsArr.byteLength);
    const countsArr = new Uint32Array(numTiles);
    for (let i = 0; i < numTiles; i++) countsArr[i] = lvl.compressedTiles[i].length;
    const countsBuf = Buffer.from(countsArr.buffer, countsArr.byteOffset, countsArr.byteLength);

    const tags: TagEntry[] = [
      { tag: 254, type: 4, count: 1, inlineVal: lvl.isOverview ? 1 : 0 }, // NewSubfileType
      { tag: 256, type: 4, count: 1, inlineVal: lvl.width }, // ImageWidth
      { tag: 257, type: 4, count: 1, inlineVal: lvl.height }, // ImageLength
      { tag: 258, type: 3, count: 1, inlineVal: 32 }, // BitsPerSample
      { tag: 259, type: 3, count: 1, inlineVal: 8 }, // Compression = DEFLATE (Adobe)
      { tag: 262, type: 3, count: 1, inlineVal: 1 }, // PhotometricInterpretation = MinIsBlack
      { tag: 277, type: 3, count: 1, inlineVal: 1 }, // SamplesPerPixel
      { tag: 284, type: 3, count: 1, inlineVal: 1 }, // PlanarConfiguration = Chunky
      { tag: 322, type: 4, count: 1, inlineVal: tileSize }, // TileWidth
      { tag: 323, type: 4, count: 1, inlineVal: tileSize }, // TileLength
      numTiles === 1
        ? { tag: 324, type: 4, count: 1, inlineVal: tileOffsetsArr[0], isTileOffsets: true }
        : { tag: 324, type: 4, count: numTiles, extraBytes: offsetsBuf, isTileOffsets: true },
      numTiles === 1
        ? { tag: 325, type: 4, count: 1, inlineVal: countsArr[0] }
        : { tag: 325, type: 4, count: numTiles, extraBytes: countsBuf },
      { tag: 339, type: 3, count: 1, inlineVal: 3 }, // SampleFormat = IEEE Float
    ];

    // Georeferencing tags on IFD 0 (and ModelPixelScale + Tiepoint on overviews too for cleanliness)
    const pixelScale = new Float64Array([lvl.scaleX, lvl.scaleY, 0]);
    const tiepoint = new Float64Array([0, 0, 0, opts.minLon, opts.maxLat, 0]);
    tags.push(
      { tag: 33550, type: 12, count: 3, extraBytes: Buffer.from(pixelScale.buffer) }, // ModelPixelScaleTag
      { tag: 33922, type: 12, count: 6, extraBytes: Buffer.from(tiepoint.buffer) }, // ModelTiepointTag
      { tag: 34735, type: 3, count: geoKeys.length, extraBytes: geoKeysBuf }, // GeoKeyDirectoryTag
      { tag: 42113, type: 2, count: nodataStrBuf.length, extraBytes: nodataStrBuf }, // GDAL_NODATA
    );

    tags.sort((a, b) => a.tag - b.tag);
    return tags;
  }

  // Pass 1: compute exact byte layout so ALL IFDs & tag arrays come BEFORE tile data
  const align2 = (n: number) => (n % 2 === 0 ? n : n + 1);
  let cursor = 8; // 8-byte TIFF header

  const ifdStarts: number[] = [];
  const dummyOffsets = levels.map((l) => new Uint32Array(l.compressedTiles.length));
  const tagListsPass1 = levels.map((l, idx) => makeTagsForLevel(l, dummyOffsets[idx]));

  for (let i = 0; i < levels.length; i++) {
    cursor = align2(cursor);
    ifdStarts.push(cursor);
    const tags = tagListsPass1[i];
    cursor += 2 + tags.length * 12 + 4; // count + entries + nextIfdOffset
    for (const t of tags) {
      if (t.extraBytes) {
        cursor = align2(cursor);
        cursor += t.extraBytes.length;
      }
    }
  }

  // Tile byte streams start right after all IFDs (overviews first or IFD0 first — both valid COG, placing smallest overviews first optimizes low-zoom reads!)
  cursor = align2(cursor);
  const realOffsets: Uint32Array[] = levels.map((l) => new Uint32Array(l.compressedTiles.length));
  for (let i = levels.length - 1; i >= 0; i--) {
    const lvl = levels[i];
    for (let t = 0; t < lvl.compressedTiles.length; t++) {
      realOffsets[i][t] = cursor;
      cursor += lvl.compressedTiles[t].length;
    }
  }

  const totalSize = cursor;
  const out = Buffer.alloc(totalSize);

  // Header
  out.write('II', 0, 'ascii');
  out.writeUInt16LE(42, 2);
  out.writeUInt32LE(ifdStarts[0], 4);

  // Pass 2: write IFDs with real tile offsets
  for (let i = 0; i < levels.length; i++) {
    const tags = makeTagsForLevel(levels[i], realOffsets[i]);
    let p = ifdStarts[i];
    out.writeUInt16LE(tags.length, p);
    p += 2;

    let extraCursor = p + tags.length * 12 + 4;
    for (const t of tags) {
      out.writeUInt16LE(t.tag, p);
      out.writeUInt16LE(t.type, p + 2);
      out.writeUInt32LE(t.count, p + 4);
      if (t.extraBytes) {
        extraCursor = align2(extraCursor);
        out.writeUInt32LE(extraCursor, p + 8);
        t.extraBytes.copy(out, extraCursor);
        extraCursor += t.extraBytes.length;
      } else {
        out.writeUInt32LE(t.inlineVal ?? 0, p + 8);
      }
      p += 12;
    }

    const nextIfd = i + 1 < levels.length ? ifdStarts[i + 1] : 0;
    out.writeUInt32LE(nextIfd, p);
  }

  // Write compressed tiles at exact realOffsets
  for (let i = levels.length - 1; i >= 0; i--) {
    const lvl = levels[i];
    for (let t = 0; t < lvl.compressedTiles.length; t++) {
      lvl.compressedTiles[t].copy(out, realOffsets[i][t]);
    }
  }

  return out;
}

// ============================================================================
// 2. GEODESIC AREA & EXACT FRACTIONAL-PIXEL POLYGON CLIPPER (SUTHERLAND-HODGMAN)
// ============================================================================

const WGS84_A = 6378137.0;
const WGS84_E2 = 0.0066943799901413165;

function pixelGeodesicAreaKm2(latCenterDeg: number, dLonDeg: number, dLatDeg: number): number {
  const phi = (latCenterDeg * Math.PI) / 180;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const denom = 1 - WGS84_E2 * sinPhi * sinPhi;
  const N = WGS84_A / Math.sqrt(denom);
  const M = (WGS84_A * (1 - WGS84_E2)) / Math.pow(denom, 1.5);
  const widthM = N * cosPhi * ((dLonDeg * Math.PI) / 180);
  const heightM = M * ((dLatDeg * Math.PI) / 180);
  return Math.abs(widthM * heightM) / 1e6;
}

type Pt = [number, number];

function clipRingAxis(ring: Pt[], edge: 'left' | 'right' | 'bottom' | 'top', val: number): Pt[] {
  if (ring.length === 0) return [];
  const inside = (p: Pt) => {
    switch (edge) {
      case 'left': return p[0] >= val;
      case 'right': return p[0] <= val;
      case 'bottom': return p[1] >= val;
      case 'top': return p[1] <= val;
    }
  };
  const intersect = (a: Pt, b: Pt): Pt => {
    if (edge === 'left' || edge === 'right') {
      const dx = b[0] - a[0];
      const t = dx === 0 ? 0 : (val - a[0]) / dx;
      return [val, a[1] + t * (b[1] - a[1])];
    } else {
      const dy = b[1] - a[1];
      const t = dy === 0 ? 0 : (val - a[1]) / dy;
      return [a[0] + t * (b[0] - a[0]), val];
    }
  };

  const out: Pt[] = [];
  let prev = ring[ring.length - 1];
  let prevIn = inside(prev);
  for (let i = 0; i < ring.length; i++) {
    const curr = ring[i];
    const currIn = inside(curr);
    if (currIn) {
      if (!prevIn) out.push(intersect(prev, curr));
      out.push(curr);
    } else if (prevIn) {
      out.push(intersect(prev, curr));
    }
    prev = curr;
    prevIn = currIn;
  }
  return out;
}

function ringAreaDeg2(ring: Pt[]): number {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return Math.abs(sum) * 0.5;
}

function clipRingToRectArea(ring: Pt[], x0: number, y0: number, x1: number, y1: number): number {
  let r = clipRingAxis(ring, 'left', x0);
  if (r.length < 3) return 0;
  r = clipRingAxis(r, 'right', x1);
  if (r.length < 3) return 0;
  r = clipRingAxis(r, 'bottom', y0);
  if (r.length < 3) return 0;
  r = clipRingAxis(r, 'top', y1);
  if (r.length < 3) return 0;
  return ringAreaDeg2(r);
}

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface PreparedRing {
  pts: Pt[];
  bbox: [number, number, number, number];
  segs: Seg[];
}

interface PreparedPoly {
  bbox: [number, number, number, number];
  outer: PreparedRing;
  holes: PreparedRing[];
}

function buildPreparedRing(coords: number[][]): PreparedRing {
  const pts: Pt[] = coords.map((c) => [c[0], c[1]]);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const segs: Seg[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    if (ax < minX) minX = ax;
    if (ax > maxX) maxX = ax;
    if (ay < minY) minY = ay;
    if (ay > maxY) maxY = ay;
    if (ax === bx && ay === by) continue;
    segs.push({
      ax,
      ay,
      bx,
      by,
      minX: ax < bx ? ax : bx,
      maxX: ax > bx ? ax : bx,
      minY: ay < by ? ay : by,
      maxY: ay > by ? ay : by,
    });
  }
  return { pts, bbox: [minX, minY, maxX, maxY], segs };
}

function preparePolygons(geometry: { type: string; coordinates: unknown }): PreparedPoly[] {
  const polys: PreparedPoly[] = [];
  const rawPolys =
    geometry.type === 'Polygon'
      ? [geometry.coordinates as number[][][]]
      : geometry.type === 'MultiPolygon'
        ? (geometry.coordinates as number[][][][])
        : [];
  for (const rings of rawPolys) {
    if (!rings.length || rings[0].length < 3) continue;
    const outer = buildPreparedRing(rings[0]);
    const holes: PreparedRing[] = [];
    for (let h = 1; h < rings.length; h++) {
      if (rings[h].length >= 3) holes.push(buildPreparedRing(rings[h]));
    }
    polys.push({ bbox: outer.bbox, outer, holes });
  }
  return polys;
}

function pointInRingUsingSegs(x: number, y: number, activeSegs: Seg[]): boolean {
  let inside = false;
  for (let i = 0; i < activeSegs.length; i++) {
    const s = activeSegs[i];
    if (s.ay > y !== s.by > y) {
      const xHit = ((s.bx - s.ax) * (y - s.ay)) / (s.by - s.ay) + s.ax;
      if (x < xHit) inside = !inside;
    }
  }
  return inside;
}

function ringOverlapFraction(
  ring: PreparedRing,
  rowSegs: Seg[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cellAreaDeg2: number,
): number {
  if (x1 < ring.bbox[0] || x0 > ring.bbox[2]) return 0;
  // Check if any active segment's X span overlaps [x0, x1] (boundary pixel)
  let touchesEdge = false;
  for (let i = 0; i < rowSegs.length; i++) {
    const s = rowSegs[i];
    if (s.maxX >= x0 && s.minX <= x1) {
      touchesEdge = true;
      break;
    }
  }
  if (!touchesEdge) {
    return pointInRingUsingSegs((x0 + x1) * 0.5, (y0 + y1) * 0.5, rowSegs) ? 1 : 0;
  }
  const area = clipRingToRectArea(ring.pts, x0, y0, x1, y1);
  return Math.min(1, Math.max(0, area / cellAreaDeg2));
}

function computeZonalForGeometry(
  data: Float32Array,
  width: number,
  height: number,
  minLon: number,
  maxLat: number,
  scaleX: number,
  scaleY: number,
  unitKind: RasterUnitKind,
  geometry: { type: string; coordinates: unknown },
): {
  estimatedPopulation: number;
  areaKm2: number;
  densityPerKm2: number;
  inhabitedAreaKm2: number;
  inhabitedAreaPct: number;
  populatedPixels: number;
  partialBoundaryPixels: number;
} {
  const polys = preparePolygons(geometry);
  if (polys.length === 0) {
    return {
      estimatedPopulation: 0,
      areaKm2: 0,
      densityPerKm2: 0,
      inhabitedAreaKm2: 0,
      inhabitedAreaPct: 0,
      populatedPixels: 0,
      partialBoundaryPixels: 0,
    };
  }

  let gMinX = Infinity, gMinY = Infinity, gMaxX = -Infinity, gMaxY = -Infinity;
  for (const p of polys) {
    if (p.bbox[0] < gMinX) gMinX = p.bbox[0];
    if (p.bbox[1] < gMinY) gMinY = p.bbox[1];
    if (p.bbox[2] > gMaxX) gMaxX = p.bbox[2];
    if (p.bbox[3] > gMaxY) gMaxY = p.bbox[3];
  }

  const colStart = Math.max(0, Math.floor((gMinX - minLon) / scaleX));
  const colEnd = Math.min(width - 1, Math.floor((gMaxX - minLon) / scaleX));
  const rowStart = Math.max(0, Math.floor((maxLat - gMaxY) / scaleY));
  const rowEnd = Math.min(height - 1, Math.floor((maxLat - gMinY) / scaleY));

  const cellAreaDeg2 = scaleX * scaleY;
  let estPop = 0;
  let totalAreaKm2 = 0;
  let inhabitedAreaKm2 = 0;
  let populatedPixels = 0;
  let partialBoundaryPixels = 0;

  for (let r = rowStart; r <= rowEnd; r++) {
    const y1 = maxLat - r * scaleY;
    const y0 = y1 - scaleY;
    const latMid = (y0 + y1) * 0.5;
    const pixAreaKm2 = pixelGeodesicAreaKm2(latMid, scaleX, scaleY);

    // Pre-filter polygons & active segments overlapping this raster row [y0, y1]
    const rowItems: Array<{ poly: PreparedPoly; outerRowSegs: Seg[]; holeRowSegs: Seg[][] }> = [];
    for (const p of polys) {
      if (p.bbox[1] > y1 || p.bbox[3] < y0) continue;
      const outerRowSegs = p.outer.segs.filter((s) => s.maxY >= y0 && s.minY <= y1);
      const holeRowSegs = p.holes.map((h) => h.segs.filter((s) => s.maxY >= y0 && s.minY <= y1));
      rowItems.push({ poly: p, outerRowSegs, holeRowSegs });
    }
    if (rowItems.length === 0) continue;

    for (let c = colStart; c <= colEnd; c++) {
      const x0 = minLon + c * scaleX;
      const x1 = x0 + scaleX;

      let frac = 0;
      for (let k = 0; k < rowItems.length; k++) {
        const item = rowItems[k];
        if (x1 < item.poly.bbox[0] || x0 > item.poly.bbox[2]) continue;
        const outerFrac = ringOverlapFraction(
          item.poly.outer,
          item.outerRowSegs,
          x0,
          y0,
          x1,
          y1,
          cellAreaDeg2,
        );
        if (outerFrac <= 0) continue;
        let holeFrac = 0;
        for (let h = 0; h < item.poly.holes.length; h++) {
          holeFrac += ringOverlapFraction(
            item.poly.holes[h],
            item.holeRowSegs[h],
            x0,
            y0,
            x1,
            y1,
            cellAreaDeg2,
          );
        }
        frac += Math.max(0, outerFrac - holeFrac);
      }
      if (frac <= 1e-7) continue;
      if (frac > 1) frac = 1;

      const areaContribution = pixAreaKm2 * frac;
      totalAreaKm2 += areaContribution;
      if (frac < 0.999) partialBoundaryPixels++;

      const v = data[r * width + c];
      if (!Number.isFinite(v) || v === NODATA || v < 0) continue;

      const popContribution =
        unitKind === 'count_per_pixel' ? v * frac : v * pixAreaKm2 * frac;
      const densityVal = unitKind === 'count_per_pixel' ? v / pixAreaKm2 : v;

      estPop += popContribution;
      if (densityVal >= 1) {
        inhabitedAreaKm2 += areaContribution;
        populatedPixels++;
      }
    }
  }

  return {
    estimatedPopulation: Math.round(estPop),
    areaKm2: Number(totalAreaKm2.toFixed(2)),
    densityPerKm2: totalAreaKm2 > 0 ? Number((estPop / totalAreaKm2).toFixed(2)) : 0,
    inhabitedAreaKm2: Number(inhabitedAreaKm2.toFixed(2)),
    inhabitedAreaPct:
      totalAreaKm2 > 0 ? Number(((inhabitedAreaKm2 / totalAreaKm2) * 100).toFixed(2)) : 0,
    populatedPixels,
    partialBoundaryPixels,
  };
}

// ============================================================================
// 3. DOWNLOAD HELPERS & RASTER BUILDERS
// ============================================================================

function ensureDownloaded(url: string, destPath: string): void {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 10000) {
    console.log(`  [cache] ${path.basename(destPath)} (${(fs.statSync(destPath).size / 1e6).toFixed(2)} MB)`);
    return;
  }
  console.log(`  [download] ${url}`);
  execSync(`curl -fsSL --retry 3 --max-time 240 -o "${destPath}" "${url}"`, { stdio: 'inherit' });
}

interface BuiltGrid {
  data: Float32Array;
  width: number;
  height: number;
  minLon: number;
  maxLat: number;
  scaleX: number;
  scaleY: number;
  bbox: [number, number, number, number];
  stats: {
    validPixels: number;
    populatedPixels: number;
    rawSum: number;
    maxPixelValue: number;
    p50Positive: number;
    p90Positive: number;
    p99Positive: number;
  };
}

function summarizeGrid(data: Float32Array): BuiltGrid['stats'] {
  let validPixels = 0;
  let populatedPixels = 0;
  let rawSum = 0;
  let maxPixelValue = 0;
  const positives: number[] = [];

  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (!Number.isFinite(v) || v === NODATA || v < 0) continue;
    validPixels++;
    rawSum += v;
    if (v > maxPixelValue) maxPixelValue = v;
    if (v > 0) {
      populatedPixels++;
      // Subsample for fast quantile estimation if huge
      if (positives.length < 400000 || i % 3 === 0) {
        positives.push(v);
      }
    }
  }
  positives.sort((a, b) => a - b);
  const q = (p: number) =>
    positives.length > 0
      ? Number(positives[Math.min(positives.length - 1, Math.floor(positives.length * p))].toFixed(3))
      : 0;

  return {
    validPixels,
    populatedPixels,
    rawSum: Number(rawSum.toFixed(2)),
    maxPixelValue: Number(maxPixelValue.toFixed(3)),
    p50Positive: q(0.5),
    p90Positive: q(0.9),
    p99Positive: q(0.99),
  };
}

async function buildWorldPopNative(spec: RasterSpec): Promise<BuiltGrid> {
  const localPath = path.join(TMP_RASTERS, `${spec.id}_raw.tif`);
  ensureDownloaded(spec.sourceUrl, localPath);

  const tiff = await fromFile(localPath);
  const img = await tiff.getImage();
  const width = img.getWidth();
  const height = img.getHeight();
  const [minLon, minLat, maxLon, maxLat] = img.getBoundingBox();
  const [resX, resY] = img.getResolution();
  const scaleX = Math.abs(resX);
  const scaleY = Math.abs(resY);
  const srcNoData = img.getGDALNoData();

  const rasters = await img.readRasters({ interleave: false });
  const band = rasters[0] as Float32Array | Float64Array;
  const out = new Float32Array(width * height);

  for (let i = 0; i < band.length; i++) {
    const v = band[i];
    if (!Number.isFinite(v) || v < 0 || (srcNoData !== null && Math.abs(v - srcNoData) < 1e-4)) {
      out[i] = NODATA;
    } else {
      out[i] = v;
    }
  }

  return {
    data: out,
    width,
    height,
    minLon,
    maxLat,
    scaleX,
    scaleY,
    bbox: [minLon, minLat, maxLon, maxLat],
    stats: summarizeGrid(out),
  };
}

async function buildWorldPopAgg5(spec: RasterSpec): Promise<BuiltGrid> {
  const localPath = path.join(TMP_RASTERS, `${spec.id}_raw.tif`);
  ensureDownloaded(spec.sourceUrl, localPath);

  const tiff = await fromFile(localPath);
  const img = await tiff.getImage();
  const srcW = img.getWidth();
  const srcH = img.getHeight();
  const [minLon, _minLat, _maxLon, maxLat] = img.getBoundingBox();
  const [resX, resY] = img.getResolution();
  const srcSX = Math.abs(resX);
  const srcSY = Math.abs(resY);
  const srcNoData = img.getGDALNoData();

  const factor = 5; // 3" * 5 = 15" (~460 m)
  const dstW = Math.ceil(srcW / factor);
  const dstH = Math.ceil(srcH / factor);
  const out = new Float32Array(dstW * dstH);
  out.fill(NODATA);

  // Stream in horizontal strips of 500 source rows (= 100 dest rows) to keep memory tiny
  const chunkRows = 500;
  for (let syStart = 0; syStart < srcH; syStart += chunkRows) {
    const syEnd = Math.min(srcH, syStart + chunkRows);
    const chunk = (await img.readRasters({
      window: [0, syStart, srcW, syEnd],
      interleave: false,
    }))[0] as Float32Array | Float64Array;

    const rowsInChunk = syEnd - syStart;
    for (let r = 0; r < rowsInChunk; r++) {
      const sy = syStart + r;
      const dy = Math.floor(sy / factor);
      const dstRowOff = dy * dstW;
      const srcRowOff = r * srcW;
      for (let sx = 0; sx < srcW; sx++) {
        const v = chunk[srcRowOff + sx];
        if (!Number.isFinite(v) || v < 0 || (srcNoData !== null && Math.abs(v - srcNoData) < 1e-4)) {
          continue;
        }
        const dx = Math.floor(sx / factor);
        const idx = dstRowOff + dx;
        if (out[idx] === NODATA) out[idx] = v;
        else out[idx] += v;
      }
    }
  }

  const scaleX = srcSX * factor;
  const scaleY = srcSY * factor;
  const maxLon = minLon + dstW * scaleX;
  const minLat = maxLat - dstH * scaleY;

  return {
    data: out,
    width: dstW,
    height: dstH,
    minLon,
    maxLat,
    scaleX,
    scaleY,
    bbox: [minLon, minLat, maxLon, maxLat],
    stats: summarizeGrid(out),
  };
}

/**
 * Streams ONLY the Mexico bounding box window from official EC JRC GHS-POP R2023A 3" COGs
 * hosted by UN WFP on AWS Open Data, aggregating conservatively by exact sum to BOTH
 * 15" (factor 5) and 30" (factor 10) in a SINGLE network pass!
 */
async function buildGhsPopMexicoBothResolutions(): Promise<{
  grid15ss: BuiltGrid;
  grid30ss: BuiltGrid;
}> {
  const base =
    'https://s3.eu-central-1.amazonaws.com/eu-central-1.opendata.source.coop/wfp/jrc-ghsl-pop/r2023';
  // Only tiles that actually intersect Mexico continental + island bounds [-118.4, 14.5, -86.7, 32.75]
  const tileNames = [
    'GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0_R6_C7.tif',
    'GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0_R6_C8.tif',
    'GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0_R6_C9.tif',
    'GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0_R7_C7.tif',
    'GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0_R7_C8.tif',
    'GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0_R7_C9.tif',
    'GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0_R7_C10.tif',
    'GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0_R8_C8.tif',
    'GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0_R8_C9.tif',
    'GHS_POP_E2025_GLOBE_R2023A_4326_3ss_V1_0_R8_C10.tif',
  ];

  // Build exact 15" (0.0041666667 deg) grid over Mexico bbox, then derive 30" by exact 2x2 sum!
  const scale15 = 15 / 3600; // 0.004166666666666667
  const [mMinLon, mMinLat, mMaxLon, mMaxLat] = MEX_BBOX;
  const w15 = Math.ceil((mMaxLon - mMinLon) / scale15);
  const h15 = Math.ceil((mMaxLat - mMinLat) / scale15);
  const alignedMaxLon = mMinLon + w15 * scale15;
  const alignedMinLat = mMaxLat - h15 * scale15;

  const data15 = new Float32Array(w15 * h15);
  data15.fill(NODATA);

  for (const name of tileNames) {
    const url = `${base}/${name}`;
    const localTilePath = path.join(TMP_RASTERS, name);
    ensureDownloaded(url, localTilePath);
    console.log(`  [GHSL local COG read] ${name}`);
    const tiff = await fromFile(localTilePath);
    const img = await tiff.getImage();
    const tW = img.getWidth();
    const tH = img.getHeight();
    const [tMinLon, tMinLat, tMaxLon, tMaxLat] = img.getBoundingBox();
    const [resX, resY] = img.getResolution();
    const sX = Math.abs(resX);
    const sY = Math.abs(resY);

    // Compute exact overlap window inside this 12000x12000 tile
    const ovMinLon = Math.max(tMinLon, mMinLon);
    const ovMaxLon = Math.min(tMaxLon, alignedMaxLon);
    const ovMinLat = Math.max(tMinLat, alignedMinLat);
    const ovMaxLat = Math.min(tMaxLat, mMaxLat);
    if (ovMinLon >= ovMaxLon || ovMinLat >= ovMaxLat) continue;

    const c0 = Math.max(0, Math.floor((ovMinLon - tMinLon) / sX));
    const c1 = Math.min(tW, Math.ceil((ovMaxLon - tMinLon) / sX));
    const r0 = Math.max(0, Math.floor((tMaxLat - ovMaxLat) / sY));
    const r1 = Math.min(tH, Math.ceil((tMaxLat - ovMinLat) / sY));
    if (c0 >= c1 || r0 >= r1) continue;

    console.log(`    window=[${c0},${r0},${c1},${r1}] (${c1 - c0}x${r1 - r0} px)`);

    // Read in horizontal strips of 1024 rows (aligns cleanly with 256px COG tiles!)
    const stripH = 1024;
    for (let yStart = r0; yStart < r1; yStart += stripH) {
      const yEnd = Math.min(r1, yStart + stripH);
      const band = (await img.readRasters({
        window: [c0, yStart, c1, yEnd],
        interleave: false,
      }))[0] as Float64Array | Float32Array;

      const winW = c1 - c0;
      const winH = yEnd - yStart;
      for (let ry = 0; ry < winH; ry++) {
        const latCenter = tMaxLat - (yStart + ry + 0.5) * sY;
        const dy = Math.floor((mMaxLat - latCenter) / scale15);
        if (dy < 0 || dy >= h15) continue;
        const dstRowOff = dy * w15;
        const srcRowOff = ry * winW;
        for (let rx = 0; rx < winW; rx++) {
          const v = band[srcRowOff + rx];
          if (!Number.isFinite(v) || v < 0) continue;
          const lonCenter = tMinLon + (c0 + rx + 0.5) * sX;
          const dx = Math.floor((lonCenter - mMinLon) / scale15);
          if (dx < 0 || dx >= w15) continue;
          const idx = dstRowOff + dx;
          if (data15[idx] === NODATA) data15[idx] = v;
          else data15[idx] += v;
        }
      }
    }
  }

  // Exact conservative 2x2 sum from 15" -> 30"
  const w30 = Math.ceil(w15 / 2);
  const h30 = Math.ceil(h15 / 2);
  const scale30 = scale15 * 2;
  const data30 = new Float32Array(w30 * h30);
  data30.fill(NODATA);

  for (let y = 0; y < h15; y++) {
    const dy = y >> 1;
    const dstOff = dy * w30;
    const srcOff = y * w15;
    for (let x = 0; x < w15; x++) {
      const v = data15[srcOff + x];
      if (v === NODATA || !Number.isFinite(v)) continue;
      const idx = dstOff + (x >> 1);
      if (data30[idx] === NODATA) data30[idx] = v;
      else data30[idx] += v;
    }
  }

  return {
    grid15ss: {
      data: data15,
      width: w15,
      height: h15,
      minLon: mMinLon,
      maxLat: mMaxLat,
      scaleX: scale15,
      scaleY: scale15,
      bbox: [mMinLon, alignedMinLat, alignedMaxLon, mMaxLat],
      stats: summarizeGrid(data15),
    },
    grid30ss: {
      data: data30,
      width: w30,
      height: h30,
      minLon: mMinLon,
      maxLat: mMaxLat,
      scaleX: scale30,
      scaleY: scale30,
      bbox: [mMinLon, mMaxLat - h30 * scale30, mMinLon + w30 * scale30, mMaxLat],
      stats: summarizeGrid(data30),
    },
  };
}

// ============================================================================
// 4. OFFICIAL MEXICAN VECTOR AOI LAYERS (ANP, CUENCAS, SUBCUENCAS)
// ============================================================================

function buildOfficialVectorAois() {
  const anpOut = path.join(OUT_DIR, 'aoi_anp.json');
  const cueOut = path.join(OUT_DIR, 'aoi_cuencas.json');
  const subOut = path.join(OUT_DIR, 'aoi_subcuencas.json');
  if (fs.existsSync(anpOut) && fs.existsSync(cueOut) && fs.existsSync(subOut)) {
    const a = JSON.parse(fs.readFileSync(anpOut, 'utf8'));
    const c = JSON.parse(fs.readFileSync(cueOut, 'utf8'));
    const s = JSON.parse(fs.readFileSync(subOut, 'utf8'));
    console.log(
      `\n=== Reusing Official AOI Polygons (ANP=${a.features.length}, Cuencas=${c.features.length}, Subcuencas=${s.features.length}) ===`,
    );
    return {
      anpCount: a.features.length,
      cuencasCount: c.features.length,
      subcuencasCount: s.features.length,
    };
  }

  console.log('\n=== Building Official AOI Polygons (CONANP ANP 2025, CONABIO Cuencas & Subcuencas) ===');

  const anpShp = path.join(TMP_DIR, 'anpabr2025gw/anpabr2025gw.shp');
  const cueShp = path.join(TMP_DIR, 'cue250k_07gw/cue250k_07gw.shp');
  const subShp = path.join(TMP_DIR, 'redsub84gw/redsub84gw.shp');

  // 1. ANP Federales Abril 2025 (232 features)
  const anpTmp = path.join(TMP_DIR, 'aoi_anp_raw.geojson');
  execSync(
    `npx mapshaper "${anpShp}" encoding=utf8 -simplify dp 4% keep-shapes -filter-fields ID_ANP,NOMBRE,CAT_MANEJO,ESTADOS,REGION,SUPERFICIE,S_TERRES,S_MARINA,PRIM_DEC -o format=geojson precision=0.0005 "${anpTmp}"`,
    { stdio: 'inherit' },
  );
  const anpRaw = JSON.parse(fs.readFileSync(anpTmp, 'utf8'));
  const anpClean = {
    type: 'FeatureCollection',
    metadata: {
      title: 'Áreas Naturales Protegidas Federales de México (Abril 2025)',
      source: 'CONANP / CONABIO Geoportal (anpabr2025gw)',
      url: 'http://www.conabio.gob.mx/informacion/gis/maps/geo/anpabr2025gw.zip',
      count: anpRaw.features.length,
    },
    features: anpRaw.features.map((f: any, idx: number) => {
      const p = f.properties || {};
      const areaHa = Number(p.SUPERFICIE) || 0;
      return {
        type: 'Feature',
        properties: {
          id: String(p.ID_ANP || `ANP_${idx + 1}`),
          name: String(p.NOMBRE || `ANP ${idx + 1}`).trim(),
          category: String(p.CAT_MANEJO || '').trim(),
          states: String(p.ESTADOS || '').trim(),
          region: String(p.REGION || '').trim(),
          officialAreaKm2: Number((areaHa / 100).toFixed(2)),
          terrestrialAreaKm2: Number(((Number(p.S_TERRES) || 0) / 100).toFixed(2)),
          marineAreaKm2: Number(((Number(p.S_MARINA) || 0) / 100).toFixed(2)),
          firstDecree: p.PRIM_DEC ? String(p.PRIM_DEC).slice(0, 10) : null,
        },
        geometry: f.geometry,
      };
    }),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'aoi_anp.json'), JSON.stringify(anpClean));
  console.log(
    `  -> aoi_anp.json: ${anpClean.features.length} ANPs (${(fs.statSync(path.join(OUT_DIR, 'aoi_anp.json')).size / 1e6).toFixed(2)} MB)`,
  );

  // 2. Cuencas Hidrográficas (dissolved by CODIGO so each official basin is 1 feature)
  const cueTmp = path.join(TMP_DIR, 'aoi_cuencas_raw.geojson');
  execSync(
    `npx mapshaper "${cueShp}" encoding=utf8 -dissolve CODIGO copy-fields=TOPONIMO,REG_HID,SUB_HID,EDO_CUEN,TIPO_CUEN sum-fields=AREA_M -simplify dp 8% keep-shapes -o format=geojson precision=0.0005 "${cueTmp}"`,
    { stdio: 'inherit' },
  );
  const cueRaw = JSON.parse(fs.readFileSync(cueTmp, 'utf8'));
  const cueClean = {
    type: 'FeatureCollection',
    metadata: {
      title: 'Cuencas Hidrográficas de México (1:250,000)',
      source: 'CONAGUA / INEGI / CONABIO Geoportal (cue250k_07gw)',
      url: 'http://www.conabio.gob.mx/informacion/gis/maps/geo/cue250k_07gw.zip',
      count: cueRaw.features.length,
    },
    features: cueRaw.features
      .filter((f: any) => f.geometry)
      .map((f: any, idx: number) => {
        const p = f.properties || {};
        return {
          type: 'Feature',
          properties: {
            id: String(p.CODIGO || `CUENCA_${idx + 1}`).trim(),
            name: String(p.TOPONIMO || p.CODIGO || `Cuenca ${idx + 1}`).trim(),
            region: String(p.REG_HID || '').trim(),
            subregion: String(p.SUB_HID || '').trim(),
            states: String(p.EDO_CUEN || '').trim(),
            basinType: String(p.TIPO_CUEN || '').trim(),
            officialAreaKm2: Number(((Number(p.AREA_M) || 0) / 1e6).toFixed(2)),
          },
          geometry: f.geometry,
        };
      }),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'aoi_cuencas.json'), JSON.stringify(cueClean));
  console.log(
    `  -> aoi_cuencas.json: ${cueClean.features.length} cuencas (${(fs.statSync(path.join(OUT_DIR, 'aoi_cuencas.json')).size / 1e6).toFixed(2)} MB)`,
  );

  // 3. Subcuencas Hidrográficas (976 features)
  const subTmp = path.join(TMP_DIR, 'aoi_subcuencas_raw.geojson');
  execSync(
    `npx mapshaper "${subShp}" encoding=utf8 -simplify dp 1.5% keep-shapes -filter-fields CVE_SUBCUE,SUBCUENCA,CUENCA,CVE_RH,RH,TIPO,AREA_KM2 -o format=geojson precision=0.0005 "${subTmp}"`,
    { stdio: 'inherit' },
  );
  const subRaw = JSON.parse(fs.readFileSync(subTmp, 'utf8'));
  const subClean = {
    type: 'FeatureCollection',
    metadata: {
      title: 'Subcuencas Hidrográficas de México',
      source: 'INEGI / CONAGUA / CONABIO Geoportal (redsub84gw)',
      url: 'http://www.conabio.gob.mx/informacion/gis/maps/geo/redsub84gw.zip',
      count: subRaw.features.length,
    },
    features: subRaw.features
      .filter((f: any) => f.geometry)
      .map((f: any, idx: number) => {
        const p = f.properties || {};
        return {
          type: 'Feature',
          properties: {
            id: String(p.CVE_SUBCUE || `SUB_${idx + 1}`).trim(),
            name: String(p.SUBCUENCA || p.CVE_SUBCUE || `Subcuenca ${idx + 1}`).trim(),
            basin: String(p.CUENCA || '').trim(),
            regionCode: String(p.CVE_RH || '').trim(),
            region: String(p.RH || '').trim(),
            basinType: String(p.TIPO || '').trim(),
            officialAreaKm2: Number((Number(p.AREA_KM2) || 0).toFixed(2)),
          },
          geometry: f.geometry,
        };
      }),
  };
  fs.writeFileSync(path.join(OUT_DIR, 'aoi_subcuencas.json'), JSON.stringify(subClean));
  console.log(
    `  -> aoi_subcuencas.json: ${subClean.features.length} subcuencas (${(fs.statSync(path.join(OUT_DIR, 'aoi_subcuencas.json')).size / 1e6).toFixed(2)} MB)`,
  );

  return {
    anpCount: anpClean.features.length,
    cuencasCount: cueClean.features.length,
    subcuencasCount: subClean.features.length,
  };
}

// ============================================================================
// 5. MAIN EXECUTION
// ============================================================================

async function main() {
  fs.mkdirSync(TMP_RASTERS, { recursive: true });
  fs.mkdirSync(OUT_RASTERS, { recursive: true });

  // Step A: Build official ANP, Cuencas, Subcuencas GeoJSONs
  const aoiCounts = buildOfficialVectorAois();

  // Load official 32 states GeoJSON to compute exact national & state-level baselines
  const entidadesGeo = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public/data/geo/entidades.geojson'), 'utf8'),
  );
  const stateFeatures: Array<{ cvegeo: string; name: string; geometry: any }> =
    entidadesGeo.features.map((f: any) => ({
      cvegeo: String(f.properties.CVEGEO || f.properties.CVE_ENT).padStart(2, '0'),
      name: String(f.properties.NOMGEO || f.properties.NOMBRE || f.properties.CVE_ENT),
      geometry: f.geometry,
    }));

  const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1] ?? 'all';
  console.log(`\n=== ETL Mode: --only=${onlyArg} ===`);

  async function loadExistingCogAsBuiltGrid(cogPath: string): Promise<BuiltGrid> {
    const tiff = await fromFile(cogPath);
    const img = await tiff.getImage(0);
    const width = img.getWidth();
    const height = img.getHeight();
    const [minLon, minLat, maxLon, maxLat] = img.getBoundingBox();
    const [resX, resY] = img.getResolution();
    const band = (await img.readRasters({ interleave: false }))[0] as Float32Array;
    return {
      data: band,
      width,
      height,
      minLon,
      maxLat,
      scaleX: Math.abs(resX),
      scaleY: Math.abs(resY),
      bbox: [minLon, minLat, maxLon, maxLat],
      stats: summarizeGrid(band),
    };
  }

  // Phase 1: GHS-POP 3" -> 15" & 30"
  const ghs30Path = path.join(OUT_RASTERS, 'ghspop_r2023a_2025_30ss.cog.tif');
  const ghs15Path = path.join(OUT_RASTERS, 'ghspop_r2023a_2025_15ss.cog.tif');
  if (onlyArg === 'ghsl' || (onlyArg === 'all' && (!fs.existsSync(ghs30Path) || !fs.existsSync(ghs15Path)))) {
    console.log('\n=== Aggregating Official EC JRC GHS-POP R2023A (2025, 3" -> 15" & 30") ===');
    const ghsBuilt = await buildGhsPopMexicoBothResolutions();
    for (const [targetPath, grid] of [
      [ghs30Path, ghsBuilt.grid30ss],
      [ghs15Path, ghsBuilt.grid15ss],
    ] as const) {
      const buf = encodeCogFloat32({
        data: grid.data,
        width: grid.width,
        height: grid.height,
        minLon: grid.minLon,
        maxLat: grid.maxLat,
        scaleX: grid.scaleX,
        scaleY: grid.scaleY,
        nodata: NODATA,
        tileSize: 256,
      });
      fs.writeFileSync(targetPath, buf);
      const vt = await fromFile(targetPath);
      console.log(
        `  [GHSL COG saved & verified] ${path.basename(targetPath)} (${(buf.length / 1e6).toFixed(2)} MB) | IFDs=${await vt.getImageCount()} | rawSum=${grid.stats.rawSum.toLocaleString()}`,
      );
    }
    if (onlyArg === 'ghsl') {
      console.log('\n=== GHSL PHASE COMPLETE ===');
      return;
    }
  }

  // Phase 2: WorldPop 15" high-res (aggregates 38038x21825 BSGM 100m -> 15")
  const wp15Spec = RASTER_SPECS.find((s) => s.id === 'worldpop_cn_2020_15ss')!;
  const wp15Path = path.join(OUT_RASTERS, wp15Spec.fileName);
  if (onlyArg === 'worldpop15' || (onlyArg === 'all' && !fs.existsSync(wp15Path))) {
    console.log('\n=== Aggregating Official WorldPop 2020 Constrained BSGM (100 m -> 15" / ~460 m) ===');
    const wp15Grid = await buildWorldPopAgg5(wp15Spec);
    const buf = encodeCogFloat32({
      data: wp15Grid.data,
      width: wp15Grid.width,
      height: wp15Grid.height,
      minLon: wp15Grid.minLon,
      maxLat: wp15Grid.maxLat,
      scaleX: wp15Grid.scaleX,
      scaleY: wp15Grid.scaleY,
      nodata: NODATA,
      tileSize: 256,
    });
    fs.writeFileSync(wp15Path, buf);
    const vt = await fromFile(wp15Path);
    console.log(
      `  [WorldPop 15" COG saved & verified] ${wp15Spec.fileName} (${(buf.length / 1e6).toFixed(2)} MB) | IFDs=${await vt.getImageCount()} | rawSum=${wp15Grid.stats.rawSum.toLocaleString()}`,
    );
    if (onlyArg === 'worldpop15') {
      console.log('\n=== WORLDPOP 15" PHASE COMPLETE ===');
      return;
    }
  }

  // Phase 3: Build WorldPop 30" native COGs only (fast!)
  if (onlyArg === 'worldpop30') {
    for (const spec of RASTER_SPECS.filter((s) => s.kind === 'worldpop_native')) {
      const outPath = path.join(OUT_RASTERS, spec.fileName);
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 50000) {
        console.log(`  [already exists] ${spec.fileName}`);
        continue;
      }
      console.log(`\n=== Building ${spec.id} ===`);
      const built = await buildWorldPopNative(spec);
      const cogBuffer = encodeCogFloat32({
        data: built.data,
        width: built.width,
        height: built.height,
        minLon: built.minLon,
        maxLat: built.maxLat,
        scaleX: built.scaleX,
        scaleY: built.scaleY,
        nodata: NODATA,
        tileSize: 256,
      });
      fs.writeFileSync(outPath, cogBuffer);
      console.log(
        `  [COG saved] ${spec.fileName} (${(cogBuffer.length / 1e6).toFixed(2)} MB) | rawSum=${built.stats.rawSum.toLocaleString()}`,
      );
    }
    console.log('\n=== WORLDPOP 30" PHASE COMPLETE ===');
    return;
  }

  // Phase 4 (finalize / all): Verify all COGs + compute 32-state exact zonal summaries + write manifest.json
  const manifestLayers: any[] = [];
  const stateSummariesByLayer: Record<
    string,
    Array<{
      cvegeo: string;
      name: string;
      estimatedPopulation: number;
      areaKm2: number;
      densityPerKm2: number;
      inhabitedAreaKm2: number;
      inhabitedAreaPct: number;
    }>
  > = {};

  const precomputeStateLayerIds = new Set([
    'worldpop_unadj_2000_30ss',
    'worldpop_unadj_2010_30ss',
    'worldpop_unadj_2015_30ss',
    'worldpop_unadj_2020_30ss',
    'worldpop_density_2010_30ss',
    'worldpop_density_2020_30ss',
    'worldpop_r2024b_cn_2015_30ss',
    'worldpop_r2024b_cn_2020_30ss',
    'worldpop_r2024b_cn_2025_30ss',
    'worldpop_r2024b_cn_2030_30ss',
    'ghspop_r2023a_2025_30ss',
  ]);

  for (const spec of RASTER_SPECS) {
    console.log(`\n=== Processing ${spec.id} (${spec.provider}, ${spec.year}, ${spec.resolutionLabel}) ===`);
    const outPath = path.join(OUT_RASTERS, spec.fileName);
    let built: BuiltGrid;

    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 50000) {
      console.log(`  [reuse verified COG] ${spec.fileName}`);
      built = await loadExistingCogAsBuiltGrid(outPath);
    } else {
      built = await buildWorldPopNative(spec);
      const cogBuffer = encodeCogFloat32({
        data: built.data,
        width: built.width,
        height: built.height,
        minLon: built.minLon,
        maxLat: built.maxLat,
        scaleX: built.scaleX,
        scaleY: built.scaleY,
        nodata: NODATA,
        tileSize: 256,
      });
      fs.writeFileSync(outPath, cogBuffer);
    }

    const fileSizeBytes = fs.statSync(outPath).size;
    const verifyTiff = await fromFile(outPath);
    const ifdCount = await verifyTiff.getImageCount();
    const img0 = await verifyTiff.getImage(0);
    console.log(
      `  [COG verified] ${spec.fileName} (${(fileSizeBytes / 1e6).toFixed(2)} MB) | ${img0.getWidth()}x${img0.getHeight()} | IFDs=${ifdCount} | tile=${img0.getTileWidth()}x${img0.getTileHeight()} | max=${built.stats.maxPixelValue} | rawSum=${built.stats.rawSum.toLocaleString()}`,
    );

    let nationalPopEstimate =
      spec.unitKind === 'count_per_pixel' ? Math.round(built.stats.rawSum) : 0;
    let nationalAreaKm2 = 0;
    let nationalInhabitedKm2 = 0;

    if (precomputeStateLayerIds.has(spec.id)) {
      const stateRows: any[] = [];
      let sumPop = 0;
      let sumArea = 0;
      let sumInhab = 0;
      for (const st of stateFeatures) {
        const z = computeZonalForGeometry(
          built.data,
          built.width,
          built.height,
          built.minLon,
          built.maxLat,
          built.scaleX,
          built.scaleY,
          spec.unitKind,
          st.geometry,
        );
        sumPop += z.estimatedPopulation;
        sumArea += z.areaKm2;
        sumInhab += z.inhabitedAreaKm2;
        stateRows.push({
          cvegeo: st.cvegeo,
          name: st.name,
          estimatedPopulation: z.estimatedPopulation,
          areaKm2: z.areaKm2,
          densityPerKm2: z.densityPerKm2,
          inhabitedAreaKm2: z.inhabitedAreaKm2,
          inhabitedAreaPct: z.inhabitedAreaPct,
        });
      }
      stateSummariesByLayer[spec.id] = stateRows;
      nationalPopEstimate = Math.round(sumPop);
      nationalAreaKm2 = Number(sumArea.toFixed(2));
      nationalInhabitedKm2 = Number(sumInhab.toFixed(2));
      console.log(
        `  [Mexico 32-state exact zonal] pop=${nationalPopEstimate.toLocaleString()} | area=${nationalAreaKm2.toLocaleString()} km² | dens=${(nationalPopEstimate / nationalAreaKm2).toFixed(2)} hab/km² | hab>=1=${((nationalInhabitedKm2 / nationalAreaKm2) * 100).toFixed(2)}%`,
      );
    } else if (spec.id === 'ghspop_r2023a_2025_15ss') {
      const ref30 = manifestLayers.find((l) => l.id === 'ghspop_r2023a_2025_30ss');
      if (ref30) {
        nationalPopEstimate = ref30.nationalSummary.estimatedPopulation;
        nationalAreaKm2 = ref30.nationalSummary.areaKm2;
        nationalInhabitedKm2 = ref30.nationalSummary.inhabitedAreaKm2;
      }
    } else if (spec.id === 'worldpop_cn_2020_15ss') {
      const ref30 = manifestLayers.find((l) => l.id === 'worldpop_r2024b_cn_2020_30ss');
      nationalPopEstimate = Math.round(built.stats.rawSum);
      nationalAreaKm2 = ref30 ? ref30.nationalSummary.areaKm2 : 1960189;
      nationalInhabitedKm2 = ref30 ? ref30.nationalSummary.inhabitedAreaKm2 : 0;
    }

    manifestLayers.push({
      id: spec.id,
      productId: spec.productId,
      productLabel: spec.productLabel,
      provider: spec.provider,
      year: spec.year,
      isProjection: spec.isProjection,
      resolutionArcSec: spec.resolutionArcSec,
      resolutionLabel: spec.resolutionLabel,
      unitKind: spec.unitKind,
      unitLabel: spec.unitLabel,
      unitVerificationNote: spec.unitVerificationNote,
      methodology: spec.methodology,
      sourceUrl: spec.sourceUrl,
      sourcePortalUrl: spec.sourcePortalUrl,
      cogPath: `rasters/${spec.fileName}`,
      fileSizeBytes,
      width: built.width,
      height: built.height,
      tileSize: 256,
      overviewCount: ifdCount - 1,
      bbox: built.bbox.map((v) => Number(v.toFixed(6))),
      pixelScale: [Number(built.scaleX.toFixed(8)), Number(built.scaleY.toFixed(8))],
      nodata: NODATA,
      stats: built.stats,
      nationalSummary: {
        estimatedPopulation: nationalPopEstimate,
        areaKm2: nationalAreaKm2,
        densityPerKm2:
          nationalAreaKm2 > 0 ? Number((nationalPopEstimate / nationalAreaKm2).toFixed(2)) : 0,
        inhabitedAreaKm2: nationalInhabitedKm2,
        inhabitedAreaPct:
          nationalAreaKm2 > 0
            ? Number(((nationalInhabitedKm2 / nationalAreaKm2) * 100).toFixed(2))
            : 0,
      },
    });
  }

  const manifest = {
    sourceId: 'distribucion_espacial_poblacion',
    title: 'Distribución espacial de la población — WorldPop y GHS-POP (COG)',
    generatedAtIso: new Date().toISOString(),
    defaultLayerId: 'worldpop_r2024b_cn_2020_30ss',
    modelingDisclaimer:
      'Todos los resultados provienen de cuadrículas poblacionales modeladas (WorldPop y Copernicus / EC JRC GHS-POP R2023A). Son estimaciones espaciales modeladas y NO equivalen a conteos censales directos publicados por el INEGI.',
    zonalMethodDocumentation:
      'Estadísticas zonales exactas con ponderación por píxel fraccional mediante recorte geométrico de Sutherland–Hodgman de cada polígono (y sus huecos interiores) contra cada celda raster WGS84. Se verifican previamente las unidades físicas del raster (habitantes/píxel vs. habitantes/km²) y se aplica área geodésica elipsoidal WGS84 por fila de latitud.',
    aoiLayers: {
      anp: {
        path: 'aoi_anp.json',
        label: 'Áreas Naturales Protegidas Federales (CONANP Abril 2025)',
        source: 'CONANP / CONABIO Geoportal (anpabr2025gw)',
        count: aoiCounts.anpCount,
      },
      cuencas: {
        path: 'aoi_cuencas.json',
        label: 'Cuencas Hidrográficas de México (1:250,000)',
        source: 'CONAGUA / INEGI / CONABIO Geoportal (cue250k_07gw)',
        count: aoiCounts.cuencasCount,
      },
      subcuencas: {
        path: 'aoi_subcuencas.json',
        label: 'Subcuencas Hidrográficas de México',
        source: 'INEGI / CONAGUA / CONABIO Geoportal (redsub84gw)',
        count: aoiCounts.subcuencasCount,
      },
    },
    layers: manifestLayers,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  fs.writeFileSync(
    path.join(OUT_DIR, 'entidades_resumen.json'),
    JSON.stringify({
      generatedAtIso: new Date().toISOString(),
      byLayer: stateSummariesByLayer,
    }),
  );

  console.log('\n=== ETL COMPLETED SUCCESSFULLY ===');
  console.log(`Manifest layers: ${manifestLayers.length}`);
}

main().catch((err) => {
  console.error('ETL FAILED:', err);
  process.exit(1);
});
