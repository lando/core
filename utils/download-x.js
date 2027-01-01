'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const remove = require('./remove');

const {EventEmitter} = require('events');
const {nanoid} = require('nanoid');

const axios = require('../utils/get-axios')();

// helper to get a platform spec tmpfile
const tmpfile = () => {
  return process.platform === 'win32' ? path.join(os.tmpdir(), `${nanoid()}.exe`) : path.join(os.tmpdir(), nanoid());
};

module.exports = (url, {
  debug = require('debug')('@lando/download-x'),
  dest = path.join(os.tmpdir(), nanoid()),
  test = false} = {},
) => {
  // create an event emitter we can return
  const download = new EventEmitter();
  // download progress event
  const onDownloadProgress = data => {
    data.percentage = Math.round(data.progress * 100);
    download.emit('progress', data);
    debug('downloading %o to %o... (%o%)', url, dest, data.percentage);
  };

  // get the stream and start writing
  axios({url, responseType: 'stream', onDownloadProgress}).then(response => {
    // emit response and add the data stream to the event emitter
    download.emit('response', response);
    // set some props for later
    download.data = response.data;
    download.status = response.status;
    download.statusText = response.statusText;

    // get a temporary destination test file and write dat data
    download.testfile = tmpfile();
    debug('downloading %o %o with code %o', url, response.statusText, response.status);
    // pipeline also fails when the connection drops, pipe() would wait forever
    return require('stream/promises').pipeline(response.data, fs.createWriteStream(download.testfile));
  })

  // an error has occured
  .catch(error => {
    // if error has a status code then rewrite message
    if (error?.response?.status) {
      error.message = `could not download ${url} [${error.response.status}] ${error.response.statusText}`;
    }

    download.error = error;
    download.emit('error', download.error);
  })

  // trust but verify
  .finally(async () => {
    // a failed download can leave a truncated file behind that must not replace a working one
    if (download.error) {
      if (fs.existsSync(download.testfile)) remove(download.testfile);
      return;
    }
    try {
      // if the file exists then try to finish up
      if (fs.existsSync(download.testfile)) {
        require('./make-executable')([path.basename(download.testfile)], path.dirname(download.testfile));
        // run the test if we have one
        download.test = test ? require('./spawn-sync-stringer')(download.testfile, test) : false;
        const {pid, status, stderr, stdout} = download.test;

        // if we have a test and it succeeded just let the people know
        if (download.test !== false && download.test.status === 0) {
          debug('%o download test %o passed with %o', url, test.join(' '), stdout);
        }

        // if we have a test and it failed then yet another error
        if (download.test !== false && download.test.status !== 0) {
          const error = new Error(`${url} download test ${test.join(' ')} failed with code ${status} and ${stderr}`);
          error.pid = pid;
          error.stdout = stdout;
          error.status = status;
          debug(error.message);
          download.emit('error', error);

        // otherwise we assume all is well and we emit success!
        } else {
          // a full disk must not cost the working file, so only replace it with a complete one
          const tmpdest = `${dest}.${process.pid}.tmp`;
          fs.mkdirSync(path.dirname(dest), {recursive: true});
          try {
            fs.copyFileSync(download.testfile, tmpdest);
            fs.renameSync(tmpdest, dest);
          } finally {
            fs.rmSync(tmpdest, {force: true});
          }
          debug('downloaded %o to %o', url, dest);
          const data = {dest, url, test: download.test, status: download.status, text: download.statusText};
          download.emit('success', data);
          download.emit('done', data);
        }
      }
    } catch (error) {
      download.emit('error', error);
    } finally {
      if (fs.existsSync(download.testfile)) remove(download.testfile);
    }
  });

  // merge promise magix so we can await or not
  return require('./merge-promise')(download, async () => {
    return new Promise((resolve, reject) => {
      download.on('error', error => reject(error));
      download.on('success', success => resolve(success));
    });
  });
};
