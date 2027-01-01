'use strict';

module.exports = async (service, {configDir}) => {
  // add run data
  service.addLandoRunData({
    environment: {
      LANDO_PROXY_CERT: `/lando/certs/${service.id}.${service.project}.crt`,
      LANDO_PROXY_KEY: `/lando/certs/${service.id}.${service.project}.key`,
      LANDO_PROXY_CONFIG_FILE: `/proxy_config/${service.id}.${service.project}.yaml`,
    },
    volumes: [`${configDir}:/proxy_config`],
  });

  // add hook file
  service.addHookFile(`
    # remove older config if its there
    # we need to do this so traefik recognizes new certs and loads them
    rm -f "$LANDO_PROXY_CONFIG_FILE"

    # if we have certs then lets add the proxy config
    # we do this here instead of in the plugin code because it avoids a race condition
    # where the proxy config file exists before the certs
    if [ -f /etc/lando/certs/cert.crt ] && [ -f /etc/lando/certs/cert.key ]; then
      # Dump the yaml
      tee "$LANDO_PROXY_CONFIG_FILE" > /dev/null <<EOF
    tls:
      certificates:
        - certFile: "$LANDO_PROXY_CERT"
          keyFile: "$LANDO_PROXY_KEY"
    EOF
    fi
  `, {stage: 'app', hook: 'internal-root', priority: '000', id: 'proxy-certs'});
};
