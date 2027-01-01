'use strict';

const _ = require('lodash');
const Yaml = require('./../lib/yaml');
const path = require('path');
const yaml = new Yaml();
const fs = require('fs');

const IMAGE_KEYS = ['build', 'image', 'platform', 'pull_policy'];

/**
 * Returns the entrypoint, command and working dir of an image.
 *
 * @param {object} docker The docker client
 * @param {string} image The image
 * @return {Promise<{entrypoint: *, command: *, working_dir: (string|null)}>} The image defaults
 */
const inspectImage = async (docker, image) => {
  const imageInfo = await docker.getImage(image).inspect();
  const config = _.get(imageInfo, 'Config', {});
  const containerConfig = _.get(imageInfo, 'ContainerConfig', {});
  return {
    entrypoint: config.Entrypoint ?? containerConfig.Entrypoint ?? null,
    command: config.Cmd ?? containerConfig.Cmd ?? null,
    working_dir: config.WorkingDir ?? containerConfig.WorkingDir ?? null,
  };
};

/**
 * compose ignores the CMD of the image as soon as the service sets its own entrypoint
 *
 * @param {object} service The compose service, modified in place
 * @param {object} info The image defaults from inspectImage
 */
const applyImageDefaults = (service, info) => {
  // compose would fill in a $ of the image from the host env, values from compose config are already escaped
  const escape = value => _.isArray(value) ? value.map(escape) : (_.isString(value) ? value.replaceAll('$', '$$$$') : value);
  if (!service.command && !service.entrypoint) service.command = escape(info.command);
  if (!service.entrypoint) service.entrypoint = escape(info.entrypoint);
  if (!service.working_dir) service.working_dir = escape(info.working_dir) || '/';
};

/**
 * Fills in missing entrypoints, commands and working dirs from the service images, building them if needed.
 *
 * @param {object[]} composeData The compose data, modified in place
 * @param {object|undefined} docker The docker client, without one nothing gets filled in
 * @param {object} log The logger
 * @param {object} engine The engine
 * @param {string[]} composeFilePaths The compose files
 * @param {string} project The project name
 * @param {string[]} envFiles The env files
 * @param {string} orchestratorSeperator The container name separator
 * @param {object} [options] The options
 * @param {string[]} [options.services] Only these services get the image defaults, all when not set
 * @param {boolean} [options.pull] Build/pull the images before inspecting them
 * @param {boolean} [options.fetch] Build/pull the images that are missing, only worth it when the app starts
 * @param {string[]} [options.unresolved] Gets the services whose image defaults are unknown
 * @param {Record<string, object>} [options.overrides] The Landofile overrides that decide which image a service gets
 * @param {string} [options.overridesFile] Where to write the overrides while building/pulling
 * @return {Promise<object[]>} The compose data
 */
const resolveServiceCommands = async (
  composeData, docker, log, engine, composeFilePaths, project, envFiles, orchestratorSeperator,
  {services: only, pull = false, fetch = true, unresolved = [], overrides = {}, overridesFile} = {},
) => {
  if (!docker) return composeData;
  let built = false;
  const build = async services => {
    if (built) return;
    built = true;
    const serviceNames = _.keys(services);
    const isLocal = name => Boolean(overrides[name]?.build ?? services[name].build);
    const opts = {pullable: serviceNames.filter(name => !isLocal(name)), local: serviceNames.filter(isLocal), envFiles};
    if (_.isEmpty(overrides)) return engine.build({compose: composeFilePaths, project, opts});
    try {
      yaml.dump(overridesFile, {services: overrides});
      await engine.build({compose: [...composeFilePaths, overridesFile], project, opts});
    } finally {
      fs.rmSync(overridesFile, {force: true});
    }
  };

  for (const data of composeData) {
    const services = _.get(data, 'services', {});
    for (const [serviceName, service] of Object.entries(services)) {
      // plain compose services keep the entrypoint of their image, only lando services need it written down
      if (only && !only.includes(serviceName)) continue;
      if (service.entrypoint && service.command && service.working_dir) continue;

      const image = overrides[serviceName]?.image ?? service.image ?? project + orchestratorSeperator + serviceName;
      try {
        // a rebuild pulls newer images, their entrypoint has to be the one that gets written down
        if (pull) await build(services);
        applyImageDefaults(service, await inspectImage(docker, image));
      } catch (e) {
        try {
          if (!fetch) throw e;
          // one build covers all services, a failed one would just fail again
          await build(services);
          applyImageDefaults(service, await inspectImage(docker, image));
        } catch (e) {
          unresolved.push(serviceName);
          if (fetch) log.error('Failed to build/pull compose docker images, continuing without entrypoint override: %s', e.message);
          log.debug('%s', e.stack);
        }
      }
    }
  }

  return composeData;
};

/**
 * This just runs `docker compose --project-name ${project} -f ${files} config -o ${outputFile}` to resolve
 * things like relative paths so they still work once we dump this into the lando config root
 *
 * @param {string[]} files The compose files
 * @param {string} dir The dir relative files resolve against
 * @param {string} landoComposeConfigDir The dir for the resolved compose file
 * @param {object} engine The engine
 * @param {string} project The project name
 * @param {string[]} envFiles The env files
 * @param {object} log The logger
 * @param {string} orchestratorSeperator The container name separator
 * @param {object} [options] The options for filling in the image defaults, see resolveServiceCommands
 * @return {Promise<object[]>} The compose data
 */
module.exports = async (files, dir, landoComposeConfigDir, engine, project, envFiles, log, orchestratorSeperator, options) => {
  const composeFilePaths = _(require('./normalize-files')(files, dir)).value();
  if (_.isEmpty(composeFilePaths)) {
    return [];
  }

  if (!engine) {
    return _(composeFilePaths)
      .map(file => yaml.load(file))
      .value();
  }

  const outputFile = path.join(landoComposeConfigDir, `resolved-compose-config.${process.pid}.yml`);
  fs.mkdirSync(path.dirname(outputFile), {recursive: true});
  await engine.compose('config', {compose: composeFilePaths, project, opts: {envFiles, cmd: ['-o', outputFile]}});
  const result = yaml.load(outputFile);
  fs.unlinkSync(outputFile);

  // the overrides get merged when the services are built, which is too late for the images that are pulled here
  const overrides = _(options?.overrides)
    .pickBy((value, name) => _.has(result, ['services', name]))
    .mapValues(value => require('./normalize-overrides')(_.cloneDeep(_.pick(value, IMAGE_KEYS)), dir))
    .omitBy(_.isEmpty)
    .value();
  const overridesFile = path.join(landoComposeConfigDir, `image-overrides.${process.pid}.yml`);

  return resolveServiceCommands(
    [result], engine.docker, log, engine, composeFilePaths, project, envFiles, orchestratorSeperator,
    {...options, overrides, overridesFile},
  );
};
