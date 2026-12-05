param([switch] $WorkspaceDatabase)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Push-Location -LiteralPath $root
try {
    if (Test-Path -LiteralPath '.env') {
        Get-Content -LiteralPath '.env' | ForEach-Object {
            if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$') {
                $name = $Matches[1]
                $value = $Matches[2].Trim()
                if ($value -match '^(".*"|''.*'')$') { $value = $value.Substring(1, $value.Length - 2) }
                if (-not [Environment]::GetEnvironmentVariable($name, 'Process')) {
                    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
                }
            }
        }
    }

    if ($WorkspaceDatabase) {
        $local = (Resolve-Path -LiteralPath '.local').Path
        $data = Join-Path $local 'pg-data'
        $control = Join-Path $local 'pg/bin/pg_ctl.exe'
        if (!(Test-Path -LiteralPath $control) -or !(Test-Path -LiteralPath $data)) {
            throw 'The workspace-local PostgreSQL install is missing. Use Compose or an existing PostgreSQL server.'
        }
        & $control status -D $data | Out-Null
        if ($LASTEXITCODE -ne 0) {
            & $control start -D $data -l (Join-Path $local 'postgres.log') -o '-h 127.0.0.1 -p 5432' -w
            if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not start. See .local/postgres.log.' }
        }
        $env:DB_URL = 'jdbc:postgresql://127.0.0.1:5432/gymbrw'
        $env:POSTGRES_USER = 'gymbrw'
        $env:POSTGRES_PASSWORD = (Get-Content -LiteralPath '.local/pg-password' -Raw).Trim()
        $env:PHOTO_DIRECTORY = Join-Path $local 'images'
        if (Test-Path -LiteralPath '.local/demo-credentials.json') {
            $demo = Get-Content -LiteralPath '.local/demo-credentials.json' -Raw | ConvertFrom-Json
            $env:DEMO_ENABLED = 'true'
            $env:DEMO_MEMBER_PASSWORD = $demo.member
            $env:DEMO_REVIEWER_PASSWORD = $demo.reviewer
        }
    }

    if (-not $env:POSTGRES_PASSWORD) { throw 'Set POSTGRES_PASSWORD in .env or in this terminal.' }
    $env:JAVA_HOME = Split-Path (Split-Path (Get-Command java.exe).Source)
    $maven = Get-Command mvn.cmd -ErrorAction SilentlyContinue
    $arguments = @('-f', 'backend/pom.xml', 'spring-boot:run', '-Dspring-boot.run.arguments=--debug=false')
    if ($maven) {
        & $maven.Source @arguments
    } elseif (Test-Path -LiteralPath '.local/apache-maven-3.9.11/bin/mvn.cmd') {
        & '.local/apache-maven-3.9.11/bin/mvn.cmd' '-Dmaven.repo.local=.local/m2' @arguments
    } else {
        throw 'Install Maven 3.9 and put mvn.cmd on PATH.'
    }
    exit $LASTEXITCODE
} finally { Pop-Location }
