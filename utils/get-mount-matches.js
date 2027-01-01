'use strict';

const fs = require('fs');
const path = require('path');

// parses the short syntax into the long one, an invalid short syntax yields nothing
const parse = volume => {
  if (typeof volume !== 'string') return volume ?? {};
  const [source, target, ...rest] = volume.split(':');
  return rest.length > 1 ? {} : {source, target};
};

// checks to see if dir is being mounted
module.exports = (dir, volumes = []) => volumes
  .map(parse)
  // filter out volumes without a source or target
  .filter(volume => typeof volume.source === 'string' && typeof volume.target === 'string')
  // translate relative paths
  .map(volume => ({
    source: !path.isAbsolute(volume.source) ? path.resolve(dir, volume.source) : volume.source,
    target: volume.target,
  }))
  // filter sources that dont exist and are not the appRoot
  .filter(volume => fs.existsSync(volume.source) && volume.source === dir)
  // map to the target
  .map(volume => volume.target);
