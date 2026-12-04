/**
 * Map Labels — town, neighbourhood and street names over the live globe.
 *
 * Google's Photorealistic 3D Tiles ship without cartographic labels, so this
 * drapes a transparent label-only raster (OpenStreetMap data rendered by CARTO)
 * on whatever surface the map stack offers: the 3D tileset, or the globe on a
 * 2D/keyless stack. Like the open map overlays (src/data/osmOverlays.js), it
 * is an imagery layer of the renderer's globe port.
 *
 * CARTO serves raster tiles only with a key since 25 September 2026; the tiles
 * come through the same-origin proxy (server/wharkema/cartoLabels.js), which
 * adds CARTO_API_KEY server-side. The relative URL also works under a sub-path.
 *
 * Attribution: © OpenStreetMap contributors, © CARTO.
 */
import { NO_IMAGERY_HOST } from '../../maps/imageryHost.js';
import { findGlobe } from '../../render/rendererOf.js';

/** Label-only raster through the local proxy. */
const CARTO_LABELS_URL = 'api/carto/labels/{z}/{x}/{y}.png';
/** CARTO serves these to z20; asking past it returns 404s, not sharper text. */
const CARTO_MAX_ZOOM = 20;
/**
 * CARTO draws the names light grey on a dark halo. Brightening every channel
 * clips the grey type to white while the halo stays dark — white names that
 * still read on bright roofs.
 */
export const LABEL_BRIGHTNESS = 1.8;

/**
 * Brighten RGBA pixels in place, alpha untouched.
 * @param {Uint8ClampedArray} data
 * @param {number} [factor]
 */
export function brightenPixels(data, factor = LABEL_BRIGHTNESS) {
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i] * factor;
    data[i + 1] = data[i + 1] * factor;
    data[i + 2] = data[i + 2] * factor;
  }
  return data;
}

/** A decoded tile, brightened; the tile itself where no canvas is at hand. */
async function brightenTile(_tile, image) {
  if (typeof OffscreenCanvas !== 'function') return image;
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  if (!context) return image;
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, image.width, image.height);
  brightenPixels(pixels.data);
  context.putImageData(pixels, 0, 0);
  image.close?.();
  return createImageBitmap(canvas);
}

/** The imagery spec of the labels. */
export function mapLabelsSpec() {
  return {
    kind: 'xyz',
    url: CARTO_LABELS_URL,
    maxLevel: CARTO_MAX_ZOOM,
    credit: { text: '© OpenStreetMap contributors, © CARTO' },
    tileTransform: brightenTile,
  };
}

/** @returns {object} A data layer for the DataLayerManager. */
export function createMapLabelsLayer({ globeOf = findGlobe } = {}) {
  let viewer = null;
  let mapStack = null;
  let unsubscribeMap = null;
  let enabled = false;
  let surface = 'none';
  /** The imagery layer this instance owns while enabled. */
  let owned = null;

  function drapeSurface() {
    const recorded = mapStack?.getDrapeSurface?.();
    if (recorded) return recorded;
    return globeOf(viewer)?.isGlobeVisible?.() === true ? 'globe' : 'none';
  }

  function sync() {
    if (!viewer) return;
    surface = enabled ? drapeSurface() : 'none';
    if (!enabled) {
      owned?.remove();
      owned = null;
    } else if (!owned) {
      // Added last, so it draws above the map stack's base imagery.
      owned = globeOf(viewer)?.imagery.add(mapLabelsSpec()) ?? null;
    }
  }

  return {
    id: 'map-labels',
    name: 'Map Labels',
    icon: '🏷️',
    source: 'OpenStreetMap / CARTO',
    // Raster imagery streams itself; nothing to poll.
    updateInterval: 0,
    init(nextViewer) {
      viewer = nextViewer;
    },
    attachMapStackController(controller) {
      unsubscribeMap?.();
      unsubscribeMap = null;
      mapStack = controller || null;
      const off = controller?.subscribe?.(() => {
        if (enabled) sync();
      });
      unsubscribeMap = typeof off === 'function' ? off : null;
    },
    enable() {
      enabled = true;
      sync();
    },
    disable() {
      enabled = false;
      sync();
    },
    update() {
      return true;
    },
    getStats() {
      if (enabled && !unsubscribeMap) surface = drapeSurface();
      if (enabled && !owned) sync();
      return {
        count: enabled ? 1 : 0,
        error: enabled && surface === 'none' ? NO_IMAGERY_HOST : null,
        detail: 'Town, neighbourhood & street names (OSM / CARTO)',
      };
    },
    destroy() {
      enabled = false;
      owned?.remove();
      owned = null;
      unsubscribeMap?.();
      unsubscribeMap = null;
      mapStack = null;
      viewer = null;
      surface = 'none';
    },
  };
}
