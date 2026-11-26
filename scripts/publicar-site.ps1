$ErrorActionPreference = 'Stop'
Push-Location (Split-Path $PSScriptRoot -Parent)
try {
    & gh auth status
    if ($LASTEXITCODE -ne 0) { throw 'Entre no GitHub com gh auth login antes de publicar.' }
    $preparados = @(& git diff --cached --name-only)
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao consultar o repositorio.' }
    if ($preparados.Count -gt 0) { throw 'Ha arquivos preparados para outro commit. Revise-os antes de publicar.' }
    # Dados, credenciais, bancos e relatorios locais nao entram no commit.
    $fontes = @('.gitignore','README.md','APRESENTAR-LOCAL.cmd','APRESENTAR-RELATORIOS.cmd','PUBLICAR-SITE.cmd','ATUALIZAR.cmd','app','lib','assets','public','scripts','next.config.ts','tsconfig.json','package.json','package-lock.json')
    & git add -- $fontes
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar o codigo.' }
    & git diff --cached --quiet
    if ($LASTEXITCODE -eq 1) {
        & git commit -m 'Detalha relatorios de vendas e atualiza apresentacao do cardapio'
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao registrar as alteracoes.' }
    } elseif ($LASTEXITCODE -ne 0) { throw 'Falha ao conferir as alteracoes.' }
    & git push origin HEAD
    if ($LASTEXITCODE -ne 0) { throw 'O envio ao GitHub nao foi confirmado.' }
} finally { Pop-Location }
