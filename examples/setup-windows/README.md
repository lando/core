# Setup Windows Test

This example exists primarily to test the following documentation:

* [lando setup](https://docs.lando.dev/cli/setup.html)

## Verification commands

Run the following commands to validate things are rolling as they should.

```bash
# Should dogfood the core plugin we are testing against
lando plugin-add "@lando/core@file:../.."

# Should be able to run lando setup
lando setup -y --skip-networking --skip-common-plugins

# Should have installed Docker Desktop
if (!(Test-Path "$env:ProgramFiles\\Docker\\Docker\\Docker Desktop.exe")) { throw "Docker Desktop is missing" }
& "$env:ProgramFiles\\Docker\\Docker\\resources\\bin\\docker.exe" --version

# Should have installed Docker Compose
$version = (lando config --path orchestratorVersion --format json) -replace '"', ''
$actual = & "$HOME/.lando/bin/docker-compose-v$version.exe" version
if ("$actual" -notlike "*v$version*") { throw "Expected Docker Compose $version, got: $actual" }

# Should have created the Lando Development CA
if (!(Test-Path "$HOME/.lando/certs/LandoCA.crt")) { throw "The Lando Development CA is missing" }

# Should have installed the Lando Development CA
certutil -store Root | findstr /C:"Lando Development CA"
```
