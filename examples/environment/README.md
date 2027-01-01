# Environment Example

This example exists primarily to test the following documentation:

* [Environment](https://docs.lando.dev/config/env.html)
* [Lando Info](https://docs.lando.dev/guides/lando-info.html)

See the [Landofiles](https://docs.lando.dev/config/lando.html) in this directory for the exact magicks.

## Start up tests

```bash
# Should start successfully
lando poweroff
lando start
```

## Verification commands

Run the following commands to verify things work as expected

```bash
# Should describe the app in every service
lando exec web -- printenv LANDO_APP_NAME | grep -Fx "lando-environment"
lando exec web -- printenv LANDO_APP_PROJECT | grep -Fx "landoenvironment"
lando exec web -- printenv LANDO_APP_ROOT | grep -Fx "$PWD"
lando exec web -- printenv LANDO_APP_ROOT_BIND | grep -Fx "$PWD"
lando exec web2 -- printenv LANDO_APP_NAME | grep -Fx "lando-environment"
lando exec web2 -- printenv LANDO_APP_PROJECT | grep -Fx "landoenvironment"
lando exec web2 -- printenv LANDO_APP_ROOT | grep -Fx "$PWD"
lando exec web2 -- printenv LANDO_APP_ROOT_BIND | grep -Fx "$PWD"

# Should describe the host in every service
lando exec web -- printenv LANDO_HOST_HOME | grep -Fx "$HOME"
lando exec web -- printenv LANDO_CONFIG_DIR | grep -Fx "$HOME/.lando"
lando exec web -- printenv LANDO_DOMAIN | grep -Fx "lndo.site"
lando exec web -- printenv LANDO_HOST_OS | grep -Fx "$(node -p process.platform)"
lando exec web2 -- printenv LANDO_HOST_HOME | grep -Fx "$HOME"
lando exec web2 -- printenv LANDO_CONFIG_DIR | grep -Fx "$HOME/.lando"
lando exec web2 -- printenv LANDO_DOMAIN | grep -Fx "lndo.site"
lando exec web2 -- printenv LANDO_HOST_OS | grep -Fx "$(node -p process.platform)"
lando exec web2 -- printenv LANDO_HOST_UID | grep -Fx "$(id -u)"
lando exec web2 -- printenv LANDO_HOST_GID | grep -Fx "$(id -g)"

# Should describe the service in the service
lando exec web2 -- printenv LANDO_SERVICE_NAME | grep -Fx "web2"
lando exec web2 -- printenv LANDO_SERVICE_TYPE | grep -Fx "lando"
lando exec web2 -- printenv LANDO_SERVICE_API | grep -Fx "3"
lando exec web2 -- printenv LANDO_MOUNT | grep -Fx "/app"
lando exec web2 -- printenv LANDO_WEBROOT_USER | grep -Fx "nginx"
lando exec web2 -- printenv LANDO_WEBROOT_GROUP | grep -Fx "nginx"

# Should describe all services as json in LANDO_INFO
lando exec web -- printenv LANDO_INFO | node -p "Object.keys(JSON.parse(require('fs').readFileSync(0))).sort().join()" | grep -Fx "web,web2"
lando exec web2 -- printenv LANDO_INFO | node -p "Object.keys(JSON.parse(require('fs').readFileSync(0))).sort().join()" | grep -Fx "web,web2"
lando exec web -- printenv LANDO_INFO | node -p "JSON.parse(require('fs').readFileSync(0)).web2.hostnames.join()" | grep -Fx "web2.landoenvironment.internal"

# Should have the default and the custom environment in tooling and exec
lando appname | grep -Fx "lando-environment"
lando exec web2 -- printenv MESSAGE | grep -Fx "hellothere"
if lando exec web -- printenv MESSAGE; then exit 1; fi
```

## Destroy tests

```bash
# Should destroy successfully
lando destroy -y
lando poweroff
```
