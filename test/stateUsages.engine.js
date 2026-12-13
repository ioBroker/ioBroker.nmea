const assert = require('node:assert/strict');
const {
    answerStateUsages,
    collectStateUsages,
    filterStateUsages,
    StateUsageCache,
} = require('../build/lib/stateUsages');

const NAMESPACE = 'nmea.0';
const OBJECT_ID = 'system.adapter.nmea.0';
const LINK = '#tab-instances/config/system.adapter.nmea.0';

const CONFIG = {
    simulationEnabled: true,
    simulate: [
        { oid: 'hm-rpc.0.ABC.1.TEMPERATURE', type: 'temperature', subType: 'Outside Temperature' },
        { oid: '', type: 'humidity', subType: 'Inside' },
        { oid: 'mopeka.0.tank1.level', type: 'tank', subType: 'Fuel', instance: 1, capacity: 80 },
    ],
    auxPosition: ' javascript.0.boat.position ',
    chainLength: '0_userdata.0.anchor.chain',
};

describe('State usages of the settings', () => {
    it('lists the sources of the simulation, the auxiliary position and the chain length', () => {
        assert.deepEqual(collectStateUsages({ config: CONFIG, namespace: NAMESPACE }), [
            {
                id: 'hm-rpc.0.ABC.1.TEMPERATURE',
                access: ['read'],
                where: ['Simulation', 'Source 1 (Outside Temperature)'],
                objectId: OBJECT_ID,
                link: LINK,
            },
            {
                id: 'mopeka.0.tank1.level',
                access: ['read'],
                where: ['Simulation', 'Source 3 (Fuel)'],
                objectId: OBJECT_ID,
                link: LINK,
            },
            {
                id: 'javascript.0.boat.position',
                access: ['read', 'trigger'],
                where: ['Anchor', 'Auxiliary position state'],
                objectId: OBJECT_ID,
                link: LINK,
            },
            {
                id: '0_userdata.0.anchor.chain',
                access: ['read', 'write', 'trigger'],
                where: ['Anchor', 'Chain length state'],
                objectId: OBJECT_ID,
                link: LINK,
            },
        ]);
    });

    it('the sources of the simulation are not active while it is switched off', () => {
        const usages = collectStateUsages({ config: { ...CONFIG, simulationEnabled: false }, namespace: NAMESPACE });
        assert.deepEqual(
            usages.map(usage => [usage.id, usage.active]),
            [
                ['hm-rpc.0.ABC.1.TEMPERATURE', false],
                ['mopeka.0.tank1.level', false],
                ['javascript.0.boat.position', undefined],
                ['0_userdata.0.anchor.chain', undefined],
            ],
        );
    });

    it('translates the places and falls back to English', () => {
        const de = collectStateUsages({ config: CONFIG, namespace: NAMESPACE, lang: 'de' });
        assert.deepEqual(de[0].where, ['Simulation', 'Quelle 1 (Outside Temperature)']);
        assert.deepEqual(de[3].where, ['Anker', 'State der Kettenlänge']);
        const unknown = collectStateUsages({ config: CONFIG, namespace: NAMESPACE, lang: 'xx' });
        assert.deepEqual(unknown[3].where, ['Anchor', 'Chain length state']);
    });

    it('copes with empty and broken settings', () => {
        assert.deepEqual(collectStateUsages({ config: {}, namespace: NAMESPACE }), []);
        const broken = { simulate: [null, 'x', { oid: 5 }, { oid: 'a.0.b', type: 'pressure' }], chainLength: 7 };
        assert.deepEqual(
            collectStateUsages({ config: broken, namespace: NAMESPACE }).map(usage => [usage.id, usage.where[1]]),
            [['a.0.b', 'Source 4 (pressure)']],
        );
    });

    it('keeps only the requested IDs', () => {
        const usages = collectStateUsages({ config: CONFIG, namespace: NAMESPACE });
        assert.deepEqual(
            filterStateUsages(usages, ['0_userdata.0.anchor.chain', 'other.0.x']).map(usage => usage.id),
            ['0_userdata.0.anchor.chain'],
        );
        assert.equal(filterStateUsages(usages, []).length, 4);
    });

    it('answers the request of admin and builds the list once per language', () => {
        const cache = new StateUsageCache(CONFIG, NAMESPACE);
        const usagesOf = lang => cache.get(lang);
        const all = answerStateUsages(undefined, usagesOf);
        assert.equal(all.version, 1);
        assert.equal(all.usages.length, 4);
        assert.equal(answerStateUsages({ lang: 'en' }, usagesOf).usages[0], all.usages[0]);
        const some = answerStateUsages({ ids: ['mopeka.0.tank1.level', 5], lang: 'ru' }, usagesOf);
        assert.deepEqual(
            some.usages.map(usage => usage.where),
            [['Имитация', 'Источник 3 (Fuel)']],
        );
        const failed = answerStateUsages({}, () => {
            throw new Error('broken');
        });
        assert.deepEqual(failed, { version: 1, usages: [], error: 'broken' });
    });
});
