const assert = require('node:assert/strict');
const { FromPgn, pgnToActisenseSerialFormat } = require('@canboat/canboatjs');
const { signalKValues } = require('../build/lib/signalK');

const parser = new FromPgn({});

/**
 * A PGN as the adapter gets it: encoded by canboatjs and decoded again
 *
 * @param pgn number of the PGN
 * @param fields the fields by their canboat ids
 */
function decoded(pgn, fields) {
    return parser.parseString(pgnToActisenseSerialFormat({ pgn, prio: 2, dst: 255, src: 35, fields }));
}

/**
 * The Signal K values of a PGN as an object path → value
 *
 * @param pgn number of the PGN
 * @param fields the fields by their canboat ids
 */
function values(pgn, fields) {
    return Object.fromEntries(signalKValues(decoded(pgn, fields)).map(item => [item.path, item.value]));
}

const near = (actual, expected, text) => assert.ok(Math.abs(actual - expected) < 1e-6, `${text}: ${actual}`);

describe('Signal K values of the PGNs', () => {
    it('speed through water and over ground (128259)', () => {
        const v = values(128259, { sid: 1, speedWaterReferenced: 3.5, speedGroundReferenced: 3.7 });
        assert.equal(v['navigation.speedThroughWater'], 3.5);
        assert.equal(v['navigation.speedOverGround'], 3.7);
    });

    it('depth below the transducer and its offset (128267)', () => {
        const v = values(128267, { sid: 1, depth: 12.34, offset: 0.25 });
        assert.equal(v['environment.depth.belowTransducer'], 12.34);
        assert.equal(v['environment.depth.surfaceToTransducer'], 0.25);
    });

    it('heading true and magnetic (127250)', () => {
        assert.equal(values(127250, { sid: 1, heading: 1.5, reference: 'True' })['navigation.headingTrue'], 1.5);
        const v = values(127250, { sid: 1, heading: 1.5, reference: 'Magnetic', variation: 0.05 });
        assert.equal(v['navigation.headingMagnetic'], 1.5);
        assert.equal(v['navigation.magneticVariation'], 0.05);
    });

    it('position (129025) and course over ground (129026)', () => {
        const pos = values(129025, { latitude: 38.7, longitude: 20.7 })['navigation.position'];
        near(pos.latitude, 38.7, 'latitude');
        near(pos.longitude, 20.7, 'longitude');
        const v = values(129026, { sid: 1, cogReference: 'True', cog: 2.1, sog: 2.5 });
        assert.equal(v['navigation.courseOverGroundTrue'], 2.1);
        assert.equal(v['navigation.speedOverGround'], 2.5);
    });

    it('wind with all references of canboat (130306)', () => {
        const wind = reference => values(130306, { sid: 1, windSpeed: 5, windAngle: 1, reference });
        assert.equal(wind('Apparent')['environment.wind.angleApparent'], 1);
        assert.equal(wind('Apparent')['environment.wind.speedApparent'], 5);
        assert.equal(wind('True (ground referenced to North)')['environment.wind.directionTrue'], 1);
        assert.equal(wind('Magnetic (ground referenced to Magnetic North)')['environment.wind.directionMagnetic'], 1);
        assert.equal(wind('True (water referenced)')['environment.wind.angleTrueWater'], 1);
        assert.equal(wind('True (water referenced)')['environment.wind.speedTrue'], 5);
        assert.equal(wind('True (boat referenced)')['environment.wind.angleTrueGround'], 1);
        assert.equal(wind('True (boat referenced)')['environment.wind.speedOverGround'], 5);
    });

    it('engine: revolutions in Hz, fuel rate in m³/s, trim as ratio (127488, 127489)', () => {
        const rapid = values(127488, { instance: 'Single Engine or Dual Engine Port', speed: 1800, tiltTrim: 10 });
        assert.equal(rapid['propulsion.0.revolutions'], 30);
        assert.equal(rapid['propulsion.0.drive.trimState'], 0.1);
        const v = values(127489, {
            instance: 'Dual Engine Starboard',
            oilTemperature: 360,
            fuelRate: 7.2,
            engineLoad: 50,
        });
        assert.equal(v['propulsion.1.oilTemperature'], 360);
        near(v['propulsion.1.fuel.rate'], 2e-6, 'fuel rate');
        assert.equal(v['propulsion.1.engineLoad'], 0.5);
    });

    it('tanks with the type names of Signal K and the capacity in m³ (127505)', () => {
        const v = values(127505, { instance: 1, type: 'Gray water', level: 50, capacity: 80 });
        assert.equal(v['tanks.wasteWater.1.currentLevel'], 0.5);
        assert.equal(v['tanks.wasteWater.1.capacity'], 0.08);
        assert.ok('tanks.freshWater.0.currentLevel' in values(127505, { instance: 0, type: 'Water', level: 20 }));
    });

    it('relative humidity as ratio (130313) and the date in ISO format (126992)', () => {
        const v = values(130313, { sid: 1, instance: 0, source: 'Inside', actualHumidity: 60 });
        assert.equal(v['environment.inside.relativeHumidity'], 0.6);
        const time = values(126992, { sid: 1, source: 'GPS', date: '2026.12.13', time: '10:13:54' });
        assert.match(time['navigation.datetime'], /^2026-12-13T10:13:54(\.\d+)?Z$/);
    });

    it('other vessels (AIS class A, 129038) in their own context', () => {
        const items = signalKValues(
            decoded(129038, {
                messageId: 'Scheduled Class A position report',
                userId: 211234560,
                latitude: 38.7,
                longitude: 20.7,
                sog: 3,
            }),
        );
        assert.ok(items.length > 0);
        for (const item of items) {
            assert.equal(item.context, 'vessels.urn:mrn:imo:mmsi:211234560');
        }
    });

    it('returns nothing for PGNs without a mapper', () => {
        assert.deepEqual(signalKValues({ pgn: 59904, src: 1, fields: { pgn: 60928 } }), []);
    });
});
