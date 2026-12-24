// Keep the static site independent of any particular hosting provider.
import {copyFile, mkdir} from 'node:fs/promises'
import {files} from './assets.mjs'

await mkdir('dist/web', {recursive:true})
for (const path of [...Object.keys(files), 'LICENSE', 'LICENSE-BLOOD', 'LICENSE-OCTICONS']) {
  await copyFile(path, 'dist/'+path)
}
