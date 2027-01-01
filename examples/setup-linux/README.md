# Setup Linux Tests

This example exists primarily to test the following documentation:

* [lando setup](https://docs.lando.dev/cli/setup.html)

## Verification commands

Run the following commands to validate things are rolling as they should.

```bash
# Should dogfood the core plugin we are testing against
lando plugin-add "@lando/core@file:../.."

# Should be able to uninstall docker engine succesfully
sudo apt-get remove docker-ce docker-ce-cli containerd.io
sudo apt-get autoremove -y
if dpkg -l | grep -E "^ii +docker-ce "; then exit 1; fi

# Should be able to run lando setup
lando setup -y --skip-common-plugins

# Should have installed Docker Engine
docker version
docker info
docker version --format '{{.Server.Version}}' | grep -Fx "$(lando config --path setup.buildEngine --format json | tr -d '"')"

# Should have installed Docker Compose
"$HOME/.lando/bin/docker-compose-v$(lando config --path orchestratorVersion --format json | tr -d '"')" version | grep "v$(lando config --path orchestratorVersion --format json | tr -d '"')"

# Should have created the Lando Development CA
stat ~/.lando/certs/LandoCA.crt

# Should have installed the Lando Development CA
openssl x509 -in /etc/ssl/certs/LandoCA.pem -text -noout | grep -A 1 "Issuer:" | grep "Lando Development CA"

# Should have created the Landonet
docker network ls | grep lando_bridge_network

# Should be able to start a basic app
lando start
```
