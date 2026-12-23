import { storybookTest } from '@storybook/addon-vitest/vitest-plugin'
import { playwright } from '@vitest/browser-playwright'
import path from 'node:path'
import { mergeConfig } from 'vite'
import { ConfigEnv, coverageConfigDefaults, defineConfig, type ViteUserConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default defineConfig((args: ConfigEnv): ViteUserConfig => {
  return mergeConfig(viteConfig(args), {
    test: {
      coverage: {
        // 'json-summary' is required for ci coverage report
        reporter: ['text', 'json', 'json-summary'],
        // enable coverage reports even if tests are failing
        reportOnFailure: true,
        include: ['src/**/*.{ts,tsx}'],
        exclude: [
          ...coverageConfigDefaults.exclude,
          // type declarations carry no runtime code
          '**/*.d.ts',
          // pure re-export barrel
          'src/components/earn/CreateFidelityBondDialog/index.ts',
          // test-only helpers and config
          'src/test/**',
          'src/i18n/testConfig.ts',
          'src/main.tsx',
        ],
        thresholds: {
          lines: 85,
          functions: 85,
          branches: 80,
          statements: 85,
        },
      },
      projects: [
        {
          extends: true,
          plugins: [
            // The plugin will run tests for the stories defined in your Storybook config
            // See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
            storybookTest({ configDir: path.resolve(import.meta.dirname, './.storybook') }),
          ],
          test: {
            name: 'storybook',
            browser: {
              enabled: true,
              headless: true,
              provider: playwright({}),
              instances: [{ browser: 'chromium' }],
            },
            setupFiles: ['.storybook/vitest.setup.ts'],
            // Set `isolate` to `false` to prevent frequent storybook errors.
            // ("Failed to fetch dynamically imported module" and "Cannot connect to the iframe")
            // See: https://storybook.js.org/docs/writing-tests/integrations/vitest-addon/index#why-do-my-tests-fail-in-ci-with-failed-to-fetch-dynamically-imported-module-or-cannot-connect-to-the-iframe
            isolate: false,
          },
        },
        {
          test: {
            name: 'unit',
            globals: true,
            environment: 'jsdom',
            // reuses jsdom per worker; not `vmThreads`: worker threads ignore `TZ` changes (`withTimeZone`)
            pool: 'vmForks',
            setupFiles: './vitest.setup.ts',
            include: ['**/*.test.{ts,tsx}'],
            exclude: ['**/*.slow.test.{ts,tsx}', 'node_modules', '.storybook', 'tests/**'],
          },
          resolve: {
            alias: {
              '@': path.resolve(import.meta.dirname, './src'),
            },
          },
        },
      ],
    },
  })
})
