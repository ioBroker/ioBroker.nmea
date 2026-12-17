const assert = require('node:assert/strict');
const Fusion = require('../build/lib/fusion').default;
const SeaTalkAutoPilot = require('../build/lib/seaTalkAutoPilot').default;
const NavicoAutoPilot = require('../build/lib/navicoAutopilot').default;
const { AnchorAlarm } = require('../build/lib/anchorAlarm');

const NAMESPACE = 'nmea.0';

/** An adapter that remembers the written states and the logged warnings */
function fakeAdapter() {
    const adapter = {
        namespace: NAMESPACE,
        written: [],
        warnings: [],
        log: {
            debug: () => {},
            info: () => {},
            warn: text => adapter.warnings.push(text),
            error: text => adapter.warnings.push(text),
        },
        setState: async (id, val, ack) => {
            adapter.written.push({
                id: id.startsWith(`${NAMESPACE}.`) ? id.substring(NAMESPACE.length + 1) : id,
                val,
                ack,
            });
        },
        setObjectNotExists: () => {},
        setObjectNotExistsAsync: async () => {},
        extendObjectAsync: async () => {},
        subscribeStates: () => {},
        unsubscribeStates: () => {},
        subscribeStatesAsync: async () => {},
        subscribeForeignStatesAsync: async () => {},
        getStateAsync: async () => null,
        /** The written values of a state as [val, ack] */
        writes: id => adapter.written.filter(w => w.id === id).map(w => [w.val, w.ack]),
    };
    return adapter;
}

/** A driver that remembers the sent frames */
function fakeDriver() {
    const driver = { frames: [], write: data => driver.frames.push(data) };
    return driver;
}

/** Let the confirmations without await reach the adapter */
const settle = () => new Promise(resolve => setImmediate(resolve));

/** A status of the stereo (PGN 130820) as canboatjs decodes it */
const status = (messageId, fields) => ({ pgn: 130820, src: 12, fields: { messageId, ...fields } });

const command = (id, val, ack = false) => [
    `${NAMESPACE}.${id}`,
    { val, ack, ts: Date.now(), lc: Date.now(), from: 'system.adapter.web.0' },
];

describe('Fusion media player confirms the commands', () => {
    let adapter;
    let driver;
    let fusion;

    beforeEach(async () => {
        adapter = fakeAdapter();
        driver = fakeDriver();
        fusion = new Fusion(adapter, {}, driver, 12);
        await fusion.onPGN(status('Power', { state: 'On' }));
        adapter.written = [];
    });

    it('confirms a button right after sending it', async () => {
        await fusion.onStateChange(...command('mediaPlayer.next', true));
        assert.equal(driver.frames.length, 1);
        assert.deepEqual(adapter.writes('mediaPlayer.next'), [[true, true]]);
    });

    it('ignores the confirmation itself (ack=true)', async () => {
        await fusion.onStateChange(...command('mediaPlayer.play', true, true));
        await fusion.onStateChange(...command('mediaPlayer.volume', 50, true));
        assert.equal(driver.frames.length, 0);
        assert.deepEqual(adapter.written, []);
    });

    it('confirms the volume with the value the stereo reports', async () => {
        await fusion.onStateChange(...command('mediaPlayer.volume', 79));
        assert.equal(driver.frames.length, 1);
        assert.deepEqual(adapter.writes('mediaPlayer.volume'), [], 'not before the stereo reports it');
        await fusion.onPGN(status('Volume', { zone1: 19, zone2: 0 }));
        assert.deepEqual(adapter.writes('mediaPlayer.volume'), [[79, true]]);
        assert.deepEqual(adapter.writes('mediaPlayer.zones.zone1'), [[79, true]]);
    });

    it('confirms mute and play state even if the report does not change', async () => {
        await fusion.onPGN(status('Mute', { mute: 'Mute Off' }));
        await fusion.onPGN(status('Track Info', { sourceId: 6, flags: 'Playing' }));
        adapter.written = [];

        await fusion.onStateChange(...command('mediaPlayer.mute', false));
        await fusion.onStateChange(...command('mediaPlayer.state', 2));
        await fusion.onPGN(status('Mute', { mute: 'Mute Off' }));
        await fusion.onPGN(status('Track Info', { sourceId: 6, flags: 'Playing' }));
        assert.deepEqual(adapter.writes('mediaPlayer.mute'), [[false, true]]);
        assert.deepEqual(adapter.writes('mediaPlayer.state'), [[2, true]]);
    });

    it('does not confirm commands to a switched-off stereo, but power on', async () => {
        await fusion.onPGN(status('Power', { state: 'Off' }));
        adapter.written = [];

        await fusion.onStateChange(...command('mediaPlayer.play', true));
        await fusion.onStateChange(...command('mediaPlayer.volume', 79));
        assert.deepEqual(adapter.writes('mediaPlayer.play'), []);
        assert.equal(adapter.warnings.length, 2);
        assert.match(adapter.warnings[0], /switched off/);

        adapter.warnings = [];
        await fusion.onStateChange(...command('mediaPlayer.power', true));
        assert.deepEqual(adapter.warnings, []);
        await fusion.onPGN(status('Power', { state: 'On' }));
        assert.deepEqual(adapter.writes('mediaPlayer.power'), [[true, true]]);
    });

    it('does not confirm a button while the stereo is not reachable', async () => {
        const unseen = new Fusion(adapter, {}, driver, 12);
        await unseen.onStateChange(...command('mediaPlayer.pause', true));
        assert.deepEqual(adapter.writes('mediaPlayer.pause'), []);
        assert.match(adapter.warnings[0], /not reachable/);
    });

    it('does not confirm an invalid value', async () => {
        await fusion.onStateChange(...command('mediaPlayer.volume', 'loud'));
        assert.equal(driver.frames.length, 0);
        assert.match(adapter.warnings[0], /invalid volume/);
    });
});

describe('SeaTalk autopilot confirms the commands', () => {
    let adapter;
    let driver;
    let values;
    let pilot;

    beforeEach(() => {
        adapter = fakeAdapter();
        driver = fakeDriver();
        values = {};
        pilot = new SeaTalkAutoPilot(adapter, {}, driver, values, 204);
    });

    it('confirms the mode when the pilot reports the same mode', async () => {
        pilot.onStateChange(...command('autoPilot.state', 1));
        assert.equal(driver.frames.length, 1);
        assert.deepEqual(adapter.writes('autoPilot.state'), []);
        pilot.onStateChange(...command('seatalkPilotMode.pilotMode', 'Auto, compass commanded', true));
        await settle();
        assert.deepEqual(adapter.writes('autoPilot.state'), [[1, true]]);
        // later reports of the unchanged mode are not written again
        pilot.onStateChange(...command('seatalkPilotMode.pilotMode', 'Auto, compass commanded', true));
        await settle();
        assert.deepEqual(adapter.writes('autoPilot.state'), [[1, true]]);
    });

    it('confirms the heading buttons after sending, but not without a known heading', async () => {
        pilot.onStateChange(...command('autoPilot.headingPlus10', true));
        await settle();
        assert.deepEqual(adapter.writes('autoPilot.headingPlus10'), []);
        assert.equal(driver.frames.length, 0);

        pilot.onStateChange(...command('seatalkPilotLockedHeading.targetHeadingMagneticTrue', 100, true));
        pilot.onStateChange(...command('autoPilot.headingPlus10', true));
        await settle();
        assert.equal(driver.frames.length, 1);
        assert.deepEqual(adapter.writes('autoPilot.headingPlus10'), [[true, true]]);
    });

    it('confirms the wind angle change once it was sent', async () => {
        pilot.onStateChange(...command('seatalkPilotMode.pilotMode', 'Wind', true));
        pilot.onStateChange(...command('autoPilot.windAngleChange', -10));
        await settle();
        assert.deepEqual(adapter.writes('autoPilot.windAngleChange'), [], 'no wind datum known yet');

        values['seatalkPilotWindDatum.windDatum'] = { val: 1.6, ts: Date.now() };
        pilot.onStateChange(...command('autoPilot.windAngleChange', -10));
        await settle();
        assert.equal(driver.frames.length, 1);
        assert.deepEqual(adapter.writes('autoPilot.windAngleChange'), [[-10, true]]);
    });
});

describe('Navico autopilot confirms the commands', () => {
    it('confirms the heading buttons and the mode reported by the pilot', async () => {
        const adapter = fakeAdapter();
        const driver = fakeDriver();
        const pilot = new NavicoAutoPilot(adapter, {}, driver, {}, 4);
        pilot.onStateChange(...command('simnetDeviceStatus.status', 'Manual', true));
        await settle();
        adapter.written = [];

        pilot.onStateChange(...command('autoPilot.headingMinus1', true));
        pilot.onStateChange(...command('autoPilot.state', 0));
        pilot.onStateChange(...command('simnetDeviceStatus.status', 'Manual', true));
        await settle();
        assert.equal(driver.frames.length, 2);
        assert.deepEqual(adapter.writes('autoPilot.headingMinus1'), [[true, true]]);
        assert.deepEqual(adapter.writes('autoPilot.state'), [[0, true]]);
    });
});

describe('Anchor alarm confirms the settings', () => {
    it('confirms the anchor position once and does not loop on its own confirmation', async () => {
        const adapter = fakeAdapter();
        const alarm = new AnchorAlarm(adapter, {}, null);
        await alarm.onStateChange(...command('anchorAlarm.anchorPosition', '38.69;20.70'));
        assert.deepEqual(adapter.writes('anchorAlarm.anchorPosition'), [['38.69;20.7', true]]);
        await alarm.onStateChange(...command('anchorAlarm.anchorPosition', '38.69;20.7', true));
        assert.deepEqual(adapter.writes('anchorAlarm.anchorPosition'), [['38.69;20.7', true]]);
    });

    it('does not confirm an invalid radius', async () => {
        const adapter = fakeAdapter();
        const alarm = new AnchorAlarm(adapter, {}, null);
        await alarm.onStateChange(...command('anchorAlarm.alarmRadius', -5));
        assert.deepEqual(adapter.writes('anchorAlarm.alarmRadius'), []);
        assert.match(adapter.warnings[0], /invalid alarm radius/);
    });
});
