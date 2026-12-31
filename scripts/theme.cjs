const { buildSync } = require('../cs-hud-config/node_modules/esbuild')
buildSync({
  entryPoints: ['hud/js/hct-team-theme-source.js'],
  outfile: 'hud/js/hct-team-theme.js',
  bundle: true,
  platform: 'browser',
  format: 'iife',
  banner: {js:'// Generated via npm run build:theme. Includes Google Material Color Utilities (Apache-2.0).'}
})
