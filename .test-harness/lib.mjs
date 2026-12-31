import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'

// ---------------------------------------------------------------------------
// Ambiente
// ---------------------------------------------------------------------------
const envText = readFileSync('.env.local', 'utf8')
const env = {}
for (const line of envText.split(/\r?\n/)) {
  const m = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
  if (m) env[m[1]] = m[2].trim()
}
const URL = env.VITE_SUPABASE_URL
const ANON = env.VITE_SUPABASE_ANON_KEY
const SERVICE = process.env.SERVICE_ROLE_KEY
if (!URL || !ANON || !SERVICE) {
  console.error('Faltam credenciais: defina SERVICE_ROLE_KEY no ambiente.')
  process.exit(1)
}

const OWNER_EMAIL = 'tfungaro@tjsp.jus.br'
const OWNER_PASS = '384601'
const EDITOR_EMAIL = 'dpestilli@tjsp.jus.br'
const EDITOR_PASS = '372152'
const VIEWER_EMAIL = 'visor.teste@tjsp.jus.br'
const VIEWER_PASS = 'ViewerTeste123'

// ---------------------------------------------------------------------------
// Infra de teste
// ---------------------------------------------------------------------------
const results = []
let currentGroup = ''
let failures = 0

function group(name) {
  currentGroup = name
  console.log('\n=========== ' + name + ' ===========')
}

async function check(id, desc, fn) {
  try {
    const detail = await fn()
    results.push({ id, group: currentGroup, desc, status: 'PASS', detail: detail ?? '' })
    console.log('PASS  ' + id + '  ' + desc + (detail ? '  ::  ' + detail : ''))
  } catch (err) {
    failures += 1
    const msg = err && err.message ? err.message : String(err)
    results.push({ id, group: currentGroup, desc, status: 'FAIL', detail: msg })
    console.log('FAIL  ' + id + '  ' + desc + '  ::  ' + msg)
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}
function assertEq(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error(msg + ' | esperado: ' + JSON.stringify(expected) + ' | obtido: ' + JSON.stringify(actual))
  }
}
function assertHas(haystack, needle, msg) {
  const h = String(haystack).toLowerCase()
  if (!h.includes(String(needle).toLowerCase())) {
    throw new Error(msg + ' | esperado conter "' + needle + '" | obtido: ' + haystack)
  }
}
async function expectError(promise, needle, msg) {
  const { error } = await promise
  assert(error !== null, msg + ' | esperava erro, mas a chamada foi bem-sucedida')
  assertHas(error.message, needle, msg + ' | mensagem de erro inesperada')
  return error.message
}

const admin = createClient(URL, SERVICE, {
  db: { schema: 'gantt' },
  auth: { persistSession: false, autoRefreshToken: false },
})

function acting(accessToken) {
  return createClient(URL, ANON, {
    db: { schema: 'gantt' },
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: 'Bearer ' + accessToken } },
  })
}

async function signIn(email, password) {
  const c = createClient(URL, ANON, { db: { schema: 'gantt' }, auth: { persistSession: false } })
  const { data, error } = await c.auth.signInWithPassword({ email, password })
  if (error) throw new Error(email + ': ' + error.message)
  return {
    email,
    id: data.user.id,
    token: data.session.access_token,
    client: acting(data.session.access_token),
  }
}

// ---------------------------------------------------------------------------
// Utilidades de dados
// ---------------------------------------------------------------------------
const created = { projects: [], compositions: [], users: [], tasks: [], annotations: [] }

async function makeProject(session, name, description) {
  const { data, error } = await session.client
    .from('projects')
    .insert({ owner_id: session.id, name, description })
    .select('*')
    .single()
  if (error) throw new Error('criar projeto: ' + error.message)
  created.projects.push(data.id)
  return data
}

async function makeTask(session, projectId, patch = {}) {
  const { data, error } = await session.client
    .from('tasks')
    .insert({
      project_id: projectId,
      parent_id: null,
      name: patch.name ?? 'Atividade de teste',
      description: patch.description ?? '',
      start_date: patch.start_date ?? '2026-01-05',
      end_date: patch.end_date ?? '2026-01-20',
      progress: patch.progress ?? 0,
      color: patch.color ?? '#2563eb',
      position: patch.position ?? 0,
      is_milestone: patch.is_milestone ?? false,
      sector_name: patch.sector_name ?? null,
      responsible_name: patch.responsible_name ?? null,
    })
    .select('*')
    .single()
  if (error) throw new Error('criar tarefa: ' + error.message)
  return data
}

export {
  admin, acting, signIn, check, group, assert, assertEq, assertHas, expectError,
  results, created, makeProject, makeTask, failures,
  OWNER_EMAIL, OWNER_PASS, EDITOR_EMAIL, EDITOR_PASS, VIEWER_EMAIL, VIEWER_PASS, URL, ANON, SERVICE,
}
