// Copies the built site (dist/) into client/, the folder Zoho Catalyst deploys.
// Web Client Hosting reads client/client-package.json; a Slate app linked to client/
// (framework "static") keeps its settings in client/.catalyst, which is left alone here.
import { cpSync, existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const client = join(root, 'client')
const KEEP = new Set(['.catalyst', 'cli-config.json', '.catalystignore'])

if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html is missing: run npm run build first.')
  process.exit(1)
}

if (existsSync(client)) {
  for (const name of readdirSync(client)) {
    if (!KEEP.has(name)) rmSync(join(client, name), { recursive: true, force: true })
  }
}
cpSync(dist, client, { recursive: true })

writeFileSync(
  join(client, 'client-package.json'),
  JSON.stringify(
    {
      name: 'studio-loom-demo',
      version: '1.0.0',
      description: 'Studio Loom clothing store demo (runs in the browser, no backend)',
      homepage: 'index.html',
      '404': '404.html',
    },
    null,
    2,
  ) + '\n',
)
console.log('client/ is ready for Zoho Catalyst.')
