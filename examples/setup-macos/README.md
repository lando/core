# Setup macOS Tests

This example exists primarily to test the following documentation:

* [lando setup](https://docs.lando.dev/cli/setup.html)

## Verification commands

Run the following commands to validate things are rolling as they should.

```bash
# Should dogfood the core plugin we are testing against
lando plugin-add "@lando/core@file:../.."

# Should be able to uninstall docker desktop succesfully
brew uninstall --force --ignore-dependencies docker-desktop
if brew list --versions docker-desktop; then exit 1; fi

# Should be able to run lando setup
lando setup -y --skip-networking --skip-common-plugins

# Should have installed Docker Desktop
stat /Applications/Docker.app
docker --version
defaults read /Applications/Docker.app/Contents/Info.plist CFBundleShortVersionString | grep -Fx "$(lando config --path setup.buildEngine --format json | tr -d '"')"

# Should have installed Docker Compose
"$HOME/.lando/bin/docker-compose-v$(lando config --path orchestratorVersion --format json | tr -d '"')" version | grep "v$(lando config --path orchestratorVersion --format json | tr -d '"')"

# Should have created the Lando Development CA
stat ~/.lando/certs/LandoCA.crt

# Should have installed the Lando Development CA
security verify-cert -c ~/.lando/certs/LandoCA.crt -l -L -n
```
