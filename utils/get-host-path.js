'use strict';

// not everything before the last colon, as a mode like :ro can follow the target
module.exports = mount => mount.match(/^(?:[a-z]:(?=[\\/]))?(?:\$\{[^}]*\}|[^:])*/i)[0];
