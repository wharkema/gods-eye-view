import assert from 'node:assert/strict';
import test from 'node:test';
import {
  brightenPixels,
  createMapLabelsLayer,
  mapLabelsSpec,
} from './index.js';

test('labels brighten colour and keep alpha', () => {
  const data = new Uint8ClampedArray([100, 200, 10, 128]);
  assert.deepEqual([...brightenPixels(data, 1.8)], [180, 255, 18, 128]);
});

test('labels come through the local CARTO proxy as an XYZ overlay', () => {
  const spec = mapLabelsSpec();
  assert.equal(spec.kind, 'xyz');
  assert.equal(spec.url, 'api/carto/labels/{z}/{x}/{y}.png');
  assert.equal(typeof spec.tileTransform, 'function');
});

test('the layer adds one imagery layer while enabled and removes it after', () => {
  let removed = 0;
  const added = [];
  const globe = {
    isGlobeVisible: () => true,
    imagery: {
      add(spec) {
        added.push(spec);
        return { remove: () => removed++ };
      },
    },
  };
  const layer = createMapLabelsLayer({ globeOf: () => globe });
  layer.init({});
  layer.enable();
  layer.enable();
  assert.equal(added.length, 1);
  assert.equal(layer.getStats().error, null);
  layer.disable();
  assert.equal(removed, 1);
  layer.destroy();
});
