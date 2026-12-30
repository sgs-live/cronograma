/**
 * Publica o build do Cronograma no GitHub Pages sem depender do Actions.
 *
 * O Pages deste repositorio pode ser servido a partir de uma branch
 * ("build_type: legacy"): o conteudo de dist/ vira a raiz da branch
 * gh-pages. Como a branch e um branch comum, o site pode ser publicado com
 * git, localmente ou no CI.
 *
 * A montagem da commit usa os comandos de plumbing do git com um indice
 * separado: a arvore de trabalho atual nao e tocada.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '..')
const dist = join(repo, 'dist')
const branch = process.env.PAGES_BRANCH || 'gh-pages'
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: repo,
    encoding: 'utf8',
    stdio: 'inherit',
    ...options,
  })
}

function capture(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: repo,
    encoding: 'utf8',
    ...options,
  }).trim()
}

console.log('[deploy] build')
// No Windows o npm e um .cmd: o Node 22 exige o shell para executa-lo.
run(npm, ['run', 'build'], { shell: process.platform === 'win32' })

// Indice e work tree separados: nada da arvore de trabalho e alterado.
const index = join(mkdtempSync(join(tmpdir(), 'cronograma-pages-')), 'index')
const env = { ...process.env, GIT_INDEX_FILE: index, GIT_WORK_TREE: dist }

console.log('[deploy] monta a arvore de ' + dist)
capture('git', ['read-tree', '--empty'], { env })
capture('git', ['add', '-A', '--', ':/'], { env })

// .nojekyll: o Jekyll nao deve ignorar arquivos comecados por underscore.
const nojekyll = capture('git', ['hash-object', '-w', '--stdin'], {
  env,
  input: '',
})
capture('git', ['update-index', '--add', '--cacheinfo', '100644,' + nojekyll + ',.nojekyll'], { env })

const tree = capture('git', ['write-tree'], { env })
const head = capture('git', ['rev-parse', 'HEAD'], { env })
const message = 'deploy: publica o build do Cronograma\n\nOrigem: ' + head
const commit = capture('git', ['commit-tree', tree, '-m', message], { env })

console.log('[deploy] envia para origin/' + branch)
// A branch e um artefato de publicacao: cada deploy substitui o conteudo
// anterior. O commit nao tem ancestry (a arvore muda a cada build), entao o
// envio precisa ser forcado para nao falhar como "non-fast-forward".
run('git', ['push', '--force', 'origin', commit + ':refs/heads/' + branch])

console.log('[deploy] pronto: ' + commit.slice(0, 7) + ' em ' + branch)
rmSync(index, { force: true })
