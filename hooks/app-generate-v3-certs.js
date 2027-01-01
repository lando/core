'use strict';

const _ = require('lodash');
const fs = require('fs');
const path = require('path');
const {X509Certificate} = require('crypto');
const parseProxyUrl = require('../utils/parse-proxy-url');

const parseUrls = (urls = []) => {
  return urls.map(url => {
    try {
      url = new URL(url);
      return url.hostname;
    } catch {
      return undefined;
    }
  })
  .filter(hostname => hostname !== undefined);
};

/**
 * Tells whether a cert can stay: signed by the current CA, valid for all domains and not about to expire.
 *
 * @param {string} name the cert name
 * @param {string[]} domains the domains the cert has to cover
 * @param {X509Certificate} ca the current CA
 * @param {string} certsDir the certs dir
 * @return {boolean}
 */
const isCurrent = (name, domains, ca, certsDir) => {
  try {
    if (!fs.existsSync(path.join(certsDir, `${name}.key`))) return false;
    const cert = new X509Certificate(fs.readFileSync(path.join(certsDir, `${name}.crt`)));
    const names = (cert.subjectAltName ?? '').split(', ').map(san => san.replace(/^(DNS|IP Address):/, ''));
    return cert.verify(ca.publicKey)
      && Date.parse(cert.validTo) > Date.now() + 30 * 24 * 60 * 60 * 1000
      && domains.every(domain => names.includes(domain));
  } catch {
    return false;
  }
};

/**
 * Generates the certs of v3 ssl services once, and again when one no longer fits.
 *
 * @param {object} app the app
 * @param {object} lando the lando instance
 * @param {object} [options] the options
 * @param {boolean} [options.requireCa] fail when the CA is missing instead of waiting for it
 * @return {Promise<void>}
 */
module.exports = async (app, lando, {requireCa = false} = {}) => {
  const certServices = app.info
    .filter(service => service.hasCerts === true)
    .map(service => ({
      name: `${service.service}.${app.project}`,
      // the proxy urls only reach app.info once the proxy ports are cached, so a first start would miss them
      domains: _.uniq([
        ..._.get(app, ['config', 'proxy', service.service], []).flatMap(url => {
          try {
            return [parseProxyUrl(url).host];
          } catch {
            return [];
          }
        }),
        ...parseUrls(service.urls),
        ...service.hostnames,
        service.service,
      ]),
    }));
  if (certServices.length === 0) return;

  // a first lando start inits the app before its setup creates the CA, pre-start catches up on that
  if (!fs.existsSync(lando.config.caCert)) {
    if (!requireCa) return;
    throw new Error(`Lando needs its CA at ${lando.config.caCert} to create certs for SSL services, run "lando setup" to create it.`);
  }

  const ca = new X509Certificate(fs.readFileSync(lando.config.caCert));
  const certsDir = path.join(lando.config.userConfRoot, 'certs');
  await Promise.all(certServices
    .filter(({name, domains}) => !isCurrent(name, domains, ca, certsDir))
    .map(({name, domains}) => lando.generateCert(name, {domains})));
};
