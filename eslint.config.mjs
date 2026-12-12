import config from '@iobroker/eslint-config';

export default [
    ...config,
    {
        languageOptions: {
            parserOptions: {
                projectService: {
                    allowDefaultProject: ['*.js', '*.mjs'],
                },
                tsconfigRootDir: import.meta.dirname,
            },
        },
    },
    {
        // disable temporary the rule 'jsdoc/require-param' and enable 'jsdoc/require-jsdoc'
        rules: {
            'jsdoc/require-jsdoc': 'off',
            'jsdoc/require-param': 'off',
        },
    },
    {
        ignores: [
            '*.mjs',
            'test/**/*.*',
            'admin/**/*.*',
            'build/**/*.*',
            'widgets/**/*.*',
            'tasks.mts',
            'src-widgets/**/*.*',
            // The sub-projects have their own ESLint runs; their flat-config files are not part of
            // the root TypeScript project service and must not be linted by the root config.
            'src-admin/*.mjs',
            'src-admin/build/**/*.*',
            'src-admin/.__mf__temp/**/*.*',
            'src-admin/node_modules/**/*.*',
            'src-devices/*.mjs',
            'src-devices/build/**/*.*',
            'src-devices/.__mf__temp/**/*.*',
            'src-devices/node_modules/**/*.*',
            // own eslint config: `npm run lint:wc`
            'src-webcomponents/**/*',
            // ioBroker test installation created by `npm test`
            'tmp/**/*',
        ],
    },
    {
        files: ['src/lib/*.ts', 'src/*.ts'],
    },
];
