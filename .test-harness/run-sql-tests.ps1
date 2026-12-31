$ErrorActionPreference = 'Stop'
$projectRef = 'rdkvvigjmowtvhxqlrnp'
$apiUrl = "https://api.supabase.com/v1/projects/$projectRef/database/query"

Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class SupaCred {
  [DllImport("advapi32.dll", EntryPoint="CredEnumerateW", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern bool CredEnumerate(string filter, uint flags, out uint count, out IntPtr creds);
  [DllImport("advapi32.dll", SetLastError=true)]
  static extern void CredFree(IntPtr creds);
  public static string Read(string target) {
    uint count; IntPtr p;
    if (!CredEnumerate(null, 0, out count, out p)) return null;
    string found = null;
    for (int i = 0; i < count; i++) {
      IntPtr c = Marshal.ReadIntPtr(p, i * 8);
      if (c == IntPtr.Zero) continue;
      if (Marshal.PtrToStringUni(Marshal.ReadIntPtr(c, 8)) != target) continue;
      int size = Marshal.ReadInt32(c, 32);
      IntPtr blob = Marshal.ReadIntPtr(c, 40);
      if (size <= 0 || blob == IntPtr.Zero) continue;
      byte[] data = new byte[size];
      Marshal.Copy(blob, data, 0, size);
      string s = System.Text.Encoding.UTF8.GetString(data).TrimEnd('\0');
      if (s.IndexOf('\0') >= 0) s = System.Text.Encoding.Unicode.GetString(data).TrimEnd('\0');
      found = s;
    }
    CredFree(p);
    return found;
  }
}
"@

function Get-Token {
  $t = [SupaCred]::Read('Supabase CLI:supabase')
  if (-not $t) { $t = [SupaCred]::Read('Supabase CLI:access-token') }
  return $t
}

function Invoke-Sql {
  param([string]$Query, [string]$Token)
  $body = @{ query = $Query } | ConvertTo-Json -Depth 4
  try {
    $r = Invoke-RestMethod -Method Post -Uri $apiUrl -Headers @{ Authorization = "Bearer $Token"; 'Content-Type' = 'application/json' } -Body $body
    return @{ ok = $true; data = $r }
  } catch {
    $raw = $_.ErrorDetails.Message
    if (-not $raw) { $raw = $_.Exception.Message }
    return @{ ok = $false; data = $raw }
  }
}

function Get-Rows {
  param([string]$Query, [string]$Token)
  $r = Invoke-Sql -Query $Query -Token $Token
  if (-not $r.ok) { throw ("SQL falhou: " + $r.data) }
  return $r.data
}

$token = Get-Token
if (-not $token) { throw 'Token do CLI nao encontrado no Gerenciador de Credenciais.' }

$users = @(Get-Rows -Query "select id::text, lower(email) as email from auth.users where email in ('tfungaro@tjsp.jus.br','dpestilli@tjsp.jus.br') and exists (select 1 from gantt.profiles p where p.id = auth.users.id) order by email" -Token $token)
$a = $users | Where-Object { $_.email -eq 'tfungaro@tjsp.jus.br' } | Select-Object -First 1
$b = $users | Where-Object { $_.email -eq 'dpestilli@tjsp.jus.br' } | Select-Object -First 1
if (-not $a -or -not $b) { throw 'Usuarios A/B nao encontrados com perfil.' }

$candidates = @(Get-Rows -Query "select u.id::text, lower(u.email) as email from auth.users u where exists (select 1 from gantt.profiles p where p.id = u.id) and lower(u.email) not in ('tfungaro@tjsp.jus.br','dpestilli@tjsp.jus.br') order by u.created_at limit 1" -Token $token)
if (-not $candidates) { throw 'Nenhum terceiro usuario com perfil encontrado.' }
$c = $candidates[0]

Write-Output ("A = " + $a.email + " (" + $a.id + ")")
Write-Output ("B = " + $b.email + " (" + $b.id + ")")
Write-Output ("C = " + $c.email + " (" + $c.id + ")")

$before = Get-Rows -Query "select (select count(*) from gantt.projects) as projetos, (select count(*) from gantt.tasks) as tarefas, (select count(*) from gantt.project_editors) as autorizacoes, (select count(*) from gantt.compositions) as composicoes" -Token $token

$suites = @('phase2_rls_test.sql','phase4_duplicate_project_test.sql','phase5_composition_test.sql')
$total = 0
$failed = 0
$nl = [char]10

foreach ($suite in $suites) {
  Write-Output ""
  Write-Output ("=========== " + $suite + " ===========")
  $path = Join-Path 'supabase/tests' $suite
  $sql = Get-Content -Raw -Encoding UTF8 $path

  $sql = $sql.Replace('__A_ID__', $a.id).Replace('__B_ID__', $b.id).Replace('__C_ID__', $c.id)
  $sql = $sql.Replace('__A_EMAIL__', $a.email).Replace('__B_EMAIL__', $b.email).Replace('__C_EMAIL__', $c.email)

  $cut = $sql.IndexOf('reset role;')
  if ($cut -lt 0) { throw "Nao encontrei 'reset role;' em $suite" }
  $body = $sql.Substring(0, $cut)

  $m = [regex]::Match($sql, 'create temp table (\w+)')
  if (-not $m.Success) { throw "Nao encontrei a tabela temporaria em $suite" }
  $table = $m.Groups[1].Value

  $tail = @'
reset role;
do $$ declare v text; begin
  select coalesce(json_agg(json_build_object('name', name, 'ok', ok, 'detail', detail) order by name), '[]'::json)::text
    into v from __TABELA__;
  raise exception 'GANTT_RESULTS %', v;
end $$;
'@
  $tail = $tail.Replace('__TABELA__', $table)
  $final = 'begin;' + $nl + $body + $nl + $tail

  $r = Invoke-Sql -Query $final -Token $token
  if ($r.ok) {
    Write-Output ("  (a API nao devolveu o resultado: " + ($r.data | ConvertTo-Json -Depth 4 -Compress) + ")")
    continue
  }
  $msg = $r.data
  try { $msg = ($msg | ConvertFrom-Json).message } catch { }
  $idx = $msg.IndexOf('GANTT_RESULTS ')
  if ($idx -lt 0) {
    Write-Output ("  ERRO NA EXECUCAO: " + $msg)
    $failed += 1
    continue
  }
  $json = $msg.Substring($idx + 'GANTT_RESULTS '.Length)
  $end = $json.IndexOf($nl + 'CONTEXT')
  if ($end -gt 0) { $json = $json.Substring(0, $end) }
  $json = $json.Trim()
  $cases = @($json | ConvertFrom-Json)

  $ok = 0
  foreach ($case in $cases) {
    $total += 1
    if ($case.ok) {
      $ok += 1
    } else {
      $failed += 1
      Write-Output ("  FALHOU  " + $case.name + "  ::  " + $case.detail)
    }
  }
  Write-Output ("  " + $ok + "/" + $cases.Count + " casos OK (" + $cases.Count + " no total)")
}

$after = Get-Rows -Query "select (select count(*) from gantt.projects) as projetos, (select count(*) from gantt.tasks) as tarefas, (select count(*) from gantt.project_editors) as autorizacoes, (select count(*) from gantt.compositions) as composicoes" -Token $token
Write-Output ""
Write-Output "=========== RESUMO ==========="
Write-Output ("Casos: " + $total + " | Falhas: " + $failed)
Write-Output ("Antes  : " + ($before | ConvertTo-Json -Compress))
Write-Output ("Depois : " + ($after | ConvertTo-Json -Compress))