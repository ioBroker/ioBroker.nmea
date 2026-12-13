const assert = require('node:assert/strict');
const { FromPgn } = require('@canboat/canboatjs');
const { dropImplausibleFields, isPlausibleDepth, MAX_DEPTH } = require('../build/lib/plausibility');

/**
 * PGN 128267 as canboatjs decodes it from an Actisense line
 *
 * @param raw raw value of the depth (0.01 m)
 */
function waterDepth(raw) {
    const buf = Buffer.alloc(8, 0xff);
    buf[0] = 1;
    buf.writeUInt32LE(raw >>> 0, 1);
    buf.writeInt16LE(250, 5); // offset 0.25 m
    const hex = Array.from(buf, b => b.toString(16).padStart(2, '0')).join(',');
    return new FromPgn({}).parseString(`2026-12-13T10:00:00.000Z,3,128267,35,255,8,${hex}`);
}

describe('plausibility of decoded values', () => {
    it('keeps a real depth', () => {
        const data = waterDepth(1234);
        assert.equal(data.fields.depth, 12.34);
        assert.deepEqual(dropImplausibleFields(data.pgn, data.fields), []);
        assert.equal(data.fields.depth, 12.34);
    });

    it('removes the depth of an echo sounder without bottom, which canboatjs decodes (0xFFFFFFFC)', () => {
        const data = waterDepth(0xfffffffc);
        assert.ok(data.fields.depth > 42_000_000, 'canboatjs takes it for a depth');
        assert.deepEqual(dropImplausibleFields(data.pgn, data.fields), ['depth']);
        assert.equal(data.fields.depth, undefined);
        assert.equal(data.fields.offset, 0.25, 'the other fields stay');
    });

    it('has nothing to remove for "not available" (0xFFFFFFFF), canboatjs leaves it out', () => {
        const data = waterDepth(0xffffffff);
        assert.equal(data.fields.depth, undefined);
        assert.deepEqual(dropImplausibleFields(data.pgn, data.fields), []);
    });

    it('checks depths only in PGN 128267', () => {
        const fields = { depth: 50_000_000 };
        assert.deepEqual(dropImplausibleFields(127250, fields), []);
        assert.equal(fields.depth, 50_000_000);
    });

    it('knows a plausible depth', () => {
        assert.equal(isPlausibleDepth(0), true);
        assert.equal(isPlausibleDepth(MAX_DEPTH), true);
        for (const value of [MAX_DEPTH + 1, 42949673.2, -1, NaN, Infinity, null, undefined, '5']) {
            assert.equal(isPlausibleDepth(value), false, String(value));
        }
    });
});
