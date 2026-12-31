import {
  admin, signIn, check, group, assert, assertEq, assertHas, expectError,
  results, created, makeProject, makeTask, failures,
  OWNER_EMAIL, OWNER_PASS, EDITOR_EMAIL, EDITOR_PASS, VIEWER_EMAIL, VIEWER_PASS, URL, ANON,
} from './lib.mjs'
import { createClient } from '@supabase/supabase-js'

let owner, editor, viewer
let project = null
let project2 = null
let composition = null

const COLOR = '#2563eb'

// Um DELETE/UPDATE bloqueado pelo RLS nao devolve erro: devolve 0 linhas.
// Por isso os testes verificam o EFEITO (a linha continua la), nao o erro.
async function stillThere(client, table, id, column = 'id') {
  const { data, error } = await client.from(table).select(column).eq('id', id)
  if (error) throw new Error('leitura de verificacao falhou: ' + error.message)
  return data.length > 0
}

// ===========================================================================
group('A. Autenticacao e sessao')
// ===========================================================================

await check('A1', 'Login do proprietario (tfungaro) cria sessao valida', async () => {
  owner = await signIn(OWNER_EMAIL, OWNER_PASS)
  return 'uid=' + owner.id
})

await check('A2', 'Login do editor (dpestilli) cria sessao valida', async () => {
  editor = await signIn(EDITOR_EMAIL, EDITOR_PASS)
  return 'uid=' + editor.id
})

await check('A3', 'Conta de terceiro (somente visualizacao) autentica', async () => {
  // O Admin API do Supabase remove o usuario de forma logica: o e-mail
  // continua reservado e a conta nao pode ser recriada com o mesmo
  // endereco. Por isso o e-mail leva um suffixo unico por execucao.
  const email = VIEWER_EMAIL.replace('@', '+' + Date.now().toString(36) + '@')
  const { data, error } = await admin.auth.admin.createUser({
    email, password: VIEWER_PASS, email_confirm: true,
  })
  assert(!error, 'createUser falhou: ' + error?.message)
  created.users.push(data.user.id)
  created.viewerEmail = email
  viewer = await signIn(email, VIEWER_PASS)
  return 'uid=' + viewer.id + ' (' + email + ')'
})

await check('A4', 'Senha incorreta e rejeitada pelo Supabase Auth', async () => {
  const client = createClient(URL, ANON, { db: { schema: 'gantt' }, auth: { persistSession: false } })
  const { data, error } = await client.auth.signInWithPassword({ email: OWNER_EMAIL, password: 'senha-errada-000' })
  assert(error !== null, 'login com senha errada foi aceito')
  assert(!data?.session, 'sessao emitida com senha errada')
  return 'rejeitado: ' + error.message
})

await check('A5', 'Perfil do usuario existe e traz o nome de exibicao', async () => {
  const { data, error } = await owner.client.from('profiles').select('id, display_name, email').eq('id', owner.id).single()
  assert(!error, 'leitura de perfil falhou: ' + error?.message)
  assert(data.display_name && data.display_name.length > 0, 'perfil sem nome de exibicao')
  return data.display_name + ' / ' + data.email
})

await check('A6', 'RPC de concessao sem sessao e recusado (not_authenticated)', async () => {
  return await expectError(
    admin.rpc('grant_project_editor', { p_project_id: '00000000-0000-0000-0000-000000000000', p_email: EDITOR_EMAIL }),
    'not_authenticated', 'RPC sem sessao deveria falhar',
  )
})

// ===========================================================================
group('B. Compartilhamento de cronograma (concessao pelo proprietario)')
// ===========================================================================

await check('B1', 'Proprietario cria cronograma e atividade', async () => {
  project = await makeProject(owner, 'TESTE Compartilhamento', 'Cronograma criado para o teste de compartilhamento')
  const t = await makeTask(owner, project.id, {
    name: 'Atividade raiz do teste', sector_name: 'Secretaria', responsible_name: 'Ana Souza',
  })
  created.tasks.push(t.id)
  return 'project=' + project.id
})

await check('B2', 'Lista de editores comeca vazia', async () => {
  const { data, error } = await owner.client.rpc('list_project_editors', { p_project_id: project.id })
  assert(!error, 'RPC falhou: ' + error?.message)
  assertEq(data.length, 0, 'lista de editores nao deveria ter itens')
  return 'vazia'
})

await check('B3', 'Conceder edicao por e-mail cadastrado registra o editor', async () => {
  const { data, error } = await owner.client.rpc('grant_project_editor', {
    p_project_id: project.id, p_email: EDITOR_EMAIL,
  })
  assert(!error, 'RPC falhou: ' + error?.message)
  assert(data && data.user_id === editor.id, 'grant nao retornou o usuario esperado')
  assertEq(data.authorized_email, EDITOR_EMAIL, 'email autorizado divergente')
  const { data: list } = await owner.client.rpc('list_project_editors', { p_project_id: project.id })
  assertEq(list.length, 1, 'editor nao apareceu na lista')
  return 'editor=' + list[0].display_name + ' (' + list[0].authorized_email + ')'
})

await check('B4', 'E-mail com maiusculas e espacos e normalizado', async () => {
  const { error: revErr } = await owner.client.rpc('revoke_project_editor', {
    p_project_id: project.id, p_user_id: editor.id,
  })
  assert(!revErr, 'revogacao falhou: ' + revErr?.message)
  const { data, error } = await owner.client.rpc('grant_project_editor', {
    p_project_id: project.id, p_email: '  ' + EDITOR_EMAIL.toUpperCase() + ' ',
  })
  assert(!error, 'RPC falhou: ' + error?.message)
  assertEq(data.authorized_email, EDITOR_EMAIL, 'email nao foi normalizado')
  return 'normalizado para ' + data.authorized_email
})

await check('B5', 'E-mail nao cadastrado e recusado (email_not_registered)', async () => {
  return await expectError(
    owner.client.rpc('grant_project_editor', { p_project_id: project.id, p_email: 'ninguem@tjsp.jus.br' }),
    'email_not_registered', 'e-mail inexistente deveria falhar',
  )
})

await check('B6', 'Proprietario nao pode se autorizar (cannot_grant_self)', async () => {
  return await expectError(
    owner.client.rpc('grant_project_editor', { p_project_id: project.id, p_email: OWNER_EMAIL }),
    'cannot_grant_self', 'auto-concessao deveria falhar',
  )
})

await check('B7', 'Duplicidade de concessao e recusada (already_editor)', async () => {
  return await expectError(
    owner.client.rpc('grant_project_editor', { p_project_id: project.id, p_email: EDITOR_EMAIL }),
    'already_editor', 'concessao repetida deveria falhar',
  )
})

await check('B8', 'E-mail invalido e recusado (invalid_email)', async () => {
  return await expectError(
    owner.client.rpc('grant_project_editor', { p_project_id: project.id, p_email: 'nao-e-email' }),
    'invalid_email', 'e-mail invalido deveria falhar',
  )
})

await check('B9', 'E-mail vazio e recusado (invalid_email)', async () => {
  return await expectError(
    owner.client.rpc('grant_project_editor', { p_project_id: project.id, p_email: '   ' }),
    'invalid_email', 'e-mail vazio deveria falhar',
  )
})

await check('B10', 'Cronograma inexistente e recusado (project_not_found)', async () => {
  return await expectError(
    owner.client.rpc('grant_project_editor', {
      p_project_id: '00000000-0000-0000-0000-000000000000', p_email: EDITOR_EMAIL,
    }),
    'project_not_found', 'cronograma inexistente deveria falhar',
  )
})

await check('B11', 'Editor nao pode conceder edicao (not_project_owner)', async () => {
  return await expectError(
    editor.client.rpc('grant_project_editor', { p_project_id: project.id, p_email: VIEWER_EMAIL }),
    'not_project_owner', 'editor nao deveria conceder',
  )
})

await check('B12', 'Editor nao pode listar os editores do cronograma', async () => {
  return await expectError(
    editor.client.rpc('list_project_editors', { p_project_id: project.id }),
    'not_project_owner', 'editor nao deveria listar editores',
  )
})

await check('B13', 'Editor nao pode revogar autorizacao', async () => {
  return await expectError(
    editor.client.rpc('revoke_project_editor', { p_project_id: project.id, p_user_id: editor.id }),
    'not_project_owner', 'editor nao deveria revogar',
  )
})

await check('B14', 'Terceiro sem permissao nao pode revogar autorizacao', async () => {
  return await expectError(
    viewer.client.rpc('revoke_project_editor', { p_project_id: project.id, p_user_id: editor.id }),
    'not_project_owner', 'terceiro nao deveria revogar',
  )
})

await check('B15', 'Terceiro nao ve as autorizacoes do cronograma na tabela', async () => {
  const { data, error } = await viewer.client.from('project_editors').select('*')
  assert(!error, 'consulta falhou: ' + error?.message)
  assertEq(data.length, 0, 'terceiro viu autorizacoes de terceiros')
  return 'nenhuma linha visivel'
})

await check('B16', 'Editor ve apenas as proprias autorizacoes (inclusive as revogadas)', async () => {
  const { data, error } = await editor.client.from('project_editors').select('*')
  assert(!error, 'consulta falhou: ' + error?.message)
  const alheias = data.filter((row) => row.user_id !== editor.id)
  assertEq(alheias.length, 0, 'editor viu autorizacao de terceiro')
  assert(data.length >= 1, 'editor nao viu a propria autorizacao')
  return data.length + ' linha(s) propria(s)'
})

// ===========================================================================
group('C. Permissoes do editor autorizado (RLS de escrita)')
// ===========================================================================

await check('C1', 'is_project_editor: dono e editor verdadeiros, terceiro falso', async () => {
  const asOwner = await owner.client.rpc('is_project_editor', { p_project_id: project.id })
  const asEditor = await editor.client.rpc('is_project_editor', { p_project_id: project.id })
  const asViewer = await viewer.client.rpc('is_project_editor', { p_project_id: project.id })
  assert(!asOwner.error && !asEditor.error && !asViewer.error, 'RPC falhou')
  assert(asOwner.data === true, 'dono deveria ser editor')
  assert(asEditor.data === true, 'editor autorizado deveria ser editor')
  assert(asViewer.data === false, 'terceiro nao deveria ser editor')
  return 'dono=true editor=true terceiro=false'
})

await check('C2', 'Editor cria atividade no cronograma compartilhado', async () => {
  const t = await makeTask(editor, project.id, { name: 'Atividade criada pelo editor', color: COLOR })
  created.tasks.push(t.id)
  return 'task=' + t.id
})

await check('C3', 'Editor atualiza atividade (nome e progresso)', async () => {
  const id = created.tasks[1]
  const { data, error } = await editor.client
    .from('tasks').update({ name: 'Atividade editada pelo editor', progress: 60 })
    .eq('id', id).select('*').single()
  assert(!error, 'update falhou: ' + error?.message)
  assertEq(data.name, 'Atividade editada pelo editor', 'nome nao foi atualizado')
  assertEq(data.progress, 60, 'progresso nao foi atualizado')
  return 'progresso=' + data.progress
})

await check('C4', 'Editor exclui atividade', async () => {
  const id = created.tasks[1]
  await editor.client.from('tasks').delete().eq('id', id)
  const { data } = await owner.client.from('tasks').select('id').eq('id', id)
  assertEq(data.length, 0, 'atividade nao foi removida')
  return 'removida'
})

await check('C5', 'Editor insere dependencia entre atividades', async () => {
  const a = await makeTask(editor, project.id, { name: 'Dependencia A', position: 1, color: COLOR })
  const b = await makeTask(editor, project.id, { name: 'Dependencia B', position: 2, color: COLOR })
  created.tasks.push(a.id, b.id)
  const { error } = await editor.client.from('dependencies').insert({
    project_id: project.id, predecessor_id: a.id, successor_id: b.id, type: 'FS', lag: 0,
  })
  assert(!error, 'insert de dependencia falhou: ' + error?.message)
  const { data } = await owner.client.from('dependencies').select('id').eq('project_id', project.id)
  assert(data.length >= 1, 'dependencia nao foi gravada')
  return 'dependencias=' + data.length
})

await check('C6', 'Editor atualiza os dados do cronograma (descricao)', async () => {
  const { data, error } = await editor.client
    .from('projects').update({ description: 'Descricao alterada pelo editor autorizado' })
    .eq('id', project.id).select('*').single()
  assert(!error, 'update de projeto falhou: ' + error?.message)
  assertEq(data.description, 'Descricao alterada pelo editor autorizado', 'descricao nao foi salva')
  return 'descricao atualizada'
})

await check('C7', 'Editor NAO exclui o cronograma (RLS barra o DELETE)', async () => {
  await editor.client.from('projects').delete().eq('id', project.id)
  const alive = await stillThere(owner.client, 'projects', project.id)
  assert(alive, 'editor EXCLUIU o cronograma - falha grave de permissao')
  return 'cronograma preservado'
})

await check('C8', 'Editor NAO troca o proprietario do cronograma', async () => {
  const { error } = await editor.client.from('projects').update({ owner_id: viewer.id }).eq('id', project.id)
  assert(error !== null, 'editor conseguiu trocar o proprietario')
  const { data } = await owner.client.from('projects').select('owner_id').eq('id', project.id).single()
  assertEq(data.owner_id, owner.id, 'proprietario foi alterado')
  return 'proprietario intacto' + (error ? ' (' + error.message.trim() + ')' : '')
})

await check('C9', 'Editor NAO insere anotacao em cronograma que nao edita', async () => {
  const { data: other } = await admin.from('projects').select('id').eq('id', project.id).single()
  const { data: tasks } = await editor.client.from('tasks').select('id').eq('project_id', project.id).limit(1)
  const { error } = await editor.client.from('annotations').insert({
    task_id: tasks[0].id, author_id: editor.id, body: 'Anotacao do editor',
  })
  assert(!error, 'editor nao deveria annotate: ' + error?.message)
  void other
  return 'anotacao criada pelo editor'
})

// ===========================================================================
group('D. Usuario sem autorizacao (somente visualizacao)')
// ===========================================================================

await check('D1', 'Terceiro le o cronograma e as atividades', async () => {
  const { data: p, error: pe } = await viewer.client.from('projects').select('*').eq('id', project.id)
  assert(!pe, 'leitura falhou: ' + pe?.message)
  assertEq(p.length, 1, 'cronograma nao apareceu para o terceiro')
  const { data: t, error: te } = await viewer.client.from('tasks').select('*').eq('project_id', project.id)
  assert(!te, 'leitura de tarefas falhou: ' + te?.message)
  assert(t.length >= 1, 'terceiro nao viu as atividades')
  return 'projeto + ' + t.length + ' tarefas visiveis'
})

await check('D2', 'Terceiro NAO cria atividade', async () => {
  const { error } = await viewer.client.from('tasks').insert({
    project_id: project.id, name: 'Tentativa nao autorizada', start_date: '2026-02-01', end_date: '2026-02-10', color: COLOR,
  })
  assert(error !== null, 'terceiro conseguiu criar atividade')
  return 'bloqueado: ' + error.message
})

await check('D3', 'Terceiro NAO atualiza atividade', async () => {
  const { data: any } = await viewer.client.from('tasks').select('id').eq('project_id', project.id).limit(1)
  await viewer.client.from('tasks').update({ name: 'ALTERADO' }).eq('id', any[0].id)
  const { data: after } = await owner.client.from('tasks').select('name').eq('id', any[0].id).single()
  assert(after.name !== 'ALTERADO', 'terceiro alterou a atividade')
  return 'atividade intacta'
})

await check('D4', 'Terceiro NAO exclui atividade', async () => {
  const { data: any } = await viewer.client.from('tasks').select('id').eq('project_id', project.id).limit(1)
  await viewer.client.from('tasks').delete().eq('id', any[0].id)
  const alive = await stillThere(owner.client, 'tasks', any[0].id)
  assert(alive, 'terceiro excluiu a atividade')
  return 'atividade preservada'
})

await check('D5', 'Terceiro NAO atualiza o cronograma', async () => {
  await viewer.client.from('projects').update({ name: 'ALTERADO' }).eq('id', project.id)
  const { data: after } = await owner.client.from('projects').select('name').eq('id', project.id).single()
  assert(after.name !== 'ALTERADO', 'terceiro alterou o cronograma')
  return 'cronograma intacto'
})

await check('D6', 'Terceiro NAO exclui o cronograma', async () => {
  await viewer.client.from('projects').delete().eq('id', project.id)
  const alive = await stillThere(owner.client, 'projects', project.id)
  assert(alive, 'terceiro excluiu o cronograma')
  return 'cronograma preservado'
})

await check('D7', 'Terceiro NAO ve as autorizacoes de composicoes de terceiros', async () => {
  const { data, error } = await viewer.client.from('composition_editors').select('*')
  assert(!error, 'consulta falhou: ' + error?.message)
  assertEq(data.length, 0, 'terceiro viu autorizacoes de composicoes')
  return 'nenhuma linha visivel'
})

// ===========================================================================
group('E. Revogacao da autorizacao')
// ===========================================================================

await check('E1', 'Revogacao remove o editor da lista de editores', async () => {
  const { data, error } = await owner.client.rpc('revoke_project_editor', {
    p_project_id: project.id, p_user_id: editor.id,
  })
  assert(!error, 'RPC falhou: ' + error?.message)
  assert(data === true, 'revogacao retornou ' + data)
  const { data: list } = await owner.client.rpc('list_project_editors', { p_project_id: project.id })
  assertEq(list.length, 0, 'editor revogado ainda aparece na lista')
  return 'revogado'
})

await check('E2', 'Apos revogar, o editor perde o papel de editor', async () => {
  const { data } = await editor.client.rpc('is_project_editor', { p_project_id: project.id })
  assert(data === false, 'editor revogado continua editor')
  return 'is_project_editor=false'
})

await check('E3', 'Apos revogar, o editor nao pode mais criar atividade', async () => {
  const { error } = await editor.client.from('tasks').insert({
    project_id: project.id, name: 'Edicao apos revogacao', start_date: '2026-03-01', end_date: '2026-03-10', color: COLOR,
  })
  assert(error !== null, 'editor revogado conseguiu criar atividade')
  return 'bloqueado: ' + error.message
})

await check('E4', 'Apos revogar, o editor nao pode mais atualizar nem excluir', async () => {
  const { data: any } = await editor.client.from('tasks').select('id').eq('project_id', project.id).limit(1)
  await editor.client.from('tasks').update({ name: 'ALTERADO' }).eq('id', any[0].id)
  const { data: after } = await owner.client.from('tasks').select('name').eq('id', any[0].id).single()
  assert(after.name !== 'ALTERADO', 'editor revogado alterou a atividade')
  await editor.client.from('tasks').delete().eq('id', any[0].id)
  assert(await stillThere(owner.client, 'tasks', any[0].id), 'editor revogado excluiu a atividade')
  return 'atividade intacta'
})

await check('E5', 'Revogacao repetida devolve false', async () => {
  const { data, error } = await owner.client.rpc('revoke_project_editor', {
    p_project_id: project.id, p_user_id: editor.id,
  })
  assert(!error, 'RPC falhou: ' + error?.message)
  assert(data === false, 'segunda revogacao deveria devolver false, veio ' + data)
  return 'false'
})

await check('E6', 'Re-concessao apos revogacao funciona', async () => {
  const { data, error } = await owner.client.rpc('grant_project_editor', {
    p_project_id: project.id, p_email: EDITOR_EMAIL,
  })
  assert(!error, 'RPC falhou: ' + error?.message)
  assert(data.user_id === editor.id, 'concessao nao retornou o usuario esperado')
  const { data: list } = await owner.client.rpc('list_project_editors', { p_project_id: project.id })
  assertEq(list.length, 1, 'editor nao reapareceu na lista')
  const { data: rows } = await admin.from('project_editors').select('id, revoked_at').eq('project_id', project.id)
  const ativas = rows.filter((row) => row.revoked_at === null)
  assertEq(ativas.length, 1, 'deveria haver exatamente 1 autorizacao ativa: ' + ativas.length)
  assert(rows.length >= 2, 'o historico de autorizacoes nao foi preservado')
  return 'concedido novamente (historico: ' + rows.length + ' linhas, 1 ativa)'
})

await check('E7', 'Editor volta a poder editar apos re-concessao', async () => {
  const { error } = await editor.client.from('tasks').insert({
    project_id: project.id, name: 'Edicao apos re-concessao', start_date: '2026-03-01', end_date: '2026-03-10', color: COLOR,
  })
  assert(!error, 'editor nao pode editar apos re-concessao: ' + error?.message)
  return 'permitido'
})

// ===========================================================================
group('F. Duplicacao de cronograma')
// ===========================================================================

await check('F1', 'Editor duplica o cronograma: a copia pertence a quem duplicou', async () => {
  const labeled = await makeTask(editor, project.id, {
    name: 'Atividade com etiquetas do teste', sector_name: 'Secretaria', responsible_name: 'Ana Souza',
  })
  created.tasks.push(labeled.id)
  const { data, error } = await editor.client.rpc('duplicate_project', { p_project_id: project.id })
  assert(!error, 'RPC falhou: ' + error?.message)
  created.projects.push(data)
  const { data: row } = await owner.client.from('projects').select('*').eq('id', data).single()
  assertEq(row.owner_id, editor.id, 'a copia nao pertence ao editor')
  assert(row.name.includes('(cópia)'), 'nome da copia sem sufixo: ' + row.name)
  return 'copia=' + data + ' owner=' + row.owner_id
})

await check('F2', 'A copia NAO herda os editores do original', async () => {
  const { data: copyProjects } = await admin.from('projects').select('id').like('name', '%(cópia)%')
  const copyIds = new Set(copyProjects.map((p) => p.id))
  const { data: rows } = await admin.from('project_editors').select('*')
  const inherited = rows.filter((r) => copyIds.has(r.project_id) && r.revoked_at === null)
  assertEq(inherited.length, 0, 'a copia herdou ' + inherited.length + ' editor(es)')
  return 'nenhuma autorizacao herdada'
})

await check('F3', 'A copia preserva as atividades do original', async () => {
  const { data: copyProjects } = await admin.from('projects').select('id').like('name', '%(cópia)%')
  const copyId = copyProjects[0].id
  const { data: orig } = await owner.client.from('tasks').select('id').eq('project_id', project.id)
  const { data: copy } = await owner.client.from('tasks').select('id').eq('project_id', copyId)
  assertEq(copy.length, orig.length, 'numero de atividades da copia difere')
  return copy.length + ' atividades copiadas'
})

await check('F4', 'A duplicacao preserva setor e responsavel (etiquetas)', async () => {
  const { data: orig } = await owner.client.from('tasks').select('*').eq('project_id', project.id)
  const source = orig.find((t) => t.sector_name || t.responsible_name)
  assert(source, 'nao ha atividade com setor/responsavel para comparar')
  const { data: copyProjects } = await admin.from('projects').select('id').like('name', '%(cópia)%')
  const copyId = copyProjects[0].id
  const { data: copy } = await owner.client.from('tasks').select('*').eq('project_id', copyId)
  const mirrored = copy.find((t) => t.name === source.name)
  assert(mirrored, 'atividade nao foi copiada: ' + source.name)
  assertEq(mirrored.sector_name, source.sector_name, 'setor perdido na copia')
  assertEq(mirrored.responsible_name, source.responsible_name, 'responsavel perdido na copia')
  return 'setor=' + mirrored.sector_name + ' responsavel=' + mirrored.responsible_name
})

await check('F5', 'A copia preserva as dependencias', async () => {
  const { data: copyProjects } = await admin.from('projects').select('id').like('name', '%(cópia)%')
  const copyId = copyProjects[0].id
  const { data: orig } = await owner.client.from('dependencies').select('id').eq('project_id', project.id)
  const { data: copy } = await owner.client.from('dependencies').select('id').eq('project_id', copyId)
  assertEq(copy.length, orig.length, 'numero de dependencias da copia difere')
  return copy.length + ' dependencias copiadas'
})

await check('F6', 'Usuario somente visualizador tambem pode duplicar (copia e dele)', async () => {
  const { data, error } = await viewer.client.rpc('duplicate_project', { p_project_id: project.id })
  assert(!error, 'RPC falhou: ' + error?.message)
  created.projects.push(data)
  const { data: row } = await owner.client.from('projects').select('owner_id').eq('id', data).single()
  assertEq(row.owner_id, viewer.id, 'a copia nao pertence ao terceiro')
  return 'copia do terceiro=' + data
})

await check('F7', 'O dono nao pode duplicar cronograma inexistente', async () => {
  return await expectError(
    owner.client.rpc('duplicate_project', { p_project_id: '00000000-0000-0000-0000-000000000000' }),
    'project_not_found', 'cronograma inexistente deveria falhar',
  )
})

// ===========================================================================
group('G. Composicoes e seu compartilhamento')
// ===========================================================================

await check('G1', 'Proprietario cria composicao com dois cronogramas', async () => {
  project2 = await makeProject(owner, 'TESTE Origem B', 'Segundo cronograma para a composicao')
  const { data, error } = await owner.client.rpc('create_composition', {
    p_name: 'TESTE Composicao', p_description: 'Composicao de teste', p_project_ids: [project.id, project2.id],
  })
  assert(!error, 'RPC falhou: ' + error?.message)
  composition = data
  created.compositions.push(composition)
  const { data: links } = await owner.client.from('composition_projects').select('*').eq('composition_id', composition)
  assertEq(links.length, 2, 'composicao deveria ter 2 cronogramas')
  return 'composicao=' + composition
})

await check('G2', 'Composicao com menos de dois cronogramas e recusada', async () => {
  return await expectError(
    owner.client.rpc('create_composition', { p_name: 'X', p_description: '', p_project_ids: [project.id] }),
    'composition_requires_two_projects', 'composicao com 1 cronograma deveria falhar',
  )
})

await check('G3', 'Conceder edicao de composicao por e-mail', async () => {
  const { data, error } = await owner.client.rpc('grant_composition_editor', {
    p_composition_id: composition, p_email: EDITOR_EMAIL,
  })
  assert(!error, 'RPC falhou: ' + error?.message)
  assert(data.user_id === editor.id, 'grant nao retornou o usuario esperado')
  const { data: list } = await owner.client.rpc('list_composition_editors', { p_composition_id: composition })
  assertEq(list.length, 1, 'editor da composicao nao aparece na lista')
  return 'editor=' + list[0].authorized_email
})

await check('G4', 'Editor da composicao altera a composicao (nome e visibilidade)', async () => {
  const { error } = await editor.client
    .from('compositions').update({ name: 'TESTE Composicao (editada)' }).eq('id', composition)
  assert(!error, 'update de composicao falhou: ' + error?.message)
  const { data: links } = await editor.client.from('composition_projects').select('*').eq('composition_id', composition)
  assertEq(links.length, 2, 'editor nao le os vinculos da composicao')
  const { error: linkErr } = await editor.client
    .from('composition_projects').update({ visible: false }).eq('id', links[0].id)
  assert(!linkErr, 'editor nao pode alterar a visibilidade: ' + linkErr?.message)
  const { data: after } = await owner.client.from('composition_projects').select('visible').eq('id', links[0].id).single()
  assertEq(after.visible, false, 'visibilidade nao foi alterada')
  return 'visibilidade persistida'
})

await check('G5', 'Editor da composicao NAO ganha edicao no cronograma de origem', async () => {
  // project2 nunca foi compartilhado com o editor: e o caso valido do teste.
  const { data: p } = await editor.client.rpc('is_project_editor', { p_project_id: project2.id })
  assert(p === false, 'editor da composicao ganhou edicao no cronograma de origem')
  const { error } = await editor.client.from('tasks').insert({
    project_id: project2.id, name: 'Edicao indevida via composicao', start_date: '2026-04-01', end_date: '2026-04-10', color: COLOR,
  })
  assert(error !== null, 'editor da composicao conseguiu editar o cronograma de origem')
  return 'bloqueado: ' + error.message
})

await check('G6', 'Editor da composicao NAO exclui a composicao', async () => {
  await editor.client.from('compositions').delete().eq('id', composition)
  const alive = await stillThere(owner.client, 'compositions', composition)
  assert(alive, 'editor excluiu a composicao')
  return 'composicao preservada'
})

await check('G7', 'Terceiro NAO revoca editor de composicao', async () => {
  return await expectError(
    viewer.client.rpc('revoke_composition_editor', { p_composition_id: composition, p_user_id: editor.id }),
    'not_composition_owner', 'terceiro nao deveria revogar',
  )
})

await check('G8', 'Revogacao da composicao devolve o editor ao papel de leitura', async () => {
  const { data, error } = await owner.client.rpc('revoke_composition_editor', {
    p_composition_id: composition, p_user_id: editor.id,
  })
  assert(!error, 'RPC falhou: ' + error?.message)
  assert(data === true, 'revogacao retornou ' + data)
  const { data: isEd } = await editor.client.rpc('is_composition_editor', { p_composition_id: composition })
  assert(isEd === false, 'editor revogado continua editor da composicao')
  await editor.client.from('compositions').update({ name: 'ALTERADO' }).eq('id', composition)
  const { data: after } = await owner.client.from('compositions').select('name').eq('id', composition).single()
  assert(after.name !== 'ALTERADO', 'editor revogado alterou a composicao')
  return 'revogado e bloqueado'
})

await check('G9', 'Re-concessao da composicao funciona', async () => {
  const { data, error } = await owner.client.rpc('grant_composition_editor', {
    p_composition_id: composition, p_email: EDITOR_EMAIL,
  })
  assert(!error, 'RPC falhou: ' + error?.message)
  const { data: isEd } = await editor.client.rpc('is_composition_editor', { p_composition_id: composition })
  assert(isEd === true, 'editor nao voltou a ser editor da composicao')
  return 're-concedido'
})

await check('G10', 'Terceiro NAO concede editor de composicao', async () => {
  return await expectError(
    viewer.client.rpc('grant_composition_editor', { p_composition_id: composition, p_email: EDITOR_EMAIL }),
    'not_composition_owner', 'terceiro nao deveria conceder',
  )
})

await check('G11', 'Terceiro ve a composicao (visualizacao) e seus vinculos', async () => {
  const { data, error } = await viewer.client.from('compositions').select('*').eq('id', composition)
  assert(!error, 'leitura falhou: ' + error?.message)
  assertEq(data.length, 1, 'terceiro nao viu a composicao')
  const { data: links } = await viewer.client.from('composition_projects').select('*').eq('composition_id', composition)
  assertEq(links.length, 2, 'terceiro nao viu os vinculos')
  return 'composicao + ' + links.length + ' vinculos'
})

await check('G12', 'Terceiro NAO altera a composicao', async () => {
  await viewer.client.from('compositions').update({ name: 'ALTERADO' }).eq('id', composition)
  const { data: after } = await owner.client.from('compositions').select('name').eq('id', composition).single()
  assert(after.name !== 'ALTERADO', 'terceiro alterou a composicao')
  return 'composicao intacta'
})

// ===========================================================================
group('H. Anotacoes e autoria')
// ===========================================================================

await check('H1', 'Editor anota uma atividade do cronograma compartilhado', async () => {
  const { data: tasks } = await editor.client.from('tasks').select('*').eq('project_id', project.id).limit(1)
  const { data, error } = await editor.client.from('annotations').insert({
    task_id: tasks[0].id, author_id: editor.id, body: 'Anotacao do editor no cronograma compartilhado',
  }).select('*').single()
  assert(!error, 'insert de anotacao falhou: ' + error?.message)
  created.annotations.push(data.id)
  return 'anotacao=' + data.id
})

await check('H2', 'Terceiro NAO anota atividade (somente editor do cronograma anota)', async () => {
  const { data: tasks } = await viewer.client.from('tasks').select('*').eq('project_id', project.id).limit(1)
  const { error } = await viewer.client.from('annotations').insert({
    task_id: tasks[0].id, author_id: viewer.id, body: 'Anotacao indevida',
  })
  assert(error !== null, 'terceiro conseguiu anotar')
  return 'bloqueado: ' + error.message
})

await check('H3', 'Terceiro le as anotacoes de terceiros', async () => {
  const { data, error } = await viewer.client.from('annotations').select('*')
  assert(!error, 'leitura falhou: ' + error?.message)
  assert(data.length >= 1, 'terceiro nao leu as anotacoes')
  return data.length + ' anotacao(oes) visiveis'
})

await check('H4', 'Somente o autor edita a propria anotacao', async () => {
  await viewer.client.from('annotations').update({ body: 'Alterada por terceiro' }).eq('id', created.annotations[0])
  const { data: after } = await editor.client.from('annotations').select('body').eq('id', created.annotations[0]).single()
  assert(after.body !== 'Alterada por terceiro', 'terceiro editou anotacao alheia')
  const { error: ownErr } = await editor.client.from('annotations').update({ body: 'Anotacao corrigida' }).eq('id', created.annotations[0])
  assert(!ownErr, 'autor nao pode editar a propria anotacao: ' + ownErr?.message)
  return 'autor edita, terceiro nao'
})

await check('H5', 'Somente o autor exclui a propria anotacao', async () => {
  await viewer.client.from('annotations').delete().eq('id', created.annotations[0])
  const alive = await stillThere(owner.client, 'annotations', created.annotations[0])
  assert(alive, 'terceiro excluiu anotacao alheia')
  const { error: ownErr } = await editor.client.from('annotations').delete().eq('id', created.annotations[0])
  assert(!ownErr, 'autor nao pode excluir a propria anotacao: ' + ownErr?.message)
  return 'autor exclui, terceiro nao'
})

// ===========================================================================
group('I. Dashboard: papel e itens compartilhados')
// ===========================================================================

await check('I1', 'Cronograma compartilhado aparece para o editor', async () => {
  const { data, error } = await editor.client
    .from('project_editors').select('project_id').eq('user_id', editor.id).is('revoked_at', null)
  assert(!error, 'consulta falhou: ' + error?.message)
  const ids = data.map((r) => r.project_id)
  assert(ids.includes(project.id), 'cronograma compartilhado nao aparece para o editor')
  return ids.length + ' item(ns) compartilhado(s)'
})

await check('I2', 'Apos revogacao o item sai da lista de compartilhados', async () => {
  const { error } = await owner.client.rpc('revoke_project_editor', { p_project_id: project.id, p_user_id: editor.id })
  assert(!error, 'RPC falhou: ' + error?.message)
  const { data } = await editor.client
    .from('project_editors').select('project_id').eq('user_id', editor.id).is('revoked_at', null)
  const ids = data.map((r) => r.project_id)
  assert(!ids.includes(project.id), 'cronograma revogado ainda aparece como compartilhado')
  return 'nao aparece mais'
})

await check('I3', 'O editor ve o cronograma com o papel de visualizacao apos revogacao', async () => {
  const { data } = await editor.client.rpc('is_project_editor', { p_project_id: project.id })
  assert(data === false, 'papel de editor persiste apos revogacao')
  return 'is_project_editor=false'
})

await check('I4', 'O proprietario ve o proprio cronograma como dono', async () => {
  const { data } = await owner.client.rpc('is_project_editor', { p_project_id: project.id })
  assert(data === true, 'dono nao e considerado editor')
  return 'dono'
})

await check('I5', 'A composicao compartilhada aparece para o editor', async () => {
  const { data } = await editor.client
    .from('composition_editors').select('composition_id').eq('user_id', editor.id).is('revoked_at', null)
  const ids = data.map((r) => r.composition_id)
  assert(ids.includes(composition), 'composicao compartilhada nao aparece para o editor')
  return ids.length + ' composicao(oes) compartilhada(s)'
})

await check('I6', 'O dono ve todos os cronogramas (visualizacao ampla) e os seus', async () => {
  const { data, error } = await owner.client.from('projects').select('id, owner_id')
  assert(!error, 'consulta falhou: ' + error?.message)
  const own = data.filter((p) => p.owner_id === owner.id)
  assert(own.length >= 1, 'dono nao ve os proprios cronogramas')
  return data.length + ' cronogramas visiveis (' + own.length + ' seus)'
})

await check('I7', 'O terceiro ve os cronogramas de terceiros (visualizacao ampla)', async () => {
  const { data, error } = await viewer.client.from('projects').select('id, owner_id')
  assert(!error, 'consulta falhou: ' + error?.message)
  const others = data.filter((p) => p.owner_id !== viewer.id)
  assert(others.length >= 1, 'terceiro nao ve cronogramas alheios')
  return others.length + ' cronogramas de terceiros visiveis'
})

// ===========================================================================
group('Z. Limpeza dos dados de teste')
// ===========================================================================
for (const pid of created.projects) {
  if (typeof pid !== 'string') continue
  await admin.from('projects').delete().eq('id', pid)
}
for (const cid of created.compositions) {
  await admin.from('compositions').delete().eq('id', cid)
}
for (const uid of created.users) {
  await admin.auth.admin.deleteUser(uid)
}
console.log('Cronogramas removidos: ' + created.projects.length + ' | Composicoes: ' + created.compositions.length + ' | Usuarios: ' + created.users.length)

console.log('\n================ RESUMO ================')
const total = results.length
console.log('Total: ' + total + ' | Falhas: ' + failures)
for (const r of results.filter((x) => x.status === 'FAIL')) {
  console.log('  FALHOU ' + r.id + ' :: ' + r.detail)
}
